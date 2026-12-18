// Generates valid minimal RGBA PNG (32x32, 128x128) and Windows ICO icons for Tauri 2 bundling.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('apps/desktop/src-tauri/icons');
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createPng(size) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const border = x < Math.max(2, size >> 4) || y < Math.max(2, size >> 4) || x >= size - Math.max(2, size >> 4) || y >= size - Math.max(2, size >> 4);
      const cx = (x / size) - 0.5;
      const cy = (y / size) - 0.5;
      const trace = Math.abs(cx) < 0.08 || Math.abs(cy) < 0.08;
      const pad = Math.hypot(cx, cy) < 0.24 && Math.hypot(cx, cy) > 0.12;
      if (border) {
        raw[idx] = 6; raw[idx + 1] = 182; raw[idx + 2] = 212; raw[idx + 3] = 255; // cyan-500
      } else if (pad) {
        raw[idx] = 56; raw[idx + 1] = 189; raw[idx + 2] = 248; raw[idx + 3] = 255; // sky-400
      } else if (trace) {
        raw[idx] = 14; raw[idx + 1] = 116; raw[idx + 2] = 144; raw[idx + 3] = 255; // cyan-700
      } else {
        raw[idx] = 15; raw[idx + 1] = 23; raw[idx + 2] = 42; raw[idx + 3] = 255; // slate-900
      }
    }
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createIcoFromPng(pngBuf, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(1, 4); // 1 image
  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size;
  entry[1] = size >= 256 ? 0 : size;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, pngBuf]);
}

const png32 = createPng(32);
const png128 = createPng(128);
const ico = createIcoFromPng(png128, 128);

fs.writeFileSync(path.join(outDir, '32x32.png'), png32);
fs.writeFileSync(path.join(outDir, '128x128.png'), png128);
fs.writeFileSync(path.join(outDir, 'icon.ico'), ico);
console.log('Generated Tauri icons in', outDir);
