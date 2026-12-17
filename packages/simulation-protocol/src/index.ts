export type SimulationSessionState =
  | 'idle'
  | 'initialized'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'error';

export interface EngineCapabilities {
  engineId: string;
  displayName: string;
  license: string;
  supportedTargets: string[];
  supportsFirmwareExecution: boolean;
  supportsGpio: boolean;
  supportsPwm: boolean;
  supportsAdc: boolean;
  supportsUart: boolean;
  supportsI2c: boolean;
  supportsSpi: boolean;
  supportsAnalogSpice: boolean;
  requiresExternalBinary: boolean;
}

export interface GpioPinState {
  direction: 'input' | 'output';
  level: 0 | 1;
  pwmDuty?: number;
  voltage: number;
}

export interface PeripheralStateFrame {
  state: Record<string, number | boolean | string>;
  warnings?: string[];
}

export interface PeripheralInputEvent {
  instanceId: string;
  inputType: 'button_press' | 'button_release' | 'potentiometer_set' | 'sensor_value';
  value: number | boolean;
}

export type WorkerCommand =
  | {
      id: string;
      type: 'initialize';
      payload: {
        sessionId: string;
        boardId: string;
        mcu: string;
        clockHz: number;
        firmwareHexPath: string;
        circuitJson: unknown;
        componentDefsJson: unknown[];
        serialBaudRate: number;
      };
    }
  | { id: string; type: 'start' }
  | { id: string; type: 'pause' }
  | { id: string; type: 'resume' }
  | { id: string; type: 'stop' }
  | { id: string; type: 'reset' }
  | { id: string; type: 'serial_rx'; payload: { data: string } }
  | { id: string; type: 'inject_input'; payload: PeripheralInputEvent }
  | { id: string; type: 'ping'; timestampMs: number }
  | { id: string; type: 'dispose' };

export type WorkerEvent =
  | { type: 'ack'; commandId: string; ok: boolean; error?: string }
  | { type: 'pong'; timestampMs: number }
  | {
      type: 'status';
      sessionId: string;
      state: SimulationSessionState;
      simTimeUs: number;
      cycles: number;
    }
  | {
      type: 'state_frame';
      sessionId: string;
      simTimeUs: number;
      gpio: Record<string, GpioPinState>;
      peripherals: Record<string, PeripheralStateFrame>;
    }
  | {
      type: 'serial_tx';
      sessionId: string;
      simTimeUs: number;
      data: string;
    }
  | {
      type: 'diagnostic';
      sessionId: string;
      severity: 'info' | 'warning' | 'error';
      code: string;
      message: string;
    };
