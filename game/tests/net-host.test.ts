/**
 * Runs the real `host/host.py` on this computer only and talks to it as a game
 * would, and as something hostile would. Skipped where there is no python3.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PROTOCOL, STATE_BYTES, stateMessage, decodeBatch, type Room, type Sample } from '../src/net/protocol.ts';

const PYTHON = process.env.PYTHON ?? 'python3';
const python = spawnSync(PYTHON, ['--version']).status === 0;
const PAGE = '<!doctype html><title>Moto: test</title><p>the game</p>';

let host: ChildProcess;
let port = 0;
let folder = '';
let log = '';

async function startHost(): Promise<void> {
  folder = mkdtempSync(join(tmpdir(), 'moto-host-'));
  const page = join(folder, 'motox.html');
  writeFileSync(page, PAGE);
  host = spawn(PYTHON, ['-u', 'host/host.py', '--bind', '127.0.0.1', '--port', '0', '--page', page,
    '--countdown', '0.3', '--grace', '0.6']);
  port = await new Promise<number>((resolve, reject) => {
    host.stderr!.on('data', (d) => (log += d));
    host.stdout!.on('data', (d) => {
      log += d;
      const found = /http:\/\/127\.0\.0\.1:(\d+)/.exec(log);
      if (found) resolve(Number(found[1]));
    });
    host.on('exit', () => reject(new Error(log)));
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(get: () => T | null | undefined | false, what = 'it'): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v) return v;
    await sleep(10);
  }
  throw new Error(`timed out waiting for ${what}: ${log}`);
}

// ---- A client written by hand, so that it can also send what is wrong -------

const sockets: Socket[] = [];

function frame(opcode: number, payload: Uint8Array, { fin = true, mask = true } = {}): Buffer {
  const n = payload.length;
  const head = n < 126 ? [n] : n < 65536 ? [126, n >> 8, n & 255] : [127, 0, 0, 0, 0, 0, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  head[0]! |= mask ? 0x80 : 0;
  const key: Uint8Array = randomBytes(4);
  const body = mask ? Buffer.from(payload.map((b, i) => b ^ (key[i % 4] as number))) : Buffer.from(payload);
  return Buffer.concat([Buffer.from([(fin ? 0x80 : 0) | opcode, ...head]), mask ? key : new Uint8Array(0), body]);
}

interface Peer {
  socket: Socket;
  status: number;
  id: number;
  room: Room | null;
  batches: { id: number; sample: Sample }[];
  bytes: number;
  pongs: string[];
  closed: number | null;
  ended: boolean;
  /** Set while writing a frame in bits, which a pong must not land inside. */
  midFrame: boolean;
  send(message: object): void;
  raw(data: Buffer): void;
}

