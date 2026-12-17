# Simulation Engine Specification

**Owner Directories:** `simulation/`, `packages/simulation-protocol/`

---

## 1. Core Simulation Philosophy

NEXTGEN Electronics Studio enforces a strict distinction between two modes displayed prominently in the toolbar and status bar:

1. **Firmware Simulation Mode (Real Execution):** Compiles user C/C++ firmware into a target binary (`.hex` / `.elf`), loads it into a compatible hardware simulation engine running in an **isolated child process**, executes real CPU instructions, evaluates peripheral models, and drives 3D visuals + Serial Monitor + GPIO Inspector from authentic hardware events.
2. **Visual Simulation Mode (Demonstration Only):** Allows manual toggling of visual states and animations for components marked `VISUAL_ONLY` or quick wiring demos. Clearly badged **"VISUAL MODE — NOT EXECUTING FIRMWARE"**.

---

## 2. Common Simulation Adapter Contract

Every simulation backend implements `SimulationEngineAdapter` (defined in `packages/simulation-protocol`):

```typescript
export interface EngineCapabilities {
  engineId: string;
  displayName: string;
  license: string;
  supportedTargets: string[];        // e.g. ['mcu.arduino.uno_r3']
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

export interface SimulationEngineAdapter {
  readonly capabilities: EngineCapabilities;
  initialize(config: SimulationInitConfig): Promise<void>;
  start(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
  reset(): Promise<void>;
  readState(): Promise<SimulationStateSnapshot>;
  readGPIO(): Promise<Record<string, GpioPinState>>;
  readSerialOutput(): Promise<string>;
  writeSerialInput(data: string): Promise<void>;
  injectInput(input: PeripheralInputEvent): Promise<void>;
  dispose(): Promise<void>;
}
```

*(Note: Compilation is owned by the Firmware Compilation Service prior to worker launch, keeping compilation and execution cleanly decoupled while orchestrated together by the Simulation Session Supervisor.)*

---

## 3. Simulation Engine Evaluation & Roadmap

| Engine | Architecture / Scope | License | Offline? | Integration Strategy | Target Phase |
| --- | --- | --- | --- | --- | --- |
| **`avr8js`** | ATmega328P / AVR8 (Arduino Uno, Nano, Mega): CPU, GPIO PORTB/C/D, Timers 0/1/2, PWM, USART, 10-bit ADC, PCINT | **MIT** | 100% Offline | **Primary MVP Engine.** Runs inside isolated Node.js worker (`simulation/workers/avr8-worker`) supervised by Rust over NDJSON stdio. | **Phase 5 (MVP)** |
| **Renode** | 32-bit ARM Cortex-M (STM32, RP2040/Pico), RISC-V, multi-node IoT | **MIT** | 100% Offline | External process adapter (`RenodeAdapter`) communicating via Renode monitor/socket IPC. | **Phase 6** |
| **Espressif QEMU** | ESP32 / ESP32-S3 / ESP32-C3 Xtensa & RISC-V | **GPLv2** (+ Apache-2.0 models) | 100% Offline | Strictly separate user-installed/external binary (`QemuEsp32Adapter`) over stdio/TCP — never linked (preserves GPL boundary). | **Phase 6** |
| **ngspice** | Analog circuits (RC/RLC, transistors, op-amps, DC/transient SPICE) | **Modified BSD** | 100% Offline | Isolated worker subprocess (`NgspiceAdapter`) invoked for analog subcircuits. | **Phase 6** |
| **simavr / QEMU AVR** | Secondary AVR8 verification | **GPLv3 / GPLv2** | 100% Offline | Optional external process adapter only (not bundled in MVP due to `avr8js` MIT superiority on Windows). | Optional |
| **Wokwi Platform** | Proprietary cloud/VS Code sim engine | **Commercial / Pro Subscription** | Partial (periodic online check) | **Rejected** for core offline engine due to licensing & offline constraints. Open-source MIT `avr8js` library is adopted instead. | Rejected |

---

## 4. MVP Architecture: Isolated `avr8js` Worker Process

1. **Process Launch:** Rust `SimulationSupervisor` spawns `node <worker_bundle.mjs>` inside a Windows Job Object with memory ceiling (`--max-old-space-size=256`) and clean stdin/stdout NDJSON channels.
2. **Firmware Loading:** Worker parses the compiled Intel HEX file (`arduino-cli` output) into ATmega328P flash memory (`Uint16Array`, 32 KB).
3. **Circuit & Peripheral Binding:**
   - Worker consumes the canonical netlist from `InitializeSessionRequest`.
   - Maps Arduino Uno pins (`D0–D13`, `A0–A5`) to ATmega328P ports (`PORTD`, `PORTB`, `PORTC`) and ADC channels.
   - Binds connected MVP peripheral models (`simulation/models/`):
     - **Resistor + LED model:** Computes circuit path from GPIO pin through series resistance to ground; calculates forward current `I = max(0, (V_pin - V_f) / R)`, sets LED state (`on/off`, normalized brightness `0.0–1.0`, over-current warning if `I > maxCurrentMa` or `R == 0`).
     - **Push Button model:** Drives connected MCU pin `HIGH`/`LOW` (respecting internal `INPUT_PULLUP` register state in `PORTx` when `DDRx == 0`).
     - **Potentiometer model:** Maps knob position (`0.0–1.0`) to `0V–5V` analog input on `AVRADC`.
     - **USART0 Serial:** Streams TX bytes immediately as `serial_output` events and accepts RX bytes from the Serial Monitor.
4. **Deterministic Stepping & Event Throttling:**
   - Executes fixed CPU cycle chunks (`16 MHz` virtual clock aligned to wall-clock time or step mode).
   - Coalesces GPIO/visual state frames to at most `60 Hz` so high-frequency PWM (`490 Hz / 980 Hz`) computes duty-cycle brightness in the worker instead of flooding IPC.
5. **Crash & Timeout Recovery:** If the worker exits unexpectedly or becomes unresponsive to heartbeat pings (`5s`), Rust terminates the Job Object, emits `sim://error`, and transitions UI cleanly to `stopped` without freezing the app.
