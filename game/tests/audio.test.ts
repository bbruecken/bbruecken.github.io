import { expect, test } from 'vitest';
import { createListener, mapSound, SHIFT_CUT, silent, voiceFor, type SoundState } from '../src/audio/mapping.ts';
import { DEFAULT_SOUND } from '../src/audio/sound.ts';
import { BIKES } from '../src/garage/bikes.ts';
import { loadSound, saveSound, SOUND_KEY } from '../src/ride/settings.ts';

const voice = (id: string) => voiceFor(BIKES.get(id)!);
const riding: SoundState = {
  rpm: 8000, gear: 2, stalled: false, throttle: 1, speed: 12, climb: 0, frontGrounded: true, rearGrounded: true,
  slip: 0, slipAngle: 0, surface: 'hardpack', crashed: false,
};
const at = (id: string, over: Partial<SoundState> = {}, sinceShift?: number) =>
  mapSound(voice(id), { ...riding, ...over }, sinceShift);
const numbers = (o: object): number[] => Object.values(o).flatMap((v) => (typeof v === 'number' ? [v] : numbers(v)));

test('stroke comes from the bike data, and sets the firing rate', () => {
  expect(voice('bike-gas-125')).toMatchObject({ strokes: 2 });
  expect(voice('bike-gas-250')).toMatchObject({ strokes: 4 });
  expect(voice('bike-gas-450')).toMatchObject({ strokes: 4 });
  expect(at('bike-gas-125').engine.hz).toBeCloseTo(8000 / 60);
  expect(at('bike-gas-250').engine.hz).toBeCloseTo(8000 / 120);
  for (const key of ['bodyHz', 'chestHz'] as const) {
    const rings = ['bike-gas-125', 'bike-gas-250', 'bike-gas-450'].map((id) => (voice(id) as Record<typeof key, number>)[key]);
    expect(rings[0]).toBeGreaterThan(rings[1]!);
    expect(rings[1]).toBeGreaterThan(rings[2]!);
  }
});

test('throttle and load shape the engine', () => {
  const on = at('bike-gas-250').engine;
  const shut = at('bike-gas-250', { throttle: 0 }).engine;
  expect(on.gain).toBeGreaterThan(shut.gain * 1.5);
  expect(on.cutoff).toBeGreaterThan(shut.cutoff * 1.5);
  expect(shut.uneven).toBeGreaterThan(on.uneven + 0.1);
  // In the air the revs still follow, with less bark.
  const free = at('bike-gas-250', { rearGrounded: false, frontGrounded: false }).engine;
  expect(free.hz).toBe(on.hz);
  expect(free.cutoff).toBeLessThan(on.cutoff);
  expect(free.gain).toBeLessThan(on.gain);
});

test('idle, limiter, shift cut, stall and crash', () => {
  const idle = at('bike-gas-450', { rpm: 1900, throttle: 0, speed: 0 }).engine;
  expect(idle.gain).toBeGreaterThan(0.1);
  expect(idle.uneven).toBeGreaterThan(0.1);
  // Much more than this is heard as a warble.
  expect(idle.uneven).toBeLessThan(0.25);
  // Flat out in gear the 125 sits just under its limit, and sounds steady there.
  expect(at('bike-gas-125', { rpm: 12362 }).engine.limiter).toBe(0);
  expect(at('bike-gas-125', { rpm: 12500 }).engine.limiter).toBe(1);
  expect(at('bike-gas-125', { rpm: 11000 }).engine.limiter).toBe(0);
  expect(at('bike-gas-125', {}, SHIFT_CUT / 2).engine.gain).toBeLessThan(at('bike-gas-125').engine.gain * 0.4);
  expect(at('bike-gas-125', { rpm: 0, stalled: true }).engine.gain).toBe(0);
  expect(at('bike-gas-125', { crashed: true }).engine.gain).toBe(0);
});

