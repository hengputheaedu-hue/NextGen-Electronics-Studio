/**
 * Genuine compiled ATmega328P firmware execution engine backed by avr8js (MIT).
 *
 * Instantiates real AVR CPU, GPIO Ports B/C/D, Timers 0/1/2 (required for Arduino
 * delay()/millis()/micros()/PWM), USART0 (TX/RX), and 10-bit ADC, coupled to
 * canonical electrical peripheral models.
 */

import {
  ADCMuxInputType,
  AVRADC,
  AVRIOPort,
  AVRTimer,
  AVRUSART,
  CPU,
  PinState,
  adcConfig,
  avrInstruction,
  portBConfig,
  portCConfig,
  portDConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
} from 'avr8js';
import { ATMEGA328P_FLASH_WORDS, parseIntelHex } from './intelHex.mjs';
import { ARDUINO_UNO_PIN_MAP, CircuitPeripheralEvaluator } from '../../models/peripherals.mjs';

const ATMEGA328P_SRAM_BYTES = 0x800; // 2,048 bytes (RAMEND = 0x08FF)
const DEFAULT_CLOCK_HZ = 16_000_000;
const DEFAULT_TICK_INTERVAL_MS = 16; // ~60 Hz state_frame cadence

const PINS_BY_PORT = {
  B: [],
  C: [],
  D: [],
};
for (const [pinId, cfg] of Object.entries(ARDUINO_UNO_PIN_MAP)) {
  PINS_BY_PORT[cfg.port].push({ pinId, ...cfg });
}

