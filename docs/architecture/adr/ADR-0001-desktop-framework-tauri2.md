# ADR-0001: Desktop Framework Selection — Tauri 2 + Rust + React 19 / TypeScript

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
NEXTGEN Electronics Studio requires an installable, offline-first Windows 10/11 desktop engineering application with low baseline memory overhead, strong process isolation for compilers and hardware simulators, native filesystem/SQLite/keyring access, and native `.exe` (NSIS) and `.msi` (WiX) installers — without introducing a heavy JVM runtime (such as Spring Boot) or Electron's bundled Chromium overhead.

## Decision
Adopt **Tauri 2** with a **Rust** native host backend (`apps/desktop/src-tauri`) and a **React 19 + TypeScript 5 + Vite 6 + Zustand 5 + Tailwind CSS 4** frontend rendered via Windows' pre-installed Microsoft Edge WebView2 Runtime.

## Consequences
- **Positive:** Small installer footprint, native Windows Job Object subprocess control, safe Rust path sandboxing, zero mandatory runtime dependencies (WebView2 159.x is already present on Windows 11), and first-class NSIS + MSI bundling.
- **Negative / Prerequisite:** Development builds on Windows require installing **Rust (`stable-x86_64-pc-windows-msvc`)** and **Microsoft Visual Studio C++ Build Tools (MSVC + Windows SDK)** prior to compiling `src-tauri`.
