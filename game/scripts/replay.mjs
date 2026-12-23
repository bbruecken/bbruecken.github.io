// Re-simulates a saved ride session and reports on it.
// Usage: node scripts/replay.mjs <session.json.gz> [--against] [--recorded-spec] [--json]
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('usage: node scripts/replay.mjs <session.json.gz> [--against] [--recorded-spec] [--json]');
  process.exit(2);
}

const server = await createServer({
  root: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  logLevel: 'error',
});
try {
  const load = (path) => server.ssrLoadModule(path);
  // First, so that the sim's tables are built with the same arithmetic as in the page.
  await load('/src/ride/same-math.ts');
  const { readSession, SessionError } = await load('/src/ride/record.ts');
  const { analyse } = await load('/src/ride/analyse.ts');
  const { reportText } = await load('/src/ride/print.ts');
  const { createTestTrack } = await load('/src/sim/ground.ts');
  let opened;
  try {
    const bytes = readFileSync(file);
    opened = await readSession(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  } catch (e) {
    console.error(e instanceof SessionError ? e.message : `Cannot read ${file}: ${e.message}`);
    process.exitCode = 1;
  }
  if (opened) {
    const report = analyse(opened.session, createTestTrack(), {
      against: flag('against'), recordedSpec: flag('recorded-spec'),
    });
    report.warnings.unshift(...opened.problems);
    console.log(flag('json') ? JSON.stringify(report) : reportText(report));
    // 0 = every attempt matched, 3 = something did not.
    if (opened.problems.length || report.attempts.some((a) => !a.match.exact)) process.exitCode = 3;
  }
} finally {
  await server.close();
}
