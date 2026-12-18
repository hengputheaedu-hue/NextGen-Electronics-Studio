import '@xyflow/react/dist/style.css';
import { useCallback, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type OnNodesChange,
} from '@xyflow/react';
import { AlertTriangle, Cable, CheckCircle2, Plus, ShieldAlert, Trash2, X } from 'lucide-react';
import {
  MVP_COMPONENT_CATALOG,
  getComponentDefinition,
  type ComponentDefinition,
} from '@nextgen/component-schema';
import type { CircuitComponentInstance } from '@nextgen/circuit-schema';
import { CapabilityBadge } from '../../components/CapabilityBadge';
import { getPinColor } from '../../scene3d/sceneMath';
import { useStudioStore } from '../../stores/useStudioStore';

interface ElectronicNodeData extends Record<string, unknown> {
  instance: CircuitComponentInstance;
  definition?: ComponentDefinition;
  hasError: boolean;
  hasWarning: boolean;
}

type ElectronicFlowNode = Node<ElectronicNodeData, 'electronic'>;

function summarizeProperties(instance: CircuitComponentInstance): string | null {
  if (instance.componentId === 'passive.resistor.through_hole') {
    const ohms = Number(instance.properties.resistanceOhms ?? 220);
    return ohms >= 1000 ? `${ohms / 1000} kΩ` : `${ohms} Ω`;
  }
  if (instance.componentId === 'actuator.led.5mm') {
    return `${String(instance.properties.color ?? 'red').toUpperCase()} LED`;
  }
  if (instance.componentId === 'passive.potentiometer.10k') {
    return `${Math.round(Number(instance.properties.position ?? 0.5) * 100)}%`;
  }
  if (instance.componentId === 'passive.pushbutton.tactile') {
    return instance.properties.pressed ? 'CLOSED' : 'OPEN';
  }
  return null;
}

function get2DHeaderTheme(componentId: string): { bg: string; badge: string } {
  if (componentId === 'mcu.arduino.uno_r3') return { bg: 'bg-[#006b76] text-white', badge: 'bg-cyan-950/60 text-cyan-200' };
  if (componentId === 'mcu.espressif.esp32_devkit') return { bg: 'bg-[#141820] text-white', badge: 'bg-amber-500 text-slate-950' };
  if (componentId.startsWith('sensors.')) return { bg: 'bg-[#1444a3] text-white', badge: 'bg-blue-950/60 text-blue-200' };
  if (componentId.includes('servo')) return { bg: 'bg-[#2563eb] text-white', badge: 'bg-blue-950/60 text-blue-100' };
  if (componentId.includes('led')) return { bg: 'bg-rose-700 text-white', badge: 'bg-rose-950/60 text-rose-100' };
  if (componentId.includes('resistor')) return { bg: 'bg-amber-700 text-white', badge: 'bg-amber-950/60 text-amber-100' };
  return { bg: 'bg-slate-800 text-white', badge: 'bg-cyan-600 text-white' };
}

