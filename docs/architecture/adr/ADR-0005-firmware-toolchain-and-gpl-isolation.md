# ADR-0005: Firmware Toolchain Strategy & GPLv3 Process Isolation

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
Arduino Uno C/C++ firmware must compile authentically using `arduino-cli` (`avr-gcc` toolchain). However, `arduino-cli` is licensed under **GNU GPLv3** (with an optional commercial license from Arduino). Linking or embedding `arduino-cli` Go packages into NEXTGEN Electronics Studio would trigger strong copyleft requirements across the entire application.

## Decision
1. Never link, embed, or modify `arduino-cli` inside NEXTGEN Electronics Studio's binaries.
2. Invoke `arduino-cli` strictly as a **standalone external CLI subprocess** via `std::process::Command` (with explicit argument arrays, zero shell evaluation, and Windows Job Object lifecycle management), parsing its official `--format json` output.
3. Treat `arduino-cli` as a user-installed or user-consented external toolchain managed through the **Hardware / Toolchain Manager** screen, including clear GPLv3 attribution notices if a distribution ever bundles an unmodified standalone installer alongside the app.
4. Design the Rust `FirmwareToolchain` trait to support **PlatformIO Core (Apache-2.0)** and board-specific toolchains (ESP-IDF, ARM GCC) in Phase 6 without coupling to Arduino CLI.

## Consequences
- **Positive:** Authentic `avr-gcc` compilation and real diagnostics while maintaining clean legal and process boundaries.
- **Negative:** Users must have `arduino-cli` and the `arduino:avr` board core installed locally (one-time online install, then 100% offline compilation).
