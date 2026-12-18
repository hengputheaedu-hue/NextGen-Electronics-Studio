import { describe, it, expect } from 'vitest';
import { MVP_COMPONENT_MAP, type ComponentDefinition } from '@nextgen/component-schema';
import { validateCircuit, type CircuitDocument } from './index.js';

function makeBaseUnoCircuit(): CircuitDocument {
  return {
    schemaVersion: '1.0.0',
    units: 'mm',
    components: [
      {
        instanceId: 'mcu-1',
        componentId: 'mcu.arduino.uno_r3',
        label: 'U1',
        transform3d: { position: [0, 0, 0], rotation: [0, 0, 0] },
        position2d: { x: 0, y: 0 },
        properties: {},
        locked: false,
      },
    ],
    connections: [],
  };
}

describe('Circuit Electrical Netlist & Validation Engine', () => {
  it('passes cleanly on a properly wired Uno + 220 Ohm Resistor + LED + GND circuit', () => {
    const circuit = makeBaseUnoCircuit();
    circuit.components.push(
      {
        instanceId: 'res-1',
        componentId: 'passive.resistor.through_hole',
        label: 'R1',
        transform3d: { position: [40, 0, 0], rotation: [0, 0, 0] },
        position2d: { x: 200, y: 0 },
        properties: { resistanceOhms: 220 },
        locked: false,
      },
      {
        instanceId: 'led-1',
        componentId: 'actuator.led.5mm',
        label: 'D1',
        transform3d: { position: [60, 0, 0], rotation: [0, 0, 0] },
        position2d: { x: 350, y: 0 },
        properties: { color: 'red' },
        locked: false,
      }
    );
    circuit.connections.push(
      {
        connectionId: 'w1',
        from: { instanceId: 'mcu-1', pinId: 'D13' },
        to: { instanceId: 'res-1', pinId: 'A' },
        color: '#06b6d4',
        waypoints3d: [],
        signalType: 'digital',
      },
      {
        connectionId: 'w2',
        from: { instanceId: 'res-1', pinId: 'B' },
        to: { instanceId: 'led-1', pinId: 'ANODE' },
        color: '#f97316',
        waypoints3d: [],
        signalType: 'passive',
      },
      {
        connectionId: 'w3',
        from: { instanceId: 'led-1', pinId: 'CATHODE' },
        to: { instanceId: 'mcu-1', pinId: 'GND_1' },
        color: '#111827',
        waypoints3d: [],
        signalType: 'ground',
      }
    );

    const { issues, netlist } = validateCircuit(circuit, MVP_COMPONENT_MAP);
    expect(issues).toEqual([]);
    expect(netlist.nets).toHaveLength(3);
  });

  it('detects direct 5V-to-GND short circuit including across breadboard internal rails', () => {
    const circuit = makeBaseUnoCircuit();
    circuit.components.push({
      instanceId: 'bb-1',
      componentId: 'breadboard.full_830',
      label: 'BB1',
      transform3d: { position: [80, 0, 0], rotation: [0, 0, 0] },
      position2d: { x: 300, y: 0 },
      properties: {},
      locked: false,
    });
    circuit.connections.push(
      {
        connectionId: 'w1',
        from: { instanceId: 'mcu-1', pinId: '5V' },
        to: { instanceId: 'bb-1', pinId: 'RAIL_TOP_POS_1' },
        color: '#ef4444',
        waypoints3d: [],
        signalType: 'power',
      },
      {
        connectionId: 'w2',
        from: { instanceId: 'bb-1', pinId: 'RAIL_TOP_POS_3' },
        to: { instanceId: 'mcu-1', pinId: 'GND_1' },
        color: '#111827',
        waypoints3d: [],
        signalType: 'ground',
      }
    );

    const { issues } = validateCircuit(circuit, MVP_COMPONENT_MAP);
    expect(issues.some((i) => i.code === 'POWER_GROUND_SHORT' && i.severity === 'error')).toBe(
      true
    );
  });

  it('merges vertical breadboard 5-hole strips (T15_A == T15_C == T15) while isolating top from bottom (B15)', () => {
    const circuit = makeBaseUnoCircuit();
    circuit.components.push({
      instanceId: 'bb-1',
      componentId: 'breadboard.full_830',
      label: 'BB1',
      transform3d: { position: [80, 0, 0], rotation: [0, 0, 0] },
      position2d: { x: 300, y: 0 },
      properties: {},
      locked: false,
    });
    circuit.connections.push(
      {
        connectionId: 'w1',
        from: { instanceId: 'mcu-1', pinId: '5V' },
        to: { instanceId: 'bb-1', pinId: 'T15_A' },
        color: '#ef4444',
        waypoints3d: [],
        signalType: 'power',
      },
      {
        connectionId: 'w2',
        from: { instanceId: 'bb-1', pinId: 'T15' },
        to: { instanceId: 'mcu-1', pinId: 'GND_1' },
        color: '#1e293b',
        waypoints3d: [],
        signalType: 'ground',
      }
    );

    const { issues } = validateCircuit(circuit, MVP_COMPONENT_MAP);
    expect(issues.some((i) => i.code === 'POWER_GROUND_SHORT' && i.severity === 'error')).toBe(
      true
    );
  });

  it('detects incompatible 5V to 3.3V power rail short', () => {
    const circuit = makeBaseUnoCircuit();
    circuit.connections.push({
      connectionId: 'w1',
      from: { instanceId: 'mcu-1', pinId: '5V' },
      to: { instanceId: 'mcu-1', pinId: '3V3' },
      color: '#ef4444',
      waypoints3d: [],
      signalType: 'power',
    });

    const { issues } = validateCircuit(circuit, MVP_COMPONENT_MAP);
    expect(issues.some((i) => i.code === 'POWER_RAIL_CONFLICT' && i.severity === 'error')).toBe(
      true
    );
  });

  it('warns when an LED is wired directly between D13 and GND without a resistor', () => {
    const circuit = makeBaseUnoCircuit();
    circuit.components.push({
      instanceId: 'led-1',
      componentId: 'actuator.led.5mm',
      label: 'D1',
      transform3d: { position: [50, 0, 0], rotation: [0, 0, 0] },
      position2d: { x: 200, y: 0 },
      properties: { color: 'red' },
      locked: false,
    });
    circuit.connections.push(
      {
        connectionId: 'w1',
        from: { instanceId: 'mcu-1', pinId: 'D13' },
        to: { instanceId: 'led-1', pinId: 'ANODE' },
        color: '#06b6d4',
        waypoints3d: [],
        signalType: 'digital',
      },
      {
        connectionId: 'w2',
        from: { instanceId: 'led-1', pinId: 'CATHODE' },
        to: { instanceId: 'mcu-1', pinId: 'GND_1' },
        color: '#111827',
        waypoints3d: [],
        signalType: 'ground',
      }
    );

    const { issues } = validateCircuit(circuit, MVP_COMPONENT_MAP);
    expect(issues.some((i) => i.code === 'LED_MISSING_RESISTOR' && i.severity === 'warning')).toBe(
      true
    );
  });

  it('detects over-voltage when 5V drives a 3.3V-max pin', () => {
    const customRegistry = new Map<string, ComponentDefinition>(MVP_COMPONENT_MAP);
    customRegistry.set('sensor.test_3v3', {
      schemaVersion: '1.0.0',
      id: 'sensor.test_3v3',
      name: '3.3V Sensor',
      category: 'sensors',
      description: '3.3V non-5V-tolerant sensor',
      capabilityStatus: 'VISUAL_ONLY',
      supportedEngines: [],
      electrical: { operatingVoltage: 3.3, maxVoltage: 3.6 },
      defaultProperties: {},
      pins: [
        {
          pinId: 'VCC',
          label: 'VCC',
          types: ['power_in'],
          nominalVoltage: 3.3,
          maxVoltage: 3.6,
          position3d: [0, 0, 0],
          position2d: { x: 0, y: 0, side: 'left' },
        },
      ],
      model3d: { path: 'placeholder', scale: [1, 1, 1], dimensionsMm: [10, 5, 10], isPlaceholder: true },
      icon: 'radar',
      documentation: '3.3V only',
    });

    const circuit = makeBaseUnoCircuit();
    circuit.components.push({
      instanceId: 's-1',
      componentId: 'sensor.test_3v3',
      label: 'S1',
      transform3d: { position: [50, 0, 0], rotation: [0, 0, 0] },
      position2d: { x: 250, y: 0 },
      properties: {},
      locked: false,
    });
    circuit.connections.push({
      connectionId: 'w1',
      from: { instanceId: 'mcu-1', pinId: '5V' },
      to: { instanceId: 's-1', pinId: 'VCC' },
      color: '#ef4444',
      waypoints3d: [],
      signalType: 'power',
    });

    const { issues } = validateCircuit(circuit, customRegistry);
    expect(issues.some((i) => i.code === 'OVER_VOLTAGE_PIN' && i.severity === 'error')).toBe(true);
    expect(issues.some((i) => i.code === 'UNSIMULATABLE_COMPONENT' && i.severity === 'info')).toBe(
      true
    );
  });
});
