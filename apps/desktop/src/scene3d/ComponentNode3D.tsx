import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import type { CircuitComponentInstance, PinReference } from '@nextgen/circuit-schema';
import { getComponentDefinition, type PinDefinition } from '@nextgen/component-schema';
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
  onPinHover?: (pinRef: PinReference | null) => void;
}

function getBreadboardBusGroup(pinId: string): { key: string; label: string; color: string } | null {
  if (pinId.startsWith('RAIL_TOP_POS_')) {
    return { key: 'RAIL_TOP_POS_', label: 'Connected horizontally: Top +5V Power Rail', color: '#ef4444' };
  }
  if (pinId.startsWith('RAIL_TOP_NEG_')) {
    return { key: 'RAIL_TOP_NEG_', label: 'Connected horizontally: Top GND Rail', color: '#38bdf8' };
  }
  if (pinId.startsWith('RAIL_BOT_POS_')) {
    return { key: 'RAIL_BOT_POS_', label: 'Connected horizontally: Bottom +5V Power Rail', color: '#ef4444' };
  }
  if (pinId.startsWith('RAIL_BOT_NEG_')) {
    return { key: 'RAIL_BOT_NEG_', label: 'Connected horizontally: Bottom GND Rail', color: '#38bdf8' };
  }
  const m = /^([TB]\d+)(?:_[A-J])?$/.exec(pinId);
  if (m) {
    const isTop = m[1].startsWith('T');
    const col = m[1].slice(1);
    return {
      key: m[1],
      label: `Connected vertically: Col ${col} (${isTop ? 'rows a–e' : 'rows f–j'})`,
      color: '#10b981',
    };
  }
  return null;
}

