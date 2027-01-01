// Lists what players sent from the menu (Send feedback or an idea), oldest first. Reads only.
// Usage: node scripts/feedback.mjs <folder with players/> [only newer than this time, as 2026-12-31T18:00:00Z]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [folder, since = ''] = process.argv.slice(2);
if (!folder) {
  console.error('usage: node scripts/feedback.mjs <folder with players/> [since]');
  process.exit(2);
}
const found = new Map();
// A reset moves what was there to `before`.
for (const dir of [join(folder, 'players'), join(folder, 'players', 'before')]) {
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    try {
      const { name, data } = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      for (const f of JSON.parse(data?.['moto.feedback'] ?? '[]')) if (f.at > since) found.set(`${f.at} ${name} ${f.text}`, { name, ...f });
    } catch {
      console.error(`Cannot read ${file}`);
    }
  }
}
for (const [, f] of [...found].sort(([a], [b]) => (a < b ? -1 : 1))) console.log(`${f.at} | ${f.name} | ${f.kind} | ${JSON.stringify(f.text)} | ${JSON.stringify(f.where)}`);
