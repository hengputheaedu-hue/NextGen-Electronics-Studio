import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

function makeCachedTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture | null {
  const existing = textureCache.get(key);
  if (existing) return existing;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  draw(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  textureCache.set(key, tex);
  return tex;
}

export function getArduinoUnoPcbTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('uno-pcb-v1', 1024, 796, (ctx, w, h) => {
    // Authentic Arduino Teal Soldermask
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#007580');
    grad.addColorStop(1, '#005b64');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle Copper Traces under Soldermask
    ctx.strokeStyle = 'rgba(20, 165, 175, 0.35)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 14; i++) {
      const x = 310 + i * 38;
      ctx.beginPath();
      ctx.moveTo(x, 85);
      ctx.lineTo(x, 220 + (i % 4) * 30);
      ctx.lineTo(x + 28, 250 + (i % 4) * 30);
      ctx.lineTo(x + 28, 490);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const y = 320 + i * 26;
      ctx.beginPath();
      ctx.moveTo(150, y);
      ctx.lineTo(360 + i * 22, y);
      ctx.lineTo(400 + i * 22, y + 32);
      ctx.stroke();
    }

    // Crisp White Silkscreen Perimeter Frame
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.78)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // Mounting Holes with Gold Annular Copper Rings
    const holes: Array<[number, number]> = [
      [215, 58],
      [965, 155],
      [965, 640],
      [228, 738],
    ];
    for (const [hx, hy] of holes) {
      ctx.beginPath();
      ctx.arc(hx, hy, 24, 0, Math.PI * 2);
      ctx.fillStyle = '#d4af37';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hx, hy, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#090d16';
      ctx.fill();
    }

    // Arduino Branding & White Graphic Band
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 54px "Segoe UI", Arial, sans-serif';
    ctx.fillText('ARDUINO', 310, 260);

    // Classic Infinity Logo Pill
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(578, 214, 86, 48, 24);
    ctx.fill();
    ctx.strokeStyle = '#006b76';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(604, 238, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(638, 238, 13, 0, Math.PI * 2);
    ctx.stroke();

    // UNO Badge
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 44px "Segoe UI", Arial, sans-serif';
    ctx.fillText('UNO', 686, 258);
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillStyle = '#bae6fd';
    ctx.fillText('R3 · ATmega328P', 688, 286);

    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillText('DIGITAL (PWM~)', 460, 128);
    ctx.fillText('POWER', 475, 675);
    ctx.fillText('ANALOG IN', 765, 675);

    // Top Digital Pin Silkscreen Labels (AREF..D8, D7..D0)
    const topLeftLabels = ['AREF', 'GND', '13', '12', '~11', '~10', '~9', '8'];
    const topRightLabels = ['7', '~6', '~5', '4', '~3', '2', 'TX1', 'RX0'];
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 17px Consolas, monospace';
    ctx.textAlign = 'center';
    topLeftLabels.forEach((lbl, idx) => {
      const px = 304 + idx * 38;
      ctx.fillText(lbl, px, 102);
    });
    topRightLabels.forEach((lbl, idx) => {
      const px = 654 + idx * 38;
      ctx.fillText(lbl, px, 102);
    });

    // Bottom Power & Analog Pin Labels
    const powerLabels = ['RST', '3.3V', '5V', 'GND', 'GND', 'VIN'];
    powerLabels.forEach((lbl, idx) => {
      const px = 455 + idx * 38;
      ctx.fillText(lbl, px, 708);
    });
    for (let i = 0; i < 6; i++) {
      const px = 730 + i * 38;
      ctx.fillText(`A${i}`, px, 708);
    }

    // LED Indicator Silkscreen Labels
    ctx.textAlign = 'left';
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillText('L', 355, 222);
    ctx.fillText('TX', 355, 272);
    ctx.fillText('RX', 355, 304);
    ctx.fillText('ON', 855, 278);
    ctx.fillText('ICSP', 918, 472);
    ctx.fillText('RESET', 112, 134);
  });
}