function formatPinSpec(pin: PinDefinition, isBreadboard: boolean): string {
  if (isBreadboard) {
    return getBreadboardBusGroup(pin.pinId)?.label ?? 'Breadboard tie-point';
  }
  const typeList = pin.types.map((t) => t.toUpperCase()).join(' / ');
  const v = typeof pin.nominalVoltage === 'number' ? ` · ${pin.nominalVoltage}V` : '';
  const ma = typeof pin.maxCurrentMa === 'number' ? ` · ${pin.maxCurrentMa}mA` : '';
  return `${typeList}${v}${ma}`;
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
  onPinHover,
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
  const isBreadboard = instance.componentId === 'breadboard.full_830';

  // Identify active breadboard bus to highlight all electrically joined holes together (Tinkercad/Wokwi style!)
  const activeBreadboardBus = useMemo(() => {
    if (!isBreadboard) return null;
    const candidatePin =
      hoveredPin ??
      (wiringFromPin?.instanceId === instance.instanceId ? wiringFromPin.pinId : null);
    if (!candidatePin) return null;
    return getBreadboardBusGroup(candidatePin);
  }, [isBreadboard, hoveredPin, wiringFromPin, instance.instanceId]);

  const highlightedBreadboardBar = useMemo(() => {
    if (!activeBreadboardBus || !def) return null;
    const matchingPins = def.pins.filter(
      (p) => getBreadboardBusGroup(p.pinId)?.key === activeBreadboardBus.key
    );
    if (matchingPins.length < 2) return null;
    const xs = matchingPins.map((p) => p.position3d[0]);
    const zs = matchingPins.map((p) => p.position3d[2]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    return {
      center: [(minX + maxX) / 2, 9.62, (minZ + maxZ) / 2] as [number, number, number],
      size: [Math.max(1.8, maxX - minX + 2.2), 0.24, Math.max(1.8, maxZ - minZ + 2.2)] as [
        number,
        number,
        number,
      ],
      color: activeBreadboardBus.color,
    };
  }, [activeBreadboardBus, def]);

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

      {/* Glowing Breadboard Strip / Power Rail Bus Continuity Bar */}
      {highlightedBreadboardBar && (
        <mesh position={highlightedBreadboardBar.center}>
          <boxGeometry args={highlightedBreadboardBar.size} />
          <meshStandardMaterial
            color={highlightedBreadboardBar.color}
            emissive={highlightedBreadboardBar.color}
            emissiveIntensity={1.2}
            transparent
            opacity={0.48}
          />
        </mesh>
      )}

      {/* Precision Pin Socket Markers */}
      {(showPinMarkers || wireToolActive) &&
        def?.pins.map((pin) => {
          const isWireSource =
            wiringFromPin?.instanceId === instance.instanceId &&
            wiringFromPin?.pinId === pin.pinId;
          const isHovered = hoveredPin === pin.pinId;
          const isSameBreadboardBus =
            isBreadboard &&
            activeBreadboardBus !== null &&
            getBreadboardBusGroup(pin.pinId)?.key === activeBreadboardBus.key;

          const baseColor = isBreadboard
            ? pin.pinId.includes('_POS_')
              ? '#ef4444'
              : pin.pinId.includes('_NEG_')
                ? '#38bdf8'
                : '#10b981'
            : getPinColor(pin.types);

          const activeGlow = isWireSource || isHovered || isSameBreadboardBus;
          const radius = isWireSource || isHovered
            ? 1.28
            : isSameBreadboardBus
              ? 1.05
              : wireToolActive
                ? isBreadboard
                  ? 0.85
                  : 1.02
                : isBreadboard
                  ? 0.62
                  : 0.75;

          return (
            <group key={pin.pinId} position={pin.position3d}>
              {/* Metallic Pin Socket Collar Ring */}
              <mesh position={[0, -0.1, 0]}>
                <cylinderGeometry args={[radius * 1.18, radius * 1.18, 0.35, 14]} />
                <meshStandardMaterial
                  color={activeGlow ? '#eab308' : '#cbd5e1'}
                  metalness={0.9}
                  roughness={0.22}
                />
              </mesh>

              {/* Clickable Color-Coded Pin Contact Pad */}
              <mesh
                onClick={(e) => {
                  e.stopPropagation();
                  onPinClick({ instanceId: instance.instanceId, pinId: pin.pinId });
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHoveredPin(pin.pinId);
                  onPinHover?.({ instanceId: instance.instanceId, pinId: pin.pinId });
                }}
                onPointerOut={(e) => {
                  e.stopPropagation();
                  setHoveredPin((curr) => (curr === pin.pinId ? null : curr));
                  onPinHover?.(null);
                }}
              >
                <cylinderGeometry args={[radius, radius, 0.72, 16]} />
                <meshStandardMaterial
                  color={isWireSource ? '#22d3ee' : baseColor}
                  emissive={
                    isWireSource || isHovered
                      ? '#22d3ee'
                      : isSameBreadboardBus
                        ? baseColor
                        : wireToolActive
                          ? baseColor
                          : '#000000'
                  }
                  emissiveIntensity={
                    isWireSource || isHovered
                      ? 1.35
                      : isSameBreadboardBus
                        ? 0.95
                        : wireToolActive
                          ? 0.45
                          : 0
                  }
                />
              </mesh>

              {/* Detailed Engineering Pin Callout on Hover or Wire Source */}
              {(isHovered || isWireSource) && (
                <Html distanceFactor={150} position={[0, 5.4, 0]} center style={{ pointerEvents: 'none' }}>
                  <div className="whitespace-nowrap rounded-md border border-cyan-500/70 bg-slate-950/95 px-2 py-1 text-left shadow-xl">
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-cyan-200">
                      <span
                        className="inline-block h-2 w-2 rounded-full"
                        style={{ backgroundColor: baseColor }}
                      />
                      <span>
                        {instance.label} · {pin.label}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[9px] text-slate-400">
                      {formatPinSpec(pin, isBreadboard)}
                    </div>
                    <div className="mt-0.5 text-[9px] font-medium text-emerald-300">
                      {isWireSource
                        ? 'Source selected — click destination pin'
                        : wiringFromPin
                          ? `Click to wire from ${wiringFromPin.instanceId}.${wiringFromPin.pinId}`
                          : 'Click to start jumper wire'}
                    </div>
                  </div>
                </Html>
              )}
            </group>
          );
        })}
    </group>
  );
}
