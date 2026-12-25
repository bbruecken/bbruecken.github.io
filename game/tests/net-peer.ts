/** A real `host.py` on this computer only, and a client written by hand, for the host's tests. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { PROTOCOL, decodeBatch, type Room, type Sample } from '../src/net/protocol.ts';

export const PYTHON = process.env.PYTHON ?? 'python3';
export const python = spawnSync(PYTHON, ['--version']).status === 0;
export const PAGE = '<!doctype html><title>Moto: test</title><p>the game</p>';

export let host: ChildProcess;
export let port = 0;
export let folder = '';
export let log = '';
export const sockets: Socket[] = [];

export async function startHost(more: string[] = [], keep = ''): Promise<void> {
  folder = keep || mkdtempSync(join(tmpdir(), 'moto-host-'));
  log = '';
  const page = join(folder, 'motox.html');
  writeFileSync(page, PAGE);
  host = spawn(PYTHON, ['-u', 'play/MotoX Host.app/Contents/Resources/host.py', '--bind', '127.0.0.1', '--port', '0', '--page', page,
    '--rides', folder, '--countdown', '0.3', '--grace', '0.6', ...more]);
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

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until<T>(get: () => T | null | undefined | false, what = 'it'): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v) return v;
    await sleep(10);
  }
  throw new Error(`timed out waiting for ${what}: ${log}`);
}

// ---- A client written by hand, so that it can also send what is wrong -------

export function frame(opcode: number, payload: Uint8Array, { fin = true, mask = true } = {}): Buffer {
  const n = payload.length;
  const head = n < 126 ? [n] : n < 65536 ? [126, n >> 8, n & 255] : [127, 0, 0, 0, 0, 0, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  head[0]! |= mask ? 0x80 : 0;
  const key: Uint8Array = randomBytes(4);
  const body = mask ? Buffer.from(payload.map((b, i) => b ^ (key[i % 4] as number))) : Buffer.from(payload);
  return Buffer.concat([Buffer.from([(fin ? 0x80 : 0) | opcode, ...head]), mask ? key : new Uint8Array(0), body]);
}

export interface Peer {
  socket: Socket;
  status: number;
  id: number;
  room: Room | null;
  welcome: { upload?: string; local?: boolean; build?: string | null } | null;
  messages: string[];
  /** What it was told of things broken, with the phase of the room it knew of by then. */
  broken: { t: 'broken'; w: number; map: string; all: boolean; list: number[]; phase?: string }[];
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

export function open(headers: Record<string, string> = {}): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    sockets.push(socket);
    const key = randomBytes(16).toString('base64');
    const peer: Peer = {
      socket, status: 0, id: 0, room: null, welcome: null, messages: [], broken: [], batches: [], bytes: 0, pongs: [], closed: null, ended: false, midFrame: false,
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
          peer.messages.push(m.t);
          if (m.t === 'welcome') [peer.id, peer.welcome] = [m.id, m];
          if (m.t === 'room') peer.room = m;
          if (m.t === 'broken') peer.broken.push({ ...m, phase: peer.room?.phase });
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
export async function joinRoom(name: string, more: object = {}): Promise<Peer> {
  const peer = await open();
  peer.send({ t: 'hello', v: PROTOCOL, key: `key-${String(++keys).padStart(8, '0')}`, name, colour: 0xff0000, ...more });
  await until(() => peer.id || peer.closed, 'welcome');
  if (peer.id) await until(() => peer.room, 'room');
  return peer;
}

export const state = (distance: number): Sample => ({
  time: 1000, respawns: 0, lap: 1, distance,
  state: {
    position: { x: 1, y: 2, z: 3 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, velocity: { x: 0, y: 0, z: 0 },
    rider: { x: 0, y: 0, z: 0 }, steer: 0, front: 0, rear: 0, frontAngle: 0, rearAngle: 0, frontGrounded: true,
    rearGrounded: true, rearSpin: 0, rpm: 0, throttle: 0, pose: 'seated', crashed: false,
  },
});

export const get = (path: string, method = 'GET', hostHeader = `127.0.0.1:${port}`) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, method, headers: { Host: hostHeader } }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode!, body }));
    }).on('error', reject).end();
  });

