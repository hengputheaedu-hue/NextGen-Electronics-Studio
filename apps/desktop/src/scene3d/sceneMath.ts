import type { CircuitComponentInstance, Vec3 } from '@nextgen/circuit-schema';
import type { PinType } from '@nextgen/component-schema';

export function snapToGrid(value: number, stepMm: number): number {
  if (stepMm <= 0) return Math.round(value * 100) / 100;
  return Math.round(Math.round(value / stepMm) * stepMm * 100) / 100;
}

/**
 * Computes world-space 3D coordinates for a pin given its component's 3D transform.
 * Uses Y-up right-handed rotation matching Three.js Object3D.rotation.y.
 */
export function computeWorldPinPosition(
  instance: Pick<CircuitComponentInstance, 'transform3d'>,
  localPin: Vec3
): Vec3 {
  const [px, py, pz] = instance.transform3d.position;
  const rotYRad = (instance.transform3d.rotation[1] * Math.PI) / 180;
  const cos = Math.cos(rotYRad);
  const sin = Math.sin(rotYRad);

  const [lx, ly, lz] = localPin;
  const wx = px + lx * cos + lz * sin;
  const wy = py + ly;
  const wz = pz - lx * sin + lz * cos;

  return [
    Math.round(wx * 100) / 100,
    Math.round(wy * 100) / 100,
    Math.round(wz * 100) / 100,
  ];
}

const DIGIT_COLORS = [
  '#111827', // 0 Black
  '#7c2d12', // 1 Brown
  '#dc2626', // 2 Red
  '#f97316', // 3 Orange
  '#eab308', // 4 Yellow
  '#16a34a', // 5 Green
  '#2563eb', // 6 Blue
  '#7e22ce', // 7 Violet
  '#64748b', // 8 Grey
  '#f8fafc', // 9 White
] as const;

export function computeResistorBands(
  ohms: number,
  tolerancePercent = 5
): [string, string, string, string] {
  const clamped = Math.max(1, Math.min(99_000_000, Math.round(ohms)));
  const digits = String(clamped);
  let d1 = 0;
  let d2 = 0;
  let multiplier = 0;

  if (digits.length === 1) {
    d1 = 0;
    d2 = Number(digits[0]);
    multiplier = 0;
  } else {
    d1 = Number(digits[0]);
    d2 = Number(digits[1]);
    multiplier = Math.min(9, digits.length - 2);
  }

  let tolColor = '#d4af37'; // Gold 5%
  if (tolerancePercent <= 1) tolColor = '#7c2d12'; // Brown 1%
  else if (tolerancePercent <= 2) tolColor = '#dc2626'; // Red 2%
  else if (tolerancePercent >= 10) tolColor = '#94a3b8'; // Silver 10%

  return [
    DIGIT_COLORS[d1] ?? DIGIT_COLORS[0],
    DIGIT_COLORS[d2] ?? DIGIT_COLORS[0],
    DIGIT_COLORS[multiplier] ?? DIGIT_COLORS[0],
    tolColor,
  ];
}

export function getLedPalette(colorName: string): { hex: string; emissive: string } {
  switch (colorName.toLowerCase()) {
    case 'green':
      return { hex: '#22c55e', emissive: '#4ade80' };
    case 'blue':
      return { hex: '#3b82f6', emissive: '#60a5fa' };
    case 'yellow':
      return { hex: '#eab308', emissive: '#facc15' };
    case 'orange':
      return { hex: '#f97316', emissive: '#fb923c' };
    case 'white':
      return { hex: '#f1f5f9', emissive: '#ffffff' };
    case 'red':
    default:
      return { hex: '#ef4444', emissive: '#f87171' };
  }
}

export function getPinColor(types: PinType[]): string {
  if (types.includes('power_out') || types.includes('power_in')) return '#ef4444';
  if (types.includes('ground')) return '#1e293b';
  if (types.includes('pwm')) return '#f59e0b';
  if (types.includes('analog')) return '#22c55e';
  if (types.includes('uart_tx') || types.includes('uart_rx') || types.includes('i2c_sda') || types.includes('i2c_scl')) {
    return '#a855f7';
  }
  if (types.includes('digital')) return '#38bdf8';
  return '#cbd5e1';
}

export function getDefaultWireColor(types: PinType[]): string {
  if (types.includes('power_out') || types.includes('power_in')) return '#ef4444';
  if (types.includes('ground')) return '#111827';
  if (types.includes('analog')) return '#22c55e';
  if (types.includes('pwm')) return '#f59e0b';
  if (types.includes('uart_tx') || types.includes('uart_rx')) return '#a855f7';
  return '#06b6d4';
}
