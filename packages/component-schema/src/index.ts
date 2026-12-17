export type CapabilityStatus =
  | 'SIMULATABLE'
  | 'PARTIALLY_SIMULATABLE'
  | 'VISUAL_ONLY'
  | 'UNSUPPORTED';

export type ComponentCategory =
  | 'microcontrollers'
  | 'sensors'
  | 'displays'
  | 'actuators'
  | 'passive-components'
  | 'breadboards';

export type PinType =
  | 'digital'
  | 'analog'
  | 'pwm'
  | 'power_out'
  | 'power_in'
  | 'ground'
  | 'uart_tx'
  | 'uart_rx'
  | 'i2c_sda'
  | 'i2c_scl'
  | 'spi_mosi'
  | 'spi_miso'
  | 'spi_sck'
  | 'spi_ss'
  | 'passive';

export interface PinDefinition {
  pinId: string;
  label: string;
  types: PinType[];
  avrPort?: { port: 'B' | 'C' | 'D'; bit: number };
  nominalVoltage?: number;
  maxVoltage?: number;
  maxCurrentMa?: number;
  position3d: [number, number, number];
  position2d: {
    x: number;
    y: number;
    side: 'left' | 'right' | 'top' | 'bottom';
  };
}

export interface ComponentDefinition {
  schemaVersion: '1.0.0';
  id: string;
  name: string;
  category: ComponentCategory;
  description: string;
  manufacturer?: string;
  modelNumber?: string;
  capabilityStatus: CapabilityStatus;
  capabilityNotes?: string;
  supportedEngines: string[];
  toolchainTarget?: {
    fqbn: string;
    architecture: string;
    mcu: string;
    clockHz: number;
  };
  electrical: {
    operatingVoltage?: number;
    minVoltage?: number;
    maxVoltage?: number;
    forwardVoltage?: number;
    maxCurrentMa?: number;
    defaultResistanceOhms?: number;
  };
  defaultProperties: Record<string, string | number | boolean>;
  pins: PinDefinition[];
  model3d: {
    path: string;
    scale: [number, number, number];
    dimensionsMm: [number, number, number];
    isPlaceholder: boolean;
  };
  icon: string;
  documentation: string;
  simulationModelRef?: string;
}
