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

export type MapInfo = Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'>;

const ALL: readonly { info: MapInfo; build: () => MapDef }[] = [
  { info: TEST_TRACK_INFO, build: testTrack },
  { info: NATIONAL_INFO, build: () => national().map },
  { info: SUPERCROSS_INFO, build: () => supercross().map },
  { info: DESERT_INFO, build: () => desert().map },
  { info: CITY_INFO, build: () => city().map },
  { info: MOUNTAIN_INFO, build: () => mountain().map },
  { info: IOWA_INFO, build: () => iowa().map },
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
