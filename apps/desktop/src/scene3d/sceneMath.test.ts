import { describe, it, expect } from 'vitest';
import {
  computeResistorBands,
  computeWorldPinPosition,
  snapToGrid,
} from './sceneMath';

describe('sceneMath', () => {
  it('snaps coordinates accurately to breadboard 2.54 mm pitch', () => {
    expect(snapToGrid(2.5, 2.54)).toBe(2.54);
    expect(snapToGrid(0, 2.54)).toBe(0);
    expect(snapToGrid(-5.1, 2.54)).toBe(-5.08);
  });

  it('computes world pin coordinates under 90-degree Y rotation', () => {
    const inst = {
      transform3d: {
        position: [10, 0, 20] as [number, number, number],
        rotation: [0, 90, 0] as [number, number, number],
      },
    };
    // Rotating local [10, 2, 0] by +90 deg around Y maps +X -> -Z
    expect(computeWorldPinPosition(inst, [10, 2, 0])).toEqual([10, 2, 10]);
  });

  it('computes authentic EIA 4-band resistor color codes', () => {
    // 220 Ohm 5% -> Red, Red, Brown, Gold
    expect(computeResistorBands(220, 5)).toEqual([
      '#dc2626',
      '#dc2626',
      '#7c2d12',
      '#d4af37',
    ]);
    // 10 kOhm 1% -> Brown, Black, Orange, Brown
    expect(computeResistorBands(10000, 1)).toEqual([
      '#7c2d12',
      '#111827',
      '#f97316',
      '#7c2d12',
    ]);
  });
});
