import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import type { Fitted } from '../src/contracts/upgrades.ts';
import { BIKES_IN_ORDER, gaugesOf, levelOfBike, lookSlot, looksOf, nextBike, rideOf, toHundred, usable } from '../src/garage/choice.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { resolveSpec } from '../src/garage/resolve.ts';
import { getMap } from '../src/maps/index.ts';
import { ITEMS } from '../src/progression/catalog.ts';
import { LOOK_SLOTS, newCareer, type Career } from '../src/progression/career.ts';
import { complete } from '../src/progression/upgrades.ts';
import { codesOf, colorsOf, lookOf, lookText, readLook } from '../src/ride/looks.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { rerun, simBuild } from '../src/ride/rerun.ts';
import { DT, RideSession } from '../src/ride/session.ts';
import { rodeBefore, SETTINGS_KEY } from '../src/ride/settings.ts';
import { defaultConfig, lapClass } from '../src/ride/setup.ts';
import { flatGround } from '../src/sim/index.ts';
import { bike, FULL } from './sim-rider.ts';

const idle: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0,
  leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated',
};
const career = (mode: 'career' | 'open', bike: string, parts: Fitted = {}, owned: string[] = []): Career => {
  const c = newCareer(1);
  return { ...c, owned: [...c.owned, ...owned], garage: { ...c.garage, mode, bikes: { career: bike, open: bike }, parts: { [bike]: parts } } };
};

test('Career rides what is earned, the open garage any stage; settings are free in both', () => {
  const parts = { engine: 2, tires: 1, gearing: 'tall' };
  expect(rideOf(career('open', 'bike-gas-450', parts))).toEqual({ bike: 'bike-gas-450', parts });
  expect(rideOf(career('career', 'bike-gas-450', parts, ['bike-gas-450/engine/1']))).toEqual({ bike: 'bike-gas-125', parts: {} });
  const mine = ['bike-gas-125/tires/1', 'bike-gas-125/tires/2', 'bike-gas-450/engine/1'];
  expect(rideOf(career('career', 'bike-gas-125', parts, mine))).toEqual({ bike: 'bike-gas-125', parts: { tires: 2, gearing: 'tall' } });
  expect(rideOf(career('career', 'bike-gas-450', {}, [...mine, 'bike-gas-450'])).parts).toEqual({ engine: 1 });
  // Stage-gated setting choices wait for their stage in Career, and work at once in the Open garage.
  expect(rideOf(career('career', 'bike-gas-125', { tread: 'loam' }, ['bike-gas-125/tires/1'])).parts).toEqual({ tires: 1 });
  expect(rideOf(career('career', 'bike-gas-125', { tread: 'loam' }, mine)).parts).toEqual({ tires: 2, tread: 'loam' });
  expect(rideOf(career('open', 'bike-gas-125', { tread: 'loam' })).parts).toEqual({ tread: 'loam' });
});

test('bikes come one after another', () => {
  const levels = BIKES_IN_ORDER.map(levelOfBike);
  expect(levels[0]).toBeNull();
  expect(levels.slice(1)).toEqual(levels.slice(1).sort((a, b) => a! - b!));
  expect(nextBike(career('career', 'bike-gas-125'), 'bike-gas-125')).toBe(BIKES_IN_ORDER[1]);
  expect(nextBike(career('career', 'bike-gas-125', {}, [BIKES_IN_ORDER[1]!]), 'bike-gas-125')).toBe(BIKES_IN_ORDER[2]);
  expect(nextBike(career('open', 'bike-gas-125'), BIKES_IN_ORDER[4]!)).toBeNull();
});

test('every gauge of an upgraded bike is better than of the same one in stock', () => {
  for (const id of BIKES_IN_ORDER) {
    const [stock, full] = [gaugesOf(resolveSpec(id)), gaugesOf(resolveSpec(id, complete(id)))];
    for (const key of ['power', 'launch', 'top', 'grip', 'brakes', 'landings'] as const) expect(full[key] / stock[key], `${id} ${key}`).toBeGreaterThan(1.03);
    expect(full.weight).toBeLessThan(stock.weight - 4);
  }
});

