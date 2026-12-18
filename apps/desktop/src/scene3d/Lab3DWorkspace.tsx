import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  Cable,
  Camera,
  Eye,
  EyeOff,
  GitFork,
  Plus,
  RotateCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  MVP_COMPONENT_CATALOG,
  getComponentDefinition,
  type ComponentCategory,
} from '@nextgen/component-schema';
import type { CircuitDocument, PinReference } from '@nextgen/circuit-schema';
import { CapabilityBadge } from '../components/CapabilityBadge';
import { MiniSchematicSvg } from '../features/firmware/MiniSchematicSvg';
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

const DEVICE_CATEGORIES: Array<{ id: 'all' | ComponentCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'microcontrollers', label: 'MCU' },
  { id: 'sensors', label: 'Sensors' },
  { id: 'actuators', label: 'Actuators' },
  { id: 'passive-components', label: 'Passive' },
  { id: 'breadboards', label: 'Boards' },
];

const WIRE_SWATCHES: Array<{ id: string; label: string; color: string }> = [
  { id: 'auto', label: 'Auto', color: 'linear-gradient(135deg,#06b6d4,#ef4444,#22c55e)' },
  { id: '#06b6d4', label: 'Cyan (Signal)', color: '#06b6d4' },
  { id: '#ef4444', label: 'Red (5V/VCC)', color: '#ef4444' },
  { id: '#1e293b', label: 'Black (GND)', color: '#1e293b' },
  { id: '#f97316', label: 'Orange (PWM)', color: '#f97316' },
  { id: '#22c55e', label: 'Green', color: '#22c55e' },
  { id: '#eab308', label: 'Yellow', color: '#eab308' },
  { id: '#a855f7', label: 'Purple (Analog)', color: '#a855f7' },
];

