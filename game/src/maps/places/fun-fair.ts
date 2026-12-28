/** Fun Fair stub: a gentle dusk fairground loop past a Ferris wheel, tent and warm lamps. */
import type { MapDef, SolidPart } from '../../contracts/map.ts';
import { buildTrack, Dresser, type BuiltMap, type Region } from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';

export const FUN_FAIR_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'fun-fair',
  name: 'Fun Fair',
  blurb: 'Warm lights under a purple dusk sky, past tents and fair rides.',
  theme: 'funpark',
};

const REGION: Region = { x0: -104, x1: 104, z0: -120, z1: 136 };
const CORNERS: readonly Corner[] = [[-50, 90, 28], [50, 90, 28], [50, -70, 28], [-50, -70, 28]];
const broad = lumps(941, 95);
const small = lumps(942, 35);

const natural = (x: number, z: number) => 1.6 + 0.8 * broad(x, z) + 0.25 * small(x, z);

const WHEEL_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'box', x: 0, z: 0, radius: 3.4, half: 2.2, bottom: 0, top: 18 },
];
const BIGTOP_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'round', x: 0, z: 0, radius: 5.5, half: 0, bottom: 0, top: 8 },
];

export function funFair(): BuiltMap {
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
    offTrack: 'grass',
    checkpoints: [0, bend(0).to, bend(1).to, bend(2).to, bend(3).to],
  });

  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.props.push(
    { kind: 'made', make: 'wheel', x: -74, z: 24, heading: 0.4, parts: WHEEL_PARTS },
    { kind: 'made', make: 'bigtop', x: 74, z: 16, heading: -0.8, variant: 1, parts: BIGTOP_PARTS },
    { kind: 'made', make: 'lamp', x: 0, z: 54, heading: 0 },
    { kind: 'tree', x: -74, z: -22, heading: 1.4, variant: 2 },
    { kind: 'rock', x: 70, z: -24, heading: 0.3, variant: 1 },
  );

  return {
    features: [],
    map: withSolids({
      ...FUN_FAIR_INFO,
      region: REGION, ground: track.ground, offTrack: 'grass', route: track.route,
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
