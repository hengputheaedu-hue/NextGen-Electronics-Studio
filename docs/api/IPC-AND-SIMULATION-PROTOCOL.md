# IPC & Simulation Protocol Specification

**Owner Package:** `packages/simulation-protocol`

---

## 1. Communication Layers

1. **WebView <-> Rust Host (Tauri 2 IPC):**
   - Request/Response: Typed `invoke<T>(command, payload)` returning `Result<T, StudioError>`.
   - Asynchronous Streaming: Tauri events (`build://log`, `build://status`, `sim://status`, `sim://state`, `sim://gpio`, `sim://serial`, `sim://error`).
2. **Rust Simulation Supervisor <-> Isolated Simulation Worker (NDJSON over stdio):**
   - One UTF-8 JSON object per newline (`\n`).
   - Rust writes `WorkerCommand` lines to child `stdin`; worker writes `WorkerEvent` lines to `stdout`; diagnostic stderr lines are captured into `logs/simulation.log`.

---

## 2. Standard Error Contract (`StudioError`)

```json
{
  "code": "TOOLCHAIN_NOT_FOUND",
  "message": "arduino-cli executable was not found in PATH or configured settings.",
  "details": { "expectedBinary": "arduino-cli.exe" },
  "recoverable": true
}
```

---

## 3. Rust -> Simulation Worker Commands (`stdin` NDJSON)

```typescript
export type WorkerCommand =
  | {
      id: string;
      type: 'initialize';
      payload: {
        sessionId: string;
        boardId: string;
        mcu: 'atmega328p';
        clockHz: number;
        firmwareHexPath: string;
        circuit: CircuitDocument;
        componentDefs: ComponentDefinition[];
        serialBaudRate: number;
      };
    }
  | { id: string; type: 'start' }
  | { id: string; type: 'pause' }
  | { id: string; type: 'resume' }
  | { id: string; type: 'stop' }
  | { id: string; type: 'reset' }
  | { id: string; type: 'serial_rx'; payload: { data: string } }
  | {
      id: string;
      type: 'inject_input';
      payload: {
        instanceId: string;
        inputType: 'button_press' | 'button_release' | 'potentiometer_set' | 'sensor_value';
        value: number | boolean;
      };
    }
  | { id: string; type: 'ping'; timestampMs: number }
  | { id: string; type: 'dispose' };
```

---

## 4. Simulation Worker -> Rust Events (`stdout` NDJSON)

```typescript
export type WorkerEvent =
  | { type: 'ack'; commandId: string; ok: boolean; error?: string }
  | { type: 'pong'; timestampMs: number }
  | {
      type: 'status';
      sessionId: string;
      state: 'initialized' | 'running' | 'paused' | 'stopped' | 'error';
      simTimeUs: number;
      cycles: number;
    }
  | {
      type: 'state_frame';
      sessionId: string;
      simTimeUs: number;
      gpio: Record<string, { direction: 'input' | 'output'; level: 0 | 1; pwmDuty?: number; voltage: number }>;
      peripherals: Record<string, { state: Record<string, number | boolean | string>; warnings?: string[] }>;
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
```

---

## 5. Backpressure & Frame Rate Policy

- `state_frame` emissions are coalesced inside the worker at `<= 60 Hz` (`16.67 ms` window) so rapid MCU pin toggling (e.g. PWM or bit-banging) never saturates stdio or WebView IPC.
- `serial_tx` chunks are flushed on newline or every `20 ms` (max `4 KB` per event).
- Rust applies a bounded ring buffer on incoming events and gracefully throttles UI updates if WebView lags.
