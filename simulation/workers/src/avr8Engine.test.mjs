import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ATMEGA328P_FLASH_WORDS, parseIntelHex } from './intelHex.mjs';
import { CircuitPeripheralEvaluator } from '../../models/peripherals.mjs';
import { Avr8SimulationEngine } from './avr8Engine.mjs';
import { createWorkerController } from './index.mjs';

/**
 * Helper to encode a valid Intel HEX record line with 8-bit two's complement checksum.
 */
function makeHexRecord(address, recordType, dataBytes) {
  const byteCount = dataBytes.length;
  const addrHi = (address >> 8) & 0xff;
  const addrLo = address & 0xff;
  const allBytes = [byteCount, addrHi, addrLo, recordType, ...dataBytes];
  const sum = allBytes.reduce((acc, b) => (acc + b) & 0xff, 0);
  const checksum = (0x100 - sum) & 0xff;
  return `:${[...allBytes, checksum].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('')}`;
}

/**
 * Encodes an array of 16-bit AVR instruction words into a valid little-endian Intel HEX file.
 */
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

// Minimal ATmega328P instruction encoders (exact AVR datasheet encodings)
const avr = {
  nop: () => 0x0000,
  ldi: (d, k) => 0xe000 | ((k & 0xf0) << 4) | (((d - 16) & 0x0f) << 4) | (k & 0x0f),
  out: (a, r) => 0xb800 | ((a & 0x30) << 5) | ((r & 0x1f) << 4) | (a & 0x0f),
  in: (d, a) => 0xb000 | ((a & 0x30) << 5) | ((d & 0x1f) << 4) | (a & 0x0f),
  eor: (d, r) => 0x2400 | ((r & 0x10) << 5) | ((d & 0x1f) << 4) | (r & 0x0f),
  sbi: (a, b) => 0x9a00 | ((a & 0x1f) << 3) | (b & 0x07),
  cbi: (a, b) => 0x9800 | ((a & 0x1f) << 3) | (b & 0x07),
  sbic: (a, b) => 0x9900 | ((a & 0x1f) << 3) | (b & 0x07),
  sbrs: (r, b) => 0xfe00 | ((r & 0x1f) << 4) | (b & 0x07),
  rjmp: (k) => 0xc000 | (k & 0x0fff),
  sts: (k16, r) => [0x9200 | ((r & 0x1f) << 4), k16 & 0xffff],
  lds: (d, k16) => [0x9000 | ((d & 0x1f) << 4), k16 & 0xffff],
};

// ATmega328P I/O register addresses (offset from 0x20)
const IO_DDRB = 0x04;
const IO_PORTB = 0x05;
const IO_PIND = 0x09;
const IO_DDRD = 0x0a;
const IO_PORTD = 0x0b;
const IO_TCCR0B = 0x25; // Data 0x45

// ATmega328P extended memory-mapped register addresses
const MEM_ADMUX = 0x007c;
const MEM_ADCSRA = 0x007a;
const MEM_UCSR0A = 0x00c0;
const MEM_UCSR0B = 0x00c1;
const MEM_UBRR0L = 0x00c4;
const MEM_UDR0 = 0x00c6;

function makeLedCircuit({ resistorOhms = 220, sourcePin = 'D13', includeResistor = true } = {}) {
  const components = [
    {
      instanceId: 'mcu-1',
      componentId: 'mcu.arduino.uno_r3',
      label: 'U1',
      properties: {},
    },
    {
      instanceId: 'led-1',
      componentId: 'actuator.led.5mm',
      label: 'D1',
      properties: { color: 'red', forwardVoltage: 2.0, maxCurrentMa: 20 },
    },
  ];
  const connections = [];

  if (includeResistor) {
    components.push({
      instanceId: 'res-1',
      componentId: 'passive.resistor.through_hole',
      label: 'R1',
      properties: { resistanceOhms: resistorOhms },
    });
    connections.push(
      {
        connectionId: 'w1',
        from: { instanceId: 'mcu-1', pinId: sourcePin },
        to: { instanceId: 'res-1', pinId: 'A' },
      },
      {
        connectionId: 'w2',
        from: { instanceId: 'res-1', pinId: 'B' },
        to: { instanceId: 'led-1', pinId: 'ANODE' },
      },
      {
        connectionId: 'w3',
        from: { instanceId: 'led-1', pinId: 'CATHODE' },
        to: { instanceId: 'mcu-1', pinId: 'GND_1' },
      }
    );
  } else {
    connections.push(
      {
        connectionId: 'w1',
        from: { instanceId: 'mcu-1', pinId: sourcePin },
        to: { instanceId: 'led-1', pinId: 'ANODE' },
      },
      {
        connectionId: 'w2',
        from: { instanceId: 'led-1', pinId: 'CATHODE' },
        to: { instanceId: 'mcu-1', pinId: 'GND_1' },
      }
    );
  }

  return {
    schemaVersion: '1.0.0',
    units: 'mm',
    components,
    connections,
  };
}

