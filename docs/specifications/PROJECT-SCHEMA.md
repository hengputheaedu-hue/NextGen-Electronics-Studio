# Project Schema Specification (`project.json`)

**Schema Version:** `1.0.0`  
**Owner Package:** `packages/project-schema`

---

## 1. Portable Project Directory Layout

Every user project is stored as a self-contained, path-independent directory:

```text
<Project-Slug>/
├── project.json              # Canonical project metadata, board target, firmware & sim config
├── circuit.json              # Canonical circuit instances, pins, 3D/2D coordinates, and wires
├── firmware/
│   ├── src/
│   │   └── main.cpp          # Primary firmware entry point (or <project>.ino adapter)
│   ├── include/              # Project headers
│   └── libraries/            # Local project-scoped libraries
├── assets/
│   └── custom-models/        # Optional user-imported GLB models (relative paths only)
├── simulation/
│   └── configuration.json    # Saved simulation profiles, clock/baud, virtual stimuli
├── documentation/
│   └── notes.md              # Optional user documentation
└── logs/
    ├── build.log             # Latest compiler output
    └── simulation.log        # Latest simulation diagnostics
```

### Portability Rules
- All file references inside `project.json` and `circuit.json` MUST be **relative POSIX-style paths** (`firmware/src/main.cpp`), never absolute Windows paths (`C:\...`).
- Moving or zipping/unzipping the project directory to another Windows machine must open cleanly without path repair.

---

## 2. Canonical `project.json` Structure

```json
{
  "schemaVersion": "1.0.0",
  "projectId": "0194f0c2-7b4d-7e8a-9c12-44a8e910b3a1",
  "name": "Arduino Uno LED Blink",
  "description": "Basic GPIO pin 13 LED blink with serial output.",
  "createdAt": "2026-12-18T00:00:00Z",
  "updatedAt": "2026-12-18T00:00:00Z",
  "appVersion": "0.1.0",
  "board": {
    "componentId": "mcu.arduino.uno_r3",
    "fqbn": "arduino:avr:uno",
    "architecture": "avr",
    "mcu": "atmega328p",
    "clockHz": 16000000,
    "logicVoltage": 5.0
  },
  "firmware": {
    "toolchain": "arduino-cli",
    "entryFile": "firmware/src/main.cpp",
    "sourceFiles": [
      "firmware/src/main.cpp"
    ],
    "includeDirs": [
      "firmware/include"
    ],
    "libraries": [],
    "buildFlags": []
  },
  "simulation": {
    "defaultMode": "firmware",
    "preferredEngine": "avr8js",
    "capabilities": {
      "firmwareExecution": true,
      "gpio": true,
      "uartSerial": true,
      "pwm": true,
      "adc": true,
      "analogSpice": false
    },
    "serialBaudRate": 9600,
    "configFile": "simulation/configuration.json"
  },
  "circuitFile": "circuit.json",
  "tags": ["arduino", "beginner", "gpio"]
}
```

---

## 3. Canonical `circuit.json` Structure

Defined in `packages/circuit-schema` and consumed identically by the 3D Laboratory, 2D Circuit Editor, Validator, Simulation Engine, AI Assistant, and MCP Server:

```json
{
  "schemaVersion": "1.0.0",
  "units": "mm",
  "components": [
    {
      "instanceId": "mcu-1",
      "componentId": "mcu.arduino.uno_r3",
      "label": "U1",
      "transform3d": {
        "position": [0, 0, 0],
        "rotation": [0, 0, 0]
      },
      "position2d": { "x": 120, "y": 160 },
      "properties": {},
      "locked": false
    },
    {
      "instanceId": "res-1",
      "componentId": "passive.resistor.through_hole",
      "label": "R1",
      "transform3d": {
        "position": [85, 10, 20],
        "rotation": [0, 0, 0]
      },
      "position2d": { "x": 420, "y": 140 },
      "properties": {
        "resistanceOhms": 220,
        "tolerancePercent": 5,
        "powerRatingWatts": 0.25
      },
      "locked": false
    },
    {
      "instanceId": "led-1",
      "componentId": "actuator.led.5mm",
      "label": "D1",
      "transform3d": {
        "position": [110, 10, 20],
        "rotation": [0, 0, 0]
      },
      "position2d": { "x": 580, "y": 140 },
      "properties": {
        "color": "red",
        "forwardVoltage": 2.0,
        "maxCurrentMa": 20
      },
      "locked": false
    }
  ],
  "connections": [
    {
      "connectionId": "wire-1",
      "from": { "instanceId": "mcu-1", "pinId": "D13" },
      "to": { "instanceId": "res-1", "pinId": "A" },
      "netName": "NET_D13",
      "color": "#ef4444",
      "waypoints3d": [],
      "signalType": "digital"
    },
    {
      "connectionId": "wire-2",
      "from": { "instanceId": "res-1", "pinId": "B" },
      "to": { "instanceId": "led-1", "pinId": "ANODE" },
      "netName": "NET_LED_A",
      "color": "#f97316",
      "waypoints3d": [],
      "signalType": "digital"
    },
    {
      "connectionId": "wire-3",
      "from": { "instanceId": "led-1", "pinId": "CATHODE" },
      "to": { "instanceId": "mcu-1", "pinId": "GND_1" },
      "netName": "GND",
      "color": "#111827",
      "waypoints3d": [],
      "signalType": "ground"
    }
  ]
}
```

---

## 4. Schema Versioning & Migration Policy

- Semantic Versioning (`MAJOR.MINOR.PATCH`):
  - `PATCH`: Documentation or optional metadata clarifications.
  - `MINOR`: Additive optional fields with deterministic defaults.
  - `MAJOR`: Breaking structural changes requiring an explicit deterministic migrator in `packages/project-schema/src/migrations/`.
- Before opening a project with an older `schemaVersion`, the Project Management Service backs up `project.json` and `circuit.json` to `.backups/` and upgrades in memory before user save.
- All files are validated at load and save time using **Zod** schemas (TypeScript) and **serde** structs (Rust).
