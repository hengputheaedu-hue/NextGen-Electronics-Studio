# Third-Party Open-Source Notices — NEXTGEN Electronics Studio

NEXTGEN Electronics Studio uses only **permissive open-source libraries** inside its compiled desktop application binary and maintains strict **external-process isolation boundaries** for any copyleft tools.

## Core Bundled Dependencies (Permissive Licenses)

| Component | License | Purpose |
| --- | --- | --- |
| Tauri 2 (`tauri`, `tauri-plugin-*`) | Apache-2.0 / MIT | Desktop application host & Windows NSIS bundler |
| React 19, React DOM, React Router | MIT | Desktop IDE user interface |
| Three.js, `@react-three/fiber`, `@react-three/drei` | MIT | Interactive 3D Electronics Laboratory |
| `@xyflow/react` | MIT | Synchronized 2D Circuit Designer |
| Monaco Editor (`monaco-editor`) | MIT | Offline-bundled C/C++ Firmware IDE |
| Zustand, Lucide Icons, Tailwind CSS, Zod | MIT / ISC | State management, icons, styling, schema validation |
| `rusqlite` (bundled SQLite 3) & `rusqlite_migration` | MIT / Public Domain | Local SQLite persistence & migrations |
| `avr8js` (Uri Shaked / Wokwi open-source core) | MIT | ATmega328P AVR8 instruction-set & peripheral simulation |
| `@modelcontextprotocol/sdk` | MIT | Standalone local stdio Model Context Protocol server |
| `keyring`, `reqwest`, `serde`, `thiserror`, `chrono`, `uuid`, `tracing` | MIT / Apache-2.0 | OS Credential Manager, optional HTTPS client, serialization, logging |

## External Standalone Tools (Never Linked — Separate Subprocess Boundary Only)

- **Arduino CLI (`arduino-cli`)** — GNU General Public License v3.0 (GPL-3.0). Invoked strictly as an independent external CLI executable installed on the user's machine; never linked or imported into NEXTGEN Electronics Studio binaries. Source: https://github.com/arduino/arduino-cli
- **Espressif QEMU (`qemu-system-xtensa`)** *(Optional Phase 6 adapter)* — GNU General Public License v2.0 (GPL-2.0) / Apache-2.0. Invoked strictly as an independent external executable when installed by the user.
- **Renode** *(Optional Phase 6 adapter)* — MIT License. External process adapter for STM32 / RP2040.
- **ngspice** *(Optional Phase 6 adapter)* — Modified BSD License. External process adapter for analog SPICE circuits.
