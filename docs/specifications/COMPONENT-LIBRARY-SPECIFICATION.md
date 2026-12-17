# Component Library Specification

**Owner Packages:** `packages/component-schema`, `component-library/`

---

## 1. Purpose

The Component Registry is a declarative, versioned, extensible catalog describing every microcontroller, sensor, actuator, display, passive part, and breadboard available in NEXTGEN Electronics Studio. Every subsystem (3D rendering, 2D editor, electrical validation, firmware toolchain mapping, simulation worker, AI assistant, and MCP server) resolves component metadata from this single registry.

---

## 2. Explicit Capability States

Every component MUST carry one of four explicit capability statuses:

| Status | Meaning | Permitted in Firmware Simulation? | UI Indicator |
| --- | --- | --- | --- |
| `SIMULATABLE` | Verified electrical & behavioral model linked to an active simulation engine. | Yes (full supported subset) | Green badge: *Simulatable* |
| `PARTIALLY_SIMULATABLE` | Core electrical/digital pins work, but advanced features (e.g. Wi-Fi radio, exact thermal drift) are unmodeled; limitations listed in `capabilityNotes`. | Yes (with explicit notice) | Amber badge: *Partial Simulation* |
| `VISUAL_ONLY` | 3D model, pins, and optional manual/visual animations exist, but no compiled-firmware peripheral model exists yet. | Visual mode only (ignored or warned in firmware mode) | Slate badge: *Visual Only* |
| `UNSUPPORTED` | Catalog reference entry for future roadmap; cannot be simulated. | No | Red/Gray badge: *Unsupported* |

---

## 3. Component Metadata Schema

Each component JSON in `component-library/<category>/<id>.json` conforms to `ComponentDefinition`:

```typescript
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
  avrPort?: { port: 'B' | 'C' | 'D'; bit: number }; // Optional MCU hardware mapping
  nominalVoltage?: number;
  maxVoltage?: number;
  maxCurrentMa?: number;
  position3d: [number, number, number]; // Local mm coordinates relative to component origin
  position2d: { x: number; y: number; side: 'left' | 'right' | 'top' | 'bottom' };
}

export interface ComponentDefinition {
  schemaVersion: '1.0.0';
  id: string;                           // e.g. 'mcu.arduino.uno_r3'
  name: string;
  category: ComponentCategory;
  description: string;
  manufacturer?: string;
  modelNumber?: string;
  capabilityStatus: CapabilityStatus;
  capabilityNotes?: string;
  supportedEngines: string[];           // e.g. ['avr8js']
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
    path: string;                       // Relative to assets/models/
    scale: [number, number, number];
    dimensionsMm: [number, number, number];
    isPlaceholder: boolean;
  };
  icon: string;
  documentation: string;
  simulationModelRef?: string;          // e.g. 'models/led-5mm'
}
```

---

## 4. Phased Component Rollout Matrix

### MVP Core Set (Phases 2–5) — Verified End-to-End
| Component ID | Name | Category | Target MVP Capability | Engine |
| --- | --- | --- | --- | --- |
| `mcu.arduino.uno_r3` | Arduino Uno R3 (ATmega328P) | microcontrollers | `SIMULATABLE` | `avr8js` |
| `breadboard.full_830` | Solderless Breadboard (830 Tie-Points) | breadboards | `SIMULATABLE` (internal bus connectivity) | `circuit-core` |
| `actuator.led.5mm` | 5mm Standard LED (Red/Green/Blue/Yellow) | actuators | `SIMULATABLE` | `avr8js` + LED model |
| `passive.resistor.through_hole` | Through-Hole Resistor (configurable Ohms) | passive-components | `SIMULATABLE` | `circuit-core` + Ohm's law check |
| `passive.pushbutton.tactile` | Tactile Push Button (4-pin SPST) | passive-components | `SIMULATABLE` | `avr8js` + digital input injection |
| `passive.potentiometer.10k` | Rotary Potentiometer (10kΩ) | passive-components | `SIMULATABLE` | `avr8js` ADC channel |

### Phase 6 Progressive Expansion
- **Microcontrollers:** Arduino Nano (`avr8js`), Arduino Mega 2560 (`avr8js` / QEMU AVR), ESP32 DevKit (`qemu-esp32`), Raspberry Pi Pico (`renode`), STM32 Nucleo/BluePill (`renode`).
- **Actuators:** RGB LED, Piezo Buzzer, SG90 Servo Motor (PWM pulse width), DC Motor + Driver, Relay, Stepper Motor, Fan.
- **Sensors:** HC-SR04 Ultrasonic (trigger/echo timing), DHT11/DHT22, PIR Motion, LDR, IR Sensor, TMP36/DS18B20, Soil Moisture, MPU-6050 (I2C), RFID RC522.
- **Displays:** LCD 16x2 / 20x4 (parallel/I2C), OLED SSD1306 (I2C), 7-Segment Display, LED Matrix.
- **Passives:** Capacitors, Diodes, NPN/PNP Transistors, Regulated DC Power Supplies (ngspice / digital hybrid).

Every Phase 6 component starts as `VISUAL_ONLY` until its peripheral simulation model and integration tests pass, at which point it is promoted to `PARTIALLY_SIMULATABLE` or `SIMULATABLE`.
