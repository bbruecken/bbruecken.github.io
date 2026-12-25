/** Everyone in a room sees the same things broken: two whole games and hand-written clients on a real `host.py`. */
import '../src/ride/same-math.ts';
import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOnline } from '../src/net/online.ts';
import { parseMessage } from '../src/net/protocol.ts';
import { riderState } from '../src/net/state.ts';
import { getMap } from '../src/maps/index.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { analyse } from '../src/ride/analyse.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { simBuild } from '../src/ride/rerun.ts';
import { RideSession } from '../src/ride/session.ts';
import { defaultConfig } from '../src/ride/setup.ts';
import { pack } from '../src/sim/breaks.ts';
import { folder, host, joinRoom, port, python, sleep, startHost, until, type Peer } from './net-peer.ts';
import { IDLE } from './sim-fixture.ts';

const last = (p: Peer) => p.broken.at(-1)!;

/** A game without its page: a ride and its place in the room. */
function player(name: string) {
  const recorder = new Recorder();
  const session = new RideSession(getMap('pine-ridge'), defaultConfig(), recorder, () => ({ preset: 'classic', tuning: DEFAULT_TUNING }));
  const online = createOnline({
    mapId: () => session.map.id,
    useMap: (id) => (session.setMap(getMap(id)), true),
    place: (p, passed) => {
      session.startAt(null);
      session.placeAt(p.x, p.z, p.heading, passed);
    },
    raceStarting: () => {},
    wrecked: (b) => session.wrecked({ ...b, at: session.world.tick }),
    adopt: (packed) => session.adopt(packed),
  }, { key: () => `key-of-${name}-1234` });
  session.onBreak = (b) => online.broke(b);
  const frame = () => {
    session.shared = online.shares;
    online.frame({ state: riderState(session), respawns: session.respawns, bike: 'bike-gas-125' }, 16);
  };
  return { session, online, frame, recorder, list: () => pack(session.world.list).join().match(/\d+,\d+,\d+,\d+/g)?.sort() ?? [] };
}
type Player = ReturnType<typeof player>;

function charge({ session: s }: Player, thing: number): void {
  const o = s.map.ground.solids!.all.find((k) => k.thing === thing)!, p = s.map.route.at(s.map.route.locate(o.x, o.z).s);
  const h = Math.atan2(o.x - p.x, o.z - p.z);
  (s as unknown as { place(x: number, z: number, h: number, launch: object): void })
    .place(o.x - 6 * Math.sin(h), o.z - 6 * Math.cos(h), h, { x: 14 * Math.sin(h), y: 0, z: 14 * Math.cos(h) });
}

