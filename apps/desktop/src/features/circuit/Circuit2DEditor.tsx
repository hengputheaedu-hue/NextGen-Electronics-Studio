import '@xyflow/react/dist/style.css';
import { useCallback, useMemo } from 'react';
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
import { AlertTriangle, CheckCircle2, Plus, ShieldAlert, Trash2 } from 'lucide-react';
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

function ElectronicComponentNode({ data, selected }: NodeProps<ElectronicFlowNode>) {
  const { instance, definition, hasError, hasWarning } = data;
  const pins = definition?.pins ?? [];
  const leftPins = pins.filter((p) => p.position2d.side === 'left' || p.position2d.side === 'top');
  const rightPins = pins.filter(
    (p) => p.position2d.side === 'right' || p.position2d.side === 'bottom'
  );
  const propSummary = summarizeProperties(instance);

  // Limit breadboard 2D rows to concise rail + key strips so node remains readable
  const displayLeft = leftPins;
  const displayRight = rightPins;
  const rowCount = Math.max(displayLeft.length, displayRight.length, 1);

  return (
    <div
      className={`min-w-[205px] rounded-lg border-2 bg-white text-slate-900 shadow-md transition-colors dark:bg-slate-900 dark:text-slate-100 ${
        hasError
          ? 'border-rose-500 ring-2 ring-rose-500/30'
          : hasWarning
            ? 'border-amber-500 ring-2 ring-amber-500/20'
            : selected
              ? 'border-cyan-500 ring-2 ring-cyan-500/25'
              : 'border-slate-300 dark:border-slate-700'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-2.5 py-1.5 rounded-t-md dark:border-slate-800 dark:bg-slate-950">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-cyan-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
              {instance.label}
            </span>
            <span className="truncate text-xs font-semibold">
              {definition?.name ?? instance.componentId}
            </span>
          </div>
        </div>
        {propSummary && (
          <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-cyan-300">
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
                  left: -12,
                  width: 9,
                  height: 9,
                  background: getPinColor(pin.types),
                  border: '1.5px solid #0f172a',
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
                  right: -12,
                  width: 9,
                  height: 9,
                  background: getPinColor(pin.types),
                  border: '1.5px solid #0f172a',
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

  return (
    <div className="flex h-full min-h-[460px] gap-3">
      {/* Left 2D Component Palette */}
      <div className="flex w-52 shrink-0 flex-col rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-200 px-3 py-2 dark:border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Add Component
          </div>
          <div className="text-[10px] text-slate-500">Syncs live with 3D Lab</div>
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
                className="rounded bg-cyan-600/15 p-1 text-cyan-700 hover:bg-cyan-600 hover:text-white dark:text-cyan-300"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main React Flow 2D Schematic Canvas */}
      <div className="flex min-w-0 flex-1 flex-col rounded-lg border border-slate-300 bg-white overflow-hidden dark:border-slate-800 dark:bg-slate-950">
        {/* Validation Summary Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 font-mono text-[11px]">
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
              Drag between pin dots to wire
            </span>
          </div>
        </div>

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
