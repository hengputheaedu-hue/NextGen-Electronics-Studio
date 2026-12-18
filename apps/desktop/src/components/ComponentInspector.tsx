import { Lock, RotateCw, Trash2, Unlock } from 'lucide-react';
import { getComponentDefinition } from '@nextgen/component-schema';
import { CapabilityBadge } from './CapabilityBadge';
import { useStudioStore } from '../stores/useStudioStore';

export function ComponentInspector() {
  const {
    activeWorkspace,
    selectedInstanceId,
    selectedConnectionId,
    moveComponent3d,
    rotateComponentY,
    updateComponentLabel,
    updateComponentProperty,
    toggleComponentLock,
    removeComponent,
    removeConnection,
  } = useStudioStore();

  if (!activeWorkspace) {
    return (
      <p className="text-slate-500">
        Select or create a project to inspect board electrical specs, pins, and simulation capabilities.
      </p>
    );
  }

  const selectedComp = selectedInstanceId
    ? activeWorkspace.circuit.components.find((c) => c.instanceId === selectedInstanceId)
    : undefined;

  const selectedConn = selectedConnectionId
    ? activeWorkspace.circuit.connections.find((w) => w.connectionId === selectedConnectionId)
    : undefined;

  if (selectedComp) {
    const def = getComponentDefinition(selectedComp.componentId);
    const [px, py, pz] = selectedComp.transform3d.position;
    const rotY = selectedComp.transform3d.rotation[1];

    return (
      <div className="space-y-3">
        <div className="rounded border border-cyan-500/40 bg-white p-2.5 dark:bg-slate-950">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {def?.name ?? selectedComp.componentId}
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                {selectedComp.componentId}
              </div>
            </div>
            {def && <CapabilityBadge status={def.capabilityStatus} />}
          </div>

          <div className="mt-2.5 flex gap-1.5">
            <button
              type="button"
              onClick={() => rotateComponentY(selectedComp.instanceId, 90)}
              disabled={selectedComp.locked}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RotateCw className="h-3 w-3" />
              90°
            </button>
            <button
              type="button"
              onClick={() => toggleComponentLock(selectedComp.instanceId)}
              className="inline-flex items-center justify-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              title={selectedComp.locked ? 'Unlock transform' : 'Lock transform'}
            >
              {selectedComp.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => removeComponent(selectedComp.instanceId)}
              className="inline-flex items-center justify-center rounded border border-rose-500/40 px-2 py-1 text-rose-600 hover:bg-rose-500/15 dark:text-rose-400"
              title="Remove component"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Reference Designator & Transform */}
        <div className="space-y-2 rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
          <div className="text-[10px] font-semibold uppercase text-slate-500">
            Identity &amp; 3D Transform (mm)
          </div>
          <label className="block space-y-1">
            <span className="text-[11px] text-slate-500">Designator</span>
            <input
              type="text"
              value={selectedComp.label}
              onChange={(e) => updateComponentLabel(selectedComp.instanceId, e.target.value)}
              className="w-full rounded border border-slate-300 bg-transparent px-2 py-1 font-mono text-xs dark:border-slate-700"
            />
          </label>
          <div className="grid grid-cols-3 gap-1.5 font-mono">
            {(
              [
                ['X', px, (v: number) => [v, py, pz]],
                ['Y', py, (v: number) => [px, v, pz]],
                ['Z', pz, (v: number) => [px, py, v]],
              ] as const
            ).map(([axis, val, makePos]) => (
              <label key={axis} className="space-y-0.5">
                <span className="text-[10px] text-slate-500">{axis}</span>
                <input
                  type="number"
                  step={2.54}
                  value={val}
                  disabled={selectedComp.locked}
                  onChange={(e) =>
                    moveComponent3d(
                      selectedComp.instanceId,
                      makePos(Number(e.target.value)) as [number, number, number],
                      true
                    )
                  }
                  className="w-full rounded border border-slate-300 bg-transparent px-1.5 py-1 text-[11px] dark:border-slate-700"
                />
              </label>
            ))}
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-slate-500">Rotation Y</span>
            <span>{rotY}°</span>
          </div>
        </div>

        {/* Component-Specific Electrical Properties */}
        {selectedComp.componentId === 'actuator.led.5mm' && (
          <div className="space-y-2 rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-[10px] font-semibold uppercase text-slate-500">LED Properties</div>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500">Emitter Color</span>
              <select
                value={String(selectedComp.properties.color ?? 'red')}
                onChange={(e) =>
                  updateComponentProperty(selectedComp.instanceId, 'color', e.target.value)
                }
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs capitalize dark:border-slate-700 dark:bg-slate-900"
              >
                {['red', 'green', 'blue', 'yellow', 'orange', 'white'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {selectedComp.componentId === 'passive.resistor.through_hole' && (
          <div className="space-y-2 rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Resistor Properties (Live Color Bands)
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] text-slate-500">Resistance (Ω)</span>
              <input
                type="number"
                min={1}
                max={10_000_000}
                value={Number(selectedComp.properties.resistanceOhms ?? 220)}
                onChange={(e) =>
                  updateComponentProperty(
                    selectedComp.instanceId,
                    'resistanceOhms',
                    Math.max(1, Number(e.target.value))
                  )
                }
                className="w-full rounded border border-slate-300 bg-transparent px-2 py-1 font-mono text-xs dark:border-slate-700"
              />
            </label>
            <div className="flex flex-wrap gap-1">
              {[220, 330, 1000, 4700, 10000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() =>
                    updateComponentProperty(selectedComp.instanceId, 'resistanceOhms', val)
                  }
                  className="rounded border border-slate-300 px-1.5 py-0.5 font-mono text-[10px] hover:border-cyan-500 dark:border-slate-700"
                >
                  {val >= 1000 ? `${val / 1000}kΩ` : `${val}Ω`}
                </button>
              ))}
            </div>
          </div>
        )}

        {selectedComp.componentId === 'passive.potentiometer.10k' && (
          <div className="space-y-2 rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Potentiometer Wiper
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={Number(selectedComp.properties.position ?? 0.5)}
              onChange={(e) =>
                updateComponentProperty(
                  selectedComp.instanceId,
                  'position',
                  Number(e.target.value)
                )
              }
              className="w-full"
            />
            <div className="flex justify-between font-mono text-[11px]">
              <span>Position</span>
              <span>{Math.round(Number(selectedComp.properties.position ?? 0.5) * 100)}%</span>
            </div>
          </div>
        )}

        {selectedComp.componentId === 'passive.pushbutton.tactile' && (
          <div className="space-y-2 rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Switch Actuator
            </div>
            <button
              type="button"
              onClick={() =>
                updateComponentProperty(
                  selectedComp.instanceId,
                  'pressed',
                  !selectedComp.properties.pressed
                )
              }
              className={`w-full rounded px-2.5 py-1.5 text-xs font-semibold ${
                selectedComp.properties.pressed
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-300 dark:border-slate-700'
              }`}
            >
              {selectedComp.properties.pressed ? 'Pressed (Closed)' : 'Released (Open)'}
            </button>
          </div>
        )}

        {/* Pin List */}
        {def && (
          <div className="rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="mb-1.5 text-[10px] font-semibold uppercase text-slate-500">
              Pins ({def.pins.length})
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto font-mono text-[10px]">
              {def.pins.map((p) => (
                <div key={p.pinId} className="flex justify-between gap-2">
                  <span className="font-semibold text-cyan-600 dark:text-cyan-400">{p.pinId}</span>
                  <span className="truncate text-slate-500">{p.types.join(', ')}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (selectedConn) {
    return (
      <div className="space-y-3">
        <div className="rounded border border-cyan-500/40 bg-white p-2.5 dark:bg-slate-950">
          <div className="text-xs font-bold">Wire Connection</div>
          <div className="mt-1.5 space-y-1 font-mono text-[11px]">
            <div>
              From: {selectedConn.from.instanceId}.{selectedConn.from.pinId}
            </div>
            <div>
              To: {selectedConn.to.instanceId}.{selectedConn.to.pinId}
            </div>
            <div>Signal: {selectedConn.signalType}</div>
          </div>
          <button
            type="button"
            onClick={() => removeConnection(selectedConn.connectionId)}
            className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Wire
          </button>
        </div>
      </div>
    );
  }

  // Default project overview when no component/wire selected
  return (
    <div className="space-y-4">
      <div className="rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
        <div className="text-[10px] uppercase text-slate-500">Target Board</div>
        <div className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
          {activeWorkspace.project.board.componentId}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-400">
          <div>MCU: {activeWorkspace.project.board.mcu}</div>
          <div>Logic: {activeWorkspace.project.board.logicVoltage}V</div>
          <div>Clock: {(activeWorkspace.project.board.clockHz / 1_000_000).toFixed(0)} MHz</div>
          <div>Engine: {activeWorkspace.project.simulation.preferredEngine}</div>
        </div>
      </div>

      <div className="rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-950">
        <div className="text-[10px] uppercase text-slate-500">Canonical Circuit</div>
        <div className="mt-1.5 space-y-1 text-[11px]">
          <div className="flex justify-between">
            <span className="text-slate-500">Schema</span>
            <span className="font-mono">{activeWorkspace.circuit.schemaVersion}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Components</span>
            <span className="font-mono">{activeWorkspace.circuit.components.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Connections</span>
            <span className="font-mono">{activeWorkspace.circuit.connections.length}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
