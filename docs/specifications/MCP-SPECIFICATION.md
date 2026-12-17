# MCP Server & AI Assistant Specification

**MCP Server Location:** `apps/mcp-server/`  
**MCP SDK:** `@modelcontextprotocol/sdk` + `zod` (Local `stdio` transport)  
**Optional AI Provider:** Google Gemini API (`@google/genai`)

---

## 1. Architectural Principle: Zero Duplicate Logic

The MCP server MUST import and execute the exact same canonical schema, component registry, and circuit validation packages (`@nextgen/project-schema`, `@nextgen/circuit-schema`, `@nextgen/component-schema`, `@nextgen/simulation-protocol`) used by the desktop application. It must never re-implement circuit validation or maintain a second circuit data model.

---

## 2. Transport, Access Boundaries & Permissions

- **Transport (MVP):** Local `stdio` transport launched by an MCP client (such as Antigravity or Claude/IDE MCP hosts) with an explicit workspace root argument:
  ```text
  node apps/mcp-server/dist/index.js --workspace "<approved-projects-dir>"
  ```
- **Path Confinement:** Every file operation is canonicalized and verified to stay strictly within `--workspace`. Absolute path escapes, `..` traversal, and arbitrary shell execution are prohibited.
- **Read-Only vs. Mutating Separation:**
  - Read-only tools (`list_boards`, `search_components`, `validate_circuit`, `get_simulation_state`, `read_serial_output`, `read_gpio_state`) execute immediately within rate/size limits.
  - Mutating tools (`create_project`, `add_component`, `connect_pins`, `generate_code`) support `dryRun: true` previews by default or require an explicit `--allow-write` flag / user approval token when invoked in guarded mode.
- **No Shell Execution:** MCP never exposes an arbitrary command-execution tool.

---

## 3. Initial MCP Tool Catalog (Phase 7A)

| Tool Name | Mode | Inputs (Zod Validated) | Output |
| --- | --- | --- | --- |
| `list_boards` | Read-Only | `{ filterCapability?: CapabilityStatus }` | Board catalog with FQBN, MCU, pins, and simulation capabilities. |
| `search_components` | Read-Only | `{ query?: string, category?: ComponentCategory, capability?: CapabilityStatus }` | Matching component definitions from `component-library/`. |
| `create_project` | Mutating | `{ name, boardComponentId, description?, dryRun? }` | Validated portable project directory + `project.json` + `circuit.json`. |
| `add_component` | Mutating | `{ projectPath, componentId, label?, transform3d?, properties?, dryRun? }` | Updated canonical `circuit.json` + validation summary. |
| `connect_pins` | Mutating | `{ projectPath, from: PinRef, to: PinRef, color?, dryRun? }` | Updated connection + immediate `validateCircuit()` diagnostics. |
| `validate_circuit` | Read-Only | `{ projectPath }` | Deterministic `ValidationIssue[]` + netlist summary. |
| `generate_code` | Proposal / Mutating | `{ projectPath, targetFile, promptOrSpec, apply?: false }` | Proposed C/C++ firmware diff + board pin check (returns proposal without silent overwrite unless explicitly approved). |

### Future Simulation MCP Tools (Phase 7B)
- `compile_firmware`, `start_simulation`, `pause_simulation`, `stop_simulation`, `get_simulation_state`, `read_serial_output`, `read_gpio_state`, `inject_sensor_input`, `debug_simulation`.

---

## 4. In-App AI Assistant (Optional Gemini Provider)

- **Provider Interface (`AiProvider`):** Decouples UI from model vendor; initial implementation uses Google's official `@google/genai` SDK (`gemini-2.5-flash` / configurable model).
- **Offline Graceful Degradation:** If no API key is stored in Windows Credential Manager or network access is disabled, the AI panel clearly displays an offline/unconfigured state while 100% of core electronics design, compilation, and simulation features remain unaffected.
- **Mandatory Change Approval Flow:**
  1. AI receives sanitized canonical `project.json`, `circuit.json`, validation issues, and active firmware file.
  2. AI explains proposed changes in plain language.
  3. Application displays a structured diff (code diff and/or circuit component/wire diff) and runs `validateCircuit()` on the proposed state.
  4. User explicitly clicks **Apply Changes** (or **Discard**); AI never silently overwrites project files.
