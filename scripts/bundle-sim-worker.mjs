// Bundles simulation/workers/src/index.mjs + avr8js + peripheral models into a single
// self-contained Node.js ESM worker bundled inside Tauri's Windows installer resources.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const entry = path.resolve('simulation/workers/src/index.mjs');
const outFile = path.resolve('apps/desktop/src-tauri/resources/avr8-worker.mjs');
fs.mkdirSync(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  outfile: outFile,
  minify: true,
  banner: {
    js: '// NEXTGEN Electronics Studio — Self-Contained Isolated ATmega328P avr8js Worker (MIT)',
  },
});

const stat = fs.statSync(outFile);
console.log(`Bundled standalone avr8-worker -> ${outFile} (${(stat.size / 1024).toFixed(1)} KiB)`);
