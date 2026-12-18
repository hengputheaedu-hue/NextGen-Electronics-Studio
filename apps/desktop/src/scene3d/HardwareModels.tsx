import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CircuitComponentInstance } from '@nextgen/circuit-schema';
import { computeResistorBands, getLedPalette } from './sceneMath';
import {
  getArduinoUnoPcbTexture,
  getAtmegaChipTexture,
  getBreadboardFaceTexture,
  getBuzzerTopTexture,
  getEsp32PcbTexture,
  getEsp32ShieldTexture,
  getHcSr04PcbTexture,
  getSg90LabelTexture,
  getTransducerMeshTexture,
} from './pcbTextures';

function FemaleHeaderStrip({
  position,
  pinCount,
  height = 8.5,
}: {
  position: [number, number, number];
  pinCount: number;
  height?: number;
}) {
  const length = pinCount * 2.54 + 0.8;
  return (
    <group position={position}>
      {/* Matte Black Shroud */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[length, height, 2.7]} />
        <meshStandardMaterial color="#111827" roughness={0.6} />
      </mesh>
      {/* Individual Socket Cavities along Top Face */}
      {Array.from({ length: pinCount }).map((_, idx) => {
        const x = -((pinCount - 1) * 2.54) / 2 + idx * 2.54;
        return (
          <mesh key={idx} position={[x, height / 2 + 0.04, 0]}>
            <boxGeometry args={[1.15, 0.14, 1.15]} />
            <meshStandardMaterial color="#020617" roughness={0.95} />
          </mesh>
        );
      })}
    </group>
  );
}