function roundTo(value, decimals = 4) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export class Avr8SimulationEngine {
  /**
   * @param {{
   *   sessionId: string,
   *   clockHz?: number,
   *   firmwareHexText: string,
   *   circuitJson?: any,
   *   componentDefsJson?: any[],
   *   serialBaudRate?: number,
   *   tickIntervalMs?: number,
   *   cyclesPerTick?: number,
   *   onStateFrame?: (event: any) => void,
   *   onSerialTx?: (event: any) => void,
   *   onStatus?: (event: any) => void,
   *   onDiagnostic?: (event: any) => void,
   * }} options
   */
  constructor(options) {
    if (!options || typeof options.firmwareHexText !== 'string') {
      throw new Error('Avr8SimulationEngine requires firmwareHexText.');
    }

    this.sessionId = options.sessionId ?? 'sim-session';
    this.clockHz = Number(options.clockHz) > 0 ? Math.floor(options.clockHz) : DEFAULT_CLOCK_HZ;
    this.serialBaudRate = Number(options.serialBaudRate) > 0 ? Math.floor(options.serialBaudRate) : 9600;
    this.tickIntervalMs =
      Number(options.tickIntervalMs) >= 1 ? Math.floor(options.tickIntervalMs) : DEFAULT_TICK_INTERVAL_MS;
    this.cyclesPerTick =
      Number(options.cyclesPerTick) > 0
        ? Math.floor(options.cyclesPerTick)
        : Math.max(1, Math.round((this.clockHz * this.tickIntervalMs) / 1000));

    this.onStateFrame = typeof options.onStateFrame === 'function' ? options.onStateFrame : null;
    this.onSerialTx = typeof options.onSerialTx === 'function' ? options.onSerialTx : null;
    this.onStatus = typeof options.onStatus === 'function' ? options.onStatus : null;
    this.onDiagnostic = typeof options.onDiagnostic === 'function' ? options.onDiagnostic : null;

    // Parse Intel HEX once into immutable master flash image
    this.masterFlash = new Uint16Array(ATMEGA328P_FLASH_WORDS);
    this.hexStats = parseIntelHex(options.firmwareHexText, this.masterFlash);

    this.evaluator = new CircuitPeripheralEvaluator(
      options.circuitJson ?? { components: [], connections: [] },
      options.componentDefsJson ?? []
    );

    this.state = 'initialized';
    this.intervalHandle = null;
    this.tickInFlight = false;
    this.disposed = false;
    this.lastGpio = {};
    this.lastPeripherals = {};
    this.lastTimingContext = null;

    this.initHardware();
  }

  /**
   * Builds a clean ATmega328P CPU + peripherals instance from `this.masterFlash`.
   */
  initHardware() {
    this.evaluator.resetDynamicState();
    this.ultrasonicEchoGen = new Map();
    this.progMem = new Uint16Array(this.masterFlash);
    this.cpu = new CPU(this.progMem, ATMEGA328P_SRAM_BYTES);

    // GPIO Ports B (D8-D13), C (A0-A5), D (D0-D7)
    this.portB = new AVRIOPort(this.cpu, portBConfig);
    this.portC = new AVRIOPort(this.cpu, portCConfig);
    this.portD = new AVRIOPort(this.cpu, portDConfig);
    this.portsByName = {
      B: this.portB,
      C: this.portC,
      D: this.portD,
    };

    // Hardware Timers 0, 1, 2 (Arduino delay(), millis(), micros(), analogWrite PWM)
    this.timer0 = new AVRTimer(this.cpu, timer0Config);
    this.timer1 = new AVRTimer(this.cpu, timer1Config);
    this.timer2 = new AVRTimer(this.cpu, timer2Config);

    // USART0 Serial TX/RX
    this.usart = new AVRUSART(this.cpu, usart0Config, this.clockHz);
    this.serialTxBuffer = [];
    this.serialRxQueue = [];

    this.usart.onByteTransmit = (byte) => {
      this.serialTxBuffer.push(byte & 0xff);
    };
    this.usart.onRxComplete = () => {
      this.drainSerialRxQueue();
    };
    this.usart.onConfigurationChange = () => {
      this.drainSerialRxQueue();
    };

    // 10-bit ADC coupled directly to live potentiometer / analog peripheral voltages
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.adc.avcc = 5.0;
    this.adc.aref = 5.0;
    this.adc.onADCRead = (input) => {
      let voltage = 0;
      switch (input.type) {
        case ADCMuxInputType.SingleEnded: {
          voltage = this.evaluator.getAdcVoltage(input.channel, this.lastGpio);
          this.adc.channelValues[input.channel] = voltage;
          break;
        }
        case ADCMuxInputType.Constant: {
          voltage = input.voltage;
          break;
        }
        case ADCMuxInputType.Differential: {
          const vPos = this.evaluator.getAdcVoltage(input.positiveChannel, this.lastGpio);
          const vNeg = this.evaluator.getAdcVoltage(input.negativeChannel, this.lastGpio);
          voltage = input.gain * (vPos - vNeg);
          break;
        }
        case ADCMuxInputType.Temperature: {
          voltage = 0.378125; // ~25C internal sensor
          break;
        }
        default:
          voltage = 0;
          break;
      }

      const refV = this.adc.referenceVoltage > 0 ? this.adc.referenceVoltage : 5.0;
      const rawValue = (voltage / refV) * 1024;
      const result = Math.min(Math.max(Math.floor(rawValue), 0), 1023);
      this.cpu.addClockEvent(() => this.adc.completeADCRead(result), this.adc.sampleCycles);
    };

    // Per-pin cycle-accurate PWM, pulse-width & transition trackers
    this.pinTrackers = new Map();
    for (const [pinId, cfg] of Object.entries(ARDUINO_UNO_PIN_MAP)) {
      const port = this.portsByName[cfg.port];
      const isHigh = port.pinState(cfg.bit) === PinState.High;
      this.pinTrackers.set(pinId, {
        pinId,
        portName: cfg.port,
        bit: cfg.bit,
        adcChannel: cfg.adcChannel,
        lastCycle: 0,
        highCycles: 0,
        isHigh,
        transitions: 0,
        risingCycle: isHigh ? 0 : null,
        lastPulseCycles: 0,
        lastPulseEndCycle: 0,
      });
    }

    // Hook GPIO listeners for cycle-exact PWM duty, servo pulse width, ultrasonic TRIG & INPUT_PULLUP sync
    for (const portName of ['B', 'C', 'D']) {
      const port = this.portsByName[portName];
      const portPins = PINS_BY_PORT[portName];
      port.addListener(() => {
        const now = this.cpu.cycles;
        for (const pinCfg of portPins) {
          const tracker = this.pinTrackers.get(pinCfg.pinId);
          const delta = now - tracker.lastCycle;
          if (tracker.isHigh && delta > 0) {
            tracker.highCycles += delta;
          }
          tracker.lastCycle = now;

          const pinState = port.pinState(pinCfg.bit);
          const newIsHigh = pinState === PinState.High;
          if (newIsHigh !== tracker.isHigh) {
            tracker.transitions++;
            tracker.isHigh = newIsHigh;
            if (newIsHigh) {
              tracker.risingCycle = now;
            } else {
              if (tracker.risingCycle !== null && now >= tracker.risingCycle) {
                const pulseCycles = now - tracker.risingCycle;
                tracker.lastPulseCycles = pulseCycles;
                tracker.lastPulseEndCycle = now;
                this.handlePinFallingEdge(pinCfg.pinId, pulseCycles);
              }
              tracker.risingCycle = null;
            }
          }
        }
        this.syncPortExternalInputs(portName);
      });
    }

    this.syncExternalInputs();
    this.lastGpio = this.captureGpioSnapshot(0, 0);
    this.lastPeripherals = this.evaluator.evaluatePeripherals(this.lastGpio, this.lastTimingContext);
  }

  /**
   * Handles cycle-accurate falling-edge peripheral events (such as HC-SR04 TRIG >= 8 us pulse).
   *
   * @param {string} pinId
   * @param {number} pulseCycles
   */
  handlePinFallingEdge(pinId, pulseCycles) {
    const pulseUs = (pulseCycles / this.clockHz) * 1_000_000;
    if (pulseUs < 8) {
      return;
    }

    const sensors = this.evaluator.getUltrasonicSensorsForTrigPin(pinId, this.lastGpio);
    if (sensors.length === 0) {
      return;
    }

    // Short 10 us acoustic burst turnaround before ECHO goes HIGH so firmware can enter pulseIn()
    const turnaroundCycles = Math.max(1, Math.round((10 * this.clockHz) / 1_000_000));

    for (const sensor of sensors) {
      if (!sensor.powered) continue;

      const distanceCm = this.evaluator.getUltrasonicDistanceCm(sensor.instanceId);
      const echoDurationUs = Math.round(distanceCm * 58);
      const echoCycles = Math.max(1, Math.round((echoDurationUs * this.clockHz) / 1_000_000));
      const gen = (this.ultrasonicEchoGen.get(sensor.instanceId) ?? 0) + 1;
      this.ultrasonicEchoGen.set(sensor.instanceId, gen);

      const syncEchoPins = () => {
        for (const echoPinId of sensor.echoPinIds) {
          const cfg = ARDUINO_UNO_PIN_MAP[echoPinId];
          if (cfg) {
            this.syncPortExternalInputs(cfg.port);
          }
        }
      };

      this.cpu.addClockEvent(() => {
        if (this.ultrasonicEchoGen.get(sensor.instanceId) !== gen) return;
        this.evaluator.setUltrasonicEchoActive(sensor.instanceId, true);
        syncEchoPins();

        this.cpu.addClockEvent(() => {
          if (this.ultrasonicEchoGen.get(sensor.instanceId) !== gen) return;
          this.evaluator.setUltrasonicEchoActive(sensor.instanceId, false);
          syncEchoPins();
        }, echoCycles);
      }, turnaroundCycles);
    }
  }

  /**
   * Synchronizes external input levels (buttons, pull-ups/downs, AVR INPUT_PULLUP)
   * onto a single AVR port's PIN register.
   *
   * @param {'B' | 'C' | 'D'} portName
   */
  syncPortExternalInputs(portName) {
    const port = this.portsByName[portName];
    const portPins = PINS_BY_PORT[portName];
    if (!port || !portPins) return;

    for (const pinCfg of portPins) {
      const pinState = port.pinState(pinCfg.bit);
      if (pinState === PinState.Input || pinState === PinState.InputPullUp) {
        const forced = this.evaluator.getForcedGpioLevel(pinCfg.pinId, this.lastGpio);
        if (forced !== null) {
          port.setPin(pinCfg.bit, forced === 1);
        } else {
          // Respect ATmega328P internal pull-up resistor when pin is externally floating
          port.setPin(pinCfg.bit, pinState === PinState.InputPullUp);
        }
      }
    }
  }

  /**
   * Synchronizes external inputs across Ports B, C, and D and refreshes ADC channel values.
   */
  syncExternalInputs() {
    this.syncPortExternalInputs('B');
    this.syncPortExternalInputs('C');
    this.syncPortExternalInputs('D');

    for (let ch = 0; ch <= 5; ch++) {
      this.adc.channelValues[ch] = this.evaluator.getAdcVoltage(ch, this.lastGpio);
    }
  }

  /**
   * Queues UTF-8 serial RX data for delivery to ATmega328P USART0 at baud rate.
   *
   * @param {string} data
   */
  writeSerialRx(data) {
    if (typeof data !== 'string' || data.length === 0) return;
    const bytes = Buffer.from(data, 'utf8');
    for (let i = 0; i < bytes.length; i++) {
      this.serialRxQueue.push(bytes[i]);
    }
    this.drainSerialRxQueue();
  }

  /**
   * Feeds the next queued RX byte into AVRUSART when receiver is enabled and idle.
   */
  drainSerialRxQueue() {
    if (!this.usart) return;
    while (this.serialRxQueue.length > 0 && !this.usart.rxBusy && this.usart.rxEnable) {
      const nextByte = this.serialRxQueue.shift();
      this.usart.writeByte(nextByte);
    }
  }

  /**
   * Flushes any bytes transmitted by firmware via USART0 UDR0.
   *
   * @returns {string}
   */
  flushSerialTx() {
    if (this.serialTxBuffer.length === 0) {
      return '';
    }
    const text = Buffer.from(this.serialTxBuffer).toString('utf8');
    this.serialTxBuffer.length = 0;
    return text;
  }

  /**
   * Injects an external peripheral input (button press/release, potentiometer position, etc.)
   * and immediately updates AVR PIN registers and ADC voltages.
   *
   * @param {string} instanceId
   * @param {'button_press' | 'button_release' | 'potentiometer_set' | 'sensor_value'} inputType
   * @param {number | boolean} value
   * @returns {boolean}
   */
  injectInput(instanceId, inputType, value) {
    const applied = this.evaluator.injectInput(instanceId, inputType, value);
    if (applied) {
      this.syncExternalInputs();
      this.lastPeripherals = this.evaluator.evaluatePeripherals(
        this.lastGpio,
        this.lastTimingContext
      );
    }
    return applied;
  }

  /**
   * Computes current simulated time in microseconds.
   *
   * @returns {number}
   */
  getSimTimeUs() {
    return Math.floor((this.cpu.cycles / this.clockHz) * 1_000_000);
  }

  /**
   * Captures the GPIO snapshot for the completed stepping window and resets
   * per-window PWM accumulators.
   *
   * @param {number} windowStartCycle
   * @param {number} windowEndCycle
   */
  captureGpioSnapshot(windowStartCycle, windowEndCycle) {
    const windowCycles = Math.max(0, windowEndCycle - windowStartCycle);
    const gpio = {};
    const timingPins = {};

    for (const tracker of this.pinTrackers.values()) {
      const port = this.portsByName[tracker.portName];
      const delta = windowEndCycle - tracker.lastCycle;
      if (tracker.isHigh && delta > 0) {
        tracker.highCycles += delta;
      }
      tracker.lastCycle = windowEndCycle;

      const pinState = port.pinState(tracker.bit);
      const isOutput = pinState === PinState.Low || pinState === PinState.High;

      if (isOutput) {
        // Active PWM has >= 2 output level transitions in the window (full pulse cycle).
        // Steady digital outputs or single transitions report their exact instantaneous level.
        const isPwmOscillating = windowCycles > 0 && tracker.transitions >= 2;
        if (isPwmOscillating) {
          const duty = Math.max(0, Math.min(1, tracker.highCycles / windowCycles));
          gpio[tracker.pinId] = {
            direction: 'output',
            level: duty >= 0.5 ? 1 : 0,
            pwmDuty: roundTo(duty, 4),
            voltage: roundTo(5.0 * duty, 4),
          };
        } else {
          const level = pinState === PinState.High ? 1 : 0;
          gpio[tracker.pinId] = {
            direction: 'output',
            level,
            voltage: level === 1 ? 5.0 : 0.0,
          };
        }
      } else {
        const pinReg = this.cpu.data[port.portConfig.PIN];
        const level = (pinReg & (1 << tracker.bit)) !== 0 ? 1 : 0;
        let voltage = level === 1 ? 5.0 : 0.0;

        if (typeof tracker.adcChannel === 'number') {
          const analogV = this.evaluator.getAdcVoltage(tracker.adcChannel, null);
          if (analogV > 0 || pinState === PinState.Input) {
            voltage = roundTo(analogV, 4);
          }
        }

        gpio[tracker.pinId] = {
          direction: 'input',
          level,
          voltage,
        };
      }

      timingPins[tracker.pinId] = {
        transitions: tracker.transitions,
        lastPulseCycles: tracker.lastPulseCycles,
        lastPulseWidthUs:
          tracker.lastPulseCycles > 0
            ? roundTo((tracker.lastPulseCycles / this.clockHz) * 1_000_000, 3)
            : 0,
        frequencyHz:
          windowCycles > 0 && tracker.transitions >= 2
            ? roundTo(((tracker.transitions / 2) * this.clockHz) / windowCycles, 2)
            : 0,
      };

      // Reset per-window accumulators for next tick window (preserve lastPulseCycles across ticks)
      tracker.highCycles = 0;
      tracker.transitions = 0;
      tracker.isHigh = pinState === PinState.High;
    }

    this.lastTimingContext = {
      clockHz: this.clockHz,
      windowCycles,
      pins: timingPins,
    };

    return gpio;
  }

  /**
   * Deterministically executes at least `cycleCount` AVR CPU clock cycles,
   * advancing timers, interrupts, USART, ADC, GPIO PWM tracking, and peripheral models.
   *
   * @param {number} cycleCount
   * @returns {{
   *   simTimeUs: number,
   *   cycles: number,
   *   gpio: Record<string, any>,
   *   peripherals: Record<string, any>,
   *   serialTx: string
   * }}
   */
  stepCycles(cycleCount) {
    const count = Math.max(1, Math.floor(Number(cycleCount) || 1));

    this.syncExternalInputs();
    this.drainSerialRxQueue();

    const startCycle = this.cpu.cycles;
    const targetCycle = startCycle + count;

    while (this.cpu.cycles < targetCycle) {
      avrInstruction(this.cpu);
      this.cpu.tick();
    }

    const endCycle = this.cpu.cycles;
    const gpio = this.captureGpioSnapshot(startCycle, endCycle);
    const peripherals = this.evaluator.evaluatePeripherals(gpio, this.lastTimingContext);
    const serialTx = this.flushSerialTx();
    const simTimeUs = this.getSimTimeUs();

    this.lastGpio = gpio;
    this.lastPeripherals = peripherals;

    return {
      simTimeUs,
      cycles: endCycle,
      gpio,
      peripherals,
      serialTx,
    };
  }

  /**
   * Returns a coalesced `state_frame` WorkerEvent payload for the current state.
   */
  buildStateFrameEvent() {
    return {
      type: 'state_frame',
      sessionId: this.sessionId,
      simTimeUs: this.getSimTimeUs(),
      gpio: this.lastGpio,
      peripherals: this.lastPeripherals,
    };
  }

  /**
   * Returns a `status` WorkerEvent payload for the current engine state.
   */
  buildStatusEvent() {
    return {
      type: 'status',
      sessionId: this.sessionId,
      state: this.state,
      simTimeUs: this.getSimTimeUs(),
      cycles: this.cpu.cycles,
    };
  }

  emitStatus() {
    if (this.onStatus) {
      this.onStatus(this.buildStatusEvent());
    }
  }

  emitStateFrame() {
    if (this.onStateFrame) {
      this.onStateFrame(this.buildStateFrameEvent());
    }
  }

  emitDiagnostic(severity, code, message) {
    if (this.onDiagnostic) {
      this.onDiagnostic({
        type: 'diagnostic',
        sessionId: this.sessionId,
        severity,
        code,
        message,
      });
    }
  }

  /**
   * Executes one real-time pacing tick (`cyclesPerTick` AVR cycles) and emits
   * coalesced `state_frame` + flushed `serial_tx` events.
   */
  runRealtimeTick() {
    if (this.disposed || this.state !== 'running' || this.tickInFlight) {
      return;
    }

    this.tickInFlight = true;
    try {
      const result = this.stepCycles(this.cyclesPerTick);

      if (result.serialTx.length > 0 && this.onSerialTx) {
        this.onSerialTx({
          type: 'serial_tx',
          sessionId: this.sessionId,
          simTimeUs: result.simTimeUs,
          data: result.serialTx,
        });
      }

      if (this.onStateFrame) {
        this.onStateFrame({
          type: 'state_frame',
          sessionId: this.sessionId,
          simTimeUs: result.simTimeUs,
          gpio: result.gpio,
          peripherals: result.peripherals,
        });
      }
    } catch (err) {
      this.clearIntervalLoop();
      this.state = 'error';
      const message = err instanceof Error ? err.message : String(err);
      this.emitDiagnostic('error', 'SIMULATION_STEP_ERROR', message);
      this.emitStatus();
    } finally {
      this.tickInFlight = false;
    }
  }

  clearIntervalLoop() {
    if (this.intervalHandle !== null) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  start() {
    if (this.disposed) {
      throw new Error('Cannot start a disposed Avr8SimulationEngine.');
    }
    if (this.state === 'running') {
      return;
    }
    this.state = 'running';
    this.emitStatus();
    this.clearIntervalLoop();
    this.intervalHandle = setInterval(() => this.runRealtimeTick(), this.tickIntervalMs);
  }

  pause() {
    if (this.disposed) return;
    this.clearIntervalLoop();
    if (this.state !== 'paused') {
      this.state = 'paused';
      this.emitStatus();
    }
  }

  resume() {
    if (this.disposed) return;
    if (this.state === 'paused' || this.state === 'initialized' || this.state === 'stopped') {
      this.start();
    }
  }

  stop() {
    if (this.disposed) return;
    this.clearIntervalLoop();
    if (this.state !== 'stopped') {
      this.state = 'stopped';
      this.emitStatus();
    }
  }

  reset() {
    if (this.disposed) return;
    const wasRunning = this.state === 'running';
    this.clearIntervalLoop();
    this.initHardware();
    this.state = wasRunning ? 'running' : 'initialized';
    this.emitStatus();
    this.emitStateFrame();
    if (wasRunning) {
      this.intervalHandle = setInterval(() => this.runRealtimeTick(), this.tickIntervalMs);
    }
  }

  dispose() {
    this.clearIntervalLoop();
    this.disposed = true;
    this.state = 'stopped';
    this.serialTxBuffer = [];
    this.serialRxQueue = [];
  }
}
