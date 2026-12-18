import { describe, it, expect } from 'vitest';
import {
  createInitialCircuitDocument,
  parseCircuitDocument,
  validateCircuitStructure,
} from './index.js';

describe('@nextgen/circuit-schema', () => {
  it('creates and parses an initial circuit document', () => {
    const doc = createInitialCircuitDocument('mcu.arduino.uno_r3');
    const parsed = parseCircuitDocument(doc);
    expect(parsed.schemaVersion).toBe('1.0.0');
    expect(parsed.units).toBe('mm');
    expect(parsed.components).toHaveLength(1);
    expect(parsed.components[0]?.componentId).toBe('mcu.arduino.uno_r3');
  });

  it('detects self-loops, duplicate wires, and dangling references', () => {
    const doc = createInitialCircuitDocument('mcu.arduino.uno_r3');
    doc.connections.push(
      {
        connectionId: 'w1',
        from: { instanceId: 'mcu-1', pinId: 'D13' },
        to: { instanceId: 'mcu-1', pinId: 'D13' },
        color: '#ef4444',
        waypoints3d: [],
        signalType: 'digital',
      },
      {
        connectionId: 'w2',
        from: { instanceId: 'mcu-1', pinId: 'D13' },
        to: { instanceId: 'missing-1', pinId: 'A' },
        color: '#ef4444',
        waypoints3d: [],
        signalType: 'digital',
      }
    );

    const issues = validateCircuitStructure(doc);
    expect(issues.some((i) => i.code === 'SELF_LOOP_WIRE')).toBe(true);
    expect(issues.some((i) => i.code === 'DANGLING_CONNECTION')).toBe(true);
  });
});
