// Generates a Tauri v2 static `latest.json` updater manifest from a built NSIS installer and `.sig` file.
// Usage:
//   node scripts/generate-latest-json.mjs --version 0.2.0 --url "https://github.com/<owner>/<repo>/releases/download/v0.2.0/NEXTGEN.Electronics.Studio_0.2.0_x64-setup.exe" [--notes "Release notes"]
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
function getArg(name) {
  const idx = args.indexOf(`--${name}`);
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : null;
}

const version = getArg('version') ?? JSON.parse(fs.readFileSync('apps/desktop/src-tauri/tauri.conf.json', 'utf8')).version;
const downloadUrl = getArg('url');
const notes = getArg('notes') ?? `NEXTGEN Electronics Studio v${version}`;

const nsisDir = path.resolve('apps/desktop/src-tauri/target/release/bundle/nsis');
if (!fs.existsSync(nsisDir)) {
  console.error('NSIS bundle directory not found:', nsisDir);
  console.error('Run "npm run tauri:build" first.');
  process.exit(1);
}

const sigFile = fs.readdirSync(nsisDir).find((f) => f.includes(`_${version}_`) && f.endsWith('-setup.exe.sig'));
const exeFile = fs.readdirSync(nsisDir).find((f) => f.includes(`_${version}_`) && f.endsWith('-setup.exe'));
if (!sigFile || !exeFile) {
  console.error('Missing signed NSIS installer or .sig file in:', nsisDir);
  process.exit(1);
}

const signature = fs.readFileSync(path.join(nsisDir, sigFile), 'utf8').trim();
const githubAssetName = exeFile.replace(/\s+/g, '.');
const resolvedUrl =
  downloadUrl ??
  `https://github.com/hengputheaedu-hue/NextGen-Electronics-Studio/releases/download/v${version}/${encodeURIComponent(githubAssetName)}`;

const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64': {
      signature,
      url: resolvedUrl,
    },
  },
};

const outPath = path.join(nsisDir, 'latest.json');
fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log('Generated updater manifest:', outPath);
console.log('Installer binary:', path.join(nsisDir, exeFile));
