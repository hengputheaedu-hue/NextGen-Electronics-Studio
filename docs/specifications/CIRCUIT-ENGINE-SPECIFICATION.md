# Circuit Engine Specification — Hybrid 2D/3D Model & Validation

**Owner Packages:** `packages/circuit-schema`  
**2D UI Library:** `@xyflow/react` v12+ (React 19 compatible)

---

## 1. Single Canonical Circuit Model

The 2D Circuit Editor and 3D Laboratory are two **projections** of one canonical `CircuitDocument`:

- **Component Instances:** Shared `instanceId`, `componentId`, `label`, and electrical `properties`. Each instance holds both `transform3d` (for 3D scene) and `position2d` (for 2D schematic canvas).
- **Connections (Wires):** Defined strictly by logical pin endpoints `{ instanceId, pinId } <-> { instanceId, pinId }`, never inferred solely from visual wire overlap in 3D space.
- **Breadboard Internal Connectivity:** Breadboard tie-points expose explicit internal bus groups (power rails `+`/`-` and 5-hole terminal strips `a-e`, `f-j`). When a component pin snaps into or connects to a breadboard hole, the netlist resolver merges all pins sharing the same breadboard bus into one electrical net.

---

## 2. Electrical Netlist Builder

Before validation or simulation, `buildNetlist(circuit, registry)` computes an undirected electrical graph:

1. Creates nodes for every `{ instanceId, pinId }`.
2. Adds edges for every explicit `Connection` in `circuit.connections`.
3. Adds internal edges for breadboard bus strips and closed switches/buttons.
4. Computes connected components (`ElectricalNet[]`), classifying each net by attached power sources (`VCC_5V`, `VCC_3V3`), ground (`GND`), MCU GPIO drivers, and passive/load pins.

---

## 3. Independent Validation Engine (`validateCircuit`)

The validation engine runs purely in TypeScript (`packages/circuit-schema/src/validator.ts`) with zero React or DOM dependencies, so it can be invoked identically by the UI, unit tests, simulation pre-flight, AI assistant, and MCP server.

### Validation Rules (MVP)

| Rule Code | Severity | Condition |
| --- | --- | --- |
| `INVALID_COMPONENT_REF` | `error` | Instance references an unknown `componentId`. |
| `INVALID_PIN_REF` | `error` | Wire references a `pinId` not present on the target component. |
| `SELF_LOOP_WIRE` | `warning` | Wire connects a pin directly to itself. |
| `DUPLICATE_CONNECTION` | `warning` | Two wires connect the exact same pair of pins. |
| `POWER_GROUND_SHORT` | `error` | A `power_out` pin (e.g. `5V`, `3.3V`) shares a direct zero-resistance net with `ground` (`GND`). |
| `POWER_RAIL_CONFLICT` | `error` | Two incompatible voltage rails (e.g. `5V` and `3.3V`) are directly shorted together. |
| `OVER_VOLTAGE_PIN` | `error` | Net nominal voltage exceeds a connected pin's `maxVoltage` (e.g. 5V driving a 3.3V-max non-tolerant pin). |
| `LED_MISSING_RESISTOR` | `warning` | LED anode/cathode connected directly between a GPIO/power pin and ground with no series current-limiting resistor. |
| `LED_REVERSE_POLARITY` | `warning` | LED cathode tied directly to high power rail and anode to ground (will not illuminate). |
| `FLOATING_MCU_GND` | `warning` | Active peripherals exist in circuit with no common `GND` reference to the microcontroller. |
| `UNSIMULATABLE_COMPONENT` | `info` / `warning` | Component with `VISUAL_ONLY` or `UNSUPPORTED` capability present when launching Firmware Simulation mode. |

Errors block firmware simulation startup; warnings and info diagnostics are surfaced clearly in the Diagnostics panel and highlighted in both 2D and 3D views.

---

## 4. 2D Circuit Editor (`@xyflow/react`)

- Each `CircuitComponent` projects to a custom React Flow node displaying component name, reference designator (`U1`, `R1`, `D1`), capability badge, and color-coded typed `<Handle>` pins.
- Each `Connection` projects to an orthogonal/smooth-step edge colored by signal type (`#ef4444` power/digital, `#111827` ground, `#3b82f6` UART/I2C, `#22c55e` analog) with live validation error styling.
- Creating, deleting, or reconnecting an edge dispatches directly to the canonical Zustand store, updating 3D wires instantaneously.
