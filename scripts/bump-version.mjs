// Synchronizes the application version across all monorepo & Tauri manifests.
// Usage: npm run release:bump -- 1.2.1
import fs from 'node:fs';

const nextVersion = process.argv[2]?.replace(/^v/, '').trim();
if (!nextVersion || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(nextVersion)) {
  console.error('Usage: npm run release:bump -- <semver>   (example: 1.2.1)');
  process.exit(1);
}

const jsonFiles = [
  'package.json',
  'apps/desktop/package.json',
  'apps/desktop/src-tauri/tauri.conf.json',
];

for (const file of jsonFiles) {
  const raw = fs.readFileSync(file, 'utf8');
  const updated = raw.replace(/"version":\s*"[^"]+"/, `"version": "${nextVersion}"`);
  fs.writeFileSync(file, updated, 'utf8');
  console.log(`Updated ${file} -> ${nextVersion}`);
}

const cargoPath = 'apps/desktop/src-tauri/Cargo.toml';
const cargoRaw = fs.readFileSync(cargoPath, 'utf8');
const cargoUpdated = cargoRaw.replace(/^version\s*=\s*"[^"]+"/m, `version = "${nextVersion}"`);
fs.writeFileSync(cargoPath, cargoUpdated, 'utf8');
console.log(`Updated ${cargoPath} -> ${nextVersion}`);

console.log(`\nDone! Commit and push to main — GitHub Actions will automatically build, sign, and publish v${nextVersion}.`);