test('electric follows motor speed, is louder under load and silent at rest', () => {
  const rest = at('bike-electric-mx', { rpm: 0, speed: 0, throttle: 0 });
  expect([rest.engine.gain, rest.motor.gain, rest.whine.gain, rest.chain.gain, rest.tyre.gain, rest.wind.gain]).toEqual([0, 0, 0, 0, 0, 0]);
  const slow = at('bike-electric-mx', { rpm: 3000 });
  const fast = at('bike-electric-mx', { rpm: 9000 });
  expect(fast.motor.hz).toBeCloseTo(slow.motor.hz * 3);
  expect(fast.whine.hz).toBeCloseTo(slow.whine.hz * 3);
  expect(at('bike-electric-mx').motor.gain).toBeGreaterThan(at('bike-electric-mx', { throttle: 0 }).motor.gain * 2);
  expect(fast.engine.gain).toBe(0);
});

test('tyres depend on surface, slip and contact; wind on speed', () => {
  expect(at('bike-gas-125', { surface: 'sand' }).tyre.hz).not.toBe(at('bike-gas-125', { surface: 'mud' }).tyre.hz);
  expect(at('bike-gas-125', { frontGrounded: false, rearGrounded: false }).tyre.gain).toBe(0);
  expect(at('bike-gas-125').skid.gain).toBe(0);
  expect(at('bike-gas-125', { slip: 0.8 }).skid.gain).toBeGreaterThan(0.1);
  expect(at('bike-gas-125', { speed: 25 }).wind.gain).toBeGreaterThan(at('bike-gas-125').wind.gain * 3);
});

test('nothing odd going in comes out as a number that is not one', () => {
  for (const id of BIKES.keys()) {
    for (const bad of [NaN, Infinity, -1e9])
      for (const n of numbers(at(id, { rpm: bad, speed: bad, throttle: bad, slip: bad, slipAngle: bad }))) {
        expect(Number.isFinite(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(0);
      }
  }
  expect(numbers(silent()).every(Number.isFinite)).toBe(true);
});

test('gear changes, landings and crashes are heard once each', () => {
  const l = createListener();
  const v = voice('bike-gas-125');
  const step = (over: Partial<SoundState> = {}) => l.update(v, { ...riding, ...over }, 1 / 60);
  step();
  const full = step().params.engine.gain;
  expect(step({ gear: 3 }).params.engine.gain).toBeLessThan(full * 0.4);
  for (let i = 0; i < 6; i++) step({ gear: 3 });
  expect(step({ gear: 3 }).params.engine.gain).toBeCloseTo(full);
  const air = { gear: 3, frontGrounded: false, rearGrounded: false, climb: -5 };
  for (let i = 0; i < 30; i++) expect(step(air).hits).toEqual([]);
  expect(step({ gear: 3 }).hits).toEqual([{ kind: 'landing', strength: expect.closeTo(0.15 + 5 / 7, 5) }]);
  expect(step({ gear: 3 }).hits).toEqual([]);
  expect(step({ gear: 3, crashed: true }).hits).toEqual([expect.objectContaining({ kind: 'crash' })]);
  expect(step({ gear: 3, crashed: true }).hits).toEqual([]);
  l.reset();
  expect(step({ crashed: true }).hits).toEqual([]);
});

test('sound settings are remembered, and older saves get the defaults', () => {
  const kept: Record<string, string> = {};
  const store = () => ({ getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) });
  expect(loadSound(store)).toEqual(DEFAULT_SOUND);
  saveSound({ volume: 0.3, muted: true }, store);
  expect(loadSound(store)).toEqual({ volume: 0.3, muted: true });
  kept[SOUND_KEY] = '{"volume":7,"muted":"yes"}';
  expect(loadSound(store)).toEqual(DEFAULT_SOUND);
  kept[SOUND_KEY] = 'junk';
  expect(loadSound(store)).toEqual(DEFAULT_SOUND);
});