test('the launch time shown is that of the simulation', () => {
  for (const id of BIKES_IN_ORDER)
    for (const fitted of [{}, complete(id)]) {
      const b = bike(0.5, flatGround(), id + (Object.keys(fitted).length ? FULL : ''));
      b.start(0, 0);
      let time = 0;
      for (; b.speed < 100 / 3.6 && time < 9; time += DT) b.step({ throttle: 1 });
      expect(toHundred(resolveSpec(id, fitted)) / time, `${id} ${JSON.stringify(fitted)}`).toBeGreaterThan(0.93);
      expect(toHundred(resolveSpec(id, fitted)) / time, `${id} ${JSON.stringify(fitted)}`).toBeLessThan(1.07);
    }
});

test('every kit, paint job and plate changes how the rider looks', () => {
  for (const i of ITEMS) if (i.type === 'cosmetic') {
    const slot = lookSlot(i.id), c = career('open', 'bike-gas-125');
    expect(Object.keys(lookOf({ ...c, garage: { ...c.garage, looks: { [slot]: i.id } } })), i.id).not.toEqual([]);
    // Fenders have the color of the bike.
    if (slot !== 'fender') expect(colorsOf(i.id).length, i.id).toBeGreaterThan(0);
  }
  const c = career('career', 'bike-gas-125');
  const worn = { ...c, garage: { ...c.garage, looks: { gear: 'gear-neon' } } };
  expect(lookOf(worn)).toEqual({});
  expect(lookOf({ ...worn, owned: [...c.owned, 'gear-neon'] }).jersey).toBeGreaterThan(0);
});

test('every kind of look has something free from the start, and most to earn', () => {
  const c = newCareer(1);
  for (const slot of LOOK_SLOTS) {
    // There is one baby, and it has to be won.
    if (slot === 'passenger') continue;
    const all = looksOf(slot), free = all.filter((i) => usable(c, i.id));
    expect(all.length, slot).toBeGreaterThanOrEqual(2);
    // A finish, fire and light have to be earned.
    expect(free.length, slot).toBeGreaterThanOrEqual(slot === 'wear' || slot === 'fx' ? 0 : 1);
    expect(free.length, slot).toBeLessThanOrEqual(2);
    expect(all.length, slot).toBeGreaterThan(free.length);
  }
  expect(LOOK_SLOTS.reduce((n, s) => n + looksOf(s).length, 0)).toBe(ITEMS.filter((i) => i.type === 'cosmetic').length);
});

/** Something of every kind, with the longest number. */
const dressed = (n: number, number?: number): Career => {
  const c = career('open', 'bike-gas-125');
  const looks = Object.fromEntries(LOOK_SLOTS.map((s) => [s, looksOf(s)[n % looksOf(s).length]!.id]));
  return { ...c, garage: { ...c.garage, looks, ...(number ? { number } : {}) } };
};

test('the look sent to others gives the same bike there, whatever is chosen', () => {
  expect(new Set(codesOf()).size).toBe(codesOf().length);
  expect(lookText(newCareer(1))).toBe('');
  expect(readLook('')).toEqual({});
  for (let n = 0; n < 10; n++) {
    const c = dressed(n, 999 - n), text = lookText(c);
    expect(text).toMatch(/^[0-9A-Za-z.]{1,80}$/);
    expect(readLook(text)).toEqual(lookOf(c));
  }
  expect(readLook(lookText({ ...newCareer(1), garage: { ...newCareer(1).garage, number: 7 } }))).toEqual({ number: 7 });
});