export function getAtmegaChipTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('atmega328p-top-v1', 512, 140, (ctx, w, h) => {
    ctx.fillStyle = '#1b2029';
    ctx.fillRect(0, 0, w, h);

    // Pin-1 Semicircular Notch on Left
    ctx.fillStyle = '#0d1016';
    ctx.beginPath();
    ctx.arc(0, h / 2, 24, -Math.PI / 2, Math.PI / 2);
    ctx.fill();

    // Pin-1 Dot
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(46, h - 26, 7, 0, Math.PI * 2);
    ctx.fill();

    // Laser-etched Chip Markings
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 28px Consolas, monospace';
    ctx.fillText('ATMEL', 105, 52);
    ctx.font = 'bold 30px Consolas, monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('ATMEGA328P-PU', 105, 92);
    ctx.font = '18px Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('16MHz · AVR 8-BIT', 105, 122);
  });
}

export function getEsp32PcbTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('esp32-pcb-v1', 1024, 520, (ctx, w, h) => {
    // Matte Black ESP32 DevKit Soldermask
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#181c24');
    grad.addColorStop(1, '#0e1117');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle dark gold/copper PCB trace lines
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 15; i++) {
      const x = 180 + i * 47;
      ctx.beginPath();
      ctx.moveTo(x, 65);
      ctx.lineTo(x, 145);
      ctx.moveTo(x, h - 65);
      ctx.lineTo(x, h - 145);
      ctx.stroke();
    }

    // Gold PCB Meander Wi-Fi Antenna at Right End (like real ESP32-WROOM-32)
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 10;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(875, 130);
    ctx.lineTo(975, 130);
    ctx.lineTo(975, 180);
    ctx.lineTo(905, 180);
    ctx.lineTo(905, 230);
    ctx.lineTo(975, 230);
    ctx.lineTo(975, 280);
    ctx.lineTo(905, 280);
    ctx.lineTo(905, 330);
    ctx.lineTo(975, 330);
    ctx.lineTo(975, 385);
    ctx.lineTo(875, 385);
    ctx.stroke();

    // Gold Mounting Holes
    const holes: Array<[number, number]> = [
      [42, 42],
      [42, h - 42],
      [w - 42, 42],
      [w - 42, h - 42],
    ];
    for (const [hx, hy] of holes) {
      ctx.beginPath();
      ctx.arc(hx, hy, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#d4af37';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hx, hy, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#090d16';
      ctx.fill();
    }

    // Crisp White Silkscreen Pin Labels (Top & Bottom Rows)
    const topLabels = ['EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND', 'VIN'];
    const botLabels = ['D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'TX2', 'RX2', 'D4', 'D2', 'D15', 'GND', '3V3'];
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 17px Consolas, monospace';
    ctx.textAlign = 'center';
    topLabels.forEach((lbl, idx) => {
      const px = 180 + idx * 47.2;
      ctx.fillText(lbl, px, 102);
    });
    botLabels.forEach((lbl, idx) => {
      const px = 180 + idx * 47.2;
      ctx.fillText(lbl, px, h - 88);
    });

    // Center Silkscreen Title & Button Labels
    ctx.textAlign = 'left';
    ctx.font = 'bold 24px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('ESP32 DEVKIT V1', 210, 270);
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('EN', 110, 146);
    ctx.fillText('BOOT', 100, h - 134);
    ctx.fillStyle = '#f87171';
    ctx.fillText('PWR', 255, 198);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('IO2', 255, 342);
  });
}

export function getEsp32ShieldTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('esp32-wroom-shield-v1', 512, 512, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#d8dee9');
    grad.addColorStop(0.5, '#c4ccd8');
    grad.addColorStop(1, '#aeb8c6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle brushed horizontal lines
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    for (let y = 0; y < h; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Subtle Perimeter Bevel Line
    ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    // Wi-Fi Emblem
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    for (let r = 28; r <= 72; r += 22) {
      ctx.beginPath();
      ctx.arc(130, 175, r, -Math.PI * 0.78, -Math.PI * 0.22);
      ctx.stroke();
    }
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(130, 178, 9, 0, Math.PI * 2);
    ctx.fill();

    // Etched Espressif Markings
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 42px "Segoe UI", Arial, sans-serif';
    ctx.fillText('ESP32', 210, 165);
    ctx.font = 'bold 26px Consolas, monospace';
    ctx.fillText('ESP-WROOM-32', 80, 260);
    ctx.font = '20px Consolas, monospace';
    ctx.fillStyle = '#334155';
    ctx.fillText('Wi-Fi · BT · BLE', 80, 310);
    ctx.fillText('FCC ID: 2AC7Z-ESPWROOM32', 80, 355);
    ctx.fillText('240 MHz DUAL CORE', 80, 398);
  });
}

