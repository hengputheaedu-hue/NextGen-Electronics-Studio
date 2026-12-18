import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import type {
  CircuitComponentInstance,
  CircuitConnection,
  PinReference,
} from '@nextgen/circuit-schema';
import { getComponentDefinition } from '@nextgen/component-schema';
import { computeWorldPinPosition } from './sceneMath';

interface WireLayer3DProps {
  components: CircuitComponentInstance[];
  connections: CircuitConnection[];
  selectedConnectionId: string | null;
  wiringFromPin?: PinReference | null;
  hoveredPin?: PinReference | null;
  activeWireColor?: string;
  onSelectConnection: (connectionId: string) => void;
}

const DUPONT_TOP_OFFSET = 8.8;

function buildVerticalEntryCurve(
  start: [number, number, number],
  end: [number, number, number]
): THREE.CatmullRomCurve3 {
  const s = new THREE.Vector3(start[0], start[1] + DUPONT_TOP_OFFSET, start[2]);
  const e = new THREE.Vector3(end[0], end[1] + DUPONT_TOP_OFFSET, end[2]);
  const horizDist = Math.hypot(e.x - s.x, e.z - s.z);
  const stubH = Math.min(10, Math.max(4.5, horizDist * 0.08));
  const peakY = Math.max(s.y, e.y) + Math.min(40, Math.max(11, horizDist * 0.24));

  const p0 = s;
  const p1 = new THREE.Vector3(s.x, s.y + stubH, s.z);
  const p2 = new THREE.Vector3(
    THREE.MathUtils.lerp(s.x, e.x, 0.28),
    peakY,
    THREE.MathUtils.lerp(s.z, e.z, 0.28)
  );
  const p3 = new THREE.Vector3(
    THREE.MathUtils.lerp(s.x, e.x, 0.72),
    peakY,
    THREE.MathUtils.lerp(s.z, e.z, 0.72)
  );
  const p4 = new THREE.Vector3(e.x, e.y + stubH, e.z);
  const p5 = e;

  return new THREE.CatmullRomCurve3([p0, p1, p2, p3, p4, p5], false, 'centripetal', 0.45);
}

function DupontBoot3D({
  position,
  wireColor,
  highlighted,
}: {
  position: [number, number, number];
  wireColor: string;
  highlighted: boolean;
}) {
  return (
    <group position={position}>
      {/* Gold-Plated Contact Pin entering Device Socket */}
      <mesh position={[0, 1.0, 0]}>
        <boxGeometry args={[0.62, 2.4, 0.62]} />
        <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.18} />
      </mesh>

      {/* Square Matte-Black Dupont Plastic Connector Housing */}
      <mesh position={[0, 5.1, 0]} castShadow>
        <boxGeometry args={[2.1, 6.2, 2.1]} />
        <meshStandardMaterial
          color={highlighted ? '#0e7490' : '#111827'}
          emissive={highlighted ? '#06b6d4' : '#000000'}
          emissiveIntensity={highlighted ? 0.35 : 0}
          roughness={0.52}
        />
      </mesh>

      {/* Metallic Crimp Window Detail */}
      <mesh position={[0, 4.4, 1.08]}>
        <boxGeometry args={[0.9, 1.6, 0.12]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* Color-Coded Strain-Relief Collar */}
      <mesh position={[0, 8.5, 0]} castShadow>
        <cylinderGeometry args={[0.82, 0.96, 1.1, 14]} />
        <meshStandardMaterial color={wireColor} roughness={0.35} />
      </mesh>
    </group>
  );
}

