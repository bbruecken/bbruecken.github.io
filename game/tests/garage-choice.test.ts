import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import type { RiderInput } from '../src/contracts/bike.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { compare, gaugesOf, levelOfBike, looksOf, partsInGarage, rideOf, usable } from '../src/garage/choice.ts';
import { DEFAULT_TUNING } from '../src/input/bindings.ts';
import { getMap } from '../src/maps/index.ts';
import { ITEM_BY_ID, ITEMS } from '../src/progression/catalog.ts';
import type { PartItem } from '../src/contracts/items.ts';
import { LOOK_SLOTS, newCareer, type Career } from '../src/progression/career.ts';
import { codesOf, colorsOf, lookOf, lookText, readLook } from '../src/ride/looks.ts';
import { parseSession, Recorder } from '../src/ride/record.ts';
import { rerun, simBuild } from '../src/ride/rerun.ts';
import { DT, RideSession } from '../src/ride/session.ts';
import { rodeBefore, SETTINGS_KEY } from '../src/ride/settings.ts';
import { defaultConfig, lapClass } from '../src/ride/setup.ts';

const idle: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0,
  leanSide: 0, shiftUp: false, shiftDown: false, pose: 'seated',
};
const part = (id: string) => ITEM_BY_ID.get(id) as PartItem;
const career = (mode: 'career' | 'open', bike: string, parts = {}, owned: string[] = []): Career => {
  const c = newCareer(1);
  return { ...c, owned: [...c.owned, ...owned], garage: { ...c.garage, mode, bikes: { career: bike, open: bike }, parts: { [bike]: parts } } };
};

test('Career rides only what is earned, the open garage everything', () => {
  const parts = { forks: 'forks-firm', sprockets: 'sprocket-tall', motor: 'motor-high-torque' };
  expect(rideOf(career('open', 'bike-gas-450', parts))).toEqual({ bike: 'bike-gas-450', parts: { forks: 'forks-firm', sprockets: 'sprocket-tall' } });
  expect(rideOf(career('career', 'bike-gas-450', parts, ['forks-firm'])).bike).toBe('bike-gas-125');
  expect(rideOf(career('career', 'bike-gas-125', parts, ['forks-firm']))).toEqual({ bike: 'bike-gas-125', parts: { forks: 'forks-firm' } });
  expect([...partsInGarage(career('career', 'bike-gas-125'), 'bike-gas-125')]).toEqual([]);
  expect(partsInGarage(career('open', 'bike-gas-125'), 'bike-gas-125').has('motor')).toBe(false);
  expect([...BIKES.keys()].map(levelOfBike)).toEqual([null, 5, 10, 18, 25]);
});

test('a part is compared with the one on the bike', () => {
  expect(compare(part('sprocket-tall'), null)).toEqual([
    { stat: 'topSpeed', percent: 10, verdict: 'better' }, { stat: 'acceleration', percent: -8, verdict: 'worse' }]);
  expect(compare(null, part('sprocket-tall')).map((d) => [d.stat, d.percent])).toEqual([['acceleration', 9], ['topSpeed', -9]]);
  expect(compare(part('sprocket-tall'), part('sprocket-tall'))).toEqual([]);
  expect(compare(part('battery-long-range'), null).find((d) => d.stat === 'mass')!.verdict).toBe('worse');
  for (const b of BIKES.values()) for (const v of Object.values(gaugesOf(b))) expect(v).toBeGreaterThan(0);
});

test('every kit, paint job and plate changes how the rider looks', () => {
  for (const i of ITEMS) if (i.type === 'cosmetic') expect(colorsOf(i.id).length, i.id).toBeGreaterThan(0);
  const c = career('career', 'bike-gas-125');
  const worn = { ...c, garage: { ...c.garage, looks: { gear: 'gear-neon' } } };
  expect(lookOf(worn)).toEqual({});
  expect(lookOf({ ...worn, owned: [...c.owned, 'gear-neon'] }).jersey).toBeGreaterThan(0);
});

test('every kind of look has something free from the start, and most to earn', () => {
  const c = newCareer(1);
  for (const slot of LOOK_SLOTS) {
    const all = looksOf(slot), free = all.filter((i) => usable(c, i.id));
    expect(all.length, slot).toBeGreaterThanOrEqual(2);
    expect(free.length, slot).toBeGreaterThanOrEqual(1);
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
  for (let n = 0; n < 7; n++) {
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

const fitted = { ...defaultConfig(), bike: 'bike-gas-250', parts: { sprockets: 'sprocket-tall', ecu: 'ecu-torque', frame: 'frame-titanium', tyres: 'tyres-loam' } };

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
  s.configure({ ...fitted, parts: { shock: 'shock-firm' } });
  for (let i = 0; i < 3 / DT; i++) s.tick(input(i));
  recorder.finalCheck(s.sim);
  const { session } = parseSession(recorder.text({ saved: '', browser: '', pad: null, build: { page: '', sim: simBuild() }, note: '' }));
  expect(session.attempts.map((a) => a.config.parts)).toEqual([fitted.parts, { shock: 'shock-firm' }]);
  for (const a of session.attempts) {
    const check = rerun(a, map.ground, () => {}, simBuild());
    expect(check).toMatchObject({ sameBuild: true, mismatch: null, worstPosition: 0 });
    expect(check.checked).toBeGreaterThan(10);
  }
});

test('laps with parts are kept apart, and one begun on another bike is not timed', () => {
  expect(lapClass(defaultConfig())).toBe('bike-gas-125');
  expect(lapClass(fitted)).toBe('bike-gas-250+parts');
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