describe('parseIntelHex', () => {
  it('loads little-endian 16-bit AVR program words from data (00), segment (02), linear (04), and EOF (01) records', () => {
    const flash = new Uint16Array(ATMEGA328P_FLASH_WORDS);
    const hex = [
      // Data at 0x0000: word 0 = 0xE200 (00 E2), word 1 = 0xB904 (04 B9)
      makeHexRecord(0x0000, 0x00, [0x00, 0xe2, 0x04, 0xb9]),
      // Extended Segment Address 0x0010 -> base = 0x0100 (byte 256 -> word 128)
      makeHexRecord(0x0000, 0x02, [0x00, 0x10]),
      makeHexRecord(0x0004, 0x00, [0x34, 0x12]), // byte 0x0104 -> word 0x0082 = 0x1234
      // Extended Linear Address 0x0000 -> base = 0x0000
      makeHexRecord(0x0000, 0x04, [0x00, 0x00]),
      makeHexRecord(0x0020, 0x00, [0xef, 0xbe]), // byte 0x0020 -> word 0x0010 = 0xBEEF
      ':00000001FF',
    ].join('\n');

    const result = parseIntelHex(hex, flash);
    expect(result.eofReached).toBe(true);
    expect(result.bytesWritten).toBe(8);
    expect(flash[0]).toBe(0xe200);
    expect(flash[1]).toBe(0xb904);
    expect(flash[0x0082]).toBe(0x1234);
    expect(flash[0x0010]).toBe(0xbeef);
  });

  it('throws on checksum mismatch or out-of-range flash address', () => {
    const badChecksum = ':02000000123400\n:00000001FF';
    expect(() => parseIntelHex(badChecksum)).toThrow(/checksum mismatch/i);

    const outOfRange = [
      makeHexRecord(0x0000, 0x04, [0x00, 0x01]), // 0x10000 > 32KB ATmega328P flash
      makeHexRecord(0x0000, 0x00, [0xaa, 0xbb]),
      ':00000001FF',
    ].join('\n');
    expect(() => parseIntelHex(outOfRange)).toThrow(/exceeds target flash size/i);
  });
});

