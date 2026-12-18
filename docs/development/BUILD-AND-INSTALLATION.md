# Build and Installation Guide (Windows 10 / 11 x64)

---

## 1. Development Environment Prerequisites

### Verified Present on Current Machine (2026-12-18)
- **OS:** Windows 11 (NT 10.0.26100.9711, 24H2, AMD64)
- **Disk Space:** ~70.67 GB free on `C:\`
- **Git:** `2.56.1.windows.1`
- **Node.js / npm:** `v26.14.0` / `11.21.3`
- **Microsoft Edge WebView2 Runtime:** `159.0.4402.55`
- **Visual Studio C++ Build Tools:** `Visual Studio Build Tools 2022` (`17.14.38010.16`) + Windows SDK `10.0.26100.0`
- **Rust Toolchain:** `rustup 1.29.3`, `rustc 1.100.1`, `cargo 1.100.1` (`x86_64-pc-windows-msvc`)

> **Windows Smart App Control / Application Control Note:** Local Rust/Tauri development runs unsigned binaries generated during compilation (`build.rs`, `cargo test`, `tauri dev`). If Windows reports `An Application Control policy has blocked this file`, ensure Windows Security Smart App Control or WDAC allows local developer builds.

### Required Before Phase 1 (Fresh Windows Machines)
1. **Microsoft Visual Studio C++ Build Tools**
   - Download from [visualstudio.microsoft.com/visual-cpp-build-tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/).
   - Select workload: **Desktop development with C++** (includes MSVC v143+ toolset and Windows 10/11 SDK).
2. **Rust Toolchain (`rustup`)**
   - Download and run `rustup-init.exe` from [rust-lang.org/tools/install](https://www.rust-lang.org/tools/install).
   - Accept default `stable-x86_64-pc-windows-msvc` target.
   - Verify in a new PowerShell session:
     ```powershell
     rustc --version
     cargo --version
     ```

### Required Before Phase 4 (Real Arduino Firmware Compilation)
3. **Arduino CLI (`arduino-cli`)**
   - Install via official release binary or `winget install ArduinoSA.CLI`.
   - Install the AVR board core (one-time online setup; afterwards compiles 100% offline):
     ```powershell
     arduino-cli core update-index
     arduino-cli core install arduino:avr
     arduino-cli core list
     ```

### Optional (Phase 6 Extended Hardware Simulation)
- **Renode** (MIT): Windows release from Antmicro for STM32 / RP2040 simulation.
- **Espressif QEMU** (GPLv2): Official Espressif QEMU release for ESP32 simulation.
- **ngspice** (BSD): Official Windows binary for analog SPICE simulation.

---

## 2. Installing Dependencies & Running Locally *(Available Starting Phase 1)*

```powershell
# 1. Install workspace JavaScript/TypeScript dependencies
npm install

# 2. Build shared schema packages
npm run build:packages

# 3. Run unit tests (TypeScript)
npm test

# 4. Run Rust backend tests
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml

# 5. Launch desktop application in development mode
npm run tauri:dev
```

---

## 3. Building the Signed Windows Installer & One-Click Updates

NEXTGEN Electronics Studio uses Tauri 2's **NSIS installer** (`-setup.exe`) combined with **`tauri-plugin-updater`** (Ed25519 signature verification + Windows `passive` in-place upgrades).

### Local Signed Installer Build
Keep your private signing key strictly outside Git (generated at `%USERPROFILE%\.tauri\nextgen-electronics-studio.key`):

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = "$env:USERPROFILE\.tauri\nextgen-electronics-studio.key"
npm run tauri:build
```

Generated artifacts in `apps/desktop/src-tauri/target/release/bundle/nsis/`:
- **Installer:** `NEXTGEN Electronics Studio_<version>_x64-setup.exe`
- **Updater Signature:** `NEXTGEN Electronics Studio_<version>_x64-setup.exe.sig`

### Publishing a One-Click Update
1. Bump `"version"` in `apps/desktop/src-tauri/tauri.conf.json`, `apps/desktop/src-tauri/Cargo.toml`, and `apps/desktop/package.json`.
2. Run the signed build above.
3. Generate the signed release manifest `latest.json`:
   ```powershell
   node scripts/generate-latest-json.mjs --notes "Phase X release highlights"
   ```
4. Upload both the `-setup.exe` installer and `latest.json` to your GitHub Release (or update server configured in `tauri.conf.json`).
5. Installed users simply click **Update** in the top toolbar (or **Check for Updates** in About) -> **Install Update & Restart** for a one-click in-place upgrade.
