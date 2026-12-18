import { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  Camera,
  Eye,
  EyeOff,
  Plus,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { MVP_COMPONENT_CATALOG } from '@nextgen/component-schema';
import type { CircuitDocument } from '@nextgen/circuit-schema';
import { CapabilityBadge } from '../components/CapabilityBadge';
import { useStudioStore } from '../stores/useStudioStore';
import { ComponentNode3D } from './ComponentNode3D';
import { WireLayer3D } from './WireLayer3D';

type CameraPreset = 'iso' | 'top' | 'front';

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  iso: { pos: [110, 125, 145], target: [10, 4, 0] },
  top: { pos: [10, 220, 0.01], target: [10, 0, 0] },
  front: { pos: [10, 45, 195], target: [10, 8, 0] },
};

function CameraRig({
  presetRequest,
  orbitEnabled,
}: {
  presetRequest: { preset: CameraPreset; nonce: number };
  orbitEnabled: boolean;
}) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();

  useEffect(() => {
    const cfg = CAMERA_PRESETS[presetRequest.preset];
    camera.position.set(...cfg.pos);
    if (controlsRef.current) {
      controlsRef.current.target.set(...cfg.target);
      controlsRef.current.update();
    }
  }, [presetRequest, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={orbitEnabled}
      enableDamping
      dampingFactor={0.08}
      minDistance={30}
      maxDistance={500}
      maxPolarAngle={Math.PI / 2 - 0.03}
    />
  );
}

