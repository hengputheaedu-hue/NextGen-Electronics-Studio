# Firmware Toolchain & IDE Specification

**IDE Editor:** `monaco-editor` + `@monaco-editor/react` (100% offline Vite `?worker` bundle)  
**MVP Compiler Toolchain:** External `arduino-cli` subprocess (`arduino:avr:uno`)  
**Future Toolchains:** PlatformIO Core (Apache-2.0), ESP-IDF, ARM GCC (`arm-none-eabi-gcc`)

---

## 1. Offline Monaco Firmware IDE

- **Zero CDN Requests:** `@monaco-editor/react` is configured with `loader.config({ monaco })` using locally installed `monaco-editor` and Vite `?worker` modules.
- **Features:**
  - C/C++ syntax highlighting, bracket matching, find/replace, minimap, dark/light theme sync.
  - Project file explorer scoped strictly to `<project>/firmware/` (`src/`, `include/`, `libraries/`).
  - Multi-tab editor with dirty-state indicators, `Ctrl+S` save, and starter code templates (e.g. Arduino Uno Blink + Serial, Button Input, Analog Read).
  - Inline squiggle diagnostics mapped from real compiler stderr/JSON errors (`file`, `line`, `column`, `severity`, `message`).

---

## 2. Firmware Compilation Service (`apps/desktop/src-tauri/src/toolchain/`)

### 2.1 Toolchain Adapter Contract

Microcontrollers do not share a single build pipeline. Each toolchain implements a Rust `FirmwareToolchain` trait:
- `detect() -> ToolchainStatus` (checks binary availability, version, installed board cores)
- `list_installed_boards() -> Vec<BoardTarget>`
- `compile(request: CompileRequest, progress_tx: Sender<BuildLogEvent>) -> Result<CompileArtifact, BuildError>`

### 2.2 Arduino CLI Adapter (MVP)

- **Licensing & Process Isolation:** Because `arduino-cli` is licensed under **GPL-3.0**, NEXTGEN Electronics Studio **never links** its Go packages. Instead, Rust detects and invokes a standalone external `arduino-cli.exe` binary via `std::process::Command` (no shell interpolation). See [ADR-0005](../architecture/adr/ADR-0005-firmware-toolchain-and-gpl-isolation.md).
- **Sketch Layout Bridge:** `arduino-cli` expects an `.ino` sketch folder matching the folder name. When compiling `firmware/src/main.cpp` (or `.ino`), the Toolchain Manager prepares a clean temporary build staging directory inside `<project>/.build/sketch/` copying project sources and headers without mutating the user's `firmware/src/` tree.
- **Exact Invocation Shape:**
  ```text
  arduino-cli compile
    --fqbn arduino:avr:uno
    --output-dir <project>/.build/out
    --build-path <project>/.build/cache
    --format json
    --warnings all
    <project>/.build/sketch
  ```
- **Outputs Captured:**
  - Compiled Intel HEX: `<project>/.build/out/<sketch>.ino.hex` (loaded into `avr8js` simulation worker)
  - ELF binary with debug symbols: `<project>/.build/out/<sketch>.ino.elf`
  - Flash & RAM usage metrics parsed from `arduino-cli` JSON output
  - Authentic compiler stdout/stderr streamed line-by-line to the Build Output panel.
- **No Fake Builds:** If `arduino-cli` or the `arduino:avr` core is missing, the UI clearly reports the missing toolchain and directs the user to the **Hardware / Toolchain Manager** screen with exact installation guidance.

### 2.3 Safety Controls
- Hard compilation timeout (default: `120 seconds`, configurable).
- Cancellation support via Job Object termination if the user cancels a build or closes the project.
- Build environment variables sanitized; compilation paths verified inside project boundary.

---

## 3. Initial Verified Arduino Uno Example

```cpp
#include <Arduino.h>

void setup() {
    pinMode(13, OUTPUT);
    Serial.begin(9600);
}

void loop() {
    digitalWrite(13, HIGH);
    Serial.println("LED ON");
    delay(1000);
    digitalWrite(13, LOW);
    Serial.println("LED OFF");
    delay(1000);
}
```
