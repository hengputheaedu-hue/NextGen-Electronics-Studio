import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CircuitComponentInstance } from '@nextgen/circuit-schema';
import { computeResistorBands, getLedPalette } from './sceneMath';

function ArduinoUno3D({ pin13High }: { pin13High: boolean }) {
  return (
    <group name="arduino-uno-r3">
      {/* Main PCB (68.6 x 1.6 x 53.4 mm) */}
      <mesh position={[0, 0.8, 0]} castShadow receiveShadow>
        <boxGeometry args={[68.6, 1.6, 53.4]} />
        <meshStandardMaterial color="#006d77" roughness={0.45} metalness={0.1} />
      </mesh>

      {/* Silkscreen decorative frame lines */}
      <mesh position={[0, 1.65, 0]}>
        <boxGeometry args={[64, 0.08, 49]} />
        <meshStandardMaterial color="#0b8793" roughness={0.6} />
      </mesh>

      {/* USB-B Metallic Port */}
      <mesh position={[-30.5, 7.1, -11.5]} castShadow>
        <boxGeometry args={[16, 11, 12]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.25} metalness={0.85} />
      </mesh>

      {/* DC Barrel Power Jack */}
      <mesh position={[-30, 6.6, 17.5]} castShadow>
        <boxGeometry args={[14, 10.5, 9]} />
        <meshStandardMaterial color="#1e293b" roughness={0.6} metalness={0.15} />
      </mesh>

      {/* ATmega328P DIP-28 Socket + IC */}
      <mesh position={[10, 2.8, 8.5]} castShadow>
        <boxGeometry args={[36, 2.2, 9.5]} />
        <meshStandardMaterial color="#0f172a" roughness={0.7} />
      </mesh>
      <mesh position={[10, 4.6, 8.5]} castShadow>
        <boxGeometry args={[34.5, 2.2, 7.6]} />
        <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.1} />
      </mesh>

      {/* 16 MHz Silver Crystal Oscillator */}
      <mesh position={[-12, 3.0, 2.5]} castShadow>
        <boxGeometry args={[10.5, 3.2, 4.2]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.2} metalness={0.9} />
      </mesh>

      {/* Reset Tactile Button */}
      <mesh position={[-25, 2.8, -21]} castShadow>
        <boxGeometry args={[5.5, 2.2, 5.5]} />
        <meshStandardMaterial color="#94a3b8" roughness={0.35} metalness={0.7} />
      </mesh>
      <mesh position={[-25, 4.4, -21]} castShadow>
        <cylinderGeometry args={[1.6, 1.6, 1.5, 16]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.4} />
      </mesh>

      {/* Top Female Pin Header Banks (AREF..D8 and D7..D0) */}
      <mesh position={[-5.08, 5.8, -24.13]} castShadow>
        <boxGeometry args={[21.4, 8.5, 2.8]} />
        <meshStandardMaterial color="#111827" roughness={0.6} />
      </mesh>
      <mesh position={[18.39, 5.8, -24.13]} castShadow>
        <boxGeometry args={[21.4, 8.5, 2.8]} />
        <meshStandardMaterial color="#111827" roughness={0.6} />
      </mesh>

      {/* Bottom Female Pin Header Banks (Power & Analog A0..A5) */}
      <mesh position={[2.54, 5.8, 24.13]} castShadow>
        <boxGeometry args={[16.2, 8.5, 2.8]} />
        <meshStandardMaterial color="#111827" roughness={0.6} />
      </mesh>
      <mesh position={[20.95, 5.8, 24.13]} castShadow>
        <boxGeometry args={[16.2, 8.5, 2.8]} />
        <meshStandardMaterial color="#111827" roughness={0.6} />
      </mesh>

      {/* ICSP 2x3 Male Header */}
      <mesh position={[29.5, 4.2, 0]} castShadow>
        <boxGeometry args={[5.2, 5.2, 7.8]} />
        <meshStandardMaterial color="#334155" roughness={0.5} />
      </mesh>

      {/* On-Board Power LED (Green) & Pin 13 'L' LED (Amber — live firmware driven) */}
      <mesh position={[24, 2.2, -9]}>
        <boxGeometry args={[2.0, 1.0, 1.4]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.85} />
      </mesh>
      <mesh position={[-12, 2.2, -13]}>
        <boxGeometry args={[2.0, 1.0, 1.4]} />
        <meshStandardMaterial
          color="#f59e0b"
          emissive="#fbbf24"
          emissiveIntensity={pin13High ? 2.4 : 0.12}
        />
      </mesh>
    </group>
  );
}

