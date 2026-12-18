import { useState, useRef } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import type { CircuitComponentInstance, PinReference } from '@nextgen/circuit-schema';
import { getComponentDefinition } from '@nextgen/component-schema';
import { HardwareModel3D } from './HardwareModels';
import { getPinColor } from './sceneMath';

interface ComponentNode3DProps {
  instance: CircuitComponentInstance;
  selected: boolean;
  showPinMarkers: boolean;
  wireToolActive?: boolean;
  wiringFromPin: PinReference | null;
  simPeripheralState?: Record<string, number | boolean | string>;
  pin13High?: boolean;
  onSelect: () => void;
  onDragStart: () => void;
  onDragMove: (pos: [number, number, number]) => void;
  onDragEnd: () => void;
  onPinClick: (pinRef: PinReference) => void;
}

export function ComponentNode3D({
  instance,
  selected,
  showPinMarkers,
  wireToolActive = false,
  wiringFromPin,
  simPeripheralState,
  pin13High,
  onSelect,
  onDragStart,
  onDragMove,
  onDragEnd,
  onPinClick,
}: ComponentNode3DProps) {
  const def = getComponentDefinition(instance.componentId);
  const [hoveredPin, setHoveredPin] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dragPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
  const dragOffsetRef = useRef(new THREE.Vector3());
  const hitPointRef = useRef(new THREE.Vector3());

  const [px, py, pz] = instance.transform3d.position;
  const rotYRad = (instance.transform3d.rotation[1] * Math.PI) / 180;
  const [dimX, dimY, dimZ] = def?.model3d.dimensionsMm ?? [16, 8, 16];

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onSelect();
    if (instance.locked || e.button !== 0) return;

    dragPlaneRef.current.set(new THREE.Vector3(0, 1, 0), -py);
    if (e.ray.intersectPlane(dragPlaneRef.current, hitPointRef.current)) {
      dragOffsetRef.current.set(px - hitPointRef.current.x, 0, pz - hitPointRef.current.z);
      setIsDragging(true);
      onDragStart();
      (e.target as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
    }
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!isDragging) return;
    e.stopPropagation();
    if (e.ray.intersectPlane(dragPlaneRef.current, hitPointRef.current)) {
      onDragMove([
        hitPointRef.current.x + dragOffsetRef.current.x,
        py,
        hitPointRef.current.z + dragOffsetRef.current.z,
      ]);
    }
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!isDragging) return;
    e.stopPropagation();
    setIsDragging(false);
    onDragEnd();
  };

  return (
    <group
      position={[px, py, pz]}
      rotation={[0, rotYRad, 0]}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <HardwareModel3D
        instance={instance}
        simPeripheralState={simPeripheralState}
        pin13High={pin13High}
      />

      {/* Selection Bounding Frame */}
      {selected && (
        <mesh position={[0, dimY / 2, 0]}>
          <boxGeometry args={[dimX + 2.4, dimY + 2.0, dimZ + 2.4]} />
          <meshBasicMaterial color="#22d3ee" wireframe transparent opacity={0.75} />
        </mesh>
      )}

      {/* Interactive Pin Anchors (enlarged & glowing when Wire Tool is active) */}
      {(showPinMarkers || wireToolActive) &&
        def?.pins.map((pin) => {
          const isWireSource =
            wiringFromPin?.instanceId === instance.instanceId &&
            wiringFromPin?.pinId === pin.pinId;
          const isHovered = hoveredPin === pin.pinId;
          const baseColor = getPinColor(pin.types);
          const radius = isWireSource || isHovered ? 1.4 : wireToolActive ? 1.08 : 0.76;

          return (
            <group key={pin.pinId} position={pin.position3d}>
              <mesh
                onClick={(e) => {
                  e.stopPropagation();
                  onPinClick({ instanceId: instance.instanceId, pinId: pin.pinId });
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHoveredPin(pin.pinId);
                }}
                onPointerOut={(e) => {
                  e.stopPropagation();
                  setHoveredPin((curr) => (curr === pin.pinId ? null : curr));
                }}
              >
                <sphereGeometry args={[radius, 14, 14]} />
                <meshStandardMaterial
                  color={isWireSource ? '#22d3ee' : baseColor}
                  emissive={isWireSource || isHovered ? '#22d3ee' : wireToolActive ? baseColor : '#000000'}
                  emissiveIntensity={isWireSource || isHovered ? 1.15 : wireToolActive ? 0.55 : 0}
                />
              </mesh>

              {(isHovered || isWireSource) && (
                <Html distanceFactor={140} position={[0, 3.2, 0]} style={{ pointerEvents: 'none' }}>
                  <div className="whitespace-nowrap rounded border border-cyan-500/60 bg-slate-950/90 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200 shadow-lg">
                    {instance.label}.{pin.label}
                  </div>
                </Html>
              )}
            </group>
          );
        })}
    </group>
  );
}
