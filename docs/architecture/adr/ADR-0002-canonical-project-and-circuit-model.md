# ADR-0002: Single Canonical Project & Circuit Model

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
The application exposes a 3D Electronics Laboratory, a 2D Circuit Editor, an Electrical Validator, a Simulation Engine, an AI Assistant, and an MCP Server. Maintaining separate 3D and 2D circuit models leads to wiring drift, mismatched validation results, and brittle synchronization.

## Decision
Define a single versioned canonical schema in `packages/project-schema` (`project.json`) and `packages/circuit-schema` (`circuit.json`). Each component instance carries both `transform3d` (mm coordinates/rotation) and `position2d` (schematic coordinates), while electrical connections reference logical `{ instanceId, pinId }` pairs only. Both the 3D scene and the `@xyflow/react` 2D editor subscribe to the exact same canonical Zustand store slice and invoke the exact same UI-independent validation engine.

## Consequences
- **Positive:** Eliminates 2D/3D state divergence; enables MCP tools, AI proposals, unit tests, and simulation workers to share 100% identical electrical semantics.
- **Negative:** Requires disciplined contract updates (`packages/*`) whenever adding new component or pin metadata fields.
