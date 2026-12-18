/**
 * Renode External Simulation Engine Adapter (MIT License).
 *
 * Targets ARM Cortex-M microcontrollers (`mcu.raspberrypi.pico`, `mcu.stm32.nucleo_f4`)
 * via an isolated external `renode` child process. Never fakes firmware execution when
 * the host Renode binary is absent.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createExternalBinaryMissingError,
  detectExternalBinary,
  sanitizeArgString,
} from '../../core/src/binaryDetect.mjs';

export const RENODE_CAPABILITIES = Object.freeze({
  engineId: 'renode',
  displayName: 'Renode ARM Cortex-M Simulator',
  license: 'MIT',
  supportedTargets: Object.freeze(['mcu.raspberrypi.pico', 'mcu.stm32.nucleo_f4']),
  supportsFirmwareExecution: true,
  supportsGpio: true,
  supportsPwm: true,
  supportsAdc: true,
  supportsUart: true,
  supportsI2c: true,
  supportsSpi: true,
  supportsAnalogSpice: false,
  requiresExternalBinary: true,
});

const RENODE_TARGET_PROFILES = Object.freeze({
  'mcu.raspberrypi.pico': {
    machineName: 'rpi-pico',
    platformRepl: 'platforms/cpus/rp2040.repl',
    uartPeripheral: 'sysbus.uart0',
    loadAddress: '0x10000000',
  },
  'mcu.stm32.nucleo_f4': {
    machineName: 'stm32-nucleo-f4',
    platformRepl: 'platforms/boards/stm32f4_discovery.repl',
    uartPeripheral: 'sysbus.usart2',
    loadAddress: '0x08000000',
  },
});

/**
 * Generates a Renode `.resc` monitor script for a supported ARM target.
 *
 * @param {{
 *   boardId: string,
 *   firmwarePath: string,
 *   sessionId?: string,
 *   autoStart?: boolean,
 *   uartLogPath?: string,
 * }} config
 * @returns {string}
 */
export function generateRescScript(config) {
  if (!config || typeof config !== 'object') {
    throw new Error('generateRescScript requires a configuration object.');
  }

  const profile = RENODE_TARGET_PROFILES[config.boardId];
  if (!profile) {
    throw new Error(
      `Unsupported Renode target '${config.boardId}'. Supported targets: ${RENODE_CAPABILITIES.supportedTargets.join(', ')}.`
    );
  }

  const safeFirmwarePath = sanitizeArgString(config.firmwarePath, 'firmwarePath').replace(
    /\\/g,
    '/'
  );
  const safeSessionName = sanitizeArgString(
    config.sessionId ?? profile.machineName,
    'sessionId'
  ).replace(/[^a-zA-Z0-9._-]/g, '_');

  const ext = path.extname(safeFirmwarePath).toLowerCase();
  let loadDirective;
  if (ext === '.hex' || ext === '.ihex') {
    loadDirective = `sysbus LoadHEX @${safeFirmwarePath}`;
  } else if (ext === '.bin') {
    loadDirective = `sysbus LoadBinary @${safeFirmwarePath} ${profile.loadAddress}`;
  } else {
    loadDirective = `sysbus LoadELF @${safeFirmwarePath}`;
  }

  const lines = [
    '# NEXTGEN Electronics Studio — Generated Renode Script (.resc)',
    `# Target: ${config.boardId}`,
    `mach create "${safeSessionName}"`,
    `machine LoadPlatformDescription @${profile.platformRepl}`,
    loadDirective,
    `showAnalyzer ${profile.uartPeripheral}`,
  ];

  if (typeof config.uartLogPath === 'string' && config.uartLogPath.trim().length > 0) {
    const safeUartLog = sanitizeArgString(config.uartLogPath, 'uartLogPath').replace(/\\/g, '/');
    lines.push(`logFile @${safeUartLog}`);
  }

  if (config.autoStart !== false) {
    lines.push('start');
  }

  return `${lines.join('\n')}\n`;
}

export class RenodeAdapter {
  static capabilities = RENODE_CAPABILITIES;

  /**
   * @param {{ binaryPath?: string | null, searchPaths?: string[] | null }} [options]
   */
  constructor(options = {}) {
    this.binaryPath = options.binaryPath ?? null;
    this.searchPaths = options.searchPaths ?? null;
    this.config = null;
    this.rescScript = '';
    this.tempRescPath = null;
    this.child = null;
    this.state = 'idle';
  }

  getCapabilities() {
    return RENODE_CAPABILITIES;
  }

  /**
   * Honestly checks whether the external `renode` executable is installed on this host.
   */
  detectBinary() {
    return detectExternalBinary('renode', {
      binaryPath: this.binaryPath,
      searchPaths: this.searchPaths,
      versionArgs: ['--version'],
    });
  }

  /**
   * Generates a Renode `.resc` script for the provided configuration.
   */
  generateRescScript(config) {
    return generateRescScript(config);
  }

  /**
   * Builds a safe, shell-free argv array for invoking Renode.
   *
   * @param {string} rescPath
   * @param {{ consoleMode?: boolean, monitorPort?: number }} [opts]
   * @returns {string[]}
   */
  buildArgs(rescPath, opts = {}) {
    const safeResc = sanitizeArgString(rescPath, 'rescPath');
    const args = ['--disable-xwt'];
    if (opts.consoleMode !== false) {
      args.push('--console');
    }
    if (typeof opts.monitorPort === 'number' && Number.isInteger(opts.monitorPort) && opts.monitorPort > 0) {
      args.push('--port', String(opts.monitorPort));
    }
    args.push(safeResc);
    return args;
  }

  initialize(config) {
    if (!config || typeof config !== 'object') {
      throw new Error('RenodeAdapter.initialize requires a configuration object.');
    }
    this.rescScript = this.generateRescScript(config);
    this.config = { ...config };
    this.state = 'initialized';
    return {
      rescScript: this.rescScript,
      state: this.state,
    };
  }

  /**
   * Spawns external Renode process when available; throws EXTERNAL_BINARY_MISSING otherwise.
   */
  start() {
    const detection = this.detectBinary();
    if (!detection.available || !detection.path) {
      this.state = 'error';
      throw createExternalBinaryMissingError(
        RENODE_CAPABILITIES.engineId,
        'renode',
        'Install Renode (MIT, https://renode.io) and ensure `renode` is available on PATH.'
      );
    }

    if (!this.config || !this.rescScript) {
      throw new Error('RenodeAdapter must be initialized before start().');
    }

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nextgen-renode-'));
    this.tempRescPath = path.join(tmpDir, 'session.resc');
    fs.writeFileSync(this.tempRescPath, this.rescScript, 'utf8');

    const args = this.buildArgs(this.tempRescPath, {
      monitorPort: this.config.monitorPort,
    });

    this.child = spawn(detection.path, args, {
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
    if (this.tempRescPath) {
      try {
        fs.rmSync(path.dirname(this.tempRescPath), { recursive: true, force: true });
      } catch {
        // Best-effort temp cleanup
      }
      this.tempRescPath = null;
    }
    this.config = null;
    this.rescScript = '';
  }
}
