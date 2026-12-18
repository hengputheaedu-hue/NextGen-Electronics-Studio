import { useMemo } from 'react';
import * as THREE from 'three';
import type { CircuitComponentInstance, CircuitConnection } from '@nextgen/circuit-schema';
import { getComponentDefinition } from '@nextgen/component-schema';
import { computeWorldPinPosition } from './sceneMath';

interface WireLayer3DProps {
  components: CircuitComponentInstance[];
  connections: CircuitConnection[];
  selectedConnectionId: string | null;
  onSelectConnection: (connectionId: string) => void;
}

function JumperWire3D({
  connection,
  start,
  end,
  selected,
  onSelect,
}: {
  connection: CircuitConnection;
  start: [number, number, number];
  end: [number, number, number];
  selected: boolean;
  onSelect: () => void;
}) {
  const tubeGeometry = useMemo(() => {
    const p0 = new THREE.Vector3(...start);
    const p3 = new THREE.Vector3(...end);
    const dist = p0.distanceTo(p3);
    const archHeight = Math.min(48, Math.max(14, dist * 0.28));

    const p1 = new THREE.Vector3(
      THREE.MathUtils.lerp(p0.x, p3.x, 0.2),
      Math.max(p0.y, p3.y) + archHeight,
      THREE.MathUtils.lerp(p0.z, p3.z, 0.2)
    );
    const p2 = new THREE.Vector3(
      THREE.MathUtils.lerp(p0.x, p3.x, 0.8),
      Math.max(p0.y, p3.y) + archHeight,
      THREE.MathUtils.lerp(p0.z, p3.z, 0.8)
    );

    const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
    return new THREE.TubeGeometry(curve, 28, selected ? 0.9 : 0.65, 10, false);
  }, [start, end, selected]);

  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
    >
      <mesh geometry={tubeGeometry} castShadow>
        <meshStandardMaterial
          color={selected ? '#22d3ee' : connection.color}
          emissive={selected ? '#06b6d4' : '#000000'}
          emissiveIntensity={selected ? 0.5 : 0}
          roughness={0.4}
        />
      </mesh>
      {/* Dupont Connector Boots */}
      <mesh position={start}>
        <cylinderGeometry args={[0.9, 0.9, 3.2, 8]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} />
      </mesh>
      <mesh position={end}>
        <cylinderGeometry args={[0.9, 0.9, 3.2, 8]} />
        <meshStandardMaterial color="#0f172a" roughness={0.6} />
      </mesh>
    </group>
  );
}

export function WireLayer3D({
  components,
  connections,
  selectedConnectionId,
  onSelectConnection,
}: WireLayer3DProps) {
  const componentById = useMemo(
    () => new Map(components.map((c) => [c.instanceId, c])),
    [components]
  );

  return (
    <group name="wire-layer">
      {connections.map((conn) => {
        const fromInst = componentById.get(conn.from.instanceId);
        const toInst = componentById.get(conn.to.instanceId);
        if (!fromInst || !toInst) return null;

        const fromDef = getComponentDefinition(fromInst.componentId);
        const toDef = getComponentDefinition(toInst.componentId);
        const fromPin = fromDef?.pins.find((p) => p.pinId === conn.from.pinId);
        const toPin = toDef?.pins.find((p) => p.pinId === conn.to.pinId);
        if (!fromPin || !toPin) return null;

        const start = computeWorldPinPosition(fromInst, fromPin.position3d);
        const end = computeWorldPinPosition(toInst, toPin.position3d);

        return (
          <JumperWire3D
            key={conn.connectionId}
            connection={conn}
            start={start}
            end={end}
            selected={selectedConnectionId === conn.connectionId}
            onSelect={() => onSelectConnection(conn.connectionId)}
          />
        );
      })}
    </group>
  );
}