export function getBreadboardFaceTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('breadboard-830-face-v1', 1024, 340, (ctx, w, h) => {
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(0, 0, w, h);

    // Power rail colored stripes
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(42, 14, w - 84, 5);
    ctx.fillRect(42, h - 62, w - 84, 5);

    ctx.fillStyle = '#2563eb';
    ctx.fillRect(42, 56, w - 84, 5);
    ctx.fillRect(42, h - 19, w - 84, 5);

    // + and - Rail Markers
    ctx.font = 'bold 22px Consolas, monospace';
    ctx.fillStyle = '#dc2626';
    ctx.fillText('+', 16, 36);
    ctx.fillText('+', w - 32, 36);
    ctx.fillText('+', 16, h - 42);
    ctx.fillText('+', w - 32, h - 42);

    ctx.fillStyle = '#2563eb';
    ctx.fillText('−', 16, 62);
    ctx.fillText('−', w - 32, 62);
    ctx.fillText('−', 16, h - 16);
    ctx.fillText('−', w - 32, h - 16);

    // Row Letters (a..e, f..j)
    ctx.fillStyle = '#475569';
    ctx.font = 'bold 14px Consolas, monospace';
    const topRows = ['a', 'b', 'c', 'd', 'e'];
    const botRows = ['f', 'g', 'h', 'i', 'j'];
    topRows.forEach((ch, idx) => {
      const y = 84 + idx * 15;
      ctx.fillText(ch, 16, y);
      ctx.fillText(ch, w - 26, y);
    });
    botRows.forEach((ch, idx) => {
      const y = 196 + idx * 15;
      ctx.fillText(ch, 16, y);
      ctx.fillText(ch, w - 26, y);
    });

    // Column Numbers 1, 5, 10 .. 60
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 13px Consolas, monospace';
    ctx.textAlign = 'center';
    for (let col = 1; col <= 60; col++) {
      if (col === 1 || col % 5 === 0) {
        const x = 44 + ((col - 1) / 59) * (w - 88);
        ctx.fillText(String(col), x, 74);
        ctx.fillText(String(col), x, h - 68);
      }
    }
  });
}

export function getHcSr04PcbTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('hcsr04-pcb-v1', 768, 340, (ctx, w, h) => {
    ctx.fillStyle = '#1444a3';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    // Transducer silkscreen rings + T / R markings
    ctx.beginPath();
    ctx.arc(176, 170, 126, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w - 176, 170, 126, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('T', 52, 290);
    ctx.fillText('R', w - 52, 290);
    ctx.font = 'bold 30px "Segoe UI", Arial, sans-serif';
    ctx.fillText('HC-SR04', w / 2, 62);
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillStyle = '#bfdbfe';
    ctx.fillText('4.000MHz', w / 2, 180);

    // Bottom Pin Labels
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillText('VCC  TRIG  ECHO  GND', w / 2, h - 26);
  });
}

export function getTransducerMeshTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('hcsr04-mesh-v1', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, h);

    // Metallic mesh crosshatch grill
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    for (let i = -h; i < w + h; i += 14) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + h, 0);
      ctx.lineTo(i, h);
      ctx.stroke();
    }

    // Center acoustic cone reflection
    const rad = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, 95);
    rad.addColorStop(0, 'rgba(203, 213, 225, 0.55)');
    rad.addColorStop(1, 'rgba(15, 23, 42, 0.5)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  });
}

export function getSg90LabelTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('sg90-label-v1', 512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(16, 16, w - 32, h - 32);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(24, 24, w - 48, 64);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 38px "Segoe UI", Arial, sans-serif';
    ctx.fillText('TowerPro™', 44, 70);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 32px "Segoe UI", Arial, sans-serif';
    ctx.fillText('Micro Servo 9g', 44, 146);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 42px Consolas, monospace';
    ctx.fillText('SG90', 44, 204);
  });
}

export function getBuzzerTopTexture(): THREE.CanvasTexture | null {
  return makeCachedTexture('buzzer-top-v1', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.4)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 108, 0, Math.PI * 2);
    ctx.stroke();

    // Plus polarity marking
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 44px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('+', 64, 88);
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('5V PIEZO', w / 2, 212);
  });
}
