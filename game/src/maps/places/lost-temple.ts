/** Lost Temple stub: a gentle jungle loop beside stone ruins and a flowing river. */
import type { MapDef, SolidPart } from '../../contracts/map.ts';
import { smoothstep } from '../../sim/math.ts';
import { buildTrack, Dresser, type BuiltMap, type Region } from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';

export const LOST_TEMPLE_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'lost-temple',
  name: 'Lost Temple',
  blurb: 'Deep mud, giant trees, mossy stone ruins and a jungle river.',
  theme: 'jungle',
};

const REGION: Region = { x0: -104, x1: 104, z0: -120, z1: 136 };
const CORNERS: readonly Corner[] = [[-50, 90, 28], [50, 90, 28], [50, -70, 28], [-50, -70, 28]];
const broad = lumps(921, 88);
const small = lumps(922, 30);

function natural(x: number, z: number): number {
  const e = Math.hypot(x / 14, (z - 10) / 34);
  const channel = 3.4 * (1 - smoothstep(0.5, 1.25, e));
  return 2.8 - channel + 1.1 * broad(x, z) + 0.35 * small(x, z);
}

const RUIN_PARTS: readonly SolidPart[] = [
  { kind: 'wall', shape: 'box', x: 0, z: 0, radius: 2.2, half: 1.4, bottom: 0, top: 4.6 },
];
const TOTEM_PARTS: readonly SolidPart[] = [
  { kind: 'wall', shape: 'round', x: 0, z: 0, radius: 0.9, half: 0, bottom: 0, top: 4.2 },
];

export function lostTemple(): BuiltMap {
  const line = closedLine(CORNERS, 75);
  const { bend } = line;
  const outside = (i: number, height: number) => {
    const { from, to, turn } = bend(i);
    return { from, to, side: -turn as 1 | -1, height };
  };
  const track = buildTrack({
    line, region: REGION, margin: 16, natural, halfWidth: 6, blend: 8, smoothing: 18,
    shapes: [],
    berms: [outside(0, 2.2), outside(1, 2.2), outside(2, 2.2), outside(3, 2.2)],
    surface: 'loam',
    surfaces: [{ from: bend(1).to, to: bend(2).from, surface: 'mud' }],
    offTrack: 'grass',
    checkpoints: [0, bend(0).to, bend(1).to, bend(2).to, bend(3).to],
  });

  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.props.push(
    { kind: 'made', make: 'ruin', x: -72, z: 24, heading: 0.6, parts: RUIN_PARTS },
    { kind: 'made', make: 'totem', x: 72, z: 16, heading: -1.4, parts: TOTEM_PARTS },
    { kind: 'made', make: 'fern', x: 0, z: 58, heading: 0.4 },
    { kind: 'tree', x: -74, z: -22, heading: 1.2, variant: 3 },
    { kind: 'rock', x: 70, z: -24, heading: 0.7, variant: 0 },
  );

  return {
    features: [],
    map: withSolids({
      ...LOST_TEMPLE_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', route: track.route,
      waters: [{ kind: 'river', level: 0.2, x0: -18, x1: 18, z0: -32, z1: 52 }],
      spots: [
        { id: 'start', name: 'Start', s: 0 },
        { id: 'back-straight', name: 'Back straight', s: bend(1).to },
        { id: 'final-bend', name: 'Final bend', s: bend(2).to },
      ],
      props: d.props, laps: 3, parTime: 34,
      grid: [3, 8].flatMap((back) => [4.5, 1.5, -1.5, -4.5].map((off) => track.beside(-back, off))),
    }),
  };
}