test('a look that is damaged, too long or from another version is stock, and unknown parts of it are left out', () => {
  for (const bad of [undefined, null, 7, {}, ['1.b1'], '2.b1', 'b1', '1 b1', `1.${'b1.'.repeat(30)}b1`, '1.<b>', '..'])
    expect(readLook(bad), JSON.stringify(bad)).toEqual({});
  expect(readLook('1.b2.zz.constructor.b99x.r5')).toEqual({ number: 5 });
  expect(readLook('1.g2.zz.w5.r0')).toEqual({ style: { ...readLook('1.g2').style, ...readLook('1.w5').style } });
  for (const r of ['r1000', 'r-1', 'r', 'r1e2', 'r1x']) expect(readLook(`1.${r}`).number, r).toBeUndefined();
});

test('someone who has played before is known by their settings', () => {
  const open = (data: Record<string, string>) => () => ({ getItem: (k: string) => data[k] ?? null, setItem: () => {} });
  expect(rodeBefore(open({}))).toBeNull();
  expect(rodeBefore(open({ [SETTINGS_KEY]: '{"bike":"bike-gas-450"}' }))).toBe('bike-gas-450');
  expect(rodeBefore(open({ [SETTINGS_KEY]: 'damaged' }))).toBe('bike-gas-125');
  expect(rodeBefore(() => { throw new Error('blocked'); })).toBeNull();
});

const fitted = { ...defaultConfig(), bike: 'bike-gas-250', parts: { engine: 3, exhaust: 1, chassis: 2, tires: 3, gearing: 'tall', springs: 'firm', tread: 'mud' } };

test('parts reach the bike being ridden, and a recording with them replays exactly', () => {
  const map = getMap('test-track'), recorder = new Recorder();
  const s = new RideSession(map, fitted, recorder, () => ({ preset: 'body-stick', tuning: DEFAULT_TUNING }));
  const stock = new RideSession(map, { ...fitted, parts: {} });
  const input = (i: number) => ({ ...idle, throttle: 0.8, steer: i % 700 > 600 ? 0.3 : 0, leanSide: i % 700 > 600 ? -0.5 : 0 });
  for (let i = 0; i < 5 / DT; i++) {
    s.tick(input(i));
    stock.tick(input(i));
  }
  expect(s.spec.mass).toBeLessThan(stock.spec.mass);
  expect(Math.abs(s.sim.view.position.z - stock.sim.view.position.z)).toBeGreaterThan(0.2);
  // Parts changed on the way begin a new attempt, which is as exact.
  s.configure({ ...fitted, parts: { suspension: 2, gearing: 'short' } });
  for (let i = 0; i < 3 / DT; i++) s.tick(input(i));
  recorder.finalCheck(s.sim);
  const { session } = parseSession(recorder.text({ saved: '', browser: '', pad: null, build: { page: '', sim: simBuild() }, note: '' }));
  expect(session.attempts.map((a) => a.config.parts)).toEqual([fitted.parts, { suspension: 2, gearing: 'short' }]);
  for (const a of session.attempts) {
    const check = rerun(a, map.ground, () => {}, simBuild());
    expect(check).toMatchObject({ sameBuild: true, mismatch: null, worstPosition: 0 });
    expect(check.checked).toBeGreaterThan(10);
  }
});

test('laps with parts are kept apart, and one begun on another bike is not timed', () => {
  expect(lapClass(defaultConfig())).toBe('bike-gas-125');
  expect(lapClass(fitted)).toBe('bike-gas-250+parts');
  expect(lapClass({ ...defaultConfig(), parts: { gearing: 'tall' } })).toBe('bike-gas-125+parts');
  const s = new RideSession(getMap('test-track'), defaultConfig());
  for (let i = 0; i < 0.5 / DT; i++) s.tick(idle);
  s.configure(fitted);
  // Still on the line: it simply begins again.
  expect([s.fromLine, s.lapTime]).toEqual([true, 0]);
  for (let i = 0; i < 2 / DT; i++) s.tick({ ...idle, throttle: 0.4 });
  s.configure({ ...fitted, feel: { ...fitted.feel, power: 1.1 } });
  expect(s.fromLine).toBe(true);
  s.configure({ ...fitted, parts: {} });
  expect(s.fromLine).toBe(false);
});
