/**
 * Simulation Adapter Registry for NEXTGEN Electronics Studio.
 *
 * Central registry covering all 5 Phase 6 simulation adapters:
 * 1. `avr8js` (MIT, embedded ATmega328P)
 * 2. `renode` (MIT, external ARM Cortex-M: RP2040 / STM32)
 * 3. `qemu-esp32` (GPLv2 external process boundary: ESP32)
 * 4. `ngspice` (Modified BSD, external SPICE + built-in MNA DC solver)
 * 5. `visual-only` (MIT, honest non-firmware visual preview fallback)
 */

import { AVR8JS_CAPABILITIES, Avr8jsAdapter } from '../../adapters/avr8js/adapter.mjs';
import { VISUAL_ONLY_CAPABILITIES, VisualOnlyAdapter } from '../../adapters/native/visualAdapter.mjs';
import { NGSPICE_CAPABILITIES, NgspiceAdapter } from '../../adapters/ngspice/adapter.mjs';
import { QEMU_ESP32_CAPABILITIES, QemuEsp32Adapter } from '../../adapters/qemu/adapter.mjs';
import { RENODE_CAPABILITIES, RenodeAdapter } from '../../adapters/renode/adapter.mjs';

export const ALL_ENGINE_CAPABILITIES = Object.freeze([
  AVR8JS_CAPABILITIES,
  RENODE_CAPABILITIES,
  QEMU_ESP32_CAPABILITIES,
  NGSPICE_CAPABILITIES,
  VISUAL_ONLY_CAPABILITIES,
]);

export class SimulationAdapterRegistry {
  /**
   * @param {{
   *   adapters?: any[],
   *   renodeOptions?: { binaryPath?: string | null, searchPaths?: string[] | null },
   *   qemuOptions?: { binaryPath?: string | null, searchPaths?: string[] | null },
   *   ngspiceOptions?: { binaryPath?: string | null, searchPaths?: string[] | null },
   * }} [options]
   */
  constructor(options = {}) {
    this.adapters = new Map();

    const initialAdapters = Array.isArray(options.adapters)
      ? options.adapters
      : [
          new Avr8jsAdapter(),
          new RenodeAdapter(options.renodeOptions),
          new QemuEsp32Adapter(options.qemuOptions),
          new NgspiceAdapter(options.ngspiceOptions),
          new VisualOnlyAdapter(),
        ];

    for (const adapter of initialAdapters) {
      this.register(adapter);
    }
  }

  /**
   * Registers a simulation adapter instance keyed by its canonical `engineId`.
   *
   * @param {any} adapter
   */
  register(adapter) {
    if (!adapter || typeof adapter.getCapabilities !== 'function') {
      throw new Error('SimulationAdapterRegistry.register requires an adapter with getCapabilities().');
    }
    const caps = adapter.getCapabilities();
    if (!caps || typeof caps.engineId !== 'string' || caps.engineId.trim().length === 0) {
      throw new Error('Simulation adapter capabilities must include a non-empty engineId.');
    }
    this.adapters.set(caps.engineId, adapter);
  }

  /**
   * Returns a registered adapter by `engineId`, or `null` if not found.
   *
   * @param {string} engineId
   */
  getAdapter(engineId) {
    return this.adapters.get(engineId) ?? null;
  }

  /**
   * Returns all registered adapter instances.
   */
  listAdapters() {
    return Array.from(this.adapters.values());
  }

  /**
   * Returns capability declarations for all registered adapters.
   */
  listCapabilities() {
    return this.listAdapters().map((adapter) => adapter.getCapabilities());
  }

  /**
   * Selects the best simulation adapter for a given board or component target ID.
   *
   * Ranking order for exact target matches:
   * 1. Firmware execution adapters (`supportsFirmwareExecution: true`)
   * 2. Embedded (no external binary required) before external binaries when tied
   * 3. Specialized analog SPICE adapters (`supportsAnalogSpice: true`)
   * 4. Wildcard `visual-only` fallback (`supportsFirmwareExecution: false`)
   *
   * @param {string} boardId
   * @param {{ preferAnalog?: boolean, requireAvailable?: boolean }} [options]
   */
  selectAdapterForTarget(boardId, options = {}) {
    const preferAnalog = Boolean(options.preferAnalog);
    const requireAvailable = Boolean(options.requireAvailable);

    if (preferAnalog) {
      const spice = this.getAdapter('ngspice');
      if (spice && (!requireAvailable || spice.detectBinary().available)) {
        return spice;
      }
    }

    const exactMatches = [];
    let wildcardFallback = null;

    for (const adapter of this.adapters.values()) {
      const caps = adapter.getCapabilities();
      const targets = Array.isArray(caps.supportedTargets) ? caps.supportedTargets : [];

      if (targets.includes('*')) {
        if (!wildcardFallback) {
          wildcardFallback = adapter;
        }
        continue;
      }

      if (targets.includes(boardId)) {
        if (requireAvailable && !adapter.detectBinary().available) {
          continue;
        }
        exactMatches.push(adapter);
      }
    }

    if (exactMatches.length > 0) {
      exactMatches.sort((a, b) => {
        const ca = a.getCapabilities();
        const cb = b.getCapabilities();
        if (ca.supportsFirmwareExecution !== cb.supportsFirmwareExecution) {
          return ca.supportsFirmwareExecution ? -1 : 1;
        }
        if (ca.requiresExternalBinary !== cb.requiresExternalBinary) {
          return ca.requiresExternalBinary ? 1 : -1;
        }
        if (ca.supportsAnalogSpice !== cb.supportsAnalogSpice) {
          return ca.supportsAnalogSpice ? -1 : 1;
        }
        return 0;
      });
      return exactMatches[0];
    }

    return wildcardFallback;
  }

  /**
   * Honestly checks host binary availability for every registered adapter.
   *
   * @returns {Array<{
   *   engineId: string,
   *   displayName: string,
   *   license: string,
   *   supportedTargets: readonly string[],
   *   supportsFirmwareExecution: boolean,
   *   supportsAnalogSpice: boolean,
   *   requiresExternalBinary: boolean,
   *   available: boolean,
   *   binaryName: string,
   *   path: string | null,
   *   version: string | null,
   *   reason: string,
   * }>}
   */
  checkHostAvailability() {
    return this.listAdapters().map((adapter) => {
      const caps = adapter.getCapabilities();
      const detection = adapter.detectBinary();
      return {
        engineId: caps.engineId,
        displayName: caps.displayName,
        license: caps.license,
        supportedTargets: caps.supportedTargets,
        supportsFirmwareExecution: caps.supportsFirmwareExecution,
        supportsAnalogSpice: caps.supportsAnalogSpice,
        requiresExternalBinary: caps.requiresExternalBinary,
        available: Boolean(detection.available),
        binaryName: detection.binaryName ?? caps.engineId,
        path: detection.path ?? null,
        version: detection.version ?? null,
        reason: detection.reason ?? '',
      };
    });
  }
}
