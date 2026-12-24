import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';

const PORT = 8951;
const folder = mkdtempSync(join(tmpdir(), 'moto-play-'));
const source = join(folder, 'newest.html');
const page = (word: string) => `<!doctype html><html><head></head><body>${word}${' '.repeat(300_000)}</body></html>`;
let app: ChildProcess;

function call(method: string, path: string, headers: Record<string, string> = {}, body = ''): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port: PORT, method, path, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8').on('data', (d) => (text += d)).on('end', () => resolve({ status: res.statusCode!, body: text }));
    });
    r.on('error', reject);
    r.end(body);
  });
}

beforeAll(async () => {
  writeFileSync(source, page('one'));
  app = spawn('python3', ['play/MotoX.app/Contents/Resources/play.py', folder, '--port', String(PORT), '--serve',
    '--kept', join(folder, 'kept.html'), '--source', `file://${source}`]);
  for (let i = 0; i < 100; i++) {
    if (await call('GET', '/play').catch(() => null)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('did not start');
});
afterAll(() => {
  app.kill();
  rmSync(folder, { recursive: true, force: true });
});

test('serves the newest build, marked, and the kept one when the newest is missing or damaged', async () => {
  const first = await call('GET', '/');
  expect(first.body).toContain('one');
  expect(first.body).toContain('name="moto-play"');
  writeFileSync(source, page('two'));
  expect((await call('GET', '/')).body).toContain('two');
  writeFileSync(source, '<html>half');
  expect((await call('GET', '/')).body).toContain('two');
  rmSync(source);
  expect((await call('GET', '/')).body).toContain('two');
});

test('saves rides, and nothing else', async () => {
  const mine = { 'X-Moto': '1' };
  expect((await call('POST', '/recordings/moto-2026-12-24_095100_a001.txt', mine, 'ride')).status).toBe(200);
  expect(readFileSync(join(folder, 'recordings', 'moto-2026-12-24_095100_a001.txt'), 'utf8')).toBe('ride');
  expect((await call('POST', '/recordings/latest.txt', mine, 'list')).status).toBe(200);
  expect(readFileSync(join(folder, 'recordings', 'newest-rides.txt'), 'utf8')).toBe('list');
  for (const bad of ['/recordings/../evil.txt', '/recordings/moto-..%2Fx.txt', '/recordings/moto-a.sh', '/builds/MotoX.html'])
    expect((await call('POST', bad, mine, 'x')).status).toBe(400);
  expect(existsSync(join(folder, 'evil.txt'))).toBe(false);
});

test('other websites are refused', async () => {
  expect((await call('POST', '/recordings/latest.txt', {}, 'x')).status).toBe(403);
  expect((await call('POST', '/recordings/latest.txt', { 'X-Moto': '1', Host: 'evil.example' }, 'x')).status).toBe(403);
  expect((await call('GET', '/', { Host: 'evil.example:8951' })).status).toBe(403);
});