function getHardwareSwatch(componentId: string): string {
  if (componentId === 'mcu.arduino.uno_r3') return '#007580';
  if (componentId === 'mcu.espressif.esp32_devkit') return '#1e293b';
  if (componentId.startsWith('breadboard.')) return '#e2e8f0';
  if (componentId.startsWith('sensors.')) return '#1444a3';
  if (componentId.includes('servo')) return '#2563eb';
  if (componentId.includes('led')) return '#ef4444';
  if (componentId.includes('resistor')) return '#d97706';
  return '#06b6d4';
}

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
    wireToolActive,
    wireColor,
    showPinMarkers,
    simMode,
    simState,
    simTimeUs,
    simGpio,
    simPeripherals,
    selectComponent,
    selectConnection,
    togglePinMarkers,
    toggleWireTool,
    setWireColor,
    addComponentToCircuit,
    moveComponent3d,
    commitCircuitSnapshotForUndo,
    rotateComponentY,
    removeComponent,
    removeConnection,
    handlePinClick,
    connectPinsDirect,
    cancelWiring,
    setGridSnapMm,
  } = useStudioStore();

  const [isDraggingComponent, setIsDraggingComponent] = useState(false);
  const [hoveredPin, setHoveredPin] = useState<PinReference | null>(null);
  const [showPalette, setShowPalette] = useState(!compact);
  const [showMiniSchematic, setShowMiniSchematic] = useState(true);
  const [deviceSearch, setDeviceSearch] = useState('');
  const [deviceCategory, setDeviceCategory] = useState<'all' | ComponentCategory>('all');
  const [quickFrom, setQuickFrom] = useState('');
  const [quickTo, setQuickTo] = useState('');
  const [presetRequest, setPresetRequest] = useState<{
    preset: CameraPreset;
    nonce: number;
  }>({ preset: 'iso', nonce: 0 });
  const dragSnapshotRef = useRef<CircuitDocument | null>(null);

  useEffect(() => {
    setShowPalette(!compact);
  }, [compact]);

  const filteredCatalog = useMemo(() => {
    const q = deviceSearch.trim().toLowerCase();
    return MVP_COMPONENT_CATALOG.filter((comp) => {
      if (deviceCategory !== 'all' && comp.category !== deviceCategory) return false;
      if (!q) return true;
      return (
        comp.name.toLowerCase().includes(q) ||
        comp.description.toLowerCase().includes(q) ||
        comp.id.toLowerCase().includes(q)
      );
    });
  }, [deviceCategory, deviceSearch]);

  // Flat list of all connectable pins (including breadboard rails & strips!) for Quick Pin Connector
  const allPinOptions = useMemo(() => {
    if (!activeWorkspace) return [];
    const opts: Array<{ value: string; label: string; instanceId: string; pinId: string }> = [];
    for (const comp of activeWorkspace.circuit.components) {
      const def = getComponentDefinition(comp.componentId);
      if (!def) continue;
      for (const pin of def.pins) {
        opts.push({
          value: `${comp.instanceId}::${pin.pinId}`,
          label: `${comp.label} (${def.name.split(' ')[0]}) · ${pin.label}`,
          instanceId: comp.instanceId,
          pinId: pin.pinId,
        });
      }
    }
    return opts;
  }, [activeWorkspace]);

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
        if (wiringFromPin || wireToolActive) cancelWiring();
        else {
          selectComponent(null);
          selectConnection(null);
        }
      } else if (e.key.toLowerCase() === 'w' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        toggleWireTool();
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
    wireToolActive,
    cancelWiring,
    toggleWireTool,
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

  const handleQuickWireConnect = () => {
    if (!quickFrom || !quickTo || quickFrom === quickTo) return;
    const [fromInst, fromPin] = quickFrom.split('::');
    const [toInst, toPin] = quickTo.split('::');
    if (!fromInst || !fromPin || !toInst || !toPin) return;
    connectPinsDirect(
      { instanceId: fromInst, pinId: fromPin },
      { instanceId: toInst, pinId: toPin }
    );
    setQuickFrom('');
    setQuickTo('');
  };

  return (
    <div className="flex h-full min-h-[380px] gap-2">
      {/* Add Device & Hardware Palette Drawer */}
      {showPalette && (
        <div className="studio-surface flex w-60 shrink-0 flex-col rounded-lg border overflow-hidden shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-800">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                Add Devices
              </div>
              <div className="text-[10px] text-slate-500">
                Click + or drag onto 3D workbench
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPalette(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              aria-label="Hide device palette"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Search & Category Filter */}
          <div className="space-y-1.5 border-b border-slate-200 p-2 dark:border-slate-800">
            <div className="flex items-center gap-1.5 rounded border border-slate-300 px-2 py-1 text-[11px] dark:border-slate-700">
              <Search className="h-3 w-3 text-slate-400 shrink-0" />
              <input
                value={deviceSearch}
                onChange={(e) => setDeviceSearch(e.target.value)}
                placeholder="Search Arduino, ESP32, LED..."
                className="w-full bg-transparent outline-none placeholder:text-slate-400"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {DEVICE_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setDeviceCategory(cat.id)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                    deviceCategory === cat.id
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {filteredCatalog.map((comp) => (
              <div
                key={comp.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-nextgen-component', comp.id);
                }}
                className="group rounded-lg border border-slate-200 bg-slate-50/80 p-2 transition-all hover:border-cyan-500/60 dark:border-slate-800 dark:bg-slate-950/80"
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-6 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: getHardwareSwatch(comp.id) }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold leading-tight">{comp.name}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {comp.pins.length} pins
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addComponentToCircuit(comp.id)}
                    title={`Add ${comp.name} to workbench`}
                    className="inline-flex shrink-0 items-center gap-0.5 rounded bg-cyan-600 px-1.5 py-1 text-[10px] font-semibold text-white hover:bg-cyan-500"
                  >
                    <Plus className="h-3 w-3" />
                    Add
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-1">
                  <CapabilityBadge status={comp.capabilityStatus} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main 3D Viewport Container */}
      <div className="flex min-w-0 flex-1 flex-col rounded-lg border border-slate-300 bg-slate-900 overflow-hidden dark:border-slate-800">
        {/* Prominent Primary 3D Workbench Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-800 bg-slate-950/95 px-2.5 py-1.5 text-[11px] text-slate-200">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Unmistakable + Add Device Button */}
            <button
              type="button"
              onClick={() => setShowPalette((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                showPalette
                  ? 'bg-cyan-600 text-white shadow-xs'
                  : 'bg-cyan-500/20 text-cyan-300 hover:bg-cyan-600 hover:text-white'
              }`}
              title="Open Hardware Device Palette to place MCUs, sensors, LEDs, servos & passives"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Device
            </button>

            {/* Unmistakable Wire Tool (W) Button */}
            <button
              type="button"
              onClick={() => toggleWireTool()}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                wireToolActive || wiringFromPin
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-600 hover:text-white'
              }`}
              title="Toggle Wire Tool (Shortcut: W) — highlights all pins and opens Quick Pin Connector"
            >
              <Cable className="h-3.5 w-3.5" />
              {wireToolActive || wiringFromPin ? 'Wiring ON' : 'Add Wire (W)'}
            </button>

            <div className="mx-0.5 h-4 w-px bg-slate-700" />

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

            <select
              value={gridSnapMm}
              onChange={(e) => void setGridSnapMm(Number(e.target.value))}
              title="3D Grid Snap Pitch"
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-200"
            >
              <option value={1.27}>1.27mm</option>
              <option value={2.54}>2.54mm</option>
              <option value={5.0}>5.0mm</option>
            </select>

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

            <button
              type="button"
              onClick={() => setShowMiniSchematic((v) => !v)}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                showMiniSchematic ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800 text-slate-400'
              }`}
              title="Toggle Floating 2D Circuit Schematic Mini-Window"
            >
              <GitFork className="h-3 w-3" />
              Schematic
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
                  Rotate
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
          </div>
        </div>

        {/* Interactive Wire Tool Bar + 2-Click Quick Pin Connector */}
        {(wireToolActive || wiringFromPin) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-slate-900/95 px-3 py-2 text-[11px] text-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                <Cable className="h-3.5 w-3.5" />
                {wiringFromPin
                  ? `From ${wiringFromPin.instanceId}.${wiringFromPin.pinId} → click target glowing pin`
                  : 'Click any glowing pin on a board/sensor, or use Quick Connect:'}
              </span>

              {/* Wire Color Picker */}
              <div className="flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5">
                <span className="text-[10px] text-slate-400 mr-0.5">Color:</span>
                {WIRE_SWATCHES.map((sw) => (
                  <button
                    key={sw.id}
                    type="button"
                    title={sw.label}
                    onClick={() => setWireColor(sw.id)}
                    className={`h-3.5 w-3.5 rounded-full border transition-transform ${
                      wireColor === sw.id
                        ? 'scale-125 border-white ring-1 ring-cyan-400'
                        : 'border-slate-600'
                    }`}
                    style={{ background: sw.color }}
                  />
                ))}
              </div>
            </div>

            {/* 2-Click Pin-to-Pin Quick Wire Builder */}
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={quickFrom}
                onChange={(e) => setQuickFrom(e.target.value)}
                aria-label="Wire source pin"
                className="max-w-[155px] rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-200"
              >
                <option value="">From pin...</option>
                {allPinOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <span className="text-slate-400">→</span>
              <select
                value={quickTo}
                onChange={(e) => setQuickTo(e.target.value)}
                aria-label="Wire target pin"
                className="max-w-[155px] rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-200"
              >
                <option value="">To pin...</option>
                {allPinOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleQuickWireConnect}
                disabled={!quickFrom || !quickTo || quickFrom === quickTo}
                className="rounded bg-emerald-600 px-2 py-0.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                Connect
              </button>
              <button
                type="button"
                onClick={cancelWiring}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                title="Exit Wire Tool (Esc)"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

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
            <ambientLight intensity={0.72} />
            <hemisphereLight args={['#f8fafc', '#1e293b', 0.6]} />
            <directionalLight
              position={[120, 190, 110]}
              intensity={1.45}
              castShadow
              shadow-mapSize-width={2048}
              shadow-mapSize-height={2048}
              shadow-camera-left={-220}
              shadow-camera-right={220}
              shadow-camera-top={220}
              shadow-camera-bottom={-220}
            />
            <directionalLight position={[-100, 90, -120]} intensity={0.5} />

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
                wireToolActive={wireToolActive || Boolean(wiringFromPin)}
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
                onPinHover={setHoveredPin}
              />
            ))}

            {/* Canonical 3D Jumper Wires + Live Elastic Preview */}
            <WireLayer3D
              components={circuit.components}
              connections={circuit.connections}
              selectedConnectionId={selectedConnectionId}
              wiringFromPin={wiringFromPin}
              hoveredPin={hoveredPin}
              activeWireColor={wireColor}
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

          {/* Floating Corner SCHEMATIC Mini-Window (inspired by clean interactive lab UX) */}
          {showMiniSchematic && (
            <div className="absolute bottom-9 right-2.5 z-10 w-56 overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950/90 shadow-xl backdrop-blur-sm">
              <div className="flex items-center justify-between border-b border-slate-800 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <GitFork className="h-3 w-3 text-cyan-400" />
                  Schematic
                </span>
                <button
                  type="button"
                  onClick={() => setShowMiniSchematic(false)}
                  aria-label="Hide schematic overlay"
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="p-1.5">
                <MiniSchematicSvg
                  circuit={circuit}
                  lightMode={theme === 'light'}
                  className="h-28 w-full"
                />
              </div>
            </div>
          )}

          {/* Subtle Bottom Controls Legend */}
          <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-slate-950/75 px-2.5 py-1 font-mono text-[10px] text-slate-300 backdrop-blur-sm">
            Drag: Move (Snap {gridSnapMm}mm) • R: Rotate • W: Wire Tool • Right-Drag: Pan • Scroll: Zoom
          </div>
        </div>
      </div>
    </div>
  );
}
