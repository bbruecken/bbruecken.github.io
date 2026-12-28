/** Palm Island stub: a gentle loop on dry island ground, around a lagoon with open sea beyond. */
import type { MapDef, SolidPart } from '../../contracts/map.ts';
import { smoothstep } from '../../sim/math.ts';
import { buildTrack, Dresser, type BuiltMap, type Region } from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';

export const PALM_ISLAND_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'palm-island',
  name: 'Palm Island',
  blurb: 'Sunny beaches, swaying palms, a blue lagoon and open sea all around.',
  theme: 'island',
};

const REGION: Region = { x0: -120, x1: 120, z0: -136, z1: 152 };
const CORNERS: readonly Corner[] = [[-50, 90, 28], [50, 90, 28], [50, -70, 28], [-50, -70, 28]];
const broad = lumps(901, 90);
const small = lumps(902, 32);

function natural(x: number, z: number): number {
  const r = Math.hypot(x / 108, (z - 10) / 128);
  const island = 3.2 - 4.4 * smoothstep(0.78, 1.05, r);
  const e = Math.hypot(x / 20, (z - 10) / 28);
  const lagoon = 3.6 * (1 - smoothstep(0.55, 1.25, e));
  return island - lagoon + (0.9 * broad(x, z) + 0.3 * small(x, z)) * (1 - smoothstep(0.7, 1.0, r));
}

const LIGHTHOUSE_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'round', x: 0, z: 0, radius: 2.3, half: 0, bottom: 0, top: 14 },
];
const CABANA_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'box', x: 0, z: 0, radius: 2.2, half: 1.8, bottom: 0, top: 3.4 },
];

export function palmIsland(): BuiltMap {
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
    surface: 'sand',
    surfaces: [],
    offTrack: 'grass',
    wild: (x, z) => (natural(x, z) < 1.5 ? 'sand' : 'grass'),
    checkpoints: [0, bend(0).to, bend(1).to, bend(2).to, bend(3).to],
  });

  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.props.push(
    { kind: 'made', make: 'lighthouse', x: -72, z: 24, heading: 0.4, parts: LIGHTHOUSE_PARTS },
    { kind: 'made', make: 'cabana', x: 72, z: 16, heading: -1.2, parts: CABANA_PARTS },
    { kind: 'made', make: 'buoy', x: 0, z: 54, heading: 0.2 },
    { kind: 'tree', x: -72, z: -20, heading: 0.5, variant: 0 },
    { kind: 'tree', x: 70, z: -24, heading: 2.1, variant: 2 },
    { kind: 'rock', x: 26, z: 54, heading: 1.1, variant: 1 },
  );

  return {
    features: [],
    map: withSolids({
      ...PALM_ISLAND_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', route: track.route,
      waters: [
        { kind: 'sea', level: 0, x0: REGION.x0, x1: REGION.x1, z0: REGION.z0, z1: REGION.z1 },
        { kind: 'lagoon', level: 0.4, x0: -26, x1: 26, z0: -24, z1: 44 },
      ],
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
