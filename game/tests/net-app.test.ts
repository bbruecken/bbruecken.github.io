/** What `host.py` serves so that a browser can install the game: five fixed paths, and nothing else beside it. */
import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PAGE, PYTHON, folder, host, port, python, startHost } from './net-peer.ts';

const RES = 'play/MotoX Host.app/Contents/Resources';
const FILES: Record<string, string> = {
  '/manifest.webmanifest': 'application/manifest+json',
  '/icon-192.png': 'image/png',
  '/icon-512.png': 'image/png',
  '/icon-maskable.png': 'image/png',
  '/apple-touch-icon.png': 'image/png',
};
const fetchFrom = (at: number, path: string, method = 'GET') =>
  new Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }>((resolve, reject) => {
    request({ host: '127.0.0.1', port: at, path, method, headers: { Host: `127.0.0.1:${at}` } }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d));
      res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
    }).on('error', reject).end();
  });

describe.skipIf(!python)('host.py and the files that make the game installable', () => {
  beforeAll(() => startHost(['--idle', '0']), 20_000);
  afterAll(() => {
    host.kill();
    rmSync(folder, { recursive: true, force: true });
  });

  it('serves each of them with its type, never cached or sniffed', async () => {
    for (const [path, type] of Object.entries(FILES)) {
      const got = await fetchFrom(port, path);
      expect(got.status, path).toBe(200);
      expect(got.headers['content-type'], path).toBe(type);
      expect(got.headers['cache-control'], path).toBe('no-store');
      expect(got.headers['x-content-type-options'], path).toBe('nosniff');
      expect(got.body.equals(readFileSync(join(RES, path.slice(1)))), path).toBe(true);
    }
    expect((await fetchFrom(port, '/icon-512.png', 'HEAD')).body.length).toBe(0);
  });

  it('has a manifest whose icons are all served', async () => {
    const manifest = JSON.parse((await fetchFrom(port, '/manifest.webmanifest')).body.toString());
    expect(manifest).toMatchObject({ id: '/', name: 'MotoX', start_url: '/', orientation: 'landscape' });
    expect(['standalone', 'fullscreen']).toContain(manifest.display);
    expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toContain('maskable');
    for (const icon of manifest.icons) expect((await fetchFrom(port, icon.src)).status, icon.src).toBe(200);
  });

  it('serves nothing else: not other files beside it, not a way up the folder', async () => {
    for (const path of ['/host.py', '/rides.py', '/motox.html', '/icon.svg', '/icon-192.png/', '/../host.py', '/%2e%2e/host.py', '/manifest.json', '/icon-512.PNG']) {
      expect((await fetchFrom(port, path)).status, path).toBe(404);
    }
    expect((await fetchFrom(port, '/host.py')).body.toString()).not.toContain('import');
  });
});

describe.skipIf(!python)('host.py without those files', () => {
  let child: ChildProcess;
  let dir = '';
  let at = 0;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'moto-bare-'));
    for (const name of ['host.py', 'rides.py']) copyFileSync(join(RES, name), join(dir, name));
    writeFileSync(join(dir, 'icon-192.png'), 'only this one');
    writeFileSync(join(dir, 'motox.html'), PAGE);
    child = spawn(PYTHON, ['-u', join(dir, 'host.py'), '--bind', '127.0.0.1', '--port', '0', '--idle', '0']);
    let log = '';
    at = await new Promise<number>((resolve, reject) => {
      child.stdout!.on('data', (d) => {
        log += d;
        const found = /http:\/\/127\.0\.0\.1:(\d+)/.exec(log);
        if (found) resolve(Number(found[1]));
      });
      child.on('exit', () => reject(new Error(log)));
    });
  }, 20_000);
  afterAll(() => {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  it('still plays, serves the ones it has and says not here to the rest', async () => {
    expect((await fetchFrom(at, '/')).body.toString()).toBe(PAGE);
    expect((await fetchFrom(at, '/icon-192.png')).body.toString()).toBe('only this one');
    expect((await fetchFrom(at, '/manifest.webmanifest')).status).toBe(404);
    expect((await fetchFrom(at, '/apple-touch-icon.png')).status).toBe(404);
  });
});
