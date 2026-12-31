/** Missouri stub: a green loop round a giant puppy. */
import type { MapDef, Swing, Watcher } from '../../contracts/map.ts';
import { buildTrack, Dresser, type BuiltMap, type Region } from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';

export const MISSOURI_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'missouri',
  name: 'Missouri',
  blurb: 'Green hills round a giant puppy. Dodge the tongue, the tail and two big hammers.',
  theme: 'missouri',
};

const REGION: Region = { x0: -104, x1: 104, z0: -120, z1: 136 };
const CORNERS: readonly Corner[] = [[-50, 90, 28], [50, 90, 28], [50, -70, 28], [-50, -70, 28]];
const broad = lumps(961, 95);

export const SWINGS: readonly Swing[] = [
  { kind: 'tongue', x: 0, z: 78, high: 3, reach: 14, thick: 0.6, mid: 0, arc: 0.6, every: 4.5 },
  { kind: 'tail', x: 0, z: -58, high: 2.5, reach: 14, thick: 0.5, mid: Math.PI, arc: 0.6, every: 3.6, offset: 0.3 },
  { kind: 'hammer', x: 61, z: 10, high: 2.4, reach: 8, thick: 0.9, mid: -Math.PI / 2, arc: 0, every: 4 },
];
export const WATCHERS: readonly Watcher[] = [{ x: -60, z: 10, heading: Math.PI / 2, high: 0.5, growls: 9 }];

export function missouri(): BuiltMap {
  const line = closedLine(CORNERS, 75);
  const { bend } = line;
  const track = buildTrack({
    line, region: REGION, margin: 16, natural: (x, z) => 1.6 + 0.8 * broad(x, z), halfWidth: 6, blend: 8, smoothing: 18,
    shapes: [], berms: [], surface: 'loam', surfaces: [], offTrack: 'grass',
    checkpoints: [0, bend(0).to, bend(1).to, bend(2).to, bend(3).to],
  });
  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.props.push({ kind: 'made', make: 'puppy', x: 0, z: 10, heading: 0, parts: [{ kind: 'rock', shape: 'round', x: 0, z: 0, radius: 9, half: 0, bottom: 0, top: 20 }] });
  return {
    features: [],
    map: withSolids({
      ...MISSOURI_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', route: track.route, swings: SWINGS, watchers: WATCHERS,
      spots: [{ id: 'start', name: 'Start', s: 0 }],
      props: d.props, laps: 2, parTime: 34,
      grid: [3, 8].flatMap((back) => [4.5, 1.5, -1.5, -4.5].map((off) => track.beside(-back, off))),
    }),
  };
}
