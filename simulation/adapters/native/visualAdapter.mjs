/**
 * Honest Visual-Only Preview Adapter (MIT License).
 *
 * Per GEMINI.md Rule #2 (Honest Simulation Semantics) and ADR-0003:
 * Visual preview mode is strictly separated from compiled firmware execution and
 * explicitly declares `supportsFirmwareExecution: false`.
 */

export const VISUAL_ONLY_CAPABILITIES = Object.freeze({
  engineId: 'visual-only',
  displayName: 'Visual Preview Mode (Non-Firmware)',
  license: 'MIT',
  supportedTargets: Object.freeze(['*']),
  supportsFirmwareExecution: false,
  supportsGpio: false,
  supportsPwm: false,
  supportsAdc: false,
  supportsUart: false,
  supportsI2c: false,
  supportsSpi: false,
  supportsAnalogSpice: false,
  requiresExternalBinary: false,
});

export class VisualOnlyAdapter {
  static capabilities = VISUAL_ONLY_CAPABILITIES;

  constructor() {
    this.sessionId = null;
    this.boardId = null;
    this.state = 'idle';
    this.onDiagnostic = null;
    this.onStatus = null;
  }

  getCapabilities() {
    return VISUAL_ONLY_CAPABILITIES;
  }

  detectBinary() {
    return {
      available: true,
      binaryName: 'visual-only',
      path: 'embedded',
      version: '1.0.0',
      reason: 'Built-in visual preview adapter; does not execute compiled firmware.',
    };
  }

  initialize(config = {}) {
    this.sessionId = config.sessionId ?? 'visual-session';
    this.boardId = config.boardId ?? 'unknown';
    this.onDiagnostic = typeof config.onDiagnostic === 'function' ? config.onDiagnostic : null;
    this.onStatus = typeof config.onStatus === 'function' ? config.onStatus : null;
    this.state = 'initialized';

    const diagnostic = {
      type: 'diagnostic',
      sessionId: this.sessionId,
      severity: 'info',
      code: 'VISUAL_ONLY_MODE',
      message: `Target '${this.boardId}' is running in Visual Preview Mode (supportsFirmwareExecution=false). Compiled firmware is NOT executed.`,
    };
    if (this.onDiagnostic) {
      this.onDiagnostic(diagnostic);
    }

    return {
      state: this.state,
      diagnostic,
    };
  }

  start() {
    this.state = 'running';
    if (this.onStatus) {
      this.onStatus({
        type: 'status',
        sessionId: this.sessionId ?? 'visual-session',
        state: this.state,
        simTimeUs: 0,
        cycles: 0,
      });
    }
  }

  pause() {
    this.state = 'paused';
  }

  resume() {
    this.state = 'running';
  }

  stop() {
    this.state = 'stopped';
  }

  reset() {
    this.state = 'initialized';
  }

  getState() {
    return this.state;
  }

  dispose() {
    this.state = 'stopped';
    this.onDiagnostic = null;
    this.onStatus = null;
  }
}