function JumperWire3D({
  connection,
  start,
  end,
  fromLabel,
  toLabel,
  selected,
  onSelect,
}: {
  connection: CircuitConnection;
  start: [number, number, number];
  end: [number, number, number];
  fromLabel: string;
  toLabel: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const [hovered, setHovered] = useState(false);

  const { tubeGeometry, midpoint } = useMemo(() => {
    const curve = buildVerticalEntryCurve(start, end);
    const radius = selected ? 0.92 : hovered ? 0.85 : 0.68;
    const geom = new THREE.TubeGeometry(curve, 36, radius, 12, false);
    const mid = curve.getPoint(0.5);
    return { tubeGeometry: geom, midpoint: [mid.x, mid.y + 3.2, mid.z] as [number, number, number] };
  }, [start, end, selected, hovered]);

  const highlighted = selected || hovered;
  const jacketColor = selected ? '#22d3ee' : connection.color;

  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        setHovered(false);
      }}
    >
      {/* Glossy PVC Insulated Jumper Cable */}
      <mesh geometry={tubeGeometry} castShadow>
        <meshPhysicalMaterial
          color={jacketColor}
          emissive={highlighted ? jacketColor : '#000000'}
          emissiveIntensity={selected ? 0.45 : hovered ? 0.25 : 0}
          roughness={0.3}
          clearcoat={0.5}
          clearcoatRoughness={0.2}
        />
      </mesh>

      {/* Detailed Dupont Connectors at Both Endpoints */}
      <DupontBoot3D position={start} wireColor={jacketColor} highlighted={highlighted} />
      <DupontBoot3D position={end} wireColor={jacketColor} highlighted={highlighted} />

      {/* Crisp Wire Inspection Callout on Hover / Selection */}
      {highlighted && (
        <Html position={midpoint} center style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap rounded-md border border-cyan-500/60 bg-slate-950/95 px-2 py-1 font-mono text-[10px] text-slate-100 shadow-xl">
            <span className="font-semibold text-cyan-300">{fromLabel}</span>
            <span className="mx-1.5 text-slate-400">──▶</span>
            <span className="font-semibold text-emerald-300">{toLabel}</span>
            {connection.netName && (
              <span className="ml-2 rounded bg-slate-800 px-1 py-0.2 text-[9px] text-amber-300">
                {connection.netName}
              </span>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}

function LiveWirePreview3D({
  start,
  end,
  color,
}: {
  start: [number, number, number];
  end: [number, number, number];
  color: string;
}) {
  const tubeGeometry = useMemo(() => {
    const curve = buildVerticalEntryCurve(start, end);
    return new THREE.TubeGeometry(curve, 32, 0.72, 10, false);
  }, [start, end]);

  return (
    <group>
      <mesh geometry={tubeGeometry}>
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.85}
          transparent
          opacity={0.78}
        />
      </mesh>
      <DupontBoot3D position={start} wireColor={color} highlighted />
      <DupontBoot3D position={end} wireColor={color} highlighted />
    </group>
  );
}

export function WireLayer3D({
  components,
  connections,
  selectedConnectionId,
  wiringFromPin,
  hoveredPin,
  activeWireColor = 'auto',
  onSelectConnection,
}: WireLayer3DProps) {
  const componentById = useMemo(
    () => new Map(components.map((c) => [c.instanceId, c])),
    [components]
  );

  const resolvePinWorld = (ref: PinReference | null | undefined) => {
    if (!ref) return null;
    const inst = componentById.get(ref.instanceId);
    if (!inst) return null;
    const def = getComponentDefinition(inst.componentId);
    const pin = def?.pins.find((p) => p.pinId === ref.pinId);
    if (!pin) return null;
    return {
      pos: computeWorldPinPosition(inst, pin.position3d),
      label: `${inst.label}.${pin.label}`,
    };
  };

  const previewSource = resolvePinWorld(wiringFromPin);
  const previewTarget =
    wiringFromPin &&
    hoveredPin &&
    !(hoveredPin.instanceId === wiringFromPin.instanceId && hoveredPin.pinId === wiringFromPin.pinId)
      ? resolvePinWorld(hoveredPin)
      : null;

  return (
    <group name="wire-layer">
      {connections.map((conn) => {
        const fromInfo = resolvePinWorld(conn.from);
        const toInfo = resolvePinWorld(conn.to);
        if (!fromInfo || !toInfo) return null;

        return (
          <JumperWire3D
            key={conn.connectionId}
            connection={conn}
            start={fromInfo.pos}
            end={toInfo.pos}
            fromLabel={fromInfo.label}
            toLabel={toInfo.label}
            selected={selectedConnectionId === conn.connectionId}
            onSelect={() => onSelectConnection(conn.connectionId)}
          />
        );
      })}

      {/* Live Elastic Preview Wire when hovering a target pin during wiring */}
      {previewSource && previewTarget && (
        <LiveWirePreview3D
          start={previewSource.pos}
          end={previewTarget.pos}
          color={activeWireColor !== 'auto' ? activeWireColor : '#22d3ee'}
        />
      )}
    </group>
  );
}