function ArduinoUno3D({ pin13High }: { pin13High: boolean }) {
  const pcbTexture = useMemo(() => getArduinoUnoPcbTexture(), []);
  const icTexture = useMemo(() => getAtmegaChipTexture(), []);

  return (
    <group name="arduino-uno-r3">
      {/* Main PCB Core (68.6 x 1.6 x 53.4 mm) */}
      <mesh position={[0, 0.8, 0]} castShadow receiveShadow>
        <boxGeometry args={[68.6, 1.6, 53.4]} />
        <meshStandardMaterial color="#006b76" roughness={0.42} metalness={0.12} />
      </mesh>

      {/* High-DPI Silkscreen & Copper Trace Top Layer */}
      <mesh position={[0, 1.62, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[68.2, 53.0]} />
        <meshStandardMaterial
          map={pcbTexture ?? undefined}
          color={pcbTexture ? '#ffffff' : '#007580'}
          roughness={0.42}
          metalness={0.08}
        />
      </mesh>

      {/* USB-B Metallic Port with Recessed Dark Cavity & Tongue */}
      <group position={[-30.5, 7.1, -11.5]}>
        <mesh castShadow>
          <boxGeometry args={[16, 11, 12]} />
          <meshStandardMaterial color="#d4dce6" roughness={0.22} metalness={0.88} />
        </mesh>
        <mesh position={[-7.6, 0, 0]}>
          <boxGeometry args={[1.2, 7.6, 8.2]} />
          <meshStandardMaterial color="#0f172a" roughness={0.85} />
        </mesh>
        <mesh position={[-6.8, 0, 0]}>
          <boxGeometry args={[2.2, 2.2, 4.4]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
        </mesh>
      </group>

      {/* DC Barrel Power Jack with Hollow Cavity & Brass Center Pin */}
      <group position={[-30, 6.6, 17.5]}>
        <mesh castShadow>
          <boxGeometry args={[14, 10.5, 9]} />
          <meshStandardMaterial color="#1a2230" roughness={0.55} metalness={0.12} />
        </mesh>
        <mesh position={[-6.9, 0.4, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[3.1, 3.1, 0.5, 20]} />
          <meshStandardMaterial color="#020617" roughness={0.9} />
        </mesh>
        <mesh position={[-6.4, 0.4, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.9, 0.9, 1.8, 14]} />
          <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.2} />
        </mesh>
      </group>

      {/* Two Cylindrical Electrolytic Capacitors (Power Filtering) */}
      {[
        [-18.5, 14.5],
        [-11.2, 14.5],
      ].map(([cx, cz], idx) => (
        <group key={idx} position={[cx, 4.6, cz]}>
          <mesh castShadow>
            <cylinderGeometry args={[3.1, 3.1, 6.0, 22]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position={[0, 3.05, 0]}>
            <cylinderGeometry args={[2.8, 2.8, 0.12, 20]} />
            <meshStandardMaterial color="#1e293b" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* AMS1117 SOT-223 Voltage Regulator */}
      <group position={[-20, 2.5, 5.5]}>
        <mesh castShadow>
          <boxGeometry args={[6.5, 1.8, 3.5]} />
          <meshStandardMaterial color="#111827" roughness={0.55} />
        </mesh>
        <mesh position={[0, -0.3, -2.1]}>
          <boxGeometry args={[3.2, 0.4, 1.4]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
        </mesh>
      </group>

      {/* ATmega328P DIP-28 Socket + IC + 28 Metallic Legs + Laser-Etched Top */}
      <group position={[10, 0, 8.5]}>
        <mesh position={[0, 2.7, 0]} castShadow>
          <boxGeometry args={[36.2, 2.0, 9.8]} />
          <meshStandardMaterial color="#0f172a" roughness={0.7} />
        </mesh>
        <mesh position={[0, 4.6, 0]} castShadow>
          <boxGeometry args={[35.0, 2.2, 7.6]} />
          <meshStandardMaterial color="#1b2029" roughness={0.48} metalness={0.12} />
        </mesh>
        <mesh position={[0, 5.73, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[34.4, 7.2]} />
          <meshStandardMaterial
            map={icTexture ?? undefined}
            color={icTexture ? '#ffffff' : '#1e293b'}
            roughness={0.45}
          />
        </mesh>
        {/* 14 Silver Pins on Each Side */}
        {Array.from({ length: 14 }).map((_, i) => {
          const lx = -16.51 + i * 2.54;
          return (
            <group key={i}>
              <mesh position={[lx, 3.2, -4.4]}>
                <boxGeometry args={[0.55, 2.6, 0.7]} />
                <meshStandardMaterial color="#d4dce6" metalness={0.9} roughness={0.2} />
              </mesh>
              <mesh position={[lx, 3.2, 4.4]}>
                <boxGeometry args={[0.55, 2.6, 0.7]} />
                <meshStandardMaterial color="#d4dce6" metalness={0.9} roughness={0.2} />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* 16 MHz Rounded Silver Crystal Oscillator */}
      <group position={[-11.5, 3.1, 2.5]}>
        <mesh castShadow>
          <boxGeometry args={[8.5, 3.0, 4.0]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.92} />
        </mesh>
        <mesh position={[-4.2, 0, 0]}>
          <cylinderGeometry args={[2.0, 2.0, 3.0, 16]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.92} />
        </mesh>
        <mesh position={[4.2, 0, 0]}>
          <cylinderGeometry args={[2.0, 2.0, 3.0, 16]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.92} />
        </mesh>
      </group>

      {/* Tactile Reset Button with Red/White Plunger */}
      <group position={[-25, 2.8, -21]}>
        <mesh castShadow>
          <boxGeometry args={[5.8, 2.2, 5.8]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.8} />
        </mesh>
        <mesh position={[0, 1.5, 0]} castShadow>
          <cylinderGeometry args={[1.7, 1.7, 1.6, 18]} />
          <meshStandardMaterial color="#ef4444" roughness={0.38} />
        </mesh>
      </group>

      {/* 4 Female Pin Header Banks with Individual Socket Holes */}
      <FemaleHeaderStrip position={[-5.08, 5.8, -24.13]} pinCount={8} />
      <FemaleHeaderStrip position={[18.39, 5.8, -24.13]} pinCount={8} />
      <FemaleHeaderStrip position={[2.54, 5.8, 24.13]} pinCount={6} />
      <FemaleHeaderStrip position={[20.95, 5.8, 24.13]} pinCount={6} />

      {/* ICSP 2x3 Gold Male Pin Header */}
      <group position={[29.5, 1.8, 0]}>
        <mesh position={[0, 1.2, 0]} castShadow>
          <boxGeometry args={[5.2, 2.4, 7.8]} />
          <meshStandardMaterial color="#111827" roughness={0.6} />
        </mesh>
        {[-1.27, 1.27].map((gx) =>
          [-2.54, 0, 2.54].map((gz) => (
            <mesh key={`${gx}-${gz}`} position={[gx, 4.2, gz]} castShadow>
              <boxGeometry args={[0.64, 5.2, 0.64]} />
              <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.2} />
            </mesh>
          ))
        )}
      </group>

      {/* On-Board SMD LEDs: ON (Green), L (Amber live D13), TX & RX */}
      <mesh position={[23.8, 2.2, -9.2]}>
        <boxGeometry args={[2.2, 1.0, 1.3]} />
        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.15} />
      </mesh>
      <mesh position={[-12, 2.2, -13.2]}>
        <boxGeometry args={[2.2, 1.0, 1.3]} />
        <meshStandardMaterial
          color="#f59e0b"
          emissive="#fbbf24"
          emissiveIntensity={pin13High ? 2.8 : 0.14}
        />
      </mesh>
      <mesh position={[-12, 2.2, -9.8]}>
        <boxGeometry args={[2.0, 0.9, 1.2]} />
        <meshStandardMaterial color="#f59e0b" emissive="#fbbf24" emissiveIntensity={0.22} />
      </mesh>
      <mesh position={[-12, 2.2, -7.2]}>
        <boxGeometry args={[2.0, 0.9, 1.2]} />
        <meshStandardMaterial color="#f59e0b" emissive="#fbbf24" emissiveIntensity={0.18} />
      </mesh>
    </group>
  );
}

function Esp32DevKit3D({ ledOn = false }: { ledOn?: boolean }) {
  const pcbTexture = useMemo(() => getEsp32PcbTexture(), []);
  const shieldTexture = useMemo(() => getEsp32ShieldTexture(), []);

  return (
    <group name="esp32-devkit-v1">
      {/* Matte Black PCB (55 x 1.6 x 28 mm) */}
      <mesh position={[0, 0.8, 0]} castShadow receiveShadow>
        <boxGeometry args={[55.0, 1.6, 28.0]} />
        <meshStandardMaterial color="#141820" roughness={0.48} metalness={0.12} />
      </mesh>

      {/* High-DPI Silkscreen & Gold Meander Wi-Fi Antenna */}
      <mesh position={[0, 1.63, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[54.6, 27.6]} />
        <meshStandardMaterial
          map={pcbTexture ?? undefined}
          color={pcbTexture ? '#ffffff' : '#141820'}
          roughness={0.48}
          metalness={0.12}
        />
      </mesh>

      {/* Brushed Aluminum ESP-WROOM-32 RF Shield */}
      <group position={[11.2, 3.2, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[18.2, 3.2, 18.0]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.86} roughness={0.28} />
        </mesh>
        <mesh position={[0, 1.63, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[17.8, 17.6]} />
          <meshStandardMaterial
            map={shieldTexture ?? undefined}
            color={shieldTexture ? '#ffffff' : '#cbd5e1'}
            metalness={0.78}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* USB-C Metallic Port with Dark Recess */}
      <group position={[-24.2, 3.2, 0]}>
        <mesh castShadow>
          <boxGeometry args={[8.4, 3.4, 9.0]} />
          <meshStandardMaterial color="#d4dce6" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[-4.0, 0, 0]}>
          <boxGeometry args={[0.8, 2.0, 6.8]} />
          <meshStandardMaterial color="#020617" roughness={0.9} />
        </mesh>
        <mesh position={[-3.6, 0, 0]}>
          <boxGeometry args={[1.4, 0.5, 4.8]} />
          <meshStandardMaterial color="#38bdf8" roughness={0.4} />
        </mesh>
      </group>

      {/* EN & BOOT Tactile Switches */}
      {[-7.2, 7.2].map((bz, idx) => (
        <group key={idx} position={[-20.5, 2.3, bz]}>
          <mesh castShadow>
            <boxGeometry args={[4.2, 1.4, 3.2]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.9, 0]} castShadow>
            <cylinderGeometry args={[0.9, 0.9, 0.8, 14]} />
            <meshStandardMaterial color="#1e293b" roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* CP2102 QFN USB-UART IC + AMS1117 Regulator */}
      <mesh position={[-11.8, 2.2, 0]} castShadow>
        <boxGeometry args={[5.0, 1.1, 5.0]} />
        <meshStandardMaterial color="#0f172a" roughness={0.5} />
      </mesh>
      <mesh position={[-12.5, 2.3, -6.2]} castShadow>
        <boxGeometry args={[4.6, 1.3, 3.0]} />
        <meshStandardMaterial color="#111827" roughness={0.55} />
      </mesh>

      {/* 30 Upright Gold-Plated Square Pin Headers (15 Left + 15 Right) */}
      {[-11.43, 11.43].map((rz, side) => (
        <group key={side}>
          <mesh position={[0, 2.9, rz]} castShadow>
            <boxGeometry args={[38.5, 2.6, 2.5]} />
            <meshStandardMaterial color="#0f172a" roughness={0.65} />
          </mesh>
          {Array.from({ length: 15 }).map((_, idx) => {
            const px = -17.78 + idx * 2.54;
            return (
              <mesh key={idx} position={[px, 6.2, rz]} castShadow>
                <boxGeometry args={[0.64, 7.6, 0.64]} />
                <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.18} />
              </mesh>
            );
          })}
        </group>
      ))}

      {/* Red Power LED & Onboard Blue GPIO2 LED */}
      <mesh position={[-14.5, 2.1, -4.5]}>
        <boxGeometry args={[1.8, 0.8, 1.1]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.4} />
      </mesh>
      <mesh position={[-14.5, 2.1, 4.5]}>
        <boxGeometry args={[1.8, 0.8, 1.1]} />
        <meshStandardMaterial
          color="#38bdf8"
          emissive="#38bdf8"
          emissiveIntensity={ledOn ? 2.6 : 0.75}
        />
      </mesh>
    </group>
  );
}

function Breadboard830_3D() {
  const holesRef = useRef<THREE.InstancedMesh>(null);
  const faceTexture = useMemo(() => getBreadboardFaceTexture(), []);

  const holePositions = useMemo(() => {
    const coords: Array<[number, number, number]> = [];
    for (let col = 0; col < 60; col++) {
      const x = -74.93 + col * 2.54;
      for (let r = 0; r < 5; r++) {
        coords.push([x, 9.54, -3.81 - r * 2.54]);
        coords.push([x, 9.54, 3.81 + r * 2.54]);
      }
    }
    for (let g = 0; g < 10; g++) {
      const base = -68.58 + g * 15.24;
      for (let i = 0; i < 5; i++) {
        const x = base + i * 2.54;
        coords.push([x, 9.54, -22.86]);
        coords.push([x, 9.54, -20.32]);
        coords.push([x, 9.54, 20.32]);
        coords.push([x, 9.54, 22.86]);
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
        <meshStandardMaterial color="#f1f5f9" roughness={0.52} metalness={0.02} />
      </mesh>

      {/* High-DPI Printed Row/Column & Power Rail Markings */}
      <mesh position={[0, 9.51, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[164.6, 54.0]} />
        <meshStandardMaterial
          map={faceTexture ?? undefined}
          color={faceTexture ? '#ffffff' : '#f1f5f9'}
          roughness={0.55}
        />
      </mesh>

      {/* Center DIP Channel Trough */}
      <mesh position={[0, 9.42, 0]}>
        <boxGeometry args={[165.2, 0.7, 3.2]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.72} />
      </mesh>

      {/* Side Dovetail Interlock Tabs */}
      {[-48, 48].map((tx) => (
        <mesh key={tx} position={[tx, 4.4, -27.8]}>
          <boxGeometry args={[8.5, 6.2, 1.4]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.55} />
        </mesh>
      ))}

      {/* Single-Draw-Call Instanced Tie-Point Holes */}
      <instancedMesh ref={holesRef} args={[undefined, undefined, holePositions.length]}>
        <boxGeometry args={[1.08, 0.16, 1.08]} />
        <meshStandardMaterial color="#0f172a" roughness={0.9} />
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
  const glow = lit ? Math.max(0.75, brightness * 2.8) : 0.08;
  return (
    <group name="led-5mm">
      {/* Anode (+) Longer Lead & Cathode (-) Lead */}
      <mesh position={[-1.27, 3.8, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.28, 7.6, 10]} />
        <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.18} />
      </mesh>
      <mesh position={[1.27, 3.3, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.28, 6.6, 10]} />
        <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.18} />
      </mesh>

      {/* Visible Internal Metal Anvil & Reflector Cup inside Epoxy Lens */}
      <mesh position={[-0.7, 9.4, 0]}>
        <boxGeometry args={[0.5, 3.4, 0.35]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.95} roughness={0.15} />
      </mesh>
      <mesh position={[0.7, 9.8, 0]}>
        <boxGeometry args={[1.1, 2.8, 0.35]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.95} roughness={0.15} />
      </mesh>

      {/* Rim Base Flange */}
      <mesh position={[0, 7.6, 0]} castShadow>
        <cylinderGeometry args={[2.95, 2.95, 1.0, 28]} />
        <meshStandardMaterial
          color={palette.hex}
          emissive={palette.emissive}
          emissiveIntensity={glow * 0.65}
          transparent
          opacity={0.86}
          roughness={0.14}
        />
      </mesh>

      {/* Glossy Translucent Cylindrical Lens */}
      <mesh position={[0, 10.6, 0]} castShadow>
        <cylinderGeometry args={[2.5, 2.5, 5.2, 28]} />
        <meshPhysicalMaterial
          color={palette.hex}
          emissive={palette.emissive}
          emissiveIntensity={glow}
          transparent
          opacity={lit ? 0.92 : 0.66}
          roughness={0.08}
          clearcoat={1.0}
          clearcoatRoughness={0.06}
        />
      </mesh>

      {/* Glossy Hemispherical Top Dome */}
      <mesh position={[0, 13.2, 0]} castShadow>
        <sphereGeometry args={[2.5, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial
          color={palette.hex}
          emissive={palette.emissive}
          emissiveIntensity={glow * 1.2}
          transparent
          opacity={lit ? 0.96 : 0.68}
          roughness={0.08}
          clearcoat={1.0}
          clearcoatRoughness={0.06}
        />
      </mesh>

      {lit && (
        <pointLight
          position={[0, 14.8, 0]}
          color={palette.emissive}
          intensity={Math.max(5, brightness * 20)}
          distance={48}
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
      {/* Vertical Tinned Copper Leads at exact -7.62mm and +7.62mm */}
      <mesh position={[-7.62, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 4.4, 10]} />
        <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.18} />
      </mesh>
      <mesh position={[7.62, 2.2, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 4.4, 10]} />
        <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.18} />
      </mesh>

      {/* Horizontal Wire Span */}
      <mesh position={[0, 4.4, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 15.24, 10]} />
        <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.18} />
      </mesh>

      {/* Sculpted Ceramic Carbon-Film Resistor Body */}
      <mesh position={[0, 4.4, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[1.38, 1.38, 6.8, 24]} />
        <meshPhysicalMaterial color="#e6c896" roughness={0.35} clearcoat={0.5} />
      </mesh>
      <mesh position={[-3.2, 4.4, 0]} castShadow>
        <sphereGeometry args={[1.62, 20, 16]} />
        <meshPhysicalMaterial color="#e6c896" roughness={0.35} clearcoat={0.5} />
      </mesh>
      <mesh position={[3.2, 4.4, 0]} castShadow>
        <sphereGeometry args={[1.62, 20, 16]} />
        <meshPhysicalMaterial color="#e6c896" roughness={0.35} clearcoat={0.5} />
      </mesh>

      {/* 4 Dynamic EIA Color Bands */}
      {[
        [-2.0, b1],
        [-0.7, b2],
        [0.6, b3],
        [2.2, b4],
      ].map(([x, hex], idx) => (
        <mesh key={idx} position={[x as number, 4.4, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[1.44, 1.44, 0.58, 24]} />
          <meshStandardMaterial
            color={hex as string}
            roughness={0.32}
            metalness={idx === 3 ? 0.72 : 0.1}
          />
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
          <meshStandardMaterial color="#d4dce6" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}

      {/* Main Switch Housing */}
      <mesh position={[0, 2.8, 0]} castShadow>
        <boxGeometry args={[6.2, 3.2, 6.2]} />
        <meshStandardMaterial color="#1e293b" roughness={0.5} />
      </mesh>

      {/* Brushed Steel Top Plate + 4 Corner Rivets */}
      <mesh position={[0, 4.45, 0]} castShadow>
        <boxGeometry args={[6.0, 0.45, 6.0]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
      </mesh>
      {[
        [-2.2, -2.2],
        [2.2, -2.2],
        [-2.2, 2.2],
        [2.2, 2.2],
      ].map(([rx, rz], i) => (
        <mesh key={i} position={[rx, 4.72, rz]}>
          <cylinderGeometry args={[0.45, 0.45, 0.25, 12]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} />
        </mesh>
      ))}

      {/* Depressible Chamfered Plunger */}
      <mesh position={[0, pressed ? 4.95 : 5.5, 0]} castShadow>
        <cylinderGeometry args={[1.75, 1.9, 1.9, 24]} />
        <meshStandardMaterial color={pressed ? '#06b6d4' : '#0f172a'} roughness={0.38} />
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
          <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.2} />
        </mesh>
      ))}

      {/* Blue Metal-Cased Potentiometer Body */}
      <mesh position={[0, 5.2, 0]} castShadow>
        <cylinderGeometry args={[8.2, 8.2, 7.0, 32]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.4} metalness={0.18} />
      </mesh>
      <mesh position={[0, 8.8, 0]}>
        <cylinderGeometry args={[8.4, 8.4, 0.5, 32]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* Brass Hex Mounting Nut & Threaded Bushing */}
      <mesh position={[0, 9.6, 0]} castShadow>
        <cylinderGeometry args={[5.2, 5.2, 1.4, 6]} />
        <meshStandardMaterial color="#d4af37" metalness={0.88} roughness={0.24} />
      </mesh>
      <mesh position={[0, 11.2, 0]} castShadow>
        <cylinderGeometry args={[3.4, 3.4, 2.4, 20]} />
        <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.28} />
      </mesh>

      {/* Rotatable Fluted Knurled Knob with White Pointer Indicator */}
      <group position={[0, 15.8, 0]} rotation={[0, -shaftAngleRad, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[5.5, 6.2, 7.2, 28]} />
          <meshStandardMaterial color="#111827" roughness={0.38} metalness={0.22} />
        </mesh>
        {/* Knurled Grip Ridges */}
        {Array.from({ length: 12 }).map((_, i) => {
          const ang = (i / 12) * Math.PI * 2;
          return (
            <mesh
              key={i}
              position={[Math.sin(ang) * 5.7, 0, Math.cos(ang) * 5.7]}
              rotation={[0, ang, 0]}
            >
              <boxGeometry args={[0.55, 6.4, 0.65]} />
              <meshStandardMaterial color="#1e293b" roughness={0.45} />
            </mesh>
          );
        })}
        <mesh position={[0, 3.68, -2.2]}>
          <boxGeometry args={[1.1, 0.3, 3.6]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      </group>
    </group>
  );
}

function ServoSg90_3D({ angleDeg }: { angleDeg: number }) {
  const clamped = Math.max(0, Math.min(180, angleDeg));
  const hornRad = ((clamped - 90) * Math.PI) / 180;
  const labelTex = useMemo(() => getSg90LabelTexture(), []);

  return (
    <group name="servo-sg90">
      {/* Internal Visible Nylon Gears (through translucent blue shell) */}
      <mesh position={[5.2, 18.2, 0]}>
        <cylinderGeometry args={[4.4, 4.4, 4.2, 18]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.5} />
      </mesh>
      <mesh position={[-3.2, 17.5, 0]}>
        <cylinderGeometry args={[3.4, 3.4, 3.6, 16]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
      </mesh>

      {/* Translucent Royal-Blue SG90 Housing */}
      <mesh position={[0, 11.2, 0]} castShadow>
        <boxGeometry args={[22.5, 22.4, 11.8]} />
        <meshPhysicalMaterial
          color="#2563eb"
          roughness={0.22}
          transparent
          opacity={0.82}
          clearcoat={0.7}
        />
      </mesh>

      {/* Side Sticker Label ("TowerPro Micro Servo 9g SG90") */}
      <mesh position={[0, 9.6, 5.95]}>
        <planeGeometry args={[18.5, 9.5]} />
        <meshStandardMaterial map={labelTex ?? undefined} roughness={0.4} />
      </mesh>

      {/* Mounting Ears */}
      <mesh position={[0, 16.0, 0]} castShadow>
        <boxGeometry args={[32.2, 2.2, 11.8]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.35} />
      </mesh>

      {/* Gear Cap + Output Spline */}
      <mesh position={[5.2, 24.0, 0]} castShadow>
        <cylinderGeometry args={[5.5, 5.5, 3.4, 24]} />
        <meshStandardMaterial color="#1e40af" roughness={0.35} />
      </mesh>
      <mesh position={[5.2, 26.0, 0]}>
        <cylinderGeometry args={[2.1, 2.1, 1.4, 16]} />
        <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* Live Rotating White Servo Horn with Center Screw */}
      <group position={[5.2, 27.1, 0]} rotation={[0, -hornRad, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[2.6, 2.6, 1.8, 18]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.0, 0]}>
          <cylinderGeometry args={[1.0, 1.0, 0.3, 14]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[6.8, 0.2, 0]} castShadow>
          <boxGeometry args={[14.4, 1.4, 3.4]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.35} />
        </mesh>
      </group>

      {/* 3-Wire Color-Coded Pigtail Header (Brown GND / Red VCC / Orange SIG) */}
      {[-2.54, 0, 2.54].map((x, i) => (
        <mesh key={i} position={[x, 1.6, 6.35]}>
          <boxGeometry args={[0.9, 3.2, 0.9]} />
          <meshStandardMaterial color={i === 0 ? '#78350f' : i === 1 ? '#dc2626' : '#f97316'} />
        </mesh>
      ))}
    </group>
  );
}

function PiezoBuzzer3D({ active }: { active: boolean }) {
  const topTex = useMemo(() => getBuzzerTopTexture(), []);
  return (
    <group name="buzzer-piezo">
      {/* 2 Metallic Pins */}
      {[-2.54, 2.54].map((x, i) => (
        <mesh key={i} position={[x, 1.5, 0]}>
          <cylinderGeometry args={[0.35, 0.35, 3.0, 10]} />
          <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.18} />
        </mesh>
      ))}
      {/* Black Cylindrical Acoustic Housing */}
      <mesh position={[0, 6.5, 0]} castShadow>
        <cylinderGeometry args={[6.1, 6.1, 7.6, 32]} />
        <meshStandardMaterial color="#111827" roughness={0.45} />
      </mesh>
      {/* Top Polarity Silkscreen Face */}
      <mesh position={[0, 10.33, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[5.9, 32]} />
        <meshStandardMaterial map={topTex ?? undefined} color={topTex ? '#ffffff' : '#111827'} />
      </mesh>
      {/* Recessed Metallic Acoustic Diaphragm */}
      <mesh position={[0, 10.38, 0]}>
        <cylinderGeometry args={[2.0, 2.0, 0.2, 24]} />
        <meshStandardMaterial
          color={active ? '#22d3ee' : '#cbd5e1'}
          emissive={active ? '#06b6d4' : '#000000'}
          emissiveIntensity={active ? 1.6 : 0}
          metalness={0.85}
          roughness={0.2}
        />
      </mesh>
      {/* Active Acoustic Wave Rings */}
      {active && (
        <>
          <mesh position={[0, 12.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[4.2, 0.25, 10, 28]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.75} />
          </mesh>
          <mesh position={[0, 14.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[6.4, 0.22, 10, 32]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.45} />
          </mesh>
        </>
      )}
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
    : '#f1f5f9';
  return (
    <group name="rgb-led-5mm">
      {[-3.81, -1.27, 1.27, 3.81].map((x, i) => (
        <mesh key={i} position={[x, 3.6, 0]}>
          <cylinderGeometry args={[0.28, 0.28, 7.2, 10]} />
          <meshStandardMaterial color="#d4dce6" metalness={0.92} roughness={0.18} />
        </mesh>
      ))}
      <mesh position={[0, 7.6, 0]} castShadow>
        <cylinderGeometry args={[3.0, 3.0, 1.0, 24]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.3} />
      </mesh>
      <mesh position={[0, 10.4, 0]} castShadow>
        <cylinderGeometry args={[2.6, 2.6, 5.2, 28]} />
        <meshPhysicalMaterial
          color={hex}
          emissive={hex}
          emissiveIntensity={lit ? 2.4 : 0.08}
          transparent
          opacity={lit ? 0.94 : 0.72}
          roughness={0.12}
          clearcoat={1.0}
        />
      </mesh>
      <mesh position={[0, 13.0, 0]} castShadow>
        <sphereGeometry args={[2.6, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial
          color={hex}
          emissive={hex}
          emissiveIntensity={lit ? 2.6 : 0.08}
          transparent
          opacity={lit ? 0.96 : 0.72}
          roughness={0.12}
          clearcoat={1.0}
        />
      </mesh>
      {lit && <pointLight position={[0, 14.8, 0]} color={hex} intensity={16} distance={45} decay={2} />}
    </group>
  );
}

function UltrasonicHcSr04_3D({ echoActive }: { echoActive: boolean }) {
  const pcbTex = useMemo(() => getHcSr04PcbTexture(), []);
  const meshTex = useMemo(() => getTransducerMeshTexture(), []);

  return (
    <group name="hc-sr04">
      {/* Royal Blue Vertical Sensor PCB */}
      <mesh position={[0, 12.0, 0]} castShadow>
        <boxGeometry args={[45.0, 20.0, 1.8]} />
        <meshStandardMaterial color="#1444a3" roughness={0.42} />
      </mesh>
      {/* Front Silkscreen */}
      <mesh position={[0, 12.0, 0.94]}>
        <planeGeometry args={[44.6, 19.6]} />
        <meshStandardMaterial map={pcbTex ?? undefined} color={pcbTex ? '#ffffff' : '#1444a3'} />
      </mesh>

      {/* Center 4.000 MHz Silver Crystal */}
      <mesh position={[0, 18.2, 2.2]} castShadow>
        <boxGeometry args={[8.4, 3.2, 2.6]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.2} />
      </mesh>

      {/* Left (T) & Right (R) Brushed Aluminum Ultrasonic Transducers with Mesh Grills */}
      {[-12.5, 12.5].map((x, i) => (
        <group key={i} position={[x, 12.0, 5.8]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[7.9, 7.9, 10.4, 32]} />
            <meshStandardMaterial color="#d4dce6" metalness={0.88} roughness={0.22} />
          </mesh>
          {/* Perforated Acoustic Mesh Cap */}
          <mesh position={[0, 5.24, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[6.9, 28]} />
            <meshStandardMaterial
              map={meshTex ?? undefined}
              color={echoActive ? '#38bdf8' : '#ffffff'}
              emissive={echoActive ? '#06b6d4' : '#000000'}
              emissiveIntensity={echoActive ? 0.95 : 0}
              roughness={0.45}
            />
          </mesh>
        </group>
      ))}

      {/* 4 Gold-Plated Bottom Header Pins + Black Shroud */}
      <mesh position={[0, 3.4, 4.2]}>
        <boxGeometry args={[10.5, 2.5, 2.6]} />
        <meshStandardMaterial color="#0f172a" roughness={0.65} />
      </mesh>
      {[-3.81, -1.27, 1.27, 3.81].map((x, i) => (
        <mesh key={i} position={[x, 1.6, 7.62]}>
          <boxGeometry args={[0.65, 3.2, 0.65]} />
          <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.18} />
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
    case 'mcu.espressif.esp32_devkit':
      return <Esp32DevKit3D ledOn={pin13High} />;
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
