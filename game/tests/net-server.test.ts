/** `host.py` as it runs on a server at home: always on, behind an HTTPS proxy, under a name of its own. */
import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseGame, PROTOCOL } from '../src/net/protocol.ts';
import { folder, get, host, open, python, sleep, sockets, startHost, until } from './net-peer.ts';

const NAME = 'games.home-net.example';
const from = (address?: string) => ({ Host: NAME, Origin: `https://${NAME}`, ...(address === undefined ? {} : { 'X-Forwarded-For': address }) });
let keys = 0;
async function join(address?: string) {
  const peer = await open(from(address));
  expect(peer.status, address).toBe(101);
  peer.send({ t: 'hello', v: PROTOCOL, key: `server-key-${++keys}`, name: `p${keys}`, colour: 0xff0000 });
  await until(() => peer.room, 'room');
  return peer;
}
const end = async () => {
  for (const s of sockets.splice(0)) s.destroy();
  host.kill();
  rmSync(folder, { recursive: true, force: true });
};

describe.skipIf(!python)('host.py behind a proxy', () => {
  beforeAll(() => startHost(['--name', NAME, '--proxy', '--idle', '0']), 20_000);
  afterAll(end);

  it('answers to its own name and no other', async () => {
    expect((await get('/', 'GET', NAME)).status).toBe(200);
    expect((await get('/', 'GET', `other.${NAME}`)).status).toBe(403);
    expect((await open({ ...from('192.168.1.7'), Origin: 'https://home-net.example' })).status).toBe(403);
  });

  it('takes the last address the proxy gives, and only one at home', async () => {
    for (const good of ['192.168.1.7', '100.101.2.3', 'fd7a:115c:a1e0::12', '8.8.8.8, 192.168.1.7'])
      expect((await open(from(good))).status, good).toBe(101);
    for (const bad of ['8.8.8.8', '100.128.0.1', '2001:db8::1', '192.168.1.7, 8.8.8.8'])
      expect((await open(from(bad))).status, bad).toBe(403);
  });

  it('tells a page whose game it is before anyone joins, and one who starts afresh gets the lead', async () => {
    const room = async () => JSON.parse(String((await get('/room', 'GET', NAME)).body)) as Record<string, unknown>;
    expect((await room()).riders).toEqual([]);
    const first = await join('192.168.1.7');
    first.send({ t: 'setup', mode: 'race', map: 'pine-ridge', laps: 2, bump: true });
    await until(() => first.room?.mode === 'race' && first.room, 'race');
    const second = await join('192.168.1.8');
    second.send({ t: 'setup', mode: 'free', map: 'test-track', laps: 1 });
    await sleep(300);
    const now = await room();
    expect(now).toMatchObject({ mode: 'race', map: 'pine-ridge', laps: 2, racing: false });
    expect(now.riders).toHaveLength(2);
    expect(now.host).toBe((now.riders as string[])[0]);
    expect(parseGame(now)).toEqual(now);
    for (const s of sockets.splice(0)) s.destroy();
    await until(async () => ((await room()).riders as string[]).length === 0, 'everyone gone');
  });

  it('lets nobody pass for the hosting computer, so nobody can stop it', async () => {
    const all = [];
    for (const address of ['192.168.1.7', '127.0.0.1', undefined, 'nonsense']) all.push(await join(address));
    expect(all.map((p) => p.welcome!.local)).toEqual([false, false, false, false]);
    expect(all[3]!.room!.host).toBe(all[0]!.id);
    for (const p of all) p.send({ t: 'shutdown' });
    await sleep(1500);
    expect(host.exitCode).toBeNull();
    expect((await get('/', 'GET', NAME)).status).toBe(200);
  });
});

describe.skipIf(!python)('host.py on its own', () => {
  beforeAll(() => startHost(['--idle', '0']), 20_000);
  afterAll(end);

  it('does not heed what a player says about their address, and does not know the name', async () => {
    expect((await get('/', 'GET', NAME)).status).toBe(403);
    const peer = await open({ 'X-Forwarded-For': '8.8.8.8' });
    peer.send({ t: 'hello', v: PROTOCOL, key: 'direct-key-1', name: 'a', colour: 1 });
    await until(() => peer.room, 'room');
    expect(peer.welcome!.local).toBe(true);
  });

  it('never stops by itself with --idle 0', async () => {
    for (const s of sockets.splice(0)) s.destroy();
    await sleep(1500);
    expect(host.exitCode).toBeNull();
  });
});