describe.skipIf(!python)('things broken, shared', () => {
  beforeAll(() => startHost(), 20_000);
  afterAll(() => {
    host.kill();
    rmSync(folder, { recursive: true, force: true });
  });

  it('two games agree, also when both break the same thing, and one who comes late sees it all', async () => {
    const a = player('ann'), b = player('bob');
    const posts = [...getMap('pine-ridge').props.entries()].filter(([, p]) => p.kind === 'post').map(([i]) => i).slice(20, 24);
    const run = async (ms: number, ...players: Player[]) => {
      for (let t = 0; t < ms; t += 16) {
        for (const p of players) {
          p.frame();
          for (let i = 0; i < 4; i++) p.session.tick({ ...IDLE, throttle: 0.1 });
        }
        await sleep(4);
      }
    };
    expect(a.online.join(`127.0.0.1:${port}`, { name: 'Ann', colour: 1 })).toBeNull();
    await until(() => a.online.shares);
    b.online.join(`127.0.0.1:${port}`, { name: 'Bob', colour: 2 });
    await until(() => b.online.shares);
    charge(a, posts[0]!);
    charge(b, posts[0]!);
    await run(700, a, b);
    charge(b, posts[1]!);
    await run(1200, a, b);
    expect(a.list().length).toBeGreaterThan(1);
    expect(a.list()).toEqual(b.list());
    // The start button of one is not the start button of all.
    b.session.startAt(null);
    expect(a.list()).toEqual(b.list());
    const c = player('cy');
    charge(c, posts[3]!);
    await run(700, c);
    c.online.join(`127.0.0.1:${port}`, { name: 'Cy', colour: 3 });
    await until(() => c.online.shares);
    await run(300, a, b, c);
    expect(c.list()).toEqual(a.list());
    // Back at the start first: still rolling, they would run something over again.
    for (const p of [a, b, c]) p.session.startAt(null);
    a.online.mend();
    await run(400, a, b, c);
    for (const p of [a, b, c]) expect(p.list()).toEqual([]);
    // What each of them rode replays exactly, whatever the others did to the world meanwhile.
    for (const p of [a, b, c]) {
      p.recorder.finalCheck(p.session.sim);
      const { session } = parseSession(p.recorder.text({ saved: '', browser: '', pad: null, note: '', build: { page: '', sim: simBuild() } }));
      for (const attempt of analyse(session).attempts) expect(attempt.match).toMatchObject({ exact: true, sameBuild: true });
      p.online.leave();
    }
  }, 180_000);

  it('the host keeps the list: first come first served, all of it for those who come late, none after a new race', async () => {
    await sleep(150);
    const a = await joinRoom('A', { map: 'test-track' }), b = await joinRoom('B');
    // Coming in with another map sets the world up again: let that go out first.
    await sleep(150);
    const { w } = last(a);
    expect(w).toBeGreaterThan(0);
    a.send({ t: 'broke', w, list: [5, 1, 10, 40, 6, 2, 0, 0] });
    await until(() => last(b).list.length === 8);
    expect(parseMessage(JSON.stringify(last(b)))).not.toBeNull();
    expect(parseMessage(JSON.stringify({ ...last(b), list: [1, 2, 3] }))).toBeNull();
    expect(last(b)).toMatchObject({ t: 'broken', w, map: 'test-track', all: false, list: [5, 1, 10, 40, 6, 2, 0, 0] });
    b.send({ t: 'broke', w, list: [5, 1, 99, 99, 5, 2, 20, 60, 6, 2, 9, 9] });
    await until(() => last(a).list.length === 4);
    expect(last(a)).toMatchObject({ list: [5, 2, 20, 60] });
    // Nonsense is not passed on, and nobody is thrown out for it.
    for (const list of [[1, 3, 0, 0], [1, 2, 256, 0], [1.5, 2, 0, 0], [true, 1, 0, 0], [1, 2, 3], 'x', [70_000, 1, 0, 0], Array.from({ length: 400 }, () => 1)])
      b.send({ t: 'broke', w, list });
    b.send({ t: 'broke', w: w - 1, list: [9, 2, 0, 0] });
    b.send({ t: 'mend' });
    await sleep(150);
    const c = await joinRoom('C');
    expect(last(c)).toMatchObject({ w, all: true, list: [6, 2, 0, 0, 5, 2, 20, 60] });
    a.send({ t: 'setup', mode: 'race', map: 'test-track', laps: 1 });
    a.send({ t: 'start' });
    await until(() => c.room!.phase !== 'lobby');
    // Before the countdown, so that nobody lines up in yesterday's mess.
    expect(last(c)).toMatchObject({ w: w + 1, all: true, list: [], phase: 'lobby' });
    for (const p of [a, b, c]) p.send({ t: 'bye' });
    await sleep(100);
  });

  it('with an older host each keeps their own breaks', () => {
    const p = player('old');
    expect(p.online.shares).toBe(false);
    charge(p, [...getMap('pine-ridge').props.entries()].find(([, q]) => q.kind === 'post')![0]);
    for (let i = 0; i < 300; i++) p.session.tick(IDLE);
    expect(p.list().length).toBeGreaterThan(0);
    p.session.startAt(null);
    expect(p.list()).toEqual([]);
  });
});
