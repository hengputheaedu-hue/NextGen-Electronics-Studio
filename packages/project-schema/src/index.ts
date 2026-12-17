export type SimulationMode = 'firmware' | 'visual';

export interface BoardConfiguration {
  componentId: string;
  fqbn: string;
  architecture: string;
  mcu: string;
  clockHz: number;
  logicVoltage: number;
}

export interface FirmwareConfiguration {
  toolchain: 'arduino-cli' | 'platformio' | 'custom';
  entryFile: string;
  sourceFiles: string[];
  includeDirs: string[];
  libraries: string[];
  buildFlags: string[];
}

export interface SimulationCapabilitiesSummary {
  firmwareExecution: boolean;
  gpio: boolean;
  uartSerial: boolean;
  pwm: boolean;
  adc: boolean;
  analogSpice: boolean;
}

export interface SimulationConfiguration {
  defaultMode: SimulationMode;
  preferredEngine: string;
  capabilities: SimulationCapabilitiesSummary;
  serialBaudRate: number;
  configFile: string;
}

export interface ProjectDocument {
  schemaVersion: '1.0.0';
  projectId: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  appVersion: string;
  board: BoardConfiguration;
  firmware: FirmwareConfiguration;
  simulation: SimulationConfiguration;
  circuitFile: string;
  tags: string[];
}