function Breadboard830_3D() {
  const holesRef = useRef<THREE.InstancedMesh>(null);

  const holePositions = useMemo(() => {
    const coords: Array<[number, number, number]> = [];
    // Terminal strips: 60 columns x 5 rows top & bottom (step 2.54 mm)
    for (let col = 0; col < 60; col++) {
      const x = -74.93 + col * 2.54;
      for (let r = 0; r < 5; r++) {
        coords.push([x, 9.52, -3.81 - r * 2.54]);
        coords.push([x, 9.52, 3.81 + r * 2.54]);
      }
    }
    // Power rail groups: 10 groups of 5 holes on top/bottom rails
    for (let g = 0; g < 10; g++) {
      const base = -68.58 + g * 15.24;
      for (let i = 0; i < 5; i++) {
        const x = base + i * 2.54;
        coords.push([x, 9.52, -22.86]);
        coords.push([x, 9.52, -20.32]);
        coords.push([x, 9.52, 20.32]);
        coords.push([x, 9.52, 22.86]);
      }
    }
    return coords;
  }, []);

  useEffect(() => {
    const mesh = holesRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    holePositions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [holePositions]);

  return (
    <group name="breadboard-830">
      {/* Main Off-White ABS Body */}
      <mesh position={[0, 4.75, 0]} castShadow receiveShadow>
        <boxGeometry args={[165.1, 9.5, 54.5]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.55} metalness={0.02} />
      </mesh>

      {/* Center DIP Channel Trough */}
      <mesh position={[0, 9.4, 0]}>
        <boxGeometry args={[165.2, 0.8, 3.2]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.7} />
      </mesh>

      {/* Red (+) and Blue (-) Power Rail Stripes */}
      <mesh position={[0, 9.53, -24.8]}>
        <boxGeometry args={[152, 0.08, 0.7]} />
        <meshStandardMaterial color="#dc2626" />
      </mesh>
      <mesh position={[0, 9.53, -18.4]}>
        <boxGeometry args={[152, 0.08, 0.7]} />
        <meshStandardMaterial color="#2563eb" />
      </mesh>
      <mesh position={[0, 9.53, 18.4]}>
        <boxGeometry args={[152, 0.08, 0.7]} />
        <meshStandardMaterial color="#dc2626" />
      </mesh>
      <mesh position={[0, 9.53, 24.8]}>
        <boxGeometry args={[152, 0.08, 0.7]} />
        <meshStandardMaterial color="#2563eb" />
      </mesh>

      {/* Single-Draw-Call Instanced Tie-Point Holes */}
      <instancedMesh ref={holesRef} args={[undefined, undefined, holePositions.length]}>
        <boxGeometry args={[1.05, 0.14, 1.05]} />
        <meshStandardMaterial color="#1e293b" roughness={0.85} />
      </instancedMesh>
    </group>
  );
}

function Led5mm3D({
  color,
  lit,
  brightness,
}: {
  color: string;
  lit: boolean;
  brightness: number;
}) {
  const palette = getLedPalette(color);
  const glow = lit ? Math.max(0.6, brightness * 2.6) : 0.08;
  return (
    <group name="led-5mm">
      {/* Anode (+) Long Lead & Cathode (-) Short Lead */}
      <mesh position={[-1.27, 3.8, 0]} castShadow>
        <cylinderGeometry args={[0.3, 0.3, 7.6, 10]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[1.27, 3.3, 0]} castShadow>
        <cylinderGeometry args={[0.3, 0.3, 6.6, 10]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* Rim Base Flange */}
      <mesh position={[0, 7.6, 0]} castShadow>
        <cylinderGeometry args={[2.9, 2.9, 1.0, 24]} />
        <meshStandardMaterial
          color={palette.hex}
          emissive={palette.emissive}
          emissiveIntensity={glow * 0.65}
          transparent
          opacity={0.9}
          roughness={0.2}
        />
      </mesh>

      {/* Main Translucent Cylindrical Body */}
      <mesh position={[0, 10.6, 0]} castShadow>
        <cylinderGeometry args={[2.5, 2.5, 5.2, 24]} />
        <meshStandardMaterial
          color={palette.hex}
          emissive={palette.emissive}
          emissiveIntensity={glow}
          transparent
          opacity={lit ? 0.96 : 0.72}
          roughness={0.15}
        />
      </mesh>

      {/* Hemispherical Top Dome */}
      <mesh position={[0, 13.2, 0]} castShadow>
        <sphereGeometry args={[2.5, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color={palette.hex}
          emissive={palette.emissive}
          emissiveIntensity={glow * 1.15}
          transparent
          opacity={lit ? 0.98 : 0.72}
          roughness={0.15}
        />
      </mesh>

      {lit && (
        <pointLight
          position={[0, 14.5, 0]}
          color={palette.emissive}
          intensity={Math.max(4, brightness * 18)}
          distance={45}
          decay={2}
        />
      )}
    </group>
  );
}

function AxialResistor3D({
  resistanceOhms,
  tolerancePercent,
}: {
  resistanceOhms: number;
  tolerancePercent: number;
}) {
  const [b1, b2, b3, b4] = computeResistorBands(resistanceOhms, tolerancePercent);
  return (
    <group name="resistor-axial">
      {/* Vertical Leg Pins at exact -7.62mm and +7.62mm */}
      <mesh position={[-7.62, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 4.4, 10]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[7.62, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 4.4, 10]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* Horizontal Wire Span */}
      <mesh position={[0, 4.4, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 15.24, 10]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* Ceramic Resistor Body */}
      <mesh position={[0, 4.4, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.35, 1.35, 7.2, 20]} />
        <meshStandardMaterial color="#e7cfa0" roughness={0.55} />
      </mesh>
      {/* End Caps */}
      <mesh position={[-3.3, 4.4, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.55, 1.55, 1.2, 20]} />
        <meshStandardMaterial color="#e7cfa0" roughness={0.55} />
      </mesh>
      <mesh position={[3.3, 4.4, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.55, 1.55, 1.2, 20]} />
        <meshStandardMaterial color="#e7cfa0" roughness={0.55} />
      </mesh>

      {/* 4 Dynamic EIA Color Bands */}
      {[
        [-2.0, b1],
        [-0.7, b2],
        [0.6, b3],
        [2.2, b4],
      ].map(([x, hex], idx) => (
        <mesh key={idx} position={[x as number, 4.4, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[1.41, 1.41, 0.55, 20]} />
          <meshStandardMaterial color={hex as string} roughness={0.4} metalness={idx === 3 ? 0.6 : 0.1} />
        </mesh>
      ))}
    </group>
  );
}

function PushButton3D({ pressed }: { pressed: boolean }) {
  return (
    <group name="pushbutton-tactile">
      {/* 4 Metallic Gull-Wing Leads */}
      {[
        [-3.81, -2.54],
        [3.81, -2.54],
        [-3.81, 2.54],
        [3.81, 2.54],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.2, z]} castShadow>
          <boxGeometry args={[0.7, 2.4, 0.7]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}

      {/* Main Switch Housing */}
      <mesh position={[0, 2.8, 0]} castShadow>
        <boxGeometry args={[6.2, 3.2, 6.2]} />
        <meshStandardMaterial color="#334155" roughness={0.5} />
      </mesh>

      {/* Top Metallic Bezel Plate */}
      <mesh position={[0, 4.45, 0]} castShadow>
        <boxGeometry args={[6.0, 0.4, 6.0]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* Depressible Black Plunger */}
      <mesh position={[0, pressed ? 4.9 : 5.4, 0]} castShadow>
        <cylinderGeometry args={[1.8, 1.8, 1.8, 20]} />
        <meshStandardMaterial color="#0f172a" roughness={0.45} />
      </mesh>
    </group>
  );
}

function Potentiometer3D({ position }: { position: number }) {
  const clamped = Math.max(0, Math.min(1, position));
  const shaftAngleRad = ((-135 + clamped * 270) * Math.PI) / 180;

  return (
    <group name="potentiometer-10k">
      {/* 3 Metallic Legs at Z = 6.35mm */}
      {[-2.54, 0, 2.54].map((x, i) => (
        <mesh key={i} position={[x, 2.4, 6.35]} castShadow>
          <boxGeometry args={[0.8, 4.8, 0.5]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}

      {/* Blue Cylindrical Housing */}
      <mesh position={[0, 5.2, 0]} castShadow>
        <cylinderGeometry args={[8.0, 8.0, 7.0, 28]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.45} metalness={0.15} />
      </mesh>

      {/* Brass Threaded Bushing */}
      <mesh position={[0, 10.2, 0]} castShadow>
        <cylinderGeometry args={[3.4, 3.4, 3.2, 20]} />
        <meshStandardMaterial color="#d4af37" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* Rotatable Knurled Knob with White Pointer */}
      <group position={[0, 15.2, 0]} rotation={[0, -shaftAngleRad, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[5.5, 6.0, 7.2, 24]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.2} />
        </mesh>
        <mesh position={[0, 3.65, -2.2]}>
          <boxGeometry args={[1.0, 0.3, 3.4]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      </group>
    </group>
  );
}

function ServoSg90_3D({ angleDeg }: { angleDeg: number }) {
  const clamped = Math.max(0, Math.min(180, angleDeg));
  const hornRad = ((clamped - 90) * Math.PI) / 180;
  return (
    <group name="servo-sg90">
      {/* Translucent Blue SG90 Housing */}
      <mesh position={[0, 11.2, 0]} castShadow>
        <boxGeometry args={[22.5, 22.4, 11.8]} />
        <meshStandardMaterial color="#2563eb" roughness={0.35} transparent opacity={0.9} />
      </mesh>
      {/* Mounting Ears */}
      <mesh position={[0, 16.0, 0]} castShadow>
        <boxGeometry args={[32.0, 2.2, 11.8]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.4} />
      </mesh>
      {/* Gear Cap */}
      <mesh position={[5.2, 24.0, 0]} castShadow>
        <cylinderGeometry args={[5.5, 5.5, 3.4, 20]} />
        <meshStandardMaterial color="#1e40af" roughness={0.35} />
      </mesh>
      {/* Live Rotating White Servo Horn */}
      <group position={[5.2, 26.4, 0]} rotation={[0, -hornRad, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[2.2, 2.2, 1.8, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
        <mesh position={[6.5, 0.3, 0]} castShadow>
          <boxGeometry args={[14.0, 1.4, 3.2]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
      </group>
      {/* 3-Wire Header Pins */}
      {[-2.54, 0, 2.54].map((x, i) => (
        <mesh key={i} position={[x, 1.4, 6.35]}>
          <boxGeometry args={[0.7, 2.8, 0.7]} />
          <meshStandardMaterial color={i === 0 ? '#78350f' : i === 1 ? '#dc2626' : '#f97316'} />
        </mesh>
      ))}
    </group>
  );
}

function PiezoBuzzer3D({ active }: { active: boolean }) {
  return (
    <group name="buzzer-piezo">
      {/* 2 Metallic Pins */}
      {[-2.54, 2.54].map((x, i) => (
        <mesh key={i} position={[x, 1.5, 0]}>
          <cylinderGeometry args={[0.35, 0.35, 3.0, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
      {/* Black Cylindrical Acoustic Housing */}
      <mesh position={[0, 6.5, 0]} castShadow>
        <cylinderGeometry args={[6.0, 6.0, 7.5, 28]} />
        <meshStandardMaterial color="#111827" roughness={0.5} />
      </mesh>
      {/* Acoustic Aperture Ring (glows subtly cyan when oscillating) */}
      <mesh position={[0, 10.3, 0]}>
        <cylinderGeometry args={[2.0, 2.0, 0.2, 20]} />
        <meshStandardMaterial
          color={active ? '#22d3ee' : '#334155'}
          emissive={active ? '#06b6d4' : '#000000'}
          emissiveIntensity={active ? 1.4 : 0}
        />
      </mesh>
    </group>
  );
}

function RgbLed3D({ r, g, b }: { r: number; g: number; b: number }) {
  const cr = Math.round(Math.max(0, Math.min(1, r)) * 255);
  const cg = Math.round(Math.max(0, Math.min(1, g)) * 255);
  const cb = Math.round(Math.max(0, Math.min(1, b)) * 255);
  const lit = cr + cg + cb > 15;
  const hex = lit
    ? `#${cr.toString(16).padStart(2, '0')}${cg.toString(16).padStart(2, '0')}${cb.toString(16).padStart(2, '0')}`
    : '#e2e8f0';
  return (
    <group name="rgb-led-5mm">
      {[-3.81, -1.27, 1.27, 3.81].map((x, i) => (
        <mesh key={i} position={[x, 3.6, 0]}>
          <cylinderGeometry args={[0.28, 0.28, 7.2, 10]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
      <mesh position={[0, 10.4, 0]} castShadow>
        <cylinderGeometry args={[2.6, 2.6, 5.2, 24]} />
        <meshStandardMaterial
          color={hex}
          emissive={hex}
          emissiveIntensity={lit ? 2.2 : 0.08}
          transparent
          opacity={lit ? 0.96 : 0.78}
          roughness={0.18}
        />
      </mesh>
      <mesh position={[0, 13.0, 0]} castShadow>
        <sphereGeometry args={[2.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color={hex}
          emissive={hex}
          emissiveIntensity={lit ? 2.4 : 0.08}
          transparent
          opacity={lit ? 0.98 : 0.78}
          roughness={0.18}
        />
      </mesh>
      {lit && <pointLight position={[0, 14.5, 0]} color={hex} intensity={14} distance={42} decay={2} />}
    </group>
  );
}

function UltrasonicHcSr04_3D({ echoActive }: { echoActive: boolean }) {
  return (
    <group name="hc-sr04">
      {/* Blue Vertical Sensor PCB */}
      <mesh position={[0, 12.0, 0]} castShadow>
        <boxGeometry args={[45.0, 20.0, 1.8]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.45} />
      </mesh>
      {/* Left & Right Metallic Ultrasonic Transducers */}
      {[-12.5, 12.5].map((x, i) => (
        <group key={i} position={[x, 12.0, 5.5]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[7.8, 7.8, 10.0, 24]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position={[0, 5.1, 0]}>
            <cylinderGeometry args={[6.4, 6.4, 0.3, 20]} />
            <meshStandardMaterial
              color={echoActive ? '#22d3ee' : '#334155'}
              emissive={echoActive ? '#06b6d4' : '#000000'}
              emissiveIntensity={echoActive ? 1.2 : 0}
              roughness={0.6}
            />
          </mesh>
        </group>
      ))}
      {/* 4 Bottom Header Pins */}
      {[-3.81, -1.27, 1.27, 3.81].map((x, i) => (
        <mesh key={i} position={[x, 1.5, 7.62]}>
          <boxGeometry args={[0.65, 3.0, 0.65]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
    </group>
  );
}

export function HardwareModel3D({
  instance,
  simPeripheralState,
  pin13High = false,
}: {
  instance: CircuitComponentInstance;
  simPeripheralState?: Record<string, number | boolean | string>;
  pin13High?: boolean;
}) {
  switch (instance.componentId) {
    case 'mcu.arduino.uno_r3':
      return <ArduinoUno3D pin13High={pin13High} />;
    case 'breadboard.full_830':
      return <Breadboard830_3D />;
    case 'actuator.led.5mm': {
      const lit = Boolean(simPeripheralState?.lit ?? simPeripheralState?.on ?? false);
      const brightness = Number(simPeripheralState?.brightness ?? (lit ? 1 : 0));
      return (
        <Led5mm3D
          color={String(instance.properties.color ?? 'red')}
          lit={lit}
          brightness={brightness}
        />
      );
    }
    case 'passive.resistor.through_hole':
      return (
        <AxialResistor3D
          resistanceOhms={Number(instance.properties.resistanceOhms ?? 220)}
          tolerancePercent={Number(instance.properties.tolerancePercent ?? 5)}
        />
      );
    case 'passive.pushbutton.tactile':
      return (
        <PushButton3D
          pressed={Boolean(simPeripheralState?.pressed ?? instance.properties.pressed)}
        />
      );
    case 'passive.potentiometer.10k':
      return (
        <Potentiometer3D
          position={Number(simPeripheralState?.position ?? instance.properties.position ?? 0.5)}
        />
      );
    case 'actuators.servo.sg90':
      return (
        <ServoSg90_3D
          angleDeg={Number(simPeripheralState?.angleDeg ?? instance.properties.angleDeg ?? 90)}
        />
      );
    case 'actuator.buzzer.piezo':
      return <PiezoBuzzer3D active={Boolean(simPeripheralState?.active ?? false)} />;
    case 'actuator.rgb_led.common_cathode':
      return (
        <RgbLed3D
          r={Number(simPeripheralState?.r ?? 0)}
          g={Number(simPeripheralState?.g ?? 0)}
          b={Number(simPeripheralState?.b ?? 0)}
        />
      );
    case 'sensors.ultrasonic.hc_sr04':
      return <UltrasonicHcSr04_3D echoActive={Boolean(simPeripheralState?.echoActive ?? false)} />;
    default:
      return (
        <mesh position={[0, 4, 0]} castShadow>
          <boxGeometry args={[16, 8, 16]} />
          <meshStandardMaterial color="#475569" roughness={0.6} />
        </mesh>
      );
  }
}
