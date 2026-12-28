/** Every challenge can be done: the tricks and the times, by scripted riders on the real tracks. */
import '../src/ride/same-math.ts';
import { expect, test } from 'vitest';
import { BIKES_IN_ORDER } from '../src/garage/choice.ts';
import { TRACKS } from '../src/progression/challenges.ts';
import type { BuiltMap } from '../src/maps/build.ts';
import { city } from '../src/maps/city.ts';
import { desert } from '../src/maps/desert.ts';
import { iowa } from '../src/maps/iowa.ts';
import { mountain } from '../src/maps/mountain.ts';
import { national } from '../src/maps/national.ts';
import { copperPit } from '../src/maps/places/copper-pit.ts';
import { emberPeak } from '../src/maps/places/ember-peak.ts';
import { funFair } from '../src/maps/places/fun-fair.ts';
import { lostTemple } from '../src/maps/places/lost-temple.ts';
import { palmIsland } from '../src/maps/places/palm-island.ts';
import { supercross } from '../src/maps/supercross.ts';
import { testTrack } from '../src/maps/test-track.ts';
import { TEST_TRACK as T } from '../src/sim/ground.ts';
import { doTrick } from './challenge-rider.ts';
import { BRISK, rideMap, type Manner } from './maps-rider.ts';

const training = (): BuiltMap => {
  const { whoops: w, tabletop: t, doubleTakeoff: d, doubleLanding: l } = T;
  return { map: testTrack(), features: [
    { kind: 'whoops', from: w.start, lip: w.start, land: w.start + w.spacing * w.count },
    { kind: 'table', from: t.start, lip: t.start + t.up, land: t.start + t.up + t.top },
    { kind: 'gap', from: d.start, lip: d.start + d.up, land: l.start + l.up },
  ] };
};
const MAPS_BUILT: Record<string, () => BuiltMap> = { 'pine-ridge': national, 'stadium-cross': supercross, 'dust-bowl': desert, iowa, city, snowline: mountain, 'test-track': training,
  'palm-island': palmIsland, 'ember-peak': emberPeak, 'lost-temple': lostTemple, 'copper-pit': copperPit, 'fun-fair': funFair };

/** Two bikes on each track, all with `ALL_BIKES=1`. */
const some = (id: string) => process.env.ALL_BIKES ? BIKES_IN_ORDER : [BIKES_IN_ORDER[0]!, BIKES_IN_ORDER[1 + (id.length % 4)]!];

/** Those a scripted rider here knows; a new track is to be added above and in `challenge-rider.ts`. */
const HERE = Object.keys(MAPS_BUILT);

test.each(HERE)('%s: its trick can be done and kept', (id) => {
  const { id: trick, least } = TRACKS.get(id)!.trick;
  const got = some(id).map((bike) => [bike, doTrick(id, bike, trick, least)] as const);
  console.log(`${id}, ${trick} of ${least}: ${got.map(([b, n]) => `${b} ${n.toFixed(2)}`).join(', ')}`);
  for (const [bike, n] of got) expect(n, bike).toBeGreaterThanOrEqual(least);
});

/** Uses the whole bike and moves the body, and rides harder still. */
const CLEAN: Manner = { ...BRISK, top: 40, slowing: 5, sideways: 6.5, body: true };
const HARD: Manner = { ...CLEAN, slowing: 6, sideways: 7.5 };

/** People take jumps and corners better than any script: their good laps took 0.7 of the hard-riding one's time, on five tracks. */
const PEOPLE = 0.77;

/** From rest on the line to the end of the lap, s. */
function lap(built: BuiltMap, bike: string, how: Manner): number {
  let time = 0, done = Infinity;
  rideMap(built, bike, how, 0.5, 1, 0, undefined, (step, _b, _i, ended) => {
    time += step.telemetry.dt;
    if (ended) done = Math.min(done, time);
  });
  return done;
}

test.each(HERE)('%s: an ordinary rider who falls now and then makes the easy time but not the fast one, and people can make that', (id) => {
  const built = MAPS_BUILT[id]!();
  for (const bike of some(id)) {
    const [easy, fast] = TRACKS.get(id)!.times[bike]!, plain = lap(built, bike, BRISK), hard = lap(built, bike, HARD);
    console.log(`${id}, ${bike}: ordinary ${plain.toFixed(1)}, hard ${hard.toFixed(1)}; asked ${easy} and ${fast}`);
    // 5 s lost every 25 s.
    expect(plain * 1.2, bike).toBeLessThan(easy);
    expect(plain, bike).toBeGreaterThan(fast);
    expect(hard * PEOPLE, bike).toBeLessThan(fast);
  }
}, process.env.ALL_BIKES ? 600_000 : undefined);
