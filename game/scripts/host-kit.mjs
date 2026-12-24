// Puts everything a hosting computer needs into one folder, dist/host/.
// Run after `vite build --mode ride` (or as `npm run host-kit`).
import { chmodSync, copyFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const OUT = 'dist/host';
mkdirSync(OUT, { recursive: true });
execFileSync(process.execPath, ['scripts/single-file.mjs', 'ride.html', `${OUT}/motox.html`], { stdio: 'inherit' });
const APP = 'play/MotoX Host.app/Contents/Resources';
for (const name of ['host.py', 'rides.py']) copyFileSync(`${APP}/${name}`, `${OUT}/${name}`);
for (const name of ['Host MotoX.command', 'README.md']) copyFileSync(`host/${name}`, `${OUT}/${name}`);
chmodSync(`${OUT}/Host MotoX.command`, 0o755);
console.log(`Ready to copy: ${OUT}/`);