describe('CircuitPeripheralEvaluator', () => {
  it('computes exact Ohm law LED current (~13.64 mA for 5V -> 220 Ohm -> 2V Red LED -> GND)', () => {
    const circuit = makeLedCircuit({ resistorOhms: 220, sourcePin: '5V' });
    const evaluator = new CircuitPeripheralEvaluator(circuit);

    const peripherals = evaluator.evaluatePeripherals({});
    const led = peripherals['led-1'];

    expect(led.state.lit).toBe(true);
    expect(led.state.totalResistanceOhms).toBe(220);
    expect(led.state.sourceVoltage).toBe(5);
    expect(led.state.currentMa).toBeCloseTo(13.64, 1);
    expect(led.state.brightness).toBeCloseTo(13.636 / 15, 2);
    expect(led.state.overCurrent).toBe(false);
    expect(led.warnings).toBeUndefined();
  });

  it('detects overCurrent and emits a warning when LED has no series resistor', () => {
    const circuit = makeLedCircuit({ includeResistor: false, sourcePin: 'D13' });
    const evaluator = new CircuitPeripheralEvaluator(circuit);

    const peripherals = evaluator.evaluatePeripherals({
      D13: { direction: 'output', level: 1, voltage: 5.0 },
    });
    const led = peripherals['led-1'];

    expect(led.state.lit).toBe(true);
    expect(led.state.totalResistanceOhms).toBe(0);
    expect(led.state.currentMa).toBe(999);
    expect(led.state.brightness).toBe(1);
    expect(led.state.overCurrent).toBe(true);
    expect(led.warnings).toBeDefined();
    expect(led.warnings.length).toBeGreaterThan(0);
    expect(led.warnings[0]).toMatch(/over-current/i);
  });

  it('traces breadboard internal power rails and multiple series resistors accurately', () => {
    const circuit = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        { instanceId: 'bb-1', componentId: 'breadboard.full_830', label: 'BB1', properties: {} },
        {
          instanceId: 'r1',
          componentId: 'passive.resistor.through_hole',
          label: 'R1',
          properties: { resistanceOhms: 100 },
        },
        {
          instanceId: 'r2',
          componentId: 'passive.resistor.through_hole',
          label: 'R2',
          properties: { resistanceOhms: 120 },
        },
        {
          instanceId: 'led-1',
          componentId: 'actuator.led.5mm',
          label: 'D1',
          properties: { color: 'red', forwardVoltage: 2.0, maxCurrentMa: 20 },
        },
      ],
      connections: [
        // 5V -> Breadboard top+ rail tap 1; tap 3 -> R1 -> LED -> R2 -> Breadboard top- rail tap 2; tap 1 -> GND
        { connectionId: 'c1', from: { instanceId: 'mcu-1', pinId: '5V' }, to: { instanceId: 'bb-1', pinId: 'RAIL_TOP_POS_1' } },
        { connectionId: 'c2', from: { instanceId: 'bb-1', pinId: 'RAIL_TOP_POS_3' }, to: { instanceId: 'r1', pinId: 'A' } },
        { connectionId: 'c3', from: { instanceId: 'r1', pinId: 'B' }, to: { instanceId: 'led-1', pinId: 'ANODE' } },
        { connectionId: 'c4', from: { instanceId: 'led-1', pinId: 'CATHODE' }, to: { instanceId: 'r2', pinId: 'A' } },
        { connectionId: 'c5', from: { instanceId: 'r2', pinId: 'B' }, to: { instanceId: 'bb-1', pinId: 'RAIL_TOP_NEG_2' } },
        { connectionId: 'c6', from: { instanceId: 'bb-1', pinId: 'RAIL_TOP_NEG_1' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
      ],
    };

    const evaluator = new CircuitPeripheralEvaluator(circuit);
    const led = evaluator.evaluatePeripherals({})['led-1'];
    expect(led.state.totalResistanceOhms).toBe(220);
    expect(led.state.currentMa).toBeCloseTo(13.64, 1);
    expect(led.state.lit).toBe(true);
  });

  it('models push button press/release (INPUT_PULLUP to GND and pull-down to 5V) and potentiometer ADC voltage', () => {
    const circuit = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        { instanceId: 'btn-pullup', componentId: 'passive.pushbutton.tactile', label: 'SW1', properties: { pressed: false } },
        { instanceId: 'btn-pulldown', componentId: 'passive.pushbutton.tactile', label: 'SW2', properties: { pressed: false } },
        { instanceId: 'r-pd', componentId: 'passive.resistor.through_hole', label: 'R1', properties: { resistanceOhms: 10000 } },
        { instanceId: 'pot-1', componentId: 'passive.potentiometer.10k', label: 'RV1', properties: { position: 0.5 } },
      ],
      connections: [
        // SW1 between D2 and GND (for INPUT_PULLUP)
        { connectionId: 'c1', from: { instanceId: 'mcu-1', pinId: 'D2' }, to: { instanceId: 'btn-pullup', pinId: '1A' } },
        { connectionId: 'c2', from: { instanceId: 'btn-pullup', pinId: '2B' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
        // SW2 between 5V and D3 with 10k pull-down resistor to GND
        { connectionId: 'c3', from: { instanceId: 'mcu-1', pinId: '5V' }, to: { instanceId: 'btn-pulldown', pinId: '1A' } },
        { connectionId: 'c4', from: { instanceId: 'btn-pulldown', pinId: '2A' }, to: { instanceId: 'mcu-1', pinId: 'D3' } },
        { connectionId: 'c5', from: { instanceId: 'mcu-1', pinId: 'D3' }, to: { instanceId: 'r-pd', pinId: 'A' } },
        { connectionId: 'c6', from: { instanceId: 'r-pd', pinId: 'B' }, to: { instanceId: 'mcu-1', pinId: 'GND_2' } },
        // Potentiometer 5V / WIPER->A0 / GND
        { connectionId: 'c7', from: { instanceId: 'mcu-1', pinId: '5V' }, to: { instanceId: 'pot-1', pinId: 'VCC' } },
        { connectionId: 'c8', from: { instanceId: 'pot-1', pinId: 'WIPER' }, to: { instanceId: 'mcu-1', pinId: 'A0' } },
        { connectionId: 'c9', from: { instanceId: 'pot-1', pinId: 'GND' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
      ],
    };

    const evaluator = new CircuitPeripheralEvaluator(circuit);

    // Released states
    expect(evaluator.getForcedGpioLevel('D2')).toBeNull(); // floating -> respects INPUT_PULLUP
    expect(evaluator.getForcedGpioLevel('D3')).toBe(0); // 10k pull-down holds LOW
    expect(evaluator.getAdcVoltage(0)).toBeCloseTo(2.5, 3);

    // Press both buttons & turn potentiometer
    evaluator.injectInput('btn-pullup', 'button_press', true);
    evaluator.injectInput('btn-pulldown', 'button_press', true);
    evaluator.injectInput('pot-1', 'potentiometer_set', 0.8);

    expect(evaluator.getForcedGpioLevel('D2')).toBe(0); // shorted to GND
    expect(evaluator.getForcedGpioLevel('D3')).toBe(1); // shorted to 5V overrides 10k pull-down
    expect(evaluator.getAdcVoltage(0)).toBeCloseTo(4.0, 3);

    // Release buttons
    evaluator.injectInput('btn-pullup', 'button_release', false);
    evaluator.injectInput('btn-pulldown', 'button_release', false);
    expect(evaluator.getForcedGpioLevel('D2')).toBeNull();
    expect(evaluator.getForcedGpioLevel('D3')).toBe(0);
  });
});

describe('Avr8SimulationEngine', () => {
  it('executes genuine ATmega328P machine code toggling PORTB5 (D13) and drives connected LED lit/unlit', () => {
    // Hand-assembled ATmega328P firmware:
    //   0: LDI r16, 0x20         (bit 5 mask)
    //   1: OUT DDRB, r16         (DDRB |= (1<<5), D13 = OUTPUT)
    // loop (word 2):
    //   2: IN  r17, PORTB
    //   3: EOR r17, r16          (PORTB ^= (1<<5))
    //   4: OUT PORTB, r17
    //   5..14: 10x NOP           (hold state for 10 cycles)
    //  15: RJMP -14              (jump back to word 2)
    const program = [
      avr.ldi(16, 0x20),
      avr.out(IO_DDRB, 16),
      avr.in(17, IO_PORTB),
      avr.eor(17, 16),
      avr.out(IO_PORTB, 17),
      ...Array.from({ length: 10 }, () => avr.nop()),
      avr.rjmp(-14),
    ];

    const firmwareHexText = wordsToIntelHex(program);
    const circuitJson = makeLedCircuit({ resistorOhms: 220, sourcePin: 'D13' });

    const engine = new Avr8SimulationEngine({
      sessionId: 'test-blink',
      clockHz: 16_000_000,
      firmwareHexText,
      circuitJson,
    });

    // First toggle: D13 goes HIGH (5V), LED lights up at ~13.64 mA
    const stepHigh = engine.stepCycles(8);
    expect(stepHigh.gpio.D13.direction).toBe('output');
    expect(stepHigh.gpio.D13.level).toBe(1);
    expect(stepHigh.gpio.D13.voltage).toBe(5);
    expect(stepHigh.peripherals['led-1'].state.lit).toBe(true);
    expect(stepHigh.peripherals['led-1'].state.currentMa).toBeCloseTo(13.64, 1);

    // Next loop iteration: D13 toggles LOW (0V), LED turns off
    const stepLow = engine.stepCycles(15);
    expect(stepLow.gpio.D13.direction).toBe('output');
    expect(stepLow.gpio.D13.level).toBe(0);
    expect(stepLow.gpio.D13.voltage).toBe(0);
    expect(stepLow.peripherals['led-1'].state.lit).toBe(false);
    expect(stepLow.peripherals['led-1'].state.currentMa).toBe(0);

    // Third iteration: toggles HIGH again
    const stepHighAgain = engine.stepCycles(15);
    expect(stepHighAgain.gpio.D13.level).toBe(1);
    expect(stepHighAgain.peripherals['led-1'].state.lit).toBe(true);

    // Fast PWM-like multi-cycle window measures ~50% duty cycle and dimmed LED voltage
    const stepPwm = engine.stepCycles(1500);
    expect(stepPwm.gpio.D13.pwmDuty).toBeGreaterThan(0.45);
    expect(stepPwm.gpio.D13.pwmDuty).toBeLessThan(0.55);
    expect(stepPwm.peripherals['led-1'].state.sourceVoltage).toBeGreaterThan(2.2);
    expect(stepPwm.peripherals['led-1'].state.sourceVoltage).toBeLessThan(2.8);

    engine.dispose();
  });

  it('respects INPUT_PULLUP and updates digitalRead() when a connected push button is pressed', () => {
    // Firmware:
    //   0: SBI DDRB, 5           (D13 = OUTPUT)
    //   1: CBI DDRD, 2           (D2 = INPUT)
    //   2: SBI PORTD, 2          (D2 = INPUT_PULLUP)
    // loop (word 3):
    //   3: SBIC PIND, 2          (skip next if D2 == LOW)
    //   4: RJMP +2               (D2 == HIGH -> jump to word 7)
    //   5: CBI PORTB, 5          (D13 = LOW)
    //   6: RJMP -4               (jump back to word 3)
    //   7: SBI PORTB, 5          (D13 = HIGH)
    //   8: RJMP -6               (jump back to word 3)
    const program = [
      avr.sbi(IO_DDRB, 5),
      avr.cbi(IO_DDRD, 2),
      avr.sbi(IO_PORTD, 2),
      avr.sbic(IO_PIND, 2),
      avr.rjmp(2),
      avr.cbi(IO_PORTB, 5),
      avr.rjmp(-4),
      avr.sbi(IO_PORTB, 5),
      avr.rjmp(-6),
    ];

    const circuitJson = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        { instanceId: 'btn-1', componentId: 'passive.pushbutton.tactile', label: 'SW1', properties: { pressed: false } },
      ],
      connections: [
        { connectionId: 'w1', from: { instanceId: 'mcu-1', pinId: 'D2' }, to: { instanceId: 'btn-1', pinId: '1A' } },
        { connectionId: 'w2', from: { instanceId: 'btn-1', pinId: '2A' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
      ],
    };

    const engine = new Avr8SimulationEngine({
      sessionId: 'test-button',
      firmwareHexText: wordsToIntelHex(program),
      circuitJson,
    });

    // Released: INPUT_PULLUP holds D2 HIGH, so firmware sets D13 HIGH
    const released = engine.stepCycles(40);
    expect(released.gpio.D2.direction).toBe('input');
    expect(released.gpio.D2.level).toBe(1);
    expect(released.gpio.D13.level).toBe(1);

    // Pressed: SW1 pulls D2 to GND, firmware reads LOW and drives D13 LOW
    engine.injectInput('btn-1', 'button_press', true);
    const pressed = engine.stepCycles(40);
    expect(pressed.gpio.D2.level).toBe(0);
    expect(pressed.gpio.D13.level).toBe(0);

    // Released again: D2 returns HIGH via INPUT_PULLUP, firmware drives D13 HIGH
    engine.injectInput('btn-1', 'button_release', false);
    const releasedAgain = engine.stepCycles(40);
    expect(releasedAgain.gpio.D2.level).toBe(1);
    expect(releasedAgain.gpio.D13.level).toBe(1);

    engine.dispose();
  });

  it('captures real USART0 TX bytes, runs Timer0, and reads live potentiometer voltages via ADC', () => {
    // Firmware:
    //   Enable USART0 TX (UCSR0B = 0x08), transmit 'O' and 'K' via UDR0 (0xC6),
    //   Start Timer0 prescaler /1 (TCCR0B = 0x01),
    //   Configure ADC0 with AVCC reference (ADMUX = 0x40), start conversion (ADCSRA = 0xC7),
    //   Spin forever.
    const program = [
      avr.ldi(16, 0x08),
      ...avr.sts(MEM_UCSR0B, 16),
      avr.ldi(16, 'O'.charCodeAt(0)),
      ...avr.sts(MEM_UDR0, 16),
      avr.ldi(16, 'K'.charCodeAt(0)),
      ...avr.sts(MEM_UDR0, 16),
      avr.ldi(16, 0x01),
      avr.out(IO_TCCR0B, 16),
      avr.ldi(16, 0x40),
      ...avr.sts(MEM_ADMUX, 16),
      avr.ldi(16, 0xc7),
      ...avr.sts(MEM_ADCSRA, 16),
      avr.rjmp(-1),
    ];

    const circuitJson = {
      schemaVersion: '1.0.0',
      units: 'mm',
      components: [
        { instanceId: 'mcu-1', componentId: 'mcu.arduino.uno_r3', label: 'U1', properties: {} },
        { instanceId: 'pot-1', componentId: 'passive.potentiometer.10k', label: 'RV1', properties: { position: 0.75 } },
      ],
      connections: [
        { connectionId: 'c1', from: { instanceId: 'mcu-1', pinId: '5V' }, to: { instanceId: 'pot-1', pinId: 'VCC' } },
        { connectionId: 'c2', from: { instanceId: 'pot-1', pinId: 'WIPER' }, to: { instanceId: 'mcu-1', pinId: 'A0' } },
        { connectionId: 'c3', from: { instanceId: 'pot-1', pinId: 'GND' }, to: { instanceId: 'mcu-1', pinId: 'GND_1' } },
      ],
    };

    const engine = new Avr8SimulationEngine({
      sessionId: 'test-usart-adc-timer',
      firmwareHexText: wordsToIntelHex(program),
      circuitJson,
    });

    // Step enough cycles for first ADC conversion (25 * 128 = 3200 cycles) and Timer0 overflow (256 cycles)
    const res = engine.stepCycles(4000);

    // USART0 TX captured exact bytes
    expect(res.serialTx).toBe('OK');

    // Timer0 overflow flag TOV0 (TIFR0 @ 0x35 bit 0) set by real AVRTimer
    expect(engine.cpu.data[0x35] & 0x01).toBe(1);

    // 10-bit ADC result at 0.75 * 5V = 3.75V -> floor(0.75 * 1024) = 768
    const adcLow = engine.cpu.data[0x78];
    const adcHigh = engine.cpu.data[0x79];
    const adcValue = adcLow | (adcHigh << 8);
    expect(adcValue).toBe(768);

    engine.dispose();
  });

  it('dispatches NDJSON WorkerCommand protocol cleanly via createWorkerController', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nextgen-avr8-'));
    const hexPath = path.join(tmpDir, 'blink.hex');
    fs.writeFileSync(
      hexPath,
      wordsToIntelHex([avr.sbi(IO_DDRB, 5), avr.sbi(IO_PORTB, 5), avr.rjmp(-1)]),
      'utf8'
    );

    const events = [];
    let disposedFlag = false;
    const controller = createWorkerController({
      emit: (evt) => events.push(evt),
      onDispose: () => {
        disposedFlag = true;
      },
    });

    try {
      controller.handleLine(JSON.stringify({ id: 'cmd-1', type: 'ping', timestampMs: 12345 }));
      expect(events[0]).toEqual({ type: 'pong', timestampMs: 12345 });

      controller.handleLine(
        JSON.stringify({
          id: 'cmd-2',
          type: 'initialize',
          payload: {
            sessionId: 'sess-1',
            boardId: 'mcu.arduino.uno_r3',
            mcu: 'atmega328p',
            clockHz: 16_000_000,
            firmwareHexPath: hexPath,
            circuitJson: makeLedCircuit({ resistorOhms: 220, sourcePin: 'D13' }),
            componentDefsJson: [],
            serialBaudRate: 9600,
          },
        })
      );

      expect(events.some((e) => e.type === 'ack' && e.commandId === 'cmd-2' && e.ok === true)).toBe(true);
      expect(events.some((e) => e.type === 'status' && e.state === 'initialized')).toBe(true);
      expect(events.some((e) => e.type === 'state_frame' && e.sessionId === 'sess-1')).toBe(true);

      controller.handleLine(JSON.stringify({ id: 'cmd-3', type: 'reset' }));
      expect(events.some((e) => e.type === 'ack' && e.commandId === 'cmd-3' && e.ok === true)).toBe(true);

      controller.handleLine(JSON.stringify({ id: 'cmd-4', type: 'dispose' }));
      expect(events.some((e) => e.type === 'ack' && e.commandId === 'cmd-4' && e.ok === true)).toBe(true);
      expect(disposedFlag).toBe(true);
    } finally {
      controller.cleanup();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('delivers multi-byte USART0 RX strings to firmware and echoes them back via USART0 TX', () => {
    // Firmware:
    //   0: LDI r16, 103           (UBRR0L = 103 -> 9600 baud @ 16 MHz)
    //   1-2: STS UBRR0L, r16
    //   3: LDI r16, 0x18          (RXEN0 | TXEN0)
    //   4-5: STS UCSR0B, r16
    // waitRx (word 6):
    //   6-7: LDS r17, UCSR0A
    //   8: SBRS r17, 7            (skip RJMP if RXC0 bit 7 is set)
    //   9: RJMP -4                (back to word 6)
    //  10-11: LDS r18, UDR0       (read received byte)
    //  12-13: STS UDR0, r18       (echo byte back to TX)
    //  14: RJMP -9                (back to word 6)
    const program = [
      avr.ldi(16, 103),
      ...avr.sts(MEM_UBRR0L, 16),
      avr.ldi(16, 0x18),
      ...avr.sts(MEM_UCSR0B, 16),
      ...avr.lds(17, MEM_UCSR0A),
      avr.sbrs(17, 7),
      avr.rjmp(-4),
      ...avr.lds(18, MEM_UDR0),
      ...avr.sts(MEM_UDR0, 18),
      avr.rjmp(-9),
    ];

    const engine = new Avr8SimulationEngine({
      sessionId: 'test-usart-rx',
      clockHz: 16_000_000,
      firmwareHexText: wordsToIntelHex(program),
      circuitJson: { components: [], connections: [] },
    });

    // Enable UART first, then feed multi-byte RX string
    engine.stepCycles(50);
    engine.writeSerialRx('Hi!');

    // At 9600 baud (~16,667 cycles/char), 3 chars take ~50,000 cycles
    const res = engine.stepCycles(80_000);
    expect(res.serialTx).toBe('Hi!');
    engine.dispose();
  });

  it('runs as an isolated Node.js child process over NDJSON stdio without stray stdout noise', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nextgen-avr8-stdio-'));
    const hexPath = path.join(tmpDir, 'blink.hex');
    fs.writeFileSync(
      hexPath,
      wordsToIntelHex([avr.sbi(IO_DDRB, 5), avr.sbi(IO_PORTB, 5), avr.rjmp(-1)]),
      'utf8'
    );

    const workerScript = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'index.mjs');
    const child = spawn(process.execPath, [workerScript], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const receivedEvents = [];
    let stdoutBuf = '';
    let stderrBuf = '';

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim().length > 0) {
          receivedEvents.push(JSON.parse(line));
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
    });

    const sendCmd = (cmd) => {
      child.stdin.write(`${JSON.stringify(cmd)}\n`);
    };

    const waitFor = (predicate, timeoutMs = 4000) =>
      new Promise((resolve, reject) => {
        const start = Date.now();
        const timer = setInterval(() => {
          const found = receivedEvents.find(predicate);
          if (found) {
            clearInterval(timer);
            resolve(found);
          } else if (Date.now() - start > timeoutMs) {
            clearInterval(timer);
            reject(new Error(`Timed out waiting for worker event. Received: ${JSON.stringify(receivedEvents)}`));
          }
        }, 15);
      });

    try {
      sendCmd({ id: 'p1', type: 'ping', timestampMs: 999 });
      const pong = await waitFor((e) => e.type === 'pong');
      expect(pong.timestampMs).toBe(999);

      sendCmd({
        id: 'i1',
        type: 'initialize',
        payload: {
          sessionId: 'stdio-sess',
          boardId: 'mcu.arduino.uno_r3',
          mcu: 'atmega328p',
          clockHz: 16_000_000,
          firmwareHexPath: hexPath,
          circuitJson: makeLedCircuit({ resistorOhms: 220, sourcePin: 'D13' }),
          componentDefsJson: [],
          serialBaudRate: 9600,
        },
      });
      await waitFor((e) => e.type === 'ack' && e.commandId === 'i1' && e.ok === true);

      sendCmd({ id: 's1', type: 'start' });
      const litFrame = await waitFor(
        (e) => e.type === 'state_frame' && e.gpio?.D13?.level === 1 && e.peripherals?.['led-1']?.state?.lit === true
      );
      expect(litFrame.peripherals['led-1'].state.currentMa).toBeCloseTo(13.64, 1);

      sendCmd({ id: 'd1', type: 'dispose' });
      const exitCode = await new Promise((resolve) => child.once('exit', resolve));
      expect(exitCode).toBe(0);
      expect(stderrBuf).toBe('');
    } finally {
      if (!child.killed) {
        child.kill();
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
