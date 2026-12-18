/**
 * Espressif QEMU ESP32 External Process Adapter (GPLv2 External Boundary).
 *
 * Strictly invokes `qemu-system-xtensa` as a completely separate external child process
 * over stdio with explicit argv arrays (`shell: false`). Never links GPL code and never
 * fakes firmware execution when `qemu-system-xtensa` is absent.
 */

import { spawn } from 'node:child_process';
import {
  createExternalBinaryMissingError,
  detectExternalBinary,
  sanitizeArgString,
} from '../../core/src/binaryDetect.mjs';

export const QEMU_ESP32_CAPABILITIES = Object.freeze({
  engineId: 'qemu-esp32',
  displayName: 'Espressif QEMU ESP32 Simulator (External Process)',
  license: 'GPL-2.0-only (External Process Boundary)',
  supportedTargets: Object.freeze(['mcu.espressif.esp32_devkit']),
  supportsFirmwareExecution: true,
  supportsGpio: true,
  supportsPwm: false,
  supportsAdc: false,
  supportsUart: true,
  supportsI2c: true,
  supportsSpi: true,
  supportsAnalogSpice: false,
  requiresExternalBinary: true,
});

/**
 * Builds an explicit, shell-free argv array for `qemu-system-xtensa`.
 *
 * @param {{
 *   boardId?: string,
 *   flashImagePath: string,
 *   efuseImagePath?: string,
 *   disableWatchdog?: boolean,
 *   gdbPort?: number,
 * }} config
 * @returns {string[]}
 */
export function buildQemuEsp32Args(config) {
  if (!config || typeof config !== 'object') {
    throw new Error('buildQemuEsp32Args requires a configuration object.');
  }

  if (
    config.boardId &&
    !QEMU_ESP32_CAPABILITIES.supportedTargets.includes(config.boardId)
  ) {
    throw new Error(
      `Unsupported QEMU ESP32 target '${config.boardId}'. Supported targets: ${QEMU_ESP32_CAPABILITIES.supportedTargets.join(', ')}.`
    );
  }

  const safeFlashPath = sanitizeArgString(config.flashImagePath, 'flashImagePath');
  if (safeFlashPath.includes(',')) {
    throw new Error(
      'Unsafe flashImagePath: commas are not permitted in QEMU -drive option values.'
    );
  }

  const args = [
    '-nographic',
    '-machine',
    'esp32',
    '-drive',
    `file=${safeFlashPath},if=mtd,format=raw`,
    '-serial',
    'stdio',
    '-monitor',
    'none',
  ];

  if (typeof config.efuseImagePath === 'string' && config.efuseImagePath.trim().length > 0) {
    const safeEfusePath = sanitizeArgString(config.efuseImagePath, 'efuseImagePath');
    if (safeEfusePath.includes(',')) {
      throw new Error(
        'Unsafe efuseImagePath: commas are not permitted in QEMU -drive option values.'
      );
    }
    args.push('-drive', `file=${safeEfusePath},if=none,format=raw,id=efuse`);
    args.push('-global', 'driver=nvram.esp32.efuse,property=drive,value=efuse');
  }

  if (config.disableWatchdog) {
    args.push('-global', 'driver=timer.esp32.timg,property=wdt_disable,value=true');
  }

  if (
    typeof config.gdbPort === 'number' &&
    Number.isInteger(config.gdbPort) &&
    config.gdbPort > 0 &&
    config.gdbPort <= 65535
  ) {
    args.push('-gdb', `tcp::${config.gdbPort}`);
  }

  return args;
}

export class QemuEsp32Adapter {
  static capabilities = QEMU_ESP32_CAPABILITIES;

  /**
   * @param {{ binaryPath?: string | null, searchPaths?: string[] | null }} [options]
   */
  constructor(options = {}) {
    this.binaryPath = options.binaryPath ?? null;
    this.searchPaths = options.searchPaths ?? null;
    this.config = null;
    this.argv = [];
    this.child = null;
    this.state = 'idle';
  }

  getCapabilities() {
    return QEMU_ESP32_CAPABILITIES;
  }

  /**
   * Honestly detects whether `qemu-system-xtensa` exists on this host.
   */
  detectBinary() {
    return detectExternalBinary('qemu-system-xtensa', {
      binaryPath: this.binaryPath,
      searchPaths: this.searchPaths,
      versionArgs: ['--version'],
    });
  }

  /**
   * Builds explicit argv array for `qemu-system-xtensa` (zero shell interpolation).
   */
  buildArgs(config) {
    return buildQemuEsp32Args(config);
  }

  initialize(config) {
    this.argv = this.buildArgs(config);
    this.config = { ...config };
    this.state = 'initialized';
    return {
      argv: [...this.argv],
      state: this.state,
    };
  }

  /**
   * Spawns external `qemu-system-xtensa` process when installed; throws
   * EXTERNAL_BINARY_MISSING otherwise.
   */
  start() {
    const detection = this.detectBinary();
    if (!detection.available || !detection.path) {
      this.state = 'error';
      throw createExternalBinaryMissingError(
        QEMU_ESP32_CAPABILITIES.engineId,
        'qemu-system-xtensa',
        'Install Espressif QEMU (`qemu-system-xtensa`) and ensure it is available on PATH.'
      );
    }

    if (!this.config || this.argv.length === 0) {
      throw new Error('QemuEsp32Adapter must be initialized before start().');
    }

    this.child = spawn(detection.path, this.argv, {
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.state = 'running';

    this.child.once('exit', () => {
      this.child = null;
      if (this.state === 'running') {
        this.state = 'stopped';
      }
    });

    return this.child;
  }

  stop() {
    if (this.child && !this.child.killed) {
      this.child.kill();
    }
    this.child = null;
    this.state = 'stopped';
  }

  getState() {
    return this.state;
  }

  dispose() {
    this.stop();
    this.config = null;
    this.argv = [];
  }
}
