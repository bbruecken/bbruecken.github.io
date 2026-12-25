import { expect, test } from 'vitest';
import { createOthers, HEARING, mixOthers, MOST, type Ears, type OtherMix } from '../src/audio/others.ts';
import type { RemoteRider } from '../src/contracts/map.ts';
import { BIKES } from '../src/garage/bikes.ts';

/** At the origin, looking along +Z, so that its right is -X. */
const ears: Ears = { x: 0, y: 0, z: 0, rightX: -1, rightZ: 0, vx: 0, vz: 0 };
const rider = (id: number, x: number, z: number, over: { vz?: number; crashed?: boolean; bike?: string } = {}): RemoteRider => ({
  id, name: '', colour: 0, respawns: 0, spec: BIKES.get(over.bike ?? 'bike-gas-250')!,
  state: { position: { x, y: 0, z }, velocity: { x: 0, y: 0, z: over.vz ?? 0 }, rpm: 8000, throttle: 1, crashed: over.crashed ?? false } as RemoteRider['state'],
});

test('the three nearest are heard, nearer louder, and none beyond earshot or fallen', () => {
  const mix = mixOthers([rider(1, 0, 40), rider(2, 0, 5), rider(3, 0, 20), rider(4, 0, 30), rider(5, 0, 2, { crashed: true }), rider(6, 0, HEARING + 1)], ears);
  expect(mix.map((m) => m.id)).toEqual([2, 3, 4]);
  expect(mix).toHaveLength(MOST);
  expect(mix[0]!.gain).toBeGreaterThan(mix[1]!.gain);
  expect(mixOthers([rider(1, 0, HEARING - 0.1)], ears)[0]!.gain).toBeLessThan(0.001);
  // One already heard is not dropped for one only a little nearer.
  const close = [rider(1, 0, 10), rider(2, 0, 11), rider(3, 0, 30), rider(4, 0, 29)];
  expect(mixOthers(close, ears, new Set([3])).map((m) => m.id)).toContain(3);
});

test('side, passing pitch and kind of engine', () => {
  const one = (r: RemoteRider) => mixOthers([r], ears)[0]!;
  expect(one(rider(1, -8, 0)).pan).toBeGreaterThan(0.5);
  expect(one(rider(1, 8, 0)).pan).toBeLessThan(-0.5);
  const still = one(rider(1, 0, 20)).hz;
  expect(one(rider(1, 0, 20, { vz: -25 })).hz).toBeGreaterThan(still * 1.03);
  expect(one(rider(1, 0, 20, { vz: 25 })).hz).toBeLessThan(still * 0.97);
  expect(one(rider(1, 0, 20)).whine).toBe(0);
  expect(one(rider(1, 0, 20, { bike: 'bike-electric-mx' })).whine).toBeGreaterThan(0);
});

test('a voice lasts while its rider is heard and is freed when they are not', () => {
  const log: string[] = [];
  let made = 0;
  const others = createOthers(() => {
    const n = ++made;
    return { set: (m: OtherMix) => void log.push(`set ${n} ${m.id}`), end: () => void log.push(`end ${n}`) };
  });
  others.update([rider(7, 0, 10)], ears);
  others.update([rider(7, 0, 12)], ears);
  expect(made).toBe(1);
  others.update([rider(7, 0, 12, { bike: 'bike-electric-mx' })], ears);
  expect(log).toContain('end 1');
  others.update([rider(7, 0, 12, { crashed: true, bike: 'bike-electric-mx' })], ears);
  expect(log.at(-1)).toBe('end 2');
  others.update([rider(8, 0, 10)], ears);
  others.update([], ears);
  expect(log.at(-1)).toBe('end 3');
  log.length = 0;
  others.update([], ears);
  expect(log).toEqual([]);
});
