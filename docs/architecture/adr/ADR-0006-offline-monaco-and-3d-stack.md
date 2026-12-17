# ADR-0006: Offline Monaco Bundling & React 19 / 3D Compatibility Alignment

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
By default, `@monaco-editor/react` downloads Monaco scripts from jsDelivr CDN, which violates offline-first desktop requirements. Additionally, React Three Fiber is a custom React reconciler whose major version must match React's major version.

## Decision
1. **React & 3D Alignment:** Pair **React 19** with **`@react-three/fiber` v9**, **`@react-three/drei` v10**, latest `three`, and **`@xyflow/react` v12+**. Never mix React 19 with `@react-three/fiber` v8.
2. **Offline Monaco Configuration:** Install `monaco-editor` locally and initialize `@monaco-editor/react` via `loader.config({ monaco })` plus Vite `?worker` imports (`editor.worker?worker`, `json.worker?worker`, etc.) before mounting React, ensuring zero CDN network requests. Split `monaco-core` into a dedicated Vite manual chunk for fast startup.
3. **Monorepo Tooling:** Use native **npm workspaces** (Node 26 / npm 11 already installed) paired with Cargo for Rust, avoiding extra global package manager prerequisites.

## Consequences
- **Positive:** Verified offline IDE startup, clean React 19 compatibility across R3F/Drei/React Flow, and zero extra global Node tooling required on Windows.
- **Negative:** Local Monaco bundling increases desktop bundle size slightly (~4–6 MB compressed), which is well within acceptable bounds for an offline engineering IDE.
