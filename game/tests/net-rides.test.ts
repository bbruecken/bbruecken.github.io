/** The host's keeping of rides and its log, over HTTP to the real `host.py`, and hostile uploads. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hash } from '../src/ride/rerun.ts';
import { createUploader, soloTarget } from '../src/net/rides.ts';
import { folder, get, host, joinRoom, port, python, PYTHON, sleep, sockets, startHost, until } from './net-peer.ts';

const APP = 'play/MotoX Host.app/Contents/Resources';

const session = (more: object = {}) => ({
  format: 'moto-session', version: 2,
  attempts: [{
    n: 1, ticks: 480, end: 'reset', config: { bike: 'bike-gas-250', assist: 0.25 }, ground: { id: 'pine-ridge' },
    crash: { tick: 240, reason: 'front' }, perf: { interval: [...Array<number>(66).fill(0), 100] },
  }], ...more,
});
const recording = (more?: object) => gzipSync(JSON.stringify(session(more)));
const REPORT = 'RIDE REPORT now | build a.b | Chrome 159\n';

function send(path: string, headers: Record<string, string>, body: Uint8Array | string = '', method = 'POST') {
  return new Promise<{ status: number; headers: Record<string, unknown> }>((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port, path, method, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.resume().on('end', () => resolve({ status: res.statusCode!, headers: res.headers }));
    });
    r.on('error', reject);
    r.end(body);
  });
}
const ride = (token: string, body: Uint8Array | string, ask = 'sitting=2026-12-24_100000&first=1&kind=gz', more = {}) =>
  send(`/ride?${ask}`, { 'X-Moto-Token': token, ...more }, body);
const saved = () => join(folder, 'recordings', readdirSync(join(folder, 'recordings'))[0]!);
const read = (name: string) => readFileSync(join(saved(), name), 'utf8');

describe.skipIf(!python)('rides kept by the host', () => {
  beforeAll(() => startHost(), 20_000);
  afterAll(() => {
    for (const s of sockets.splice(0)) s.destroy();
    host.kill();
    rmSync(folder, { recursive: true, force: true });
  });

  let token = '';

  it('saves a player\'s ride and report under a cleaned name, with an index', async () => {
    const peer = await joinRoom('../../Ann e', { build: '0123abcd.0123abcd' });
    token = peer.welcome!.upload!;
    expect(peer.welcome!.local).toBe(true);
    expect((await ride(token, recording())).status).toBe(200);
    expect((await ride(token, REPORT, 'sitting=2026-12-24_100000&first=1&kind=txt')).status).toBe(200);
    expect(readdirSync(saved())).toContain('Ann-e-a001.json.gz');
    expect(read('Ann-e-a001.txt')).toBe(REPORT);
    expect(read('index.txt')).toMatch(/Ann e \| a1 \| gas-250 \| Pro \| pine-ridge \| free ride \| crash front at 1\.0s \| 60 fps/);
    // The same file again takes its own place; another sitting does not.
    expect((await ride(token, recording())).status).toBe(200);
    expect((await ride(token, recording(), 'sitting=2026-12-24_110000&first=1&kind=gz')).status).toBe(200);
    expect(readdirSync(saved()).filter((n) => n.endsWith('.gz'))).toEqual(['Ann-e-a001-2.json.gz', 'Ann-e-a001.json.gz']);
    expect(existsSync(join(folder, 'Ann-e-a001.json.gz'))).toBe(false);
  });

  it('lets a player\'s own page send from another origin, and no website', async () => {
    const mine = { Origin: 'http://localhost:8137' };
    const asked = await send('/ride', mine, '', 'OPTIONS');
    expect(asked.status).toBe(204);
    expect(asked.headers['access-control-allow-origin']).toBe(mine.Origin);
    expect(asked.headers['access-control-allow-headers']).toContain('x-moto-token');
    expect((await ride(token, recording(), undefined, mine)).headers['access-control-allow-origin']).toBe(mine.Origin);
    for (const Origin of ['http://evil.example', 'https://8.8.8.8']) {
      expect((await ride(token, recording(), undefined, { Origin })).status).toBe(403);
      expect((await send('/ride', { Origin }, '', 'OPTIONS')).status).toBe(403);
    }
    expect((await ride(token, recording(), undefined, { Host: 'evil.example' })).status).toBe(403);
  });

  it('refuses what is not from a player, not ours, or too big', async () => {
    const before = readdirSync(saved()).sort();
    expect((await ride('', recording())).status).toBe(403);
    expect((await ride('x'.repeat(24), recording())).status).toBe(403);
    for (const bad of [
      'not gzip', gzipSync('not json'), gzipSync('[1]'), recording({ format: 'other' }), recording({ attempts: [] }),
      recording({ attempts: [{ n: '../x', ticks: 1 }] }), Buffer.concat([recording(), Buffer.from('tail')]),
      gzipSync('['.repeat(100_000)),
    ]) expect((await ride(token, bad)).status).toBe(400);
    // Small to send, huge unpacked.
    expect((await ride(token, gzipSync(Buffer.alloc(80 * 1024 * 1024, 32)))).status).toBe(413);
    // Only the size is claimed; nothing that size is read.
    expect((await ride(token, '', undefined, { 'Content-Length': String(9 * 1024 * 1024) })).status).toBe(413);
    for (const ask of ['sitting=../../x&first=1&kind=gz', 'sitting=2026-12-24_100000&first=../1&kind=gz',
      'sitting=2026-12-24_100000&first=1&kind=sh', '']) expect((await ride(token, recording(), ask)).status).toBe(400);
    for (const bad of ['#!/bin/sh\n', 'RIDE REPORT \u001b[2J', Buffer.from([0x52, 0xff])])
      expect((await ride(token, bad, 'sitting=2026-12-24_100000&first=1&kind=txt')).status).toBe(400);
    expect((await send('/ride', {}, '', 'GET')).status).toBe(405);
    expect(readdirSync(saved()).sort()).toEqual(before);
  });

  it('logs the session without addresses, and stops when the host says so', async () => {
    const other = await joinRoom('Bo');
    other.socket.destroy();
    await sleep(100);
    const boss = await joinRoom('Cy');
    let code: number | null = null;
    host.on('exit', (c) => (code = c));
    boss.send({ t: 'shutdown' });
    await until(() => boss.messages.includes('stopping'), 'stopping');
    // There is still time for last rides.
    expect((await ride(token, recording())).status).toBe(200);
    await expect.poll(() => code, { timeout: 15_000 }).toBe(0);
    const log = read('session.jsonl').trim().split('\n').map((l) => JSON.parse(l) as { event: string });
    for (const event of ['build', 'join', 'ride', 'drop', 'stop']) expect(log.map((l) => l.event)).toContain(event);
    expect(read('session.jsonl') + read('summary.txt')).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
    expect(read('summary.txt')).toMatch(/Bo \(gone\)/);
    expect(read('summary.txt')).toMatch(/Ann e[^\n]*\| 2 \(2\)/);
  }, 180_000);

  it('ends by itself when nobody has been connected for a while', async () => {
    await startHost(['--idle', '0.5']);
    let code: number | null = null;
    host.on('exit', (c) => (code = c));
    await expect.poll(() => code, { timeout: 10_000 }).toBe(0);
  }, 180_000);

  it('gets every ride from a page that was cut off, once the host is back', async () => {
    await startHost();
    const uploader = createUploader({ wait: 50 });
    const gone = `http://127.0.0.1:${port}/ride`;
    uploader.to({ url: gone, token: (await joinRoom('Di')).welcome!.upload! });
    host.kill('SIGKILL');
    await sleep(100);
    uploader.add({ sitting: '2026-12-24_120000', first: 3, recording: new Blob([recording()]), report: REPORT });
    await sleep(200);
    expect(uploader.waiting).toBe(2);
    const where = folder;
    await startHost([], where);
    uploader.to({ url: `http://127.0.0.1:${port}/ride`, token: (await joinRoom('Di')).welcome!.upload! });
    await expect.poll(() => uploader.waiting, { timeout: 10_000 }).toBe(0);
    const all = readdirSync(join(where, 'recordings')).flatMap((d) => readdirSync(join(where, 'recordings', d)));
    expect(all).toContain('Di-a003.json.gz');
  }, 180_000);

  it('takes rides from someone riding alone, also after a restart, and in a room under the same player', async () => {
    await startHost();
    let base = `http://127.0.0.1:${port}`;
    const who = { key: 'solo-key-0123456789', name: '../Eve', build: '0123abcd.0123abcd' };
    expect(JSON.parse((await get('/room')).body)).toMatchObject({ solo: true, riders: [] });
    const uploader = createUploader({ wait: 50 });
    let asked = 0;
    uploader.alone(() => {
      asked++;
      return soloTarget(base, who);
    });
    await sleep(100);
    // Opening the page leaves nothing behind.
    expect(asked).toBe(0);
    const add = (first: number) => uploader.add({ sitting: '2026-12-24_130000', first, recording: new Blob([recording()]), report: REPORT });
    add(1);
    await expect.poll(() => uploader.waiting, { timeout: 10_000 }).toBe(0);
    expect(readdirSync(saved())).toEqual(expect.arrayContaining(['Eve-a001.json.gz', 'Eve-a001.txt']));
    expect(read('index.txt')).toMatch(/pine-ridge \| solo \|/);
    const where = folder;
    host.kill('SIGKILL');
    await sleep(100);
    add(2);
    await startHost([], where);
    base = `http://127.0.0.1:${port}`;
    await expect.poll(() => uploader.waiting, { timeout: 10_000 }).toBe(0);
    // The token of the old host was refused, so a new one was asked for.
    const room = (await joinRoom('Eve', { key: who.key })).welcome!.upload!;
    uploader.to({ url: `${base}/ride`, token: room });
    add(2);
    await expect.poll(() => uploader.waiting, { timeout: 10_000 }).toBe(0);
    const all = readdirSync(join(where, 'recordings')).flatMap((d) => readdirSync(join(where, 'recordings', d)));
    expect(all.filter((n) => n.includes('a002')).sort()).toEqual(['Eve-a002.json.gz', 'Eve-a002.txt']);
  }, 180_000);

  it('gives no token to a website or to nonsense', async () => {
    const good = JSON.stringify({ key: 'solo-key-0123456789', name: 'Eve' });
    expect((await send('/solo', { Origin: 'https://8.8.8.8' }, good)).status).toBe(403);
    expect((await send('/solo', {}, '', 'GET')).status).toBe(405);
    for (const bad of ['', '[]', '{}', '{"key":"../x"}', '{"key":5}', '\xff', '['.repeat(2000)]) expect((await send('/solo', {}, bad)).status).toBe(400);
    expect((await send('/solo', {}, 'x'.repeat(3000))).status).toBe(413);
    expect((await send('/solo', {}, good)).status).toBe(200);
  });

  it('holds to the limits per player and in all, and survives a disk that refuses', () => {
    const home = mkdtempSync(join(tmpdir(), 'moto-rides-'));
    const script = `
import gzip, json, os, sys
import rides
home = sys.argv[1]
data = gzip.compress(json.dumps(${JSON.stringify(session()).replaceAll('null', 'None')}).encode())
def save(store, key, first):
    try:
        store.save("P", key, 1, "2026-12-24_100000", first, "gz", data, "free ride")
        return "ok"
    except rides.Refused as r:
        return r.status[:3]
one = rides.Store(home, stamp="a", max_player=int(2.5 * len(data)), max_total=int(3.5 * len(data)))
print(save(one, "k", 1), save(one, "k", 2), save(one, "k", 3), save(one, "k", 1), save(one, "m", 1), save(one, "m", 2))
two = rides.Store(home, stamp="b", max_total=int(3.5 * len(data)))
print(save(two, "k", 1))
os.makedirs(os.path.join(home, "recordings", "net-c", "P-a001.json.gz", "in-the-way"))
three = rides.Store(home, stamp="c")
three.folder = os.path.join(home, "recordings", "net-c")
log = rides.Log(three)
log.event("join", player="P")
os.makedirs(os.path.join(three.folder, "summary.txt", "x"))
log.save()
print(save(three, "k", 1), log.lost)
`;
    const run = spawnSync(PYTHON, ['-B', '-c', script, home], { env: { ...process.env, PYTHONPATH: APP }, encoding: 'utf8' });
    expect(run.stderr).toBe('');
    expect(run.stdout.split('\n').slice(0, 3)).toEqual(['ok ok 507 ok ok 507', '507', '500 1']);
    rmSync(home, { recursive: true, force: true });
  });

  it('knows its own page by the same number as the page does', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'moto-build-'));
    const code = 'const a = "é 🏍 <\\/script";\n'.repeat(3);
    mkdirSync(dir, { recursive: true });
    const run = spawnSync(PYTHON, ['-B', '-c', 'import host,sys; print(host.page_build(sys.stdin.buffer.read()))'], {
      env: { ...process.env, PYTHONPATH: APP }, encoding: 'utf8',
      input: `<!doctype html><title>Moto</title><script type="module">${code}</script>`,
    });
    expect(run.stdout.trim()).toBe(hash(code));
    rmSync(dir, { recursive: true, force: true });
  });
});
