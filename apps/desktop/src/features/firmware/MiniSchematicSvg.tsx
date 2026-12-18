import type { CircuitDocument } from '@nextgen/circuit-schema';
import { getComponentDefinition } from '@nextgen/component-schema';

function getModuleFill(componentId: string): { bg: string; header: string; accent: string } {
  if (componentId === 'mcu.arduino.uno_r3') {
    return { bg: '#0c2b33', header: '#007782', accent: '#38bdf8' };
  }
  if (componentId === 'mcu.espressif.esp32_devkit') {
    return { bg: '#141820', header: '#1f2937', accent: '#fb923c' };
  }
  if (componentId.startsWith('breadboard.')) {
    return { bg: '#1e293b', header: '#475569', accent: '#e2e8f0' };
  }
  if (componentId.startsWith('sensors.')) {
    return { bg: '#102447', header: '#1d4ed8', accent: '#60a5fa' };
  }
  if (componentId.includes('servo')) {
    return { bg: '#172554', header: '#2563eb', accent: '#93c5fd' };
  }
  if (componentId.includes('led')) {
    return { bg: '#2c151c', header: '#be123c', accent: '#fb7185' };
  }
  if (componentId.includes('resistor')) {
    return { bg: '#2b2419', header: '#b45309', accent: '#fbbf24' };
  }
  return { bg: '#172033', header: '#334155', accent: '#38bdf8' };
}

export function MiniSchematicSvg({
  circuit,
  className = 'h-32 w-full',
  lightMode = false,
}: {
  circuit: CircuitDocument;
  className?: string;
  lightMode?: boolean;
}) {
  // Include breadboard when it participates in explicit wires; omit only if completely unwired
  const wiredIds = new Set<string>();
  for (const conn of circuit.connections) {
    wiredIds.add(conn.from.instanceId);
    wiredIds.add(conn.to.instanceId);
  }
  const activeParts = circuit.components.filter(
    (c) => !c.componentId.startsWith('breadboard.') || wiredIds.has(c.instanceId)
  );
  const parts = activeParts.length > 0 ? activeParts : circuit.components;

  if (parts.length === 0) {
    return (
      <div
        className={`flex items-center justify-center rounded border border-dashed border-slate-300 text-[10px] text-slate-500 dark:border-slate-700 ${className}`}
      >
        No components placed
      </div>
    );
  }

  // Compute deterministic bounding box from 2D positions
  const boxes = parts.map((comp) => {
    const def = getComponentDefinition(comp.componentId);
    const isMcu = comp.componentId.startsWith('mcu.');
    const w = isMcu ? 124 : 92;
    const h = isMcu ? 92 : 52;
    return {
      comp,
      def,
      x: comp.position2d.x,
      y: comp.position2d.y,
      w,
      h,
      cx: comp.position2d.x + w / 2,
      cy: comp.position2d.y + h / 2,
    };
  });

  const minX = Math.min(...boxes.map((b) => b.x)) - 28;
  const minY = Math.min(...boxes.map((b) => b.y)) - 24;
  const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 28;
  const maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 24;
  const vbW = Math.max(260, maxX - minX);
  const vbH = Math.max(150, maxY - minY);

  const boxById = new Map(boxes.map((b) => [b.comp.instanceId, b]));

  return (
    <svg
      viewBox={`${minX} ${minY} ${vbW} ${vbH}`}
      className={`rounded-md border ${
        lightMode
          ? 'border-slate-200 bg-[#fbfaf6]'
          : 'border-slate-700/70 bg-[#071120]'
      } ${className}`}
      role="img"
      aria-label="Circuit schematic diagram preview"
    >
      {/* Subtle Blueprint Grid */}
      <defs>
        <pattern
          id="mini-grid"
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 24 0 L 0 0 0 24"
            fill="none"
            stroke={lightMode ? '#e2dfd5' : '#132744'}
            strokeWidth="0.7"
          />
        </pattern>
      </defs>
      <rect x={minX} y={minY} width={vbW} height={vbH} fill="url(#mini-grid)" />

      {/* Orthogonal Schematic Wires */}
      {circuit.connections.map((conn, idx) => {
        const a = boxById.get(conn.from.instanceId);
        const b = boxById.get(conn.to.instanceId);
        if (!a || !b) return null;

        const offset = ((idx % 5) - 2) * 8;
        const x1 = a.cx <= b.cx ? a.x + a.w : a.x;
        const y1 = a.cy + offset;
        const x2 = a.cx <= b.cx ? b.x : b.x + b.w;
        const y2 = b.cy + offset;
        const midX = (x1 + x2) / 2 + offset;
        const wireStroke =
          conn.color === '#111827' || conn.color === '#1e293b'
            ? lightMode
              ? '#334155'
              : '#94a3b8'
            : conn.color;

        return (
          <g key={conn.connectionId}>
            <path
              d={`M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`}
              fill="none"
              stroke={wireStroke}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.92}
            />
            <circle cx={x1} cy={y1} r="3.2" fill={wireStroke} />
            <circle cx={x2} cy={y2} r="3.2" fill={wireStroke} />
          </g>
        );
      })}

      {/* Hardware Component Blocks */}
      {boxes.map((b) => {
        const palette = getModuleFill(b.comp.componentId);
        const shortName = (b.def?.name ?? b.comp.componentId)
          .replace(/\(.*?\)/g, '')
          .trim()
          .slice(0, 15);
        return (
          <g key={b.comp.instanceId}>
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx="6"
              fill={lightMode ? '#ffffff' : palette.bg}
              stroke={palette.header}
              strokeWidth="2"
            />
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height="19"
              rx="5"
              fill={palette.header}
            />
            <text
              x={b.x + 7}
              y={b.y + 13}
              fill="#ffffff"
              fontSize="10"
              fontWeight="700"
              fontFamily="Consolas, monospace"
            >
              {b.comp.label}
            </text>
            <text
              x={b.x + b.w - 6}
              y={b.y + 13}
              textAnchor="end"
              fill="#e2e8f0"
              fontSize="8.5"
              fontFamily="system-ui, sans-serif"
            >
              {shortName}
            </text>
            {/* Show connected pins */}
            {circuit.connections
              .filter(
                (c) =>
                  c.from.instanceId === b.comp.instanceId ||
                  c.to.instanceId === b.comp.instanceId
              )
              .slice(0, 4)
              .map((c, idx) => {
                const pin =
                  c.from.instanceId === b.comp.instanceId
                    ? c.from.pinId
                    : c.to.pinId;
                return (
                  <text
                    key={`${c.connectionId}-${idx}`}
                    x={b.x + 8}
                    y={b.y + 32 + idx * 12}
                    fill={lightMode ? '#334155' : '#cbd5e1'}
                    fontSize="8.5"
                    fontFamily="Consolas, monospace"
                  >
                    • {pin}
                  </text>
                );
              })}
          </g>
        );
      })}
    </svg>
  );
}
