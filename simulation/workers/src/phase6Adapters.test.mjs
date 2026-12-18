import { describe, expect, it } from 'vitest';
import { AVR8JS_CAPABILITIES, Avr8jsAdapter } from '../../adapters/avr8js/adapter.mjs';
import { VISUAL_ONLY_CAPABILITIES, VisualOnlyAdapter } from '../../adapters/native/visualAdapter.mjs';
import {
  NGSPICE_CAPABILITIES,
  NgspiceAdapter,
  generateSpiceNetlist,
  solveDcResistiveNetwork,
} from '../../adapters/ngspice/adapter.mjs';
import {
  QEMU_ESP32_CAPABILITIES,
  QemuEsp32Adapter,
  buildQemuEsp32Args,
} from '../../adapters/qemu/adapter.mjs';
import {
  RENODE_CAPABILITIES,
  RenodeAdapter,
  generateRescScript,
} from '../../adapters/renode/adapter.mjs';
import { SimulationAdapterRegistry } from '../../core/src/adapterRegistry.mjs';
import { Avr8SimulationEngine } from './avr8Engine.mjs';

function makeHexRecord(address, recordType, dataBytes) {
  const byteCount = dataBytes.length;
  const addrHi = (address >> 8) & 0xff;
  const addrLo = address & 0xff;
  const allBytes = [byteCount, addrHi, addrLo, recordType, ...dataBytes];
  const sum = allBytes.reduce((acc, b) => (acc + b) & 0xff, 0);
  const checksum = (0x100 - sum) & 0xff;
  return `:${[...allBytes, checksum].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('')}`;
}

function wordsToIntelHex(words, startByteAddress = 0) {
  const bytes = [];
  for (const w of words) {
    bytes.push(w & 0xff, (w >> 8) & 0xff);
  }
  const lines = [];
  for (let offset = 0; offset < bytes.length; offset += 16) {
    lines.push(makeHexRecord(startByteAddress + offset, 0x00, bytes.slice(offset, offset + 16)));
  }
  lines.push(':00000001FF');
  return lines.join('\n');
}

// Exact ATmega328P instruction encodings
const avr = {
  nop: () => 0x0000,
  ldi: (d, k) => 0xe000 | ((k & 0xf0) << 4) | (((d - 16) & 0x0f) << 4) | (k & 0x0f),
  out: (a, r) => 0xb800 | ((a & 0x30) << 5) | ((r & 0x1f) << 4) | (a & 0x0f),
  in: (d, a) => 0xb000 | ((a & 0x30) << 5) | ((d & 0x1f) << 4) | (a & 0x0f),
  eor: (d, r) => 0x2400 | ((r & 0x10) << 5) | ((d & 0x1f) << 4) | (r & 0x0f),
  sbi: (a, b) => 0x9a00 | ((a & 0x1f) << 3) | (b & 0x07),
  cbi: (a, b) => 0x9800 | ((a & 0x1f) << 3) | (b & 0x07),
  sbic: (a, b) => 0x9900 | ((a & 0x1f) << 3) | (b & 0x07),
  sbis: (a, b) => 0x9b00 | ((a & 0x1f) << 3) | (b & 0x07),
  // SBIW r24, 1 (2 cycles): 1001 0111 0000 0001
  sbiw24: (k = 1) => 0x9700 | ((k & 0x30) << 2) | (k & 0x0f),
  // BRNE k (signed 7-bit word offset: 2 cycles taken, 1 cycle not taken)
  brne: (k) => 0xf401 | ((k & 0x7f) << 3),
  rjmp: (k) => 0xc000 | (k & 0x0fff),
  sts: (k16, r) => [0x9200 | ((r & 0x1f) << 4), k16 & 0xffff],
  lds: (d, k16) => [0x9000 | ((d & 0x1f) << 4), k16 & 0xffff],
};

// ATmega328P register addresses
const IO_DDRB = 0x04;
const IO_PORTB = 0x05;
const IO_PIND = 0x09;
const IO_DDRD = 0x0a;
const IO_PORTD = 0x0b;
const MEM_TCCR1B = 0x0081;
const MEM_TCNT1L = 0x0084;
const MEM_TCNT1H = 0x0085;

