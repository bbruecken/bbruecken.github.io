/** Every place to ride. Built when first asked for, then kept. */
import '../ride/same-math.ts';
import type { MapDef } from '../contracts/map.ts';
import { CITY_INFO, city } from './city.ts';
import { DESERT_INFO, desert } from './desert.ts';
import { IOWA_INFO, iowa } from './iowa.ts';
import { MOUNTAIN_INFO, mountain } from './mountain.ts';
import { NATIONAL_INFO, national } from './national.ts';
import { SUPERCROSS_INFO, supercross } from './supercross.ts';
import { TEST_TRACK_INFO, testTrack } from './test-track.ts';
import { COPPER_PIT_INFO, copperPit } from './places/copper-pit.ts';
import { EMBER_PEAK_INFO, emberPeak } from './places/ember-peak.ts';
import { FUN_FAIR_INFO, funFair } from './places/fun-fair.ts';
import { LOST_TEMPLE_INFO, lostTemple } from './places/lost-temple.ts';
import { MISSOURI_INFO, missouri } from './places/missouri.ts';
import { PALM_ISLAND_INFO, palmIsland } from './places/palm-island.ts';
import { RAZORBACK_INFO, razorback } from './places/razorback.ts';

export type MapInfo = Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'>;

const ALL: readonly { info: MapInfo; build: () => MapDef }[] = [
  { info: TEST_TRACK_INFO, build: testTrack },
  { info: NATIONAL_INFO, build: () => national().map },
  { info: SUPERCROSS_INFO, build: () => supercross().map },
  { info: DESERT_INFO, build: () => desert().map },
  { info: CITY_INFO, build: () => city().map },
  { info: MOUNTAIN_INFO, build: () => mountain().map },
  { info: IOWA_INFO, build: () => iowa().map },
  { info: PALM_ISLAND_INFO, build: () => palmIsland().map },
  { info: EMBER_PEAK_INFO, build: () => emberPeak().map },
  { info: LOST_TEMPLE_INFO, build: () => lostTemple().map },
  { info: COPPER_PIT_INFO, build: () => copperPit().map },
  { info: FUN_FAIR_INFO, build: () => funFair().map },
  { info: MISSOURI_INFO, build: () => missouri().map },
  { info: RAZORBACK_INFO, build: () => razorback().map },
];
export const MAPS: readonly MapInfo[] = ALL.map((m) => m.info);

const built = new Map<string, MapDef>();

/** An id this build does not know gives the test track, as does none at all. */
export function getMap(id?: string | null): MapDef {
  const { info, build } = ALL.find((m) => m.info.id === id) ?? ALL[0]!;
  let map = built.get(info.id);
  if (!map) built.set(info.id, map = build());
  return map;
}
