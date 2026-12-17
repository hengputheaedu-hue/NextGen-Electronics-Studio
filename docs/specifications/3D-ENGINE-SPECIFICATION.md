# 3D Engine Specification — Interactive 3D Electronics Laboratory

**Stack:** Three.js + `@react-three/fiber` v9 + `@react-three/drei` v10 (React 19 compatible)  
**Location:** `apps/desktop/src/scene3d/`, `assets/models/`

---

## 1. Coordinate System & Scale

- **Units:** `1 Three.js world unit = 1 millimeter (mm)` (standard PCB/breadboard metric engineering scale; e.g. breadboard pitch = `2.54 mm`, Arduino Uno R3 = `68.6 mm × 53.4 mm`).
- **Axes:** Right-handed Y-up (`X`: right, `Y`: vertical elevation above workbench, `Z`: forward toward user).
- **Grid Snapping:** Configurable snap intervals: `2.54 mm` (0.1" breadboard pitch, default), `1.27 mm`, `5.0 mm`, or free placement.

---

## 2. Scene Architecture

```text
3D Laboratory Canvas (<Canvas shadows dpr={[1, 2]}>)
├── LightingRig            # Neutral lab ambient + key directional shadow light + studio environment
├── CameraController       # OrbitControls (orbit/pan/zoom), preset views (Top, Iso, Front), smooth reset
├── WorkbenchGrid          # Infinite engineering grid with 2.54mm minor & 25.4mm major divisions
├── ComponentLayer         # Renders every CircuitComponent from canonical Zustand store
│   ├── ModelInstance      # Loaded GLB mesh (cached via useGLTF) + PBR material clones for sim state
│   ├── SelectionGizmo     # Bounding highlight + XZ translate / 90° Y-rotate transform handles
│   └── PinAnchors         # Interactive hoverable/clickable pin markers with tooltip labels
├── WireLayer              # Smooth Catmull-Rom / Manhattan 3D jumper tubes connecting exact world pin positions
└── SimulationVisualBridge # Subscribes to transient sim store (non-React re-render hot path via refs)
```

---

## 3. Interaction Requirements

1. **Placement:** Drag component from Left Sidebar Component Library onto the 3D workbench plane (raycasted against `Y = 0` or top face of breadboards with `2.54 mm` pin snapping).
2. **Selection & Multi-Selection:** Click to select component or wire; properties sync immediately to Right Sidebar Inspector.
3. **Move & Rotate:** Drag on workbench plane with grid snap; press `R` to rotate `90°` around Y-axis; `Delete` removes selected component and cleans up attached wires via undoable command.
4. **Pin Selection & Wiring:** Clicking a pin enters wire-creation mode with a live preview curve to the cursor; clicking a target pin creates a canonical `Connection` in `circuit.json` and triggers electrical validation.
5. **Interactive Simulation Controls in 3D:** During active simulation, users can click tactile push buttons (press/hold), drag potentiometer knobs, or adjust sensor sliders to inject real inputs into the simulation worker.
6. **Undo / Redo:** All placement, transform, property, and wiring actions use immutable command snapshots in the canonical workspace store.

---

## 4. 3D Asset & Model Standards

- **Format:** Binary glTF (`.glb`), Draco/meshopt-compressed when beneficial, embedded PBR textures (`<= 1024px`).
- **Placeholder Policy:** Geometric procedural/primitive meshes are permitted **only** during Phase 2 scaffolding and must be flagged `isPlaceholder: true` in the component definition. Major MVP hardware (Arduino Uno R3, 830-point breadboard, 5mm LED, axial resistor with color bands, tactile button, potentiometer) will be built as detailed realistic GLB/procedural PBR assemblies with accurate `2.54 mm` pin headers.
- **Triangle Budgets:**
  - Simple passive (resistor, LED, button): `< 1,500` triangles
  - Breadboard: `< 8,000` triangles (instanced tie-point grid)
  - Microcontroller board (Arduino Uno, ESP32): `< 15,000` triangles

---

## 5. Performance & Frame-Rate Optimization

- **Zero React Re-Renders on 60 Hz Sim Ticks:** Live simulation updates (LED brightness/emissive intensity, servo shaft angle, LCD canvas texture) mutate Three.js `MeshStandardMaterial` / `Object3D` refs inside `useFrame()` reading from a mutable transient state buffer updated by Tauri events.
- **Instancing & Caching:** Repeated pins, breadboard holes, and wire end-caps use `InstancedMesh`; GLB geometries are loaded once and cloned cleanly.
- **Target Hardware:** Smooth interactive frame rate (`>= 45–60 FPS`) on integrated Intel/AMD GPUs common on Windows 10/11 laptops.