/**
 * Generates an AVR delay loop taking approximately `4 * iterations + 1` cycles using r24:r25.
 */
function delayLoopWords(iterations) {
  const lo = iterations & 0xff;
  const hi = (iterations >> 8) & 0xff;
  return [
    avr.ldi(24, lo),
    avr.ldi(25, hi),
    avr.sbiw24(1),
    avr.brne(-2),
  ];
}

describe('Phase 6 Peripheral Simulation Models (Genuine ATmega328P Execution)', () => {
  it('SG90 Servo: tracks cycle-exact HIGH pulse width (1500 us -> 90°, 2000 us -> 180°, 1000 us -> 0°)', () => {
    const makeServoProgram = (pulseUs) => {
      // At 16 MHz: 1 us = 16 cycles. Loop overhead is ~4 cycles per iteration.
      const iterations = Math.max(1, Math.round((pulseUs * 16 - 3) / 4));
      return [
        avr.sbi(IO_DDRB, 1), // D9 (PB1) = OUTPUT
        avr.sbi(IO_PORTB, 1), // Rising edge
        ...delayLoopWords(iterations),
        avr.cbi(IO_PORTB, 1), // Falling edge
        avr.rjmp(-1), // Hold LOW
      ];
    };

    const servoCircuit = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        {
          instanceId: 'servo-1',
          componentId: 'actuators.servo.sg90',
          label: 'M1',
          properties: { angleDeg: 0 },
        },
      ],
      connections: [
        { connectionId: 'w1', from: { instanceId: 'mcu-1', pinId: '5V' }, to: { instanceId: 'servo-1', pinId: 'VCC' } },
        { connectionId: 'w2', from: { instanceId: 'mcu-1', pinId: 'GND_1' }, to: { instanceId: 'servo-1', pinId: 'GND' } },
        { connectionId: 'w3', from: { instanceId: 'mcu-1', pinId: 'D9' }, to: { instanceId: 'servo-1', pinId: 'SIG' } },
      ],
    };

    // 1500 us -> 90 deg
    const engine1500 = new Avr8SimulationEngine({
      sessionId: 'servo-1500',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex(makeServoProgram(1500)),
      circuitJson: servoCircuit,
    });
    const res1500 = engine1500.stepCycles(30_000);
    expect(res1500.peripherals['servo-1'].state.powered).toBe(true);
    expect(res1500.peripherals['servo-1'].state.pulseWidthUs).toBeCloseTo(1500, 0);
    expect(res1500.peripherals['servo-1'].state.angleDeg).toBeCloseTo(90, 0);
    engine1500.dispose();

    // 2000 us -> 180 deg
    const engine2000 = new Avr8SimulationEngine({
      sessionId: 'servo-2000',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex(makeServoProgram(2000)),
      circuitJson: servoCircuit,
    });
    const res2000 = engine2000.stepCycles(40_000);
    expect(res2000.peripherals['servo-1'].state.powered).toBe(true);
    expect(res2000.peripherals['servo-1'].state.pulseWidthUs).toBeCloseTo(2000, 0);
    expect(res2000.peripherals['servo-1'].state.angleDeg).toBeCloseTo(180, 0);
    engine2000.dispose();

    // 1000 us -> 0 deg
    const engine1000 = new Avr8SimulationEngine({
      sessionId: 'servo-1000',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex(makeServoProgram(1000)),
      circuitJson: servoCircuit,
    });
    const res1000 = engine1000.stepCycles(22_000);
    expect(res1000.peripherals['servo-1'].state.pulseWidthUs).toBeCloseTo(1000, 0);
    expect(res1000.peripherals['servo-1'].state.angleDeg).toBeCloseTo(0, 0);
    engine1000.dispose();

    // Unpowered servo (no VCC wire) reports powered: false and stays at initial angle
    const unpoweredCircuit = {
      ...servoCircuit,
      connections: servoCircuit.connections.filter((c) => c.connectionId !== 'w1'),
    };
    const engineUnpowered = new Avr8SimulationEngine({
      sessionId: 'servo-unpowered',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex(makeServoProgram(2000)),
      circuitJson: unpoweredCircuit,
    });
    const resUnpowered = engineUnpowered.stepCycles(40_000);
    expect(resUnpowered.peripherals['servo-1'].state.powered).toBe(false);
    expect(resUnpowered.peripherals['servo-1'].state.angleDeg).toBe(0);
    engineUnpowered.dispose();
  });

  it('Piezo Buzzer: computes real oscillation frequency from pin transitions over tick window', () => {
    // Firmware toggles D8 (PB0) every ~1000 us (16,000 cycles) -> 500 Hz square wave
    // Half-period loop: 3998 * 4 cycles ~= 15,992 + toggle overhead (~8 cycles) = 16,000 cycles
    const halfPeriodIter = 3998;
    const buzzerProgram = [
      avr.ldi(16, 0x01), // bit 0 mask (D8)
      avr.out(IO_DDRB, 16), // D8 = OUTPUT
      // loop (word 2):
      avr.in(17, IO_PORTB),
      avr.eor(17, 16),
      avr.out(IO_PORTB, 17),
      ...delayLoopWords(halfPeriodIter),
      avr.rjmp(-8), // back to word 2
    ];

    const buzzerCircuit = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        {
          instanceId: 'bz-1',
          componentId: 'actuator.buzzer.piezo',
          label: 'BZ1',
          properties: { frequencyHz: 0 },
        },
      ],
      connections: [
        { connectionId: 'w1', from: { instanceId: 'mcu-1', pinId: 'D8' }, to: { instanceId: 'bz-1', pinId: 'POS' } },
        { connectionId: 'w2', from: { instanceId: 'bz-1', pinId: 'NEG' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
      ],
    };

    const engine = new Avr8SimulationEngine({
      sessionId: 'buzzer-500hz',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex(buzzerProgram),
      circuitJson: buzzerCircuit,
    });

    // Step 16 ms (256,000 cycles) -> 16 transitions -> ~500 Hz
    const res = engine.stepCycles(256_000);
    expect(res.peripherals['bz-1'].state.active).toBe(true);
    expect(res.peripherals['bz-1'].state.frequencyHz).toBeGreaterThan(460);
    expect(res.peripherals['bz-1'].state.frequencyHz).toBeLessThan(540);
    engine.dispose();

    // Steady DC HIGH (not oscillating) must report active: false, frequencyHz: 0
    const dcEngine = new Avr8SimulationEngine({
      sessionId: 'buzzer-dc',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex([avr.sbi(IO_DDRB, 0), avr.sbi(IO_PORTB, 0), avr.rjmp(-1)]),
      circuitJson: buzzerCircuit,
    });
    const dcRes = dcEngine.stepCycles(256_000);
    expect(dcRes.peripherals['bz-1'].state.active).toBe(false);
    expect(dcRes.peripherals['bz-1'].state.frequencyHz).toBe(0);
    dcEngine.dispose();
  });

  it('RGB LED (Common Cathode): computes independent Ohm law currents on R/G/B and warns on missing series resistor', () => {
    // Drive D9 (PB1), D10 (PB2), D11 (PB3) HIGH
    const rgbProgram = [
      avr.ldi(16, 0x0e), // PB1 | PB2 | PB3
      avr.out(IO_DDRB, 16),
      avr.out(IO_PORTB, 16),
      avr.rjmp(-1),
    ];

    const rgbCircuit = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        { instanceId: 'rgb-1', componentId: 'actuator.rgb_led.common_cathode', label: 'D1', properties: { maxCurrentMa: 20 } },
        { instanceId: 'r-r', componentId: 'passive.resistor.through_hole', label: 'R1', properties: { resistanceOhms: 220 } },
        { instanceId: 'r-g', componentId: 'passive.resistor.through_hole', label: 'R2', properties: { resistanceOhms: 220 } },
        { instanceId: 'r-b', componentId: 'passive.resistor.through_hole', label: 'R3', properties: { resistanceOhms: 220 } },
      ],
      connections: [
        { connectionId: 'c1', from: { instanceId: 'mcu-1', pinId: 'D9' }, to: { instanceId: 'r-r', pinId: 'A' } },
        { connectionId: 'c2', from: { instanceId: 'r-r', pinId: 'B' }, to: { instanceId: 'rgb-1', pinId: 'R' } },
        { connectionId: 'c3', from: { instanceId: 'mcu-1', pinId: 'D10' }, to: { instanceId: 'r-g', pinId: 'A' } },
        { connectionId: 'c4', from: { instanceId: 'r-g', pinId: 'B' }, to: { instanceId: 'rgb-1', pinId: 'G' } },
        { connectionId: 'c5', from: { instanceId: 'mcu-1', pinId: 'D11' }, to: { instanceId: 'r-b', pinId: 'A' } },
        { connectionId: 'c6', from: { instanceId: 'r-b', pinId: 'B' }, to: { instanceId: 'rgb-1', pinId: 'B' } },
        { connectionId: 'c7', from: { instanceId: 'rgb-1', pinId: 'CATHODE' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
      ],
    };

    const engine = new Avr8SimulationEngine({
      sessionId: 'rgb-safe',
      firmwareHexText: wordsToIntelHex(rgbProgram),
      circuitJson: rgbCircuit,
    });

    const res = engine.stepCycles(20);
    const rgb = res.peripherals['rgb-1'];
    expect(rgb.state.lit).toBe(true);
    // R: (5 - 2.0) / 220 = 13.64 mA; G: (5 - 3.0) / 220 = 9.09 mA; B: (5 - 3.2) / 220 = 8.18 mA
    expect(rgb.state.currentMaR).toBeCloseTo(13.64, 1);
    expect(rgb.state.currentMaG).toBeCloseTo(9.09, 1);
    expect(rgb.state.currentMaB).toBeCloseTo(8.18, 1);
    expect(rgb.state.r).toBeGreaterThan(rgb.state.g);
    expect(rgb.state.g).toBeGreaterThan(rgb.state.b);
    expect(rgb.state.overCurrent).toBe(false);
    expect(rgb.warnings).toBeUndefined();
    engine.dispose();

    // Remove Blue channel series resistor -> must flag overCurrent & warning
    const unsafeCircuit = {
      ...rgbCircuit,
      components: rgbCircuit.components.filter((c) => c.instanceId !== 'r-b'),
      connections: [
        ...rgbCircuit.connections.filter((c) => c.connectionId !== 'c5' && c.connectionId !== 'c6'),
        { connectionId: 'c-direct-b', from: { instanceId: 'mcu-1', pinId: 'D11' }, to: { instanceId: 'rgb-1', pinId: 'B' } },
      ],
    };

    const unsafeEngine = new Avr8SimulationEngine({
      sessionId: 'rgb-overcurrent',
      firmwareHexText: wordsToIntelHex(rgbProgram),
      circuitJson: unsafeCircuit,
    });
    const unsafeRes = unsafeEngine.stepCycles(20);
    const unsafeRgb = unsafeRes.peripherals['rgb-1'];
    expect(unsafeRgb.state.overCurrent).toBe(true);
    expect(unsafeRgb.state.currentMaB).toBe(999);
    expect(unsafeRgb.warnings).toBeDefined();
    expect(unsafeRgb.warnings[0]).toMatch(/channel B over-current/i);
    unsafeEngine.dispose();
  });

  it('HC-SR04 Ultrasonic Sensor: responds to >=8 us TRIG with cycle-exact ECHO pulse (10 cm -> ~580 us)', () => {
    // Firmware:
    //   1. Set D2 (PD2 = TRIG) as OUTPUT, D3 (PD3 = ECHO) as INPUT
    //   2. Clear Timer1 (TCNT1 = 0)
    //   3. Drive D2 HIGH for ~10 us (40 * 4 = 160 cycles), then drive D2 LOW
    //   4. Wait for D3 (ECHO) HIGH
    //   5. Start Timer1 prescaler /1 (TCCR1B = 0x01)
    //   6. Wait while D3 (ECHO) stays HIGH
    //   7. Stop Timer1 (TCCR1B = 0x00) and halt
    const program = [
      avr.sbi(IO_DDRD, 2), // D2 = OUTPUT (TRIG)
      avr.cbi(IO_DDRD, 3), // D3 = INPUT (ECHO)
      avr.ldi(16, 0x00),
      ...avr.sts(MEM_TCNT1H, 16),
      ...avr.sts(MEM_TCNT1L, 16),
      avr.sbi(IO_PORTD, 2), // TRIG HIGH
      ...delayLoopWords(40), // ~10 us at 16 MHz
      avr.cbi(IO_PORTD, 2), // TRIG LOW -> triggers HC-SR04
      // waitRise:
      avr.sbis(IO_PIND, 3), // skip RJMP when ECHO == HIGH
      avr.rjmp(-2),
      avr.ldi(16, 0x01), // Timer1 CS10 = 1 (16 MHz clock)
      ...avr.sts(MEM_TCCR1B, 16),
      // waitFall:
      avr.sbic(IO_PIND, 3), // skip RJMP when ECHO == LOW
      avr.rjmp(-2),
      avr.ldi(16, 0x00), // Stop Timer1
      ...avr.sts(MEM_TCCR1B, 16),
      ...avr.lds(18, MEM_TCNT1L), // Latch & read 16-bit TCNT1 into r18:r19
      ...avr.lds(19, MEM_TCNT1H),
      avr.rjmp(-1), // Halt
    ];

    const ultrasonicCircuit = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        {
          instanceId: 'us-1',
          componentId: 'sensors.ultrasonic.hc_sr04',
          label: 'U2',
          properties: { distanceCm: 42 },
        },
      ],
      connections: [
        { connectionId: 'w1', from: { instanceId: 'mcu-1', pinId: '5V' }, to: { instanceId: 'us-1', pinId: 'VCC' } },
        { connectionId: 'w2', from: { instanceId: 'mcu-1', pinId: 'GND_1' }, to: { instanceId: 'us-1', pinId: 'GND' } },
        { connectionId: 'w3', from: { instanceId: 'mcu-1', pinId: 'D2' }, to: { instanceId: 'us-1', pinId: 'TRIG' } },
        { connectionId: 'w4', from: { instanceId: 'us-1', pinId: 'ECHO' }, to: { instanceId: 'mcu-1', pinId: 'D3' } },
      ],
    };

    const engine = new Avr8SimulationEngine({
      sessionId: 'hcsr04-10cm',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex(program),
      circuitJson: ultrasonicCircuit,
    });

    // Inject distance = 10 cm (expected ECHO duration = 10 * 58 = 580 us = 9,280 cycles)
    expect(engine.injectInput('us-1', 'sensor_value', 10)).toBe(true);

    // Mid-pulse check (~10 us TRIG + 10 us turnaround + ~100 us into ECHO = ~2000 cycles)
    const midPulse = engine.stepCycles(2_000);
    expect(midPulse.peripherals['us-1'].state.distanceCm).toBe(10);
    expect(midPulse.peripherals['us-1'].state.echoActive).toBe(true);
    expect(midPulse.gpio.D3.level).toBe(1);

    // Step past ECHO falling edge
    const postPulse = engine.stepCycles(12_000);
    expect(postPulse.peripherals['us-1'].state.echoActive).toBe(false);
    expect(postPulse.gpio.D3.level).toBe(0);

    // Read real hardware Timer1 captured cycles via AVR firmware r18:r19 AND cpu.readData
    const tcnt1FromRegs = engine.cpu.data[18] | (engine.cpu.data[19] << 8);
    const tcnt1FromHook =
      engine.cpu.readData(MEM_TCNT1L) | (engine.cpu.readData(MEM_TCNT1H) << 8);
    expect(tcnt1FromRegs).toBe(tcnt1FromHook);

    const measuredUs = tcnt1FromRegs / 16;
    expect(measuredUs).toBeGreaterThan(575);
    expect(measuredUs).toBeLessThan(585);

    engine.dispose();

    // Short glitch TRIG pulse (< 8 us, e.g. ~4 us) must NOT trigger ECHO
    const glitchProgram = [
      avr.sbi(IO_DDRD, 2),
      avr.cbi(IO_DDRD, 3),
      avr.sbi(IO_PORTD, 2),
      ...delayLoopWords(15), // ~3.75 us < 8 us threshold
      avr.cbi(IO_PORTD, 2),
      avr.rjmp(-1),
    ];
    const glitchEngine = new Avr8SimulationEngine({
      sessionId: 'hcsr04-glitch',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex(glitchProgram),
      circuitJson: ultrasonicCircuit,
    });
    const glitchRes = glitchEngine.stepCycles(2_000);
    expect(glitchRes.peripherals['us-1'].state.echoActive).toBe(false);
    expect(glitchRes.gpio.D3.level).toBe(0);
    glitchEngine.dispose();
  });
});