function open(headers: Record<string, string> = {}): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    sockets.push(socket);
    const key = randomBytes(16).toString('base64');
    const peer: Peer = {
      socket, status: 0, id: 0, room: null, batches: [], bytes: 0, pongs: [], closed: null, ended: false, midFrame: false,
      send: (m) => void socket.write(frame(1, Buffer.from(JSON.stringify(m)))),
      raw: (data) => void socket.write(data),
    };
    let buffer = Buffer.alloc(0);
    socket.on('connect', () => {
      const all = { Host: `127.0.0.1:${port}`, Upgrade: 'websocket', Connection: 'Upgrade',
        'Sec-WebSocket-Key': key, 'Sec-WebSocket-Version': '13', ...headers };
      socket.write(`GET /ws HTTP/1.1\r\n${Object.entries(all).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    });
    socket.on('data', (data: Buffer) => {
      buffer = Buffer.concat([buffer, data]);
      if (!peer.status) {
        const end = buffer.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buffer.subarray(0, end).toString();
        peer.status = Number(head.split(' ')[1]);
        buffer = buffer.subarray(end + 4);
        if (peer.status === 101) {
          const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
          expect(head).toContain(`Sec-WebSocket-Accept: ${accept}`);
        }
        resolve(peer);
      }
      while (buffer.length >= 2) {
        let n = buffer[1]! & 127, at = 2;
        if (n === 126) {
          if (buffer.length < 4) return;
          [n, at] = [buffer.readUInt16BE(2), 4];
        }
        if (buffer.length < at + n) return;
        const opcode = buffer[0]! & 15;
        const body = buffer.subarray(at, at + n);
        buffer = buffer.subarray(at + n);
        peer.bytes += at + n;
        if (opcode === 1) {
          const m = JSON.parse(body.toString());
          if (m.t === 'welcome') peer.id = m.id;
          if (m.t === 'room') peer.room = m;
        } else if (opcode === 2) peer.batches.push(...decodeBatch(new Uint8Array(body)));
        else if (opcode === 8) peer.closed = body.readUInt16BE(0);
        else if (opcode === 9 && !peer.midFrame) socket.write(frame(10, body));
        else if (opcode === 10) peer.pongs.push(body.toString());
      }
    });
    socket.on('close', () => (peer.ended = true));
    socket.on('error', reject);
  });
}

let keys = 0;
async function joinRoom(name: string, more: object = {}): Promise<Peer> {
  const peer = await open();
  peer.send({ t: 'hello', v: PROTOCOL, key: `key-${String(++keys).padStart(8, '0')}`, name, colour: 0xff0000, ...more });
  await until(() => peer.id || peer.closed, 'welcome');
  if (peer.id) await until(() => peer.room, 'room');
  return peer;
}

const state = (distance: number): Sample => ({
  time: 1000, respawns: 0, lap: 1, distance,
  state: {
    position: { x: 1, y: 2, z: 3 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 0 },
    rider: { x: 0, y: 0, z: 0 }, steer: 0, front: 0, rear: 0, frontAngle: 0, rearAngle: 0, frontGrounded: true,
    rearGrounded: true, rearSpin: 0, rpm: 0, throttle: 0, pose: 'seated', crashed: false,
  },
});

const get = (path: string, method = 'GET', hostHeader = `127.0.0.1:${port}`) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, method, headers: { Host: hostHeader } }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode!, body }));
    }).on('error', reject).end();
  });

const online = (p: Peer) => p.room!.players.filter((x) => x.online).length;

describe.skipIf(!python)('host.py', () => {
  beforeAll(startHost, 20_000);
  afterAll(() => {
    host.kill();
    rmSync(folder, { recursive: true, force: true });
  });
  afterEach(async () => {
    // Say goodbye so that no places are held over into the next test.
    for (const s of sockets.splice(0)) {
      if (!s.destroyed) s.write(frame(1, Buffer.from('{"t":"bye"}')));
      s.end();
    }
    await sleep(80);
  });

  it('serves the game and nothing else', async () => {
    expect(await get('/')).toEqual({ status: 200, body: PAGE });
    for (const path of ['/host.py', '/../host.py', '/%2e%2e/host.py', '/motox.html', '//etc/passwd'])
      expect((await get(path)).status).toBe(404);
    expect((await get('/', 'POST')).status).toBe(405);
    expect((await get('/', 'GET', 'evil.example.com')).status).toBe(403);
    expect((await get('/', 'GET', '192.168.1.20:8000')).status).toBe(200);
  });

  it('turns away pages from elsewhere', async () => {
    expect((await open({ Origin: 'https://example.com' })).status).toBe(403);
    expect((await open({ Origin: 'http://8.8.8.8' })).status).toBe(403);
    expect((await open({ 'Sec-WebSocket-Version': '8' })).status).toBe(400);
    for (const Origin of ['null', 'file://', 'http://192.168.1.9:8000', 'http://theos-air.local:8000'])
      expect((await open({ Origin })).status).toBe(101);
  });

  it('keeps a room of eight with distinct names', async () => {
    const a = await joinRoom('Ann');
    const b = await joinRoom('Ann');
    expect(a.id).not.toBe(b.id);
    await until(() => a.room!.players.length === 2);
    expect(a.room!.players.map((p) => p.name)).toEqual(['Ann', 'Ann #2']);
    expect(a.room!.host).toBe(a.id);
    for (let i = 0; i < 6; i++) await joinRoom(`p${i}`);
    expect((await joinRoom('ninth')).closed).toBe(4002);
    expect((await joinRoom('old', { v: 99 })).closed).toBe(4001);
  });

  it('takes the map of whoever finds it empty, and then only the host\'s choice', async () => {
    const a = await joinRoom('A', { map: 'pine-ridge' });
    expect(a.room!.map).toBe('pine-ridge');
    const b = await joinRoom('B', { map: 'stadium-cross' });
    expect(b.room!.map).toBe('pine-ridge');
  });

  it('cleans up what a player says about themselves', async () => {
    const a = await joinRoom('  x\u0000\u001b<b>a very long name indeed', { colour: -5, bike: '../../etc' });
    const [me] = a.room!.players;
    expect(me!.name).toBe('x<b>a very long');
    expect(me!.colour).toBeGreaterThanOrEqual(0);
    expect(me!.bike).toMatch(/^bike-/);
  });

  it('runs a race: ready, countdown, finishes, results, again', async () => {
    const a = await joinRoom('A');
    const b = await joinRoom('B');
    b.send({ t: 'setup', mode: 'race', map: 'test-track', laps: 2 }); // not the host
    a.send({ t: 'setup', mode: 'race', map: '../x', laps: 2 });
    await sleep(100);
    expect(a.room!.mode).toBe('free');
    a.send({ t: 'setup', mode: 'race', map: 'test-track', laps: 2 });
    await until(() => b.room!.mode === 'race' && b.room!.laps === 2);
    a.send({ t: 'ready', ready: true });
    await until(() => b.room!.players[0]!.ready);
    b.send({ t: 'ready', ready: true });
    await until(() => a.room!.phase === 'countdown');
    expect(a.room!.race!.racers).toEqual([{ id: a.id, slot: 0 }, { id: b.id, slot: 1 }]);
    const { n } = a.room!.race!;
    a.send({ t: 'finish', race: n, time: 1500 }); // before GO
    const late = await joinRoom('late');
    expect(late.room!.race!.racers.map((r) => r.id)).not.toContain(late.id);
    await until(() => a.room!.phase === 'racing');
    await sleep(1100);
    a.send({ t: 'finish', race: n, time: 999999 }); // from the future
    a.send({ t: 'finish', race: n + 1, time: 1100 }); // another race
    late.send({ t: 'finish', race: n, time: 1100 }); // not racing
    b.send({ t: 'finish', race: n, time: 1200 });
    await until(() => a.room!.race!.finished.length === 1);
    expect(a.room!.race!.finished).toEqual([{ id: b.id, time: 1200 }]);
    // The grace runs out for the one still riding.
    await until(() => a.room!.phase === 'results', 'results');
    expect(a.room!.race!.results.map((r) => [r.name, r.time])).toEqual([['B', 1200], ['A', null]]);
    a.send({ t: 'ready', ready: true });
    a.send({ t: 'start' });
    await until(() => a.room!.race?.n === n + 1);
    expect(a.room!.race!.racers).toHaveLength(3);
    a.send({ t: 'abort' });
    await until(() => a.room!.phase === 'lobby');
  });

  it('hands on the host, and gives a returning player the same place', async () => {
    const a = await joinRoom('A', { key: 'aaaaaaaaaaaa' });
    const b = await joinRoom('B', { key: 'bbbbbbbbbbbb' });
    a.socket.destroy(); // no goodbye
    await until(() => online(b) === 1 && b.room!.host === b.id);
    expect(b.room!.players).toHaveLength(2);
    const again = await joinRoom('A', { key: 'aaaaaaaaaaaa' });
    expect(again.id).toBe(a.id);
    // The same tab connecting twice: the newer one stays.
    const twice = await joinRoom('A', { key: 'aaaaaaaaaaaa' });
    await until(() => again.closed === 4003);
    expect(twice.id).toBe(a.id);
    // A browser reopened has a new key, and is known by its name.
    twice.socket.destroy();
    await until(() => online(b) === 1);
    expect((await joinRoom('A', { key: 'cccccccccccc' })).id).toBe(a.id);
  });

  it('passes positions on, and keeps eight players under 10 kB/s each', async () => {
    const peers: Peer[] = [];
    for (let i = 0; i < 8; i++) peers.push(await joinRoom(`r${i}`));
    await sleep(200);
    const before = peers[0]!.bytes;
    const from = Date.now();
    let sent = 0;
    while (Date.now() - from < 1500) {
      for (const p of peers) p.raw(frame(2, stateMessage(state(12.5))));
      sent++;
      await sleep(33);
    }
    const seconds = (Date.now() - from) / 1000;
    await sleep(100);
    const rate = (peers[0]!.bytes - before) / seconds / 1000;
    console.log(`8 players: ${rate.toFixed(1)} kB/s down, ${((sent * (STATE_BYTES + 7)) / seconds / 1000).toFixed(1)} kB/s up`);
    expect(rate).toBeLessThan(11);
    const got = peers[0]!.batches.filter((b) => b.id === peers[1]!.id);
    expect(got.length).toBeGreaterThan(sent * 0.6);
    expect(got[0]!.sample.distance).toBe(12.5);
    expect(peers[0]!.batches.some((b) => b.id === peers[0]!.id)).toBe(false);
    await until(() => peers[0]!.room!.players[1]!.distance === 12.5);
    expect(peers.every((p) => p.closed === null)).toBe(true);
  });

  it('takes messages in pieces and answers pings', async () => {
    const a = await open();
    const hello = Buffer.from(JSON.stringify({ t: 'hello', v: PROTOCOL, key: 'ffffffffffff', name: 'F' }));
    a.raw(frame(1, hello.subarray(0, 10), { fin: false }));
    a.raw(frame(9, Buffer.from('hi')));
    const rest = frame(0, hello.subarray(10));
    a.midFrame = true;
    for (const byte of rest.subarray(0, 8)) {
      a.raw(Buffer.from([byte]));
      await sleep(2);
    }
    a.raw(rest.subarray(8));
    a.midFrame = false;
    await until(() => a.id, 'welcome');
    expect(a.pongs).toContain('hi');
  });

  it.each<[string, number, () => Buffer[]]>([
    ['an unmasked frame', 1002, () => [frame(1, Buffer.from('{}'), { mask: false })]],
    ['a reserved bit', 1002, () => [Buffer.from([0xc1, 0x80, 0, 0, 0, 0])]],
    ['a split ping', 1002, () => [frame(9, Buffer.from('x'), { fin: false })]],
    ['a stray continuation', 1002, () => [frame(0, Buffer.from('x'))]],
    ['an unknown opcode', 1002, () => [frame(3, Buffer.from('x'))]],
    ['one huge frame', 1009, () => [frame(1, Buffer.alloc(100_000, 32))]],
    ['a claimed length of terabytes', 1009, () => [Buffer.from([0x81, 0xff, 0, 0, 1, 0, 0, 0, 0, 0])]],
    ['pieces that add up too big', 1009, () => [frame(1, Buffer.alloc(1500, 32), { fin: false }), frame(0, Buffer.alloc(1500, 32))]],
    ['endless empty pieces', 1009, () => [frame(1, Buffer.alloc(0), { fin: false }), ...Array.from({ length: 40 }, () => frame(0, Buffer.alloc(0), { fin: false }))]],
    ['text that is not JSON', 1007, () => [frame(1, Buffer.from('not json'))]],
    ['bytes that are not UTF-8', 1007, () => [frame(1, Buffer.from([0xff, 0xfe]))]],
    ['deeply nested JSON', 1007, () => [frame(1, Buffer.from('['.repeat(2000)))]],
    ['a list', 1008, () => [frame(1, Buffer.from('[1]'))]],
    ['positions before hello', 1008, () => [frame(2, stateMessage(state(0)))]],
  ])('closes the line on %s', async (_, code, bytes) => {
    const a = await open();
    for (const b of bytes()) a.raw(b);
    await until(() => a.closed || a.ended);
    // Nesting may be read as valid JSON by a newer Python, and refused as a list.
    expect([code, _ === 'deeply nested JSON' ? 1008 : code]).toContain(a.closed);
    expect((await get('/')).status).toBe(200);
  });

  it('shrugs off floods, junk and sudden deaths', async () => {
    const watcher = await joinRoom('W');
    const short = await joinRoom('S');
    short.raw(frame(2, new Uint8Array(10)));
    await until(() => short.closed === 1008);
    const spam = await joinRoom('F');
    spam.raw(Buffer.concat(Array.from({ length: 400 }, () => frame(2, stateMessage(state(1))))));
    await until(() => spam.closed === 1008 || spam.ended, 'flood cut off');
    const chatty = await joinRoom('C');
    chatty.raw(Buffer.concat(Array.from({ length: 200 }, () => frame(1, Buffer.from('{"t":"ready","ready":true}')))));
    await until(() => chatty.closed === 1008 || chatty.ended);
    const dies = await joinRoom('D');
    dies.raw(frame(1, Buffer.alloc(500, 32)).subarray(0, 20));
    dies.socket.resetAndDestroy();
    await until(() => online(watcher) === 1);
    // Junk that is not HTTP, and a header that never ends.
    for (const junk of ['\x00\x01\x02\r\n\r\n', `GET / HTTP/1.1\r\nX: ${'a'.repeat(40_000)}`]) {
      const s = connect(port, '127.0.0.1');
      sockets.push(s);
      s.on('error', () => {});
      s.write(junk);
    }
    // More idle sockets than are allowed: the extra ones are cut, later ones get in.
    const many = Array.from({ length: 60 }, () => connect(port, '127.0.0.1').on('error', () => {}));
    await sleep(200);
    for (const s of many) s.destroy();
    await sleep(100);
    expect((await get('/')).status).toBe(200);
    expect(watcher.closed).toBeNull();
    expect(log).not.toMatch(/Traceback|Exception/);
  });
});
