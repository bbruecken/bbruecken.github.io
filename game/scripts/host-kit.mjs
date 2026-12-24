// Puts everything a hosting computer needs into one folder, dist/host/.
// Run after `vite build --mode ride` (or as `npm run host-kit`).
import { chmodSync, copyFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const OUT = 'dist/host';
mkdirSync(OUT, { recursive: true });
execFileSync(process.execPath, ['scripts/single-file.mjs', 'ride.html', `${OUT}/motox.html`], { stdio: 'inherit' });
for (const name of ['host.py', 'Host MotoX.command', 'README.md']) copyFileSync(`host/${name}`, `${OUT}/${name}`);
chmodSync(`${OUT}/Host MotoX.command`, 0o755);
console.log(`Ready to copy: ${OUT}/`);