describe('Phase 6 Multi-Engine Adapter Architecture', () => {
  it('SimulationAdapterRegistry declares all 5 adapters honestly and selects optimal target engines', () => {
    const registry = new SimulationAdapterRegistry({
      renodeOptions: { searchPaths: [] },
      qemuOptions: { searchPaths: [] },
      ngspiceOptions: { searchPaths: [] },
    });

    const caps = registry.listCapabilities();
    expect(caps).toHaveLength(5);
    expect(caps.map((c) => c.engineId)).toEqual([
      'avr8js',
      'renode',
      'qemu-esp32',
      'ngspice',
      'visual-only',
    ]);

    // Verify key capability invariants
    expect(AVR8JS_CAPABILITIES.license).toBe('MIT');
    expect(AVR8JS_CAPABILITIES.requiresExternalBinary).toBe(false);
    expect(RENODE_CAPABILITIES.license).toBe('MIT');
    expect(RENODE_CAPABILITIES.supportedTargets).toEqual([
      'mcu.raspberrypi.pico',
      'mcu.stm32.nucleo_f4',
    ]);
    expect(QEMU_ESP32_CAPABILITIES.license).toMatch(/GPL-2\.0/i);
    expect(QEMU_ESP32_CAPABILITIES.requiresExternalBinary).toBe(true);
    expect(NGSPICE_CAPABILITIES.supportsAnalogSpice).toBe(true);
    expect(VISUAL_ONLY_CAPABILITIES.supportsFirmwareExecution).toBe(false);

    // Target selection
    expect(registry.selectAdapterForTarget('mcu.arduino.uno_r3').getCapabilities().engineId).toBe('avr8js');
    expect(registry.selectAdapterForTarget('mcu.arduino.nano').getCapabilities().engineId).toBe('avr8js');
    expect(registry.selectAdapterForTarget('mcu.raspberrypi.pico').getCapabilities().engineId).toBe('renode');
    expect(registry.selectAdapterForTarget('mcu.stm32.nucleo_f4').getCapabilities().engineId).toBe('renode');
    expect(registry.selectAdapterForTarget('mcu.espressif.esp32_devkit').getCapabilities().engineId).toBe('qemu-esp32');
    expect(registry.selectAdapterForTarget('analog.spice').getCapabilities().engineId).toBe('ngspice');
    expect(registry.selectAdapterForTarget('mcu.custom.unsupported').getCapabilities().engineId).toBe('visual-only');

    // Honest host availability report
    const availability = registry.checkHostAvailability();
    const byId = Object.fromEntries(availability.map((a) => [a.engineId, a]));
    expect(byId['avr8js'].available).toBe(true);
    expect(byId['visual-only'].available).toBe(true);
    expect(byId['renode'].available).toBe(false);
    expect(byId['qemu-esp32'].available).toBe(false);
    expect(byId['ngspice'].available).toBe(false);
  });

  it('NgspiceAdapter generates standard SPICE netlists and solves 5V -> 10k -> node -> 10k -> GND divider to 2.50V via MNA', () => {
    const dividerCircuit = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        {
          instanceId: 'r1',
          componentId: 'passive.resistor.through_hole',
          label: 'R1',
          properties: { resistanceOhms: 10000 },
        },
        {
          instanceId: 'r2',
          componentId: 'passive.resistor.through_hole',
          label: 'R2',
          properties: { resistanceOhms: 10000 },
        },
      ],
      connections: [
        { connectionId: 'w1', from: { instanceId: 'mcu-1', pinId: '5V' }, to: { instanceId: 'r1', pinId: 'A' } },
        { connectionId: 'w2', from: { instanceId: 'r1', pinId: 'B' }, to: { instanceId: 'r2', pinId: 'A' } },
        { connectionId: 'w3', from: { instanceId: 'r2', pinId: 'B' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
      ],
    };

    const netlist = NgspiceAdapter.generateSpiceNetlist(dividerCircuit, []);
    expect(netlist).toContain('R_R1');
    expect(netlist).toContain('R_R2');
    expect(netlist).toContain('10000');
    expect(netlist).toContain('DC 5');
    expect(netlist).toContain('.op');
    expect(netlist).toContain('.end');
    expect(generateSpiceNetlist(dividerCircuit)).toBe(netlist);

    const mna = solveDcResistiveNetwork(dividerCircuit, []);
    expect(mna.converged).toBe(true);
    expect(mna.pinVoltages['mcu-1::5V']).toBeCloseTo(5.0, 4);
    expect(mna.pinVoltages['r1::B']).toBeCloseTo(2.5, 4);
    expect(mna.pinVoltages['r2::A']).toBeCloseTo(2.5, 4);
    expect(mna.pinVoltages['mcu-1::GND_1']).toBeCloseTo(0.0, 4);
    expect(mna.branchCurrentsMa['r1']).toBeCloseTo(0.25, 4);
    expect(mna.branchCurrentsMa['r2']).toBeCloseTo(0.25, 4);

    // Multi-tap ladder check: 5V -> 1k -> N1 -> 2k -> N2 -> 2k -> GND => 4.00V & 2.00V
    const ladderCircuit = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        { instanceId: 'r1', componentId: 'passive.resistor.through_hole', label: 'R1', properties: { resistanceOhms: 1000 } },
        { instanceId: 'r2', componentId: 'passive.resistor.through_hole', label: 'R2', properties: { resistanceOhms: 2000 } },
        { instanceId: 'r3', componentId: 'passive.resistor.through_hole', label: 'R3', properties: { resistanceOhms: 2000 } },
      ],
      connections: [
        { connectionId: 'l1', from: { instanceId: 'mcu-1', pinId: '5V' }, to: { instanceId: 'r1', pinId: 'A' } },
        { connectionId: 'l2', from: { instanceId: 'r1', pinId: 'B' }, to: { instanceId: 'r2', pinId: 'A' } },
        { connectionId: 'l3', from: { instanceId: 'r2', pinId: 'B' }, to: { instanceId: 'r3', pinId: 'A' } },
        { connectionId: 'l4', from: { instanceId: 'r3', pinId: 'B' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
      ],
    };
    const ladderMna = NgspiceAdapter.solveDcResistiveNetwork(ladderCircuit, []);
    expect(ladderMna.converged).toBe(true);
    expect(ladderMna.pinVoltages['r1::B']).toBeCloseTo(4.0, 4);
    expect(ladderMna.pinVoltages['r2::B']).toBeCloseTo(2.0, 4);
    expect(ladderMna.branchCurrentsMa['r1']).toBeCloseTo(1.0, 4);
  });

  it('Renode, QEMU ESP32, and ngspice adapters throw honest EXTERNAL_BINARY_MISSING when external binaries are absent', () => {
    // 1. Renode
    const renode = new RenodeAdapter({ searchPaths: [] });
    expect(renode.detectBinary().available).toBe(false);

    const resc = generateRescScript({
      boardId: 'mcu.raspberrypi.pico',
      firmwarePath: 'C:\\firmware\\blink.elf',
      sessionId: 'pico-sim-1',
    });
    expect(resc).toContain('mach create "pico-sim-1"');
    expect(resc).toContain('platforms/cpus/rp2040.repl');
    expect(resc).toContain('sysbus LoadELF @C:/firmware/blink.elf');

    renode.initialize({
      boardId: 'mcu.stm32.nucleo_f4',
      firmwarePath: '/tmp/nucleo.elf',
    });
    expect(() => renode.start()).toThrow(/EXTERNAL_BINARY_MISSING/);
    try {
      renode.start();
    } catch (err) {
      expect(err.code).toBe('EXTERNAL_BINARY_MISSING');
    }

    // 2. QEMU ESP32
    const qemu = new QemuEsp32Adapter({ searchPaths: [] });
    expect(qemu.detectBinary().available).toBe(false);

    const argv = buildQemuEsp32Args({
      boardId: 'mcu.espressif.esp32_devkit',
      flashImagePath: '/tmp/esp32_flash.bin',
      disableWatchdog: true,
    });
    expect(argv).toEqual([
      '-nographic',
      '-machine',
      'esp32',
      '-drive',
      'file=/tmp/esp32_flash.bin,if=mtd,format=raw',
      '-serial',
      'stdio',
      '-monitor',
      'none',
      '-global',
      'driver=timer.esp32.timg,property=wdt_disable,value=true',
    ]);
    // Reject shell/option injection via commas or newlines
    expect(() =>
      buildQemuEsp32Args({ flashImagePath: '/tmp/bad,format=qcow2.bin' })
    ).toThrow(/Unsafe flashImagePath/i);

    qemu.initialize({
      boardId: 'mcu.espressif.esp32_devkit',
      flashImagePath: '/tmp/esp32_flash.bin',
    });
    try {
      qemu.start();
      expect.unreachable('Expected QemuEsp32Adapter.start() to throw EXTERNAL_BINARY_MISSING');
    } catch (err) {
      expect(err.code).toBe('EXTERNAL_BINARY_MISSING');
      expect(err.message).toMatch(/EXTERNAL_BINARY_MISSING/);
    }

    // 3. ngspice
    const ngspice = new NgspiceAdapter({ searchPaths: [] });
    expect(ngspice.detectBinary().available).toBe(false);
    ngspice.initialize({
      circuitJson: { components: [], connections: [] },
    });
    try {
      ngspice.start();
      expect.unreachable('Expected NgspiceAdapter.start() to throw EXTERNAL_BINARY_MISSING');
    } catch (err) {
      expect(err.code).toBe('EXTERNAL_BINARY_MISSING');
    }
  });

  it('Avr8jsAdapter wraps Avr8SimulationEngine cleanly for Arduino Uno & Nano and VisualOnlyAdapter stays honest', () => {
    const adapter = new Avr8jsAdapter();
    expect(adapter.detectBinary().available).toBe(true);

    const hex = wordsToIntelHex([avr.sbi(IO_DDRB, 5), avr.sbi(IO_PORTB, 5), avr.rjmp(-1)]);
    const init = adapter.initialize({
      sessionId: 'nano-sess',
      boardId: 'mcu.arduino.nano',
      firmwareHexText: hex,
      circuitJson: {
        components: [
          { instanceId: 'mcu-1', componentId: 'mcu.arduino.nano', label: 'U1', properties: {} },
        ],
        connections: [],
      },
    });
    expect(init.status.state).toBe('initialized');

    const step = adapter.stepCycles(20);
    expect(step.gpio.D13.direction).toBe('output');
    expect(step.gpio.D13.level).toBe(1);
    adapter.dispose();

    const visual = new VisualOnlyAdapter();
    const diagnostics = [];
    visual.initialize({
      sessionId: 'vis-1',
      boardId: 'mcu.custom.board',
      onDiagnostic: (d) => diagnostics.push(d),
    });
    expect(visual.getCapabilities().supportsFirmwareExecution).toBe(false);
    expect(diagnostics[0].code).toBe('VISUAL_ONLY_MODE');
    visual.dispose();
  });
});