function ElectronicComponentNode({ data, selected }: NodeProps<ElectronicFlowNode>) {
  const { instance, definition, hasError, hasWarning } = data;
  const pins = definition?.pins ?? [];
  const leftPins = pins.filter((p) => p.position2d.side === 'left' || p.position2d.side === 'top');
  const rightPins = pins.filter(
    (p) => p.position2d.side === 'right' || p.position2d.side === 'bottom'
  );
  const propSummary = summarizeProperties(instance);
  const headerTheme = get2DHeaderTheme(instance.componentId);

  const displayLeft = leftPins;
  const displayRight = rightPins;
  const rowCount = Math.max(displayLeft.length, displayRight.length, 1);

  return (
    <div
      className={`min-w-[215px] rounded-lg border-2 bg-white text-slate-900 shadow-md transition-colors dark:bg-slate-900 dark:text-slate-100 ${
        hasError
          ? 'border-rose-500 ring-2 ring-rose-500/30'
          : hasWarning
            ? 'border-amber-500 ring-2 ring-amber-500/20'
            : selected
              ? 'border-cyan-500 ring-2 ring-cyan-500/25'
              : 'border-slate-300 dark:border-slate-700'
      }`}
    >
      {/* Hardware-Colored Header */}
      <div className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-t-md ${headerTheme.bg}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${headerTheme.badge}`}>
              {instance.label}
            </span>
            <span className="truncate text-xs font-semibold">
              {definition?.name ?? instance.componentId}
            </span>
          </div>
        </div>
        {propSummary && (
          <span className="shrink-0 rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
            {propSummary}
          </span>
        )}
      </div>

      {/* Pin Rows */}
      <div className="grid grid-cols-2 gap-x-4 px-2 py-2 text-[10px] font-mono">
        <div className="space-y-1.5">
          {displayLeft.map((pin) => (
            <div key={pin.pinId} className="relative flex items-center pl-2">
              <Handle
                type="source"
                position={Position.Left}
                id={pin.pinId}
                style={{
                  left: -13,
                  width: 11,
                  height: 11,
                  background: getPinColor(pin.types),
                  border: '2px solid #0f172a',
                }}
              />
              <span className="truncate text-slate-700 dark:text-slate-300" title={pin.label}>
                {pin.pinId}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-1.5 text-right">
          {displayRight.map((pin) => (
            <div key={pin.pinId} className="relative flex items-center justify-end pr-2">
              <span className="truncate text-slate-700 dark:text-slate-300" title={pin.label}>
                {pin.pinId}
              </span>
              <Handle
                type="source"
                position={Position.Right}
                id={pin.pinId}
                style={{
                  right: -13,
                  width: 11,
                  height: 11,
                  background: getPinColor(pin.types),
                  border: '2px solid #0f172a',
                }}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      {definition && rowCount > 0 && (
        <div className="flex items-center justify-between border-t border-slate-200 px-2.5 py-1 text-[10px] dark:border-slate-800">
          <CapabilityBadge status={definition.capabilityStatus} />
          <span className="font-mono text-slate-500">{pins.length} pins</span>
        </div>
      )}
    </div>
  );
}

const NODE_TYPES = {
  electronic: ElectronicComponentNode,
};

export function Circuit2DEditor() {
  const {
    activeWorkspace,
    theme,
    selectedInstanceId,
    selectedConnectionId,
    validationIssues,
    netCount,
    selectComponent,
    selectConnection,
    addComponentToCircuit,
    moveComponent2d,
    connectPinsDirect,
    removeComponent,
    removeConnection,
  } = useStudioStore();

  const [showPalette, setShowPalette] = useState(true);
  const [showQuickWire, setShowQuickWire] = useState(false);
  const [quickFrom, setQuickFrom] = useState('');
  const [quickTo, setQuickTo] = useState('');

  const allPinOptions = useMemo(() => {
    if (!activeWorkspace) return [];
    const opts: Array<{ value: string; label: string }> = [];
    for (const comp of activeWorkspace.circuit.components) {
      if (comp.componentId.startsWith('breadboard.')) continue;
      const def = getComponentDefinition(comp.componentId);
      if (!def) continue;
      for (const pin of def.pins) {
        opts.push({
          value: `${comp.instanceId}::${pin.pinId}`,
          label: `${comp.label} · ${pin.label}`,
        });
      }
    }
    return opts;
  }, [activeWorkspace]);

  const errorInstanceIds = useMemo(() => {
    const s = new Set<string>();
    for (const i of validationIssues) {
      if (i.severity === 'error') i.instanceIds?.forEach((id) => s.add(id));
    }
    return s;
  }, [validationIssues]);

  const warningInstanceIds = useMemo(() => {
    const s = new Set<string>();
    for (const i of validationIssues) {
      if (i.severity === 'warning') i.instanceIds?.forEach((id) => s.add(id));
    }
    return s;
  }, [validationIssues]);

  const errorConnectionIds = useMemo(() => {
    const s = new Set<string>();
    for (const i of validationIssues) {
      if (i.severity === 'error') i.connectionIds?.forEach((id) => s.add(id));
    }
    return s;
  }, [validationIssues]);

  const nodes: ElectronicFlowNode[] = useMemo(() => {
    if (!activeWorkspace) return [];
    return activeWorkspace.circuit.components.map((comp) => ({
      id: comp.instanceId,
      type: 'electronic',
      position: comp.position2d,
      selected: selectedInstanceId === comp.instanceId,
      draggable: !comp.locked,
      data: {
        instance: comp,
        definition: getComponentDefinition(comp.componentId),
        hasError: errorInstanceIds.has(comp.instanceId),
        hasWarning: warningInstanceIds.has(comp.instanceId),
      },
    }));
  }, [activeWorkspace, selectedInstanceId, errorInstanceIds, warningInstanceIds]);

  const edges: Edge[] = useMemo(() => {
    if (!activeWorkspace) return [];
    return activeWorkspace.circuit.connections.map((conn) => {
      const hasError = errorConnectionIds.has(conn.connectionId);
      const isSelected = selectedConnectionId === conn.connectionId;
      return {
        id: conn.connectionId,
        source: conn.from.instanceId,
        sourceHandle: conn.from.pinId,
        target: conn.to.instanceId,
        targetHandle: conn.to.pinId,
        type: 'smoothstep',
        animated: hasError,
        selected: isSelected,
        label: conn.netName ?? conn.signalType,
        labelStyle: { fontSize: 10, fill: theme === 'light' ? '#334155' : '#cbd5e1' },
        labelBgStyle: { fill: theme === 'light' ? '#f8fafc' : '#0f172a', fillOpacity: 0.85 },
        style: {
          stroke: hasError ? '#f43f5e' : isSelected ? '#22d3ee' : conn.color,
          strokeWidth: hasError || isSelected ? 3 : 2,
        },
      };
    });
  }, [activeWorkspace, errorConnectionIds, selectedConnectionId, theme]);

  const handleNodesChange: OnNodesChange<ElectronicFlowNode> = useCallback(
    (changes) => {
      for (const ch of changes.getByType('position')) {
        if (ch.position && !ch.dragging) {
          moveComponent2d(ch.id, {
            x: Math.round(ch.position.x),
            y: Math.round(ch.position.y),
          });
        }
      }
      for (const ch of changes.getByType('remove')) {
        removeComponent(ch.id);
      }
    },
    [moveComponent2d, removeComponent]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (
        !connection.source ||
        !connection.target ||
        !connection.sourceHandle ||
        !connection.targetHandle
      ) {
        return;
      }
      connectPinsDirect(
        { instanceId: connection.source, pinId: connection.sourceHandle },
        { instanceId: connection.target, pinId: connection.targetHandle }
      );
    },
    [connectPinsDirect]
  );

  if (!activeWorkspace) return null;

  const errorCount = validationIssues.filter((i) => i.severity === 'error').length;
  const warningCount = validationIssues.filter((i) => i.severity === 'warning').length;

  const handleQuickWire = () => {
    if (!quickFrom || !quickTo || quickFrom === quickTo) return;
    const [fi, fp] = quickFrom.split('::');
    const [ti, tp] = quickTo.split('::');
    if (fi && fp && ti && tp) {
      connectPinsDirect({ instanceId: fi, pinId: fp }, { instanceId: ti, pinId: tp });
      setQuickFrom('');
      setQuickTo('');
    }
  };

  return (
    <div className="flex h-full min-h-[460px] gap-2.5">
      {/* Left 2D Add Device Palette (collapsible) */}
      {showPalette && (
        <div className="studio-surface flex w-56 shrink-0 flex-col rounded-lg border overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-800">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                Add Devices
              </div>
              <div className="text-[10px] text-slate-500">Syncs live with 3D Lab</div>
            </div>
            <button
              type="button"
              onClick={() => setShowPalette(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              aria-label="Hide device sidebar"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {MVP_COMPONENT_CATALOG.map((comp) => (
              <div
                key={comp.id}
                className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{comp.name}</div>
                  <div className="font-mono text-[10px] text-slate-500">{comp.pins.length} pins</div>
                </div>
                <button
                  type="button"
                  onClick={() => addComponentToCircuit(comp.id)}
                  title={`Add ${comp.name}`}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded bg-cyan-600 px-1.5 py-1 text-[10px] font-semibold text-white hover:bg-cyan-500"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main React Flow 2D Schematic Canvas */}
      <div className="studio-surface flex min-w-0 flex-1 flex-col rounded-lg border overflow-hidden">
        {/* Validation & Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setShowPalette((v) => !v)}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-sans text-[11px] font-semibold ${
                showPalette
                  ? 'bg-cyan-600 text-white'
                  : 'bg-cyan-500/15 text-cyan-700 hover:bg-cyan-600 hover:text-white dark:text-cyan-300'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Device
            </button>
            <button
              type="button"
              onClick={() => setShowQuickWire((v) => !v)}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-sans text-[11px] font-semibold ${
                showQuickWire
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-600 hover:text-white dark:text-emerald-300'
              }`}
            >
              <Cable className="h-3.5 w-3.5" />
              Add Wire
            </button>
            <span>Nets: {netCount}</span>
            <span>Wires: {activeWorkspace.circuit.connections.length}</span>
            {errorCount === 0 && warningCount === 0 ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Circuit Valid
              </span>
            ) : (
              <>
                {errorCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {errorCount} Error{errorCount === 1 ? '' : 's'}
                  </span>
                )}
                {warningCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {warningCount} Warning{warningCount === 1 ? '' : 's'}
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {selectedConnectionId && (
              <button
                type="button"
                onClick={() => removeConnection(selectedConnectionId)}
                className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-[11px] text-rose-600 hover:bg-rose-500/25 dark:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                Delete Wire
              </button>
            )}
            <span className="text-[11px] text-slate-500">
              Drag between colored pin dots to wire
            </span>
          </div>
        </div>

        {showQuickWire && (
          <div className="flex flex-wrap items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px]">
            <span className="font-semibold text-amber-700 dark:text-amber-300">Quick Wire:</span>
            <select
              value={quickFrom}
              onChange={(e) => setQuickFrom(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">From pin...</option>
              {allPinOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <span>→</span>
            <select
              value={quickTo}
              onChange={(e) => setQuickTo(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-950"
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
              onClick={handleQuickWire}
              disabled={!quickFrom || !quickTo || quickFrom === quickTo}
              className="rounded bg-emerald-600 px-2.5 py-0.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              Connect
            </button>
          </div>
        )}

        <div className="min-h-0 flex-1">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            connectionMode={ConnectionMode.Loose}
            onNodesChange={handleNodesChange}
            onConnect={handleConnect}
            onNodeClick={(_, node) => selectComponent(node.id)}
            onEdgeClick={(_, edge) => selectConnection(edge.id)}
            onPaneClick={() => {
              selectComponent(null);
              selectConnection(null);
            }}
            onEdgesDelete={(deleted) => {
              deleted.forEach((e) => removeConnection(e.id));
            }}
            fitView
            className={
              theme === 'blueprint'
                ? 'bg-[#061326]'
                : theme === 'dark'
                  ? 'bg-slate-950'
                  : 'bg-white'
            }
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1.2}
              color={theme === 'blueprint' ? '#1e4b85' : theme === 'dark' ? '#334155' : '#cbd5e1'}
            />
            <Controls />
            <MiniMap
              pannable
              zoomable
              nodeColor={theme === 'light' ? '#0284c7' : '#0891b2'}
            />
          </ReactFlow>
        </div>
      </div>
    </div>
  );
}
