import { describe, it, expect } from 'vitest';
import {
  MVP_COMPONENT_CATALOG,
  SUPPORTED_BOARD_PRESETS,
  getComponentDefinition,
  parseComponentDefinition,
} from './index.js';

describe('@nextgen/component-schema', () => {
  it('exposes explicit capability statuses on all board presets', () => {
    expect(SUPPORTED_BOARD_PRESETS.length).toBeGreaterThanOrEqual(5);
    const uno = SUPPORTED_BOARD_PRESETS.find((b) => b.componentId === 'mcu.arduino.uno_r3');
    expect(uno?.capabilityStatus).toBe('SIMULATABLE');
  });

  it('validates every entry in the canonical MVP_COMPONENT_CATALOG', () => {
    expect(MVP_COMPONENT_CATALOG.length).toBeGreaterThanOrEqual(11);
    for (const def of MVP_COMPONENT_CATALOG) {
      const parsed = parseComponentDefinition(def);
      expect(parsed.pins.length).toBeGreaterThanOrEqual(2);
    }
    const uno = getComponentDefinition('mcu.arduino.uno_r3');
    expect(uno?.pins.find((p) => p.pinId === 'D13')?.avrPort).toEqual({ port: 'B', bit: 5 });
    const esp32 = getComponentDefinition('mcu.espressif.esp32_devkit');
    expect(esp32?.pins.length).toBe(30);
  });

  it('validates a canonical component definition', () => {
    const def = parseComponentDefinition({
      schemaVersion: '1.0.0',
      id: 'actuator.led.5mm',
      name: '5mm LED',
      category: 'actuators',
      description: 'Standard 5mm through-hole LED',
      capabilityStatus: 'SIMULATABLE',
      supportedEngines: ['avr8js'],
      electrical: { forwardVoltage: 2.0, maxCurrentMa: 20 },
      defaultProperties: { color: 'red' },
      pins: [
        {
          pinId: 'ANODE',
          label: '+',
          types: ['passive'],
          position3d: [1.27, 0, 0],
          position2d: { x: 0, y: 10, side: 'left' },
        },
      ],
      model3d: {
        path: 'led-5mm.glb',
        scale: [1, 1, 1],
        dimensionsMm: [5, 8.6, 5],
        isPlaceholder: false,
      },
      icon: 'led',
      documentation: 'Requires series current-limiting resistor.',
    });
    expect(def.id).toBe('actuator.led.5mm');
  });
});
