/** Razorback stub: a short run down a red slope. */
import type { MapDef } from '../../contracts/map.ts';
import { buildTrack, Dresser, type BuiltMap, type Region } from '../build.ts';
import { openLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';

export const RAZORBACK_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'razorback',
  name: 'Razorback',
  blurb: 'Down the red cliffs: rock gardens, ledges, chutes and big drops. Smooth beats fast.',
  theme: 'ridge',
};

const REGION: Region = { x0: -40, x1: 200, z0: -20, z1: 260 };
const CORNERS: readonly Corner[] = [[0, 0, 0], [0, 120, 30], [140, 120, 30], [140, 250, 0]];
const broad = lumps(977, 90);

export function razorback(): BuiltMap {
  const line = openLine(CORNERS, 20, 20);
  const { bend } = line;
  const track = buildTrack({
    line, region: REGION, margin: 16, natural: (x, z) => 40 - 0.15 * z + broad(x, z), halfWidth: 8, blend: 8, smoothing: 18,
    shapes: [], berms: [], surface: 'hardpack', surfaces: [], offTrack: 'hardpack',
    checkpoints: [0, bend(0).to, bend(1).to],
  });
  const d = new Dresser(track);
  d.gate(0, 'START');
  return {
    features: [],
    map: withSolids({
      ...RAZORBACK_INFO,
      region: REGION, ground: track.ground, offTrack: 'hardpack', route: track.route,
      spots: [{ id: 'start', name: 'Start', s: 0 }],
      props: d.props, laps: 1, parTime: 34,
      grid: [3, 8].flatMap((back) => [4.5, 1.5, -1.5, -4.5].map((off) => track.beside(-back, off))),
    }),
  };
}
