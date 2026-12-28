/** Copper Pit stub: a gentle mine loop past a digger, a conveyor and ore heaps. */
import type { MapDef, SolidPart } from '../../contracts/map.ts';
import { buildTrack, Dresser, type BuiltMap, type Region } from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';

export const COPPER_PIT_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'copper-pit',
  name: 'Copper Pit',
  blurb: 'Terraced orange dirt, dusty trails and big mine machines.',
  theme: 'mine',
};

const REGION: Region = { x0: -104, x1: 104, z0: -120, z1: 136 };
const CORNERS: readonly Corner[] = [[-50, 90, 28], [50, 90, 28], [50, -70, 28], [-50, -70, 28]];
const broad = lumps(931, 92);
const small = lumps(932, 34);

const natural = (x: number, z: number) => 2.4 + 1.3 * broad(x, z) + 0.35 * small(x, z);

const DIGGER_PARTS: readonly SolidPart[] = [
  { kind: 'machine', shape: 'box', x: 0, z: 0, radius: 1.9, half: 2.6, bottom: 0, top: 3.4 },
];
const CONVEYOR_PARTS: readonly SolidPart[] = [
  { kind: 'machine', shape: 'box', x: 0, z: 0, radius: 1.1, half: 4.0, bottom: 0, top: 4.2 },
];

export function copperPit(): BuiltMap {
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
    surface: 'hardpack',
    surfaces: [{ from: bend(1).to, to: bend(2).from, surface: 'loam' }],
    offTrack: 'sand',
    checkpoints: [0, bend(0).to, bend(1).to, bend(2).to, bend(3).to],
  });

  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.props.push(
    { kind: 'made', make: 'digger', x: -72, z: 24, heading: 0.8, parts: DIGGER_PARTS },
    { kind: 'made', make: 'conveyor', x: 72, z: 16, heading: -0.4, parts: CONVEYOR_PARTS },
    { kind: 'made', make: 'orepile', x: 0, z: 54, heading: 0.1, variant: 1 },
    { kind: 'tree', x: -74, z: -22, heading: 0.4, variant: 1 },
    { kind: 'rock', x: 70, z: -24, heading: 1.5, variant: 0 },
  );

  return {
    features: [],
    map: withSolids({
      ...COPPER_PIT_INFO,
      region: REGION, ground: track.ground, offTrack: 'sand', route: track.route,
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