export function Lab3DWorkspace({ compact = false }: { compact?: boolean } = {}) {
  const {
    activeWorkspace,
    theme,
    gridSnapMm,
    selectedInstanceId,
    selectedConnectionId,
    wiringFromPin,
    showPinMarkers,
    simMode,
    simState,
    simTimeUs,
    simGpio,
    simPeripherals,
    selectComponent,
    selectConnection,
    togglePinMarkers,
    addComponentToCircuit,
    moveComponent3d,
    commitCircuitSnapshotForUndo,
    rotateComponentY,
    removeComponent,
    removeConnection,
    handlePinClick,
    cancelWiring,
    setGridSnapMm,
  } = useStudioStore();

  const [isDraggingComponent, setIsDraggingComponent] = useState(false);
  const [showPalette, setShowPalette] = useState(!compact);
  const [presetRequest, setPresetRequest] = useState<{
    preset: CameraPreset;
    nonce: number;
  }>({ preset: 'iso', nonce: 0 });
  const dragSnapshotRef = useRef<CircuitDocument | null>(null);

  useEffect(() => {
    setShowPalette(!compact);
  }, [compact]);

  // Keyboard shortcuts specific to 3D manipulation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (wiringFromPin) cancelWiring();
        else {
          selectComponent(null);
          selectConnection(null);
        }
      } else if (e.key.toLowerCase() === 'r' && selectedInstanceId && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        rotateComponentY(selectedInstanceId, 90);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedInstanceId) {
          e.preventDefault();
          removeComponent(selectedInstanceId);
        } else if (selectedConnectionId) {
          e.preventDefault();
          removeConnection(selectedConnectionId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedInstanceId,
    selectedConnectionId,
    wiringFromPin,
    cancelWiring,
    selectComponent,
    selectConnection,
    rotateComponentY,
    removeComponent,
    removeConnection,
  ]);

  if (!activeWorkspace) return null;

  const circuit = activeWorkspace.circuit;

  const triggerPreset = (preset: CameraPreset) => {
    setPresetRequest((prev) => ({ preset, nonce: prev.nonce + 1 }));
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const componentId = e.dataTransfer.getData('application/x-nextgen-component');
    if (!componentId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 180;
    const nz = ((e.clientY - rect.top) / rect.height - 0.5) * 120;
    addComponentToCircuit(componentId, [nx, 0, nz]);
  };

  return (
    <div className="flex h-full min-h-[380px] gap-2">
      {/* Left Component Placement Palette (collapsible in split mode) */}
      {showPalette && (
        <div className="flex w-52 shrink-0 flex-col rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-200 px-3 py-2 dark:border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Component Palette
          </div>
          <div className="text-[10px] text-slate-500">
            Click or drag onto the 3D bench
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {MVP_COMPONENT_CATALOG.map((comp) => (
            <div
              key={comp.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-nextgen-component', comp.id);
              }}
              className="group rounded border border-slate-200 bg-slate-50 p-2 transition-colors hover:border-cyan-500/60 dark:border-slate-800 dark:bg-slate-950"
            >
              <div className="flex items-start justify-between gap-1">
                <div className="text-xs font-semibold leading-tight">{comp.name}</div>
                <button
                  type="button"
                  onClick={() => addComponentToCircuit(comp.id)}
                  title={`Place ${comp.name}`}
                  className="rounded bg-cyan-600/15 p-1 text-cyan-700 hover:bg-cyan-600 hover:text-white dark:text-cyan-300"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-1">
                <CapabilityBadge status={comp.capabilityStatus} />
                <span className="font-mono text-[10px] text-slate-500">
                  {comp.pins.length} pins
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Main 3D Viewport Container */}
      <div className="flex min-w-0 flex-1 flex-col rounded-lg border border-slate-300 bg-slate-900 overflow-hidden dark:border-slate-800">
        {/* 3D Viewport HUD Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/95 px-3 py-1.5 text-[11px] text-slate-200">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowPalette((v) => !v)}
              className={`rounded px-2 py-0.5 ${
                showPalette ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title="Toggle Component Palette"
            >
              Parts
            </button>
            <Camera className="h-3.5 w-3.5 text-cyan-400" />
            {(['iso', 'top', 'front'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => triggerPreset(preset)}
                className="rounded bg-slate-800 px-2 py-0.5 uppercase hover:bg-slate-700"
              >
                {preset}
              </button>
            ))}

            <div className="mx-1 h-3.5 w-px bg-slate-700" />

            <label className="flex items-center gap-1 text-slate-400">
              <span>Snap:</span>
              <select
                value={gridSnapMm}
                onChange={(e) => void setGridSnapMm(Number(e.target.value))}
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-slate-200"
              >
                <option value={1.27}>1.27mm</option>
                <option value={2.54}>2.54mm</option>
                <option value={5.0}>5.0mm</option>
              </select>
            </label>

            <button
              type="button"
              onClick={togglePinMarkers}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                showPinMarkers ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-400'
              }`}
              title="Toggle 3D Pin Anchors"
            >
              {showPinMarkers ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Pins
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {selectedInstanceId && (
              <>
                <button
                  type="button"
                  onClick={() => rotateComponentY(selectedInstanceId, 90)}
                  className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 hover:bg-slate-700"
                  title="Rotate 90° (R)"
                >
                  <RotateCw className="h-3 w-3" />
                  Rotate 90°
                </button>
                <button
                  type="button"
                  onClick={() => removeComponent(selectedInstanceId)}
                  className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-rose-300 hover:bg-rose-500/30"
                  title="Delete Selected (Del)"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              </>
            )}
            {selectedConnectionId && (
              <button
                type="button"
                onClick={() => removeConnection(selectedConnectionId)}
                className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-rose-300 hover:bg-rose-500/30"
              >
                <Trash2 className="h-3 w-3" />
                Delete Wire
              </button>
            )}
            {wiringFromPin && (
              <div className="inline-flex items-center gap-1.5 rounded border border-cyan-500/50 bg-cyan-500/15 px-2 py-0.5 text-cyan-200">
                <span>
                  Wiring: {wiringFromPin.instanceId}.{wiringFromPin.pinId} → click target pin
                </span>
                <button type="button" onClick={cancelWiring} aria-label="Cancel wiring">
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Interactive Three.js / React Three Fiber Canvas */}
        <div
          className="relative min-h-0 flex-1"
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleCanvasDrop}
        >
          <Canvas
            shadows
            dpr={[1, 2]}
            camera={{ position: [110, 125, 145], fov: 42, near: 1, far: 3000 }}
            onPointerMissed={() => {
              selectComponent(null);
              selectConnection(null);
            }}
          >
            <color
              attach="background"
              args={[
                theme === 'blueprint'
                  ? '#061326'
                  : theme === 'dark'
                    ? '#090f1d'
                    : '#e2e8f0',
              ]}
            />

            {/* Studio Engineering Lighting Rig */}
            <ambientLight intensity={0.65} />
            <hemisphereLight args={['#f8fafc', '#1e293b', 0.55]} />
            <directionalLight
              position={[120, 190, 110]}
              intensity={1.35}
              castShadow
              shadow-mapSize-width={2048}
              shadow-mapSize-height={2048}
              shadow-camera-left={-220}
              shadow-camera-right={220}
              shadow-camera-top={220}
              shadow-camera-bottom={-220}
            />
            <directionalLight position={[-100, 90, -120]} intensity={0.45} />

            {/* ESD Lab Workbench Surface */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.25, 0]} receiveShadow>
              <planeGeometry args={[800, 800]} />
              <meshStandardMaterial
                color={
                  theme === 'blueprint'
                    ? '#091b34'
                    : theme === 'dark'
                      ? '#0f172a'
                      : '#cbd5e1'
                }
                roughness={0.92}
                metalness={0.04}
              />
            </mesh>

            {/* Metric 2.54 mm / 25.4 mm Engineering Grid */}
            <Grid
              args={[400, 400]}
              position={[0, -0.1, 0]}
              cellSize={2.54}
              cellThickness={0.5}
              cellColor={
                theme === 'blueprint'
                  ? '#133056'
                  : theme === 'dark'
                    ? '#1e293b'
                    : '#94a3b8'
              }
              sectionSize={25.4}
              sectionThickness={1.0}
              sectionColor={
                theme === 'blueprint'
                  ? '#1e4b85'
                  : theme === 'dark'
                    ? '#334155'
                    : '#64748b'
              }
              fadeDistance={420}
              infiniteGrid
            />

            <CameraRig presetRequest={presetRequest} orbitEnabled={!isDraggingComponent} />

            {/* Canonical Circuit Components */}
            {circuit.components.map((instance) => (
              <ComponentNode3D
                key={instance.instanceId}
                instance={instance}
                selected={selectedInstanceId === instance.instanceId}
                showPinMarkers={showPinMarkers}
                wiringFromPin={wiringFromPin}
                simPeripheralState={simPeripherals[instance.instanceId]?.state}
                pin13High={simGpio.D13?.level === 1}
                onSelect={() => selectComponent(instance.instanceId)}
                onDragStart={() => {
                  dragSnapshotRef.current = structuredClone(circuit);
                  setIsDraggingComponent(true);
                }}
                onDragMove={(pos) => moveComponent3d(instance.instanceId, pos, false)}
                onDragEnd={() => {
                  if (dragSnapshotRef.current) {
                    commitCircuitSnapshotForUndo(dragSnapshotRef.current);
                    dragSnapshotRef.current = null;
                  }
                  setIsDraggingComponent(false);
                }}
                onPinClick={handlePinClick}
              />
            ))}

            {/* Canonical 3D Jumper Wires */}
            <WireLayer3D
              components={circuit.components}
              connections={circuit.connections}
              selectedConnectionId={selectedConnectionId}
              onSelectConnection={selectConnection}
            />
          </Canvas>

          {/* Live Simulation Telemetry Overlay inside 3D Viewport */}
          <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-2 rounded-md border border-slate-700/80 bg-slate-950/85 px-2.5 py-1 font-mono text-[10px] text-slate-200 backdrop-blur-sm">
            <span
              className={`h-2 w-2 rounded-full ${
                simState === 'running'
                  ? 'bg-emerald-400 animate-pulse'
                  : simState === 'paused'
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
              }`}
            />
            <span className="uppercase font-semibold">{simState}</span>
            <span className="text-slate-400">
              {simMode === 'firmware' ? 'AVR8' : 'VISUAL'}
            </span>
            {simTimeUs > 0 && (
              <span className="text-cyan-300">{(simTimeUs / 1000).toFixed(0)} ms</span>
            )}
            {simGpio.D13 && (
              <span
                className={
                  simGpio.D13.level === 1 ? 'text-amber-300 font-bold' : 'text-slate-400'
                }
              >
                D13:{simGpio.D13.level === 1 ? 'HIGH' : 'LOW'}
              </span>
            )}
          </div>

          {/* Subtle Bottom Controls Legend */}
          <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-slate-950/75 px-2.5 py-1 font-mono text-[10px] text-slate-300 backdrop-blur-sm">
            Drag Component: Move (Snap {gridSnapMm}mm) • R: Rotate 90° • Click Pins: Wire • Right-Drag: Pan • Scroll: Zoom
          </div>
        </div>
      </div>
    </div>
  );
}
