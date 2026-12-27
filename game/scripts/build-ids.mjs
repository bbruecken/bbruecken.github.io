// Which commit published which build: recordings name the build, the page shows it under Development. Run in game/.
import { execSync } from 'node:child_process';
const fnv = (t) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
};
const run = (c) => execSync(c, { maxBuffer: 1e8 }).toString();
for (const c of run('git log --format=%h -20 -- builds/MotoX.html').trim().split('\n')) {
  const page = run(`git show ${c}:game/builds/MotoX.html`).replace(/\r\n?/g, '\n');
  const script = page.match(/<script[^>]*type="?module"?[^>]*>([\s\S]*?)<\/script>/);
  console.log(c, script ? fnv(script[1]) : '-', run(`git log -1 --format=%s ${c}`).trim().slice(0, 70));
}
