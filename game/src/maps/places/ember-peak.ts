/** Ember Peak stub: a gentle volcanic loop around a glowing lava crater. */
import type { MapDef, SolidPart } from '../../contracts/map.ts';
import { smoothstep } from '../../sim/math.ts';
import { buildTrack, Dresser, type BuiltMap, type Region } from '../build.ts';
import { closedLine, type Corner } from '../line.ts';
import { lumps } from '../noise.ts';
import { withSolids } from '../solids.ts';

export const EMBER_PEAK_INFO: Pick<MapDef, 'id' | 'name' | 'blurb' | 'theme'> = {
  id: 'ember-peak',
  name: 'Ember Peak',
  blurb: 'Black rock, gray ash and glowing lava around a smoking crater.',
  theme: 'volcano',
};

const REGION: Region = { x0: -104, x1: 104, z0: -120, z1: 136 };
const CORNERS: readonly Corner[] = [[-50, 90, 28], [50, 90, 28], [50, -70, 28], [-50, -70, 28]];
const broad = lumps(911, 86);
const small = lumps(912, 30);

function natural(x: number, z: number): number {
  const e = Math.hypot(x / 20, (z - 10) / 28);
  const crater = 4.0 * (1 - smoothstep(0.45, 1.2, e));
  return 3.2 - crater + 1.2 * broad(x, z) + 0.35 * small(x, z);
}

const VENT_PARTS: readonly SolidPart[] = [
  { kind: 'rock', shape: 'round', x: 0, z: 0, radius: 2.0, half: 0, bottom: 0, top: 4.5 },
];
const BASALT_PARTS: readonly SolidPart[] = [
  { kind: 'rock', shape: 'round', x: 0, z: 0, radius: 1.5, half: 0, bottom: 0, top: 4.8 },
];

export function emberPeak(): BuiltMap {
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
    surfaces: [{ from: bend(1).to, to: bend(2).from, surface: 'sand' }],
    offTrack: 'sand',
    checkpoints: [0, bend(0).to, bend(1).to, bend(2).to, bend(3).to],
  });

  const d = new Dresser(track);
  d.gate(0, 'START · FINISH');
  d.props.push(
    { kind: 'made', make: 'vent', x: -72, z: 24, heading: 0.3, parts: VENT_PARTS },
    { kind: 'made', make: 'basalt', x: 72, z: 16, heading: 1.1, variant: 1, parts: BASALT_PARTS },
    { kind: 'made', make: 'beacon', x: 0, z: 56, heading: -0.5 },
    { kind: 'tree', x: -72, z: -20, heading: 0.9, variant: 0 },
    { kind: 'rock', x: 70, z: -24, heading: 2.0, variant: 2 },
  );

  return {
    features: [],
    map: withSolids({
      ...EMBER_PEAK_INFO,
      region: REGION, ground: track.ground, offTrack: 'sand', route: track.route,
      waters: [{ kind: 'lava', level: 0.2, x0: -26, x1: 26, z0: -26, z1: 46 }],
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
