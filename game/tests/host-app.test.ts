/** The MotoX Host app's launcher, run as a double-click would, on this computer only. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const APP = 'play/MotoX Host.app/Contents/Resources';
const PYTHON = process.env.PYTHON ?? 'python3';
const python = spawnSync(PYTHON, ['--version']).status === 0;
const folder = mkdtempSync(join(tmpdir(), 'moto-app-'));
const source = join(folder, 'newest.html');
const page = (word: string) => `<!doctype html><title>Moto</title><body>${word}${' '.repeat(300_000)}</body></html>`;

const launch = () => spawnSync(PYTHON, ['-B', join(APP, 'hostapp.py'), folder, '--port', '0', '--home', join(folder, 'home'),
  '--source', `file://${source}`, '--bind', '127.0.0.1', '--idle', '4', '--no-show'], { encoding: 'utf8', timeout: 30_000 });
const running = () => (JSON.parse(readFileSync(join(folder, 'home', 'host.json'), 'utf8')) as { port: number }).port;

describe.skipIf(!python)('the MotoX Host app', () => {
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  it('has the same code as the MotoX app for fetching and saving', () => {
    expect(readFileSync(join(APP, 'play.py'), 'utf8')).toBe(readFileSync('play/MotoX.app/Contents/Resources/play.py', 'utf8'));
  });

  it('starts a host that outlives it, once, serving one build to the end', async () => {
    writeFileSync(source, page('first'));
    // Returns although the host goes on: an app that stays is "not responding".
    expect(launch().status).toBe(0);
    const port = running();
    const get = async () => (await fetch(`http://127.0.0.1:${port}/`)).text();
    expect(await get()).toContain('first');
    writeFileSync(source, page('second'));
    expect(launch().status).toBe(0);
    expect(running()).toBe(port);
    expect(await get()).toContain('first');
    expect(existsSync(join(folder, 'home', 'MotoX-host.html'))).toBe(true);
    // Nobody joins: it ends by itself.
    await expect.poll(() => fetch(`http://127.0.0.1:${port}/`).then(() => 'up', () => 'gone'), { timeout: 15_000 })
      .toBe('gone');
  }, 180_000);

  it('serves the kept build when there is no internet', () => {
    rmSync(source);
    expect(launch().status).toBe(0);
    expect(readFileSync(join(folder, 'home', 'host.log'), 'utf8')).toContain('MotoX-host.html');
  }, 180_000);
});
