export type Vec3 = [number, number, number];

export type SignalType =
  | 'power'
  | 'ground'
  | 'digital'
  | 'analog'
  | 'pwm'
  | 'uart'
  | 'i2c'
  | 'spi'
  | 'passive';

export interface PinReference {
  instanceId: string;
  pinId: string;
}

export interface CircuitComponentInstance {
  instanceId: string;
  componentId: string;
  label: string;
  transform3d: {
    position: Vec3;
    rotation: Vec3;
  };
  position2d: {
    x: number;
    y: number;
  };
  properties: Record<string, string | number | boolean>;
  locked: boolean;
}

export interface CircuitConnection {
  connectionId: string;
  from: PinReference;
  to: PinReference;
  netName?: string;
  color: string;
  waypoints3d: Vec3[];
  signalType: SignalType;
}

export interface CircuitDocument {
  schemaVersion: '1.0.0';
  units: 'mm';
  components: CircuitComponentInstance[];
  connections: CircuitConnection[];
}

export type ValidationSeverity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
  code: string;
  severity: ValidationSeverity;
  message: string;
  instanceIds?: string[];
  connectionIds?: string[];
  pinRefs?: PinReference[];
}
