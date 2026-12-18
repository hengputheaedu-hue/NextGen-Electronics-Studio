/**
 * AVR8JS Simulation Engine Adapter (MIT License).
 *
 * Wraps `Avr8SimulationEngine` for genuine compiled ATmega328P Intel HEX
 * firmware execution targeting Arduino Uno R3 and Arduino Nano.
 */

import fs from 'node:fs';
import { Avr8SimulationEngine } from '../../workers/src/avr8Engine.mjs';

export const AVR8JS_CAPABILITIES = Object.freeze({
  engineId: 'avr8js',
  displayName: 'AVR8JS ATmega328P Simulator',
  license: 'MIT',
  supportedTargets: Object.freeze(['mcu.arduino.uno_r3', 'mcu.arduino.nano']),
  supportsFirmwareExecution: true,
  supportsGpio: true,
  supportsPwm: true,
  supportsAdc: true,
  supportsUart: true,
  supportsI2c: false,
  supportsSpi: false,
  supportsAnalogSpice: false,
  requiresExternalBinary: false,
});

export class Avr8jsAdapter {
  static capabilities = AVR8JS_CAPABILITIES;

  constructor() {
    this.engine = null;
    this.state = 'idle';
  }

  getCapabilities() {
    return AVR8JS_CAPABILITIES;
  }

  /**
   * AVR8JS runs embedded inside the isolated Node.js simulation worker with no external binary.
   */
  detectBinary() {
    return {
      available: true,
      binaryName: 'avr8js',
      path: 'embedded',
      version: 'avr8js (MIT)',
      reason: 'Embedded MIT ATmega328P JavaScript engine; no external binary required.',
    };
  }

  /**
   * Initializes an ATmega328P simulation session from Intel HEX text or file path.
   *
   * @param {{
   *   sessionId?: string,
   *   boardId?: string,
   *   clockHz?: number,
   *   firmwareHexText?: string,
   *   firmwareHexPath?: string,
   *   circuitJson?: any,
   *   componentDefsJson?: any[],
   *   serialBaudRate?: number,
   *   tickIntervalMs?: number,
   *   cyclesPerTick?: number,
   *   onStateFrame?: (evt: any) => void,
   *   onSerialTx?: (evt: any) => void,
   *   onStatus?: (evt: any) => void,
   *   onDiagnostic?: (evt: any) => void,
   * }} config
   */
  initialize(config) {
    if (!config || typeof config !== 'object') {
      throw new Error('Avr8jsAdapter.initialize requires a configuration object.');
    }

    if (
      config.boardId &&
      !AVR8JS_CAPABILITIES.supportedTargets.includes(config.boardId)
    ) {
      throw new Error(
        `Unsupported target '${config.boardId}' for avr8js adapter. Supported targets: ${AVR8JS_CAPABILITIES.supportedTargets.join(', ')}.`
      );
    }

    let firmwareHexText = config.firmwareHexText;
    if (typeof firmwareHexText !== 'string' && typeof config.firmwareHexPath === 'string') {
      firmwareHexText = fs.readFileSync(config.firmwareHexPath, 'utf8');
    }
    if (typeof firmwareHexText !== 'string' || firmwareHexText.trim().length === 0) {
      throw new Error('Avr8jsAdapter.initialize requires firmwareHexText or firmwareHexPath.');
    }

    if (this.engine) {
      this.engine.dispose();
      this.engine = null;
    }

    this.engine = new Avr8SimulationEngine({
      sessionId: config.sessionId ?? 'avr8-session',
      clockHz: config.clockHz ?? 16_000_000,
      firmwareHexText,
      circuitJson: config.circuitJson ?? { components: [], connections: [] },
      componentDefsJson: config.componentDefsJson ?? [],
      serialBaudRate: config.serialBaudRate ?? 9600,
      tickIntervalMs: config.tickIntervalMs,
      cyclesPerTick: config.cyclesPerTick,
      onStateFrame: config.onStateFrame,
      onSerialTx: config.onSerialTx,
      onStatus: config.onStatus,
      onDiagnostic: config.onDiagnostic,
    });

    this.state = this.engine.state;
    return {
      status: this.engine.buildStatusEvent(),
      stateFrame: this.engine.buildStateFrameEvent(),
    };
  }

  ensureEngine() {
    if (!this.engine) {
      throw new Error('Avr8jsAdapter is not initialized.');
    }
    return this.engine;
  }

  start() {
    const engine = this.ensureEngine();
    engine.start();
    this.state = engine.state;
  }

  pause() {
    const engine = this.ensureEngine();
    engine.pause();
    this.state = engine.state;
  }

  resume() {
    const engine = this.ensureEngine();
    engine.resume();
    this.state = engine.state;
  }

  stop() {
    if (!this.engine) {
      this.state = 'stopped';
      return;
    }
    this.engine.stop();
    this.state = this.engine.state;
  }

  reset() {
    const engine = this.ensureEngine();
    engine.reset();
    this.state = engine.state;
  }

  stepCycles(cycleCount) {
    return this.ensureEngine().stepCycles(cycleCount);
  }

  injectInput(instanceId, inputType, value) {
    return this.ensureEngine().injectInput(instanceId, inputType, value);
  }

  writeSerialRx(data) {
    this.ensureEngine().writeSerialRx(data);
  }

  getState() {
    return this.engine ? this.engine.state : this.state;
  }

  dispose() {
    if (this.engine) {
      this.engine.dispose();
      this.engine = null;
    }
    this.state = 'stopped';
  }
}
