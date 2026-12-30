/** Props, solid parts, research camp, landmarks and volcanic scattering for Ember Peak. */
import type { Prop, SolidPart, Volcano } from '../../contracts/map.ts';
import type { BuiltTrack, Dresser, Loose, Region } from '../build.ts';
import type { Line } from '../line.ts';
import { lumps, random } from '../noise.ts';

// ---- Solid parts matching the 17 custom models in render/places/volcano-*.ts ----

const round = (kind: SolidPart['kind'], radius: number, top: number, x = 0, z = 0): SolidPart =>
  ({ kind, shape: 'round', x, z, radius, half: 0, bottom: 0, top });

const box = (kind: SolidPart['kind'], wide: number, long: number, top: number, x = 0, z = 0): SolidPart =>
  ({ kind, shape: 'box', x, z, radius: wide / 2, half: long / 2, bottom: 0, top });

export const PARTS = {
  dome: [round('building', 5.3, 4.9), box('building', 2.9, 2.4, 2.8, 0, 5.1)],
  mast: [box('pole', 2.6, 2.6, 20)],
  truck: [box('car', 2.55, 7.6, 3.3)],
  drill: [box('machine', 3.6, 4.8, 11)],
  seismometer: [round('pole', 0.75, 2.5)],
  heli: [box('machine', 8.4, 8.4, 3.4)],
  warn: [box('sign', 1.6, 0.5, 2.8)],
  beacon: [round('pole', 0.75, 5.8)],
  trunk: [round('tree', 0.48, 5.5)],
  basalt: [round('rock', 1.85, 6.2)],
  bomb: [{ kind: 'rock', shape: 'ball', x: 0, z: 0, radius: 1.05, half: 0, bottom: 0, top: 1.25 }],
  vent: [round('rock', 2.35, 3.8)],
  rimrock: [round('rock', 2.3, 9)],
  // Only the two outer piers are solid (both >= 2.9 m clear of the 6 m lane); overhead arch is 10 m high.
  rib: [box('wall', 3.0, 2.8, 8.0, 0, 0), box('wall', 3.0, 2.8, 8.0, -21, 0)],
  bridge: [box('wall', 2.6, 1.4, 6.2, 0, -12.5), box('wall', 2.6, 1.4, 6.2, 0, 12.5)],
  geyser: [round('rock', 2.0, 1.6)],
} as const satisfies Record<string, readonly SolidPart[]>;

export interface Basin {
  kind: 'lava' | 'lagoon';
  x: number;
  z: number;
  rx: number;
  rz: number;
  level: number;
  deep: number;
}

export interface DressContext {
  track: BuiltTrack;
  line: Line;
  region: Region;
  basins: readonly Basin[];
  freeride: readonly Loose[];
  crater: { x: number; z: number };
  volcano: Volcano;
  tunnelRange: { from: number; to: number };
  featureMarkers: readonly (readonly [label: string, at: number, lip?: number])[];
  cornerCount: number;
}

/** Keeps scattered props out of water basins and freeride jump corridors. */
function isClearOffTrack(x: number, z: number, ctx: DressContext, pad: number): boolean {
  if (ctx.track.clearOf(x, z) < pad) return false;
  if (Math.abs(x - ctx.volcano.x) < 52 && Math.abs(z - ctx.volcano.z) < 104) return false;
  // Room to land, slow down and turn back to the track after the volcano.
  if (x < -196 && z > ctx.volcano.z && z < 240) return false;
  for (const b of ctx.basins) {
    if (Math.hypot((x - b.x) / (b.rx + 4), (z - b.z) / (b.rz + 4)) < 1.15) return false;
  }
  for (const l of ctx.freeride) {
    const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
    const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
    if (v < l.halfWidth + l.sides + 4 && u > -40 && u < l.shape.length + 38) return false;
  }
  return true;
}

/** Places a made prop only if its footprint clears the track lane by at least 2 m. */
function putMade(
  out: Prop[], track: BuiltTrack, make: keyof typeof PARTS | 'crack', x: number, z: number, heading: number,
  variant = 0, scale = 1,
): void {
  const parts = make === 'crack' ? undefined : PARTS[make];
  const radius = parts ? Math.max(...parts.map((p) => Math.hypot(p.x, p.z) + Math.max(p.radius, p.half))) * scale : 1.5;
  const { s, off } = track.route.locate(x, z);
  if (off - radius < track.route.halfWidth(s) + 2.0) return;
  out.push({ kind: 'made', make, x, z, heading, variant, ...(scale !== 1 ? { scale } : {}), ...(parts ? { parts } : {}) });
}

/** Research camp on the flat ash plain east of the start straight (all inside patch (-2, -1) for minimal draw calls). */
function researchCamp(out: Prop[], track: BuiltTrack): void {
  // Domes facing the start straight and helicopter pad.
  putMade(out, track, 'dome', -156, -34, -1.65, 0);
  putMade(out, track, 'dome', -148, -60, -1.35, 0);
  putMade(out, track, 'dome', -156, -86, -1.1, 0);
  // Helicopter on its pad, clearly visible from the start grid.
  putMade(out, track, 'heli', -144, -14, -1.2, 0);
  // Expedition lab trucks parked by the domes.
  putMade(out, track, 'truck', -168, -50, 0.25, 0);
  putMade(out, track, 'truck', -166, -106, -0.4, 0);
  // Active geothermal core drill rigs on the camp edge.
  putMade(out, track, 'drill', -138, -74, -1.45, 0);
  putMade(out, track, 'drill', -140, -104, -0.9, 0);
  // Tall telemetry mast and spinning beacons.
  putMade(out, track, 'mast', -142, -42, 0.4, 0);
  putMade(out, track, 'beacon', -172, -18, 0.2, 0);
  putMade(out, track, 'beacon', -172, -118, 1.1, 0);
}

/** Summit crater rim spires, smoking vents, cracks, mast and beacon (all inside patch (0, 0)). */
function craterCrown(out: Prop[], track: BuiltTrack, cx: number, cz: number): void {
  // Rim monoliths framing the volcano silhouette from every side of the map.
  const crags: readonly (readonly [number, number, number, number])[] = [
    [22, 92, 0.6, 0], [32, 34, 1.8, 1], [62, 24, 2.5, 0], [96, 36, 3.7, 1],
    [104, 96, 4.9, 0], [88, 108, 5.4, 1], [44, 104, 1.1, 0], [28, 66, 2.1, 1],
    [107.4, 18, 0.3, 0], [18, 18, 2.8, 1],
  ];
  for (const [x, z, h, v] of crags) putMade(out, track, 'rimrock', x, z, h, v);

  // Smoking summit vents whose swaying plumes crown Ember Peak from 500 m away.
  const vents: readonly (readonly [number, number, number])[] = [
    [35.3, 94.6, 0.4], [92.7, 96.4, 2.1], [96, 44, 3.8], [38, 40, 5.2], [65, 30, 1.5],
  ];
  for (const [x, z, h] of vents) putMade(out, track, 'vent', x, z, h, 0);

  // Summit telemetry mast and beacon inside patch (0, 0).
  putMade(out, track, 'mast', 102, 22, 2.4, 0);
  putMade(out, track, 'beacon', 65, 127, 0, 0);
  putMade(out, track, 'seismometer', 46, 126, 0.5, 0);
  putMade(out, track, 'seismometer', 84, 126, -0.5, 0);

  // Glowing fissures along the rim shoulder.
  for (let i = 0; i < 6; i++) {
    const a = -0.3 + i * 0.62;
    const x = cx + Math.cos(a) * 40;
    const z = cz + Math.sin(a) * 40;
    putMade(out, track, 'crack', x, z, a + Math.PI / 2, 0);
  }
}

/** Lava tunnel arch ribs, ledge cracks, basalt columns, geysers, rope bridge, lava bombs and warnings. */
function zonesAndLandmarks(d: Dresser, ctx: DressContext): void {
  const { track, line, tunnelRange } = ctx;
  const out = d.props;

  // Lava tunnel ribs: origin placed at +10.5 m left of centerline so both piers stand 2.9 m clear of the 6 m lane.
  const ribSpan = tunnelRange.to - tunnelRange.from;
  const ribCount = 8;
  for (let i = 0; i < ribCount; i++) {
    const s = tunnelRange.from + (i / (ribCount - 1)) * ribSpan;
    const p = track.beside(s, 10.5);
    out.push({ kind: 'made', make: 'rib', x: p.x, z: p.z, heading: p.heading, variant: 0, parts: PARTS.rib });
  }

  // Scenic suspension rope bridge high over the lower lava stream gorge on the NE flank (patch (1, 1)).
  putMade(out, track, 'bridge', 154, 234, 1.05, 0);

  // Glowing cracks beside the Ledge Road (patches (0, 1) and (1, 1)).
  const ledgeFrom = line.straight(5).from + 10;
  const ledgeTo = line.straight(6).to - 12;
  for (let s = ledgeFrom; s < ledgeTo; s += 19) {
    const side = ((Math.floor(s) % 2) === 0 ? 1 : -1) as 1 | -1;
    const p = track.beside(s, side * (track.route.halfWidth(s) + 3.4));
    if (p.x >= 0 && p.z >= 130 && p.z < 260) putMade(out, track, 'crack', p.x, p.z, p.heading + 0.15 * side, 0);
  }

  // Flank steam vents in patches (1, 1) and (1, 0) near the lava stream and east descent.
  for (const [x, z, h] of [
    [138, 186, 0.8], [156, 206, 2.2], [182, 224, 4.1],
    [146, 56, 1.3], [218, 72, 3.0], [238, 22, 5.1],
  ] as const) putMade(out, track, 'vent', x, z, h, 0);

  // Pale travertine geysers beside the hot-spring terrace pools (patches (0, -2) and (-1, -2)).
  for (const [x, z, h] of [
    [48, -238, 0.4], [14, -236, 2.1], [28, -210, 4.5],
    [-12, -222, 1.2], [-44, -220, 3.4], [-30, -192, 5.0],
  ] as const) putMade(out, track, 'geyser', x, z, h, 0);

  // Basalt column clusters in 4 patches (v0) + 1 patch (v1) framing key bends and ridges.
  const basaltSpots: readonly (readonly [number, number, number, number])[] = [
    // Patch (-1, 1): north-west approach.
    [-112, 222, 0.4, 0], [-82, 224, 1.9, 0], [-18, 246, 3.2, 0], [-104, 162, 4.8, 0],
    // Patch (0, 1): burnt forest ridge and ledge road.
    [62, 232, 0.7, 0], [92, 230, 2.3, 0], [32, 174, 4.0, 0], [112, 212, 5.3, 0],
    // Patch (1, 1): lava gap and gorge walls.
    [144, 148, 1.1, 0], [198, 178, 2.9, 0], [224, 148, 4.4, 0], [176, 188, 0.3, 0],
    // Patch (1, 0): east flank climb and basalt tabletop.
    [206, 98, 0.9, 0], [202, 48, 2.6, 0], [146, 96, 4.2, 1], [148, 34, 5.5, 1],
    [232, 108, 1.7, 1], [198, 118, 3.4, 0],
  ];
  for (const [x, z, h, v] of basaltSpots) putMade(out, track, 'basalt', x, z, h, v);

  // Glowing volcanic lava bombs along the flanks (3 patches).
  const bombSpots: readonly (readonly [number, number, number])[] = [
    // Patch (1, 1)
    [136, 142, 0.5], [164, 162, 2.1], [212, 194, 3.8], [152, 178, 5.1],
    // Patch (1, 0)
    [204, 72, 1.2], [192, 32, 2.7], [228, 44, 4.6], [152, 8, 0.9],
    // Patch (0, -1)
    [34, -84, 0.6], [76, -98, 2.4], [116, -94, 3.9], [48, -118, 5.2], [92, -32, 1.8],
  ];
  for (const [x, z, h] of bombSpots) putMade(out, track, 'bomb', x, z, h, 0);

  // Seismic monitoring stations along the climb (2 extra patches beyond summit).
  for (const [x, z, h] of [
    [-76, 224, 0.7], [-24.1, 178.4, 2.2],
    [194, 110, 3.9], [160, 44, 5.1],
  ] as const) putMade(out, track, 'seismometer', x, z, h, 0);

  // Volcanic hazard warning signs before key sections (kept in 3 patches).
  for (const s of [
    line.straight(1).from + 6,
    line.straight(6).from + 4,
    line.straight(11).from + 4,
    line.straight(14).from + 4,
  ]) {
    const p = track.beside(s, -(track.route.halfWidth(s) + 3.2));
    putMade(out, track, 'warn', p.x, p.z, p.heading, 0);
  }
}

/** Detailed 3-variant burnt trunks right beside the switchbacks (patches (-1, 1) and (0, 1)). */
function burntShowcase(out: Prop[], ctx: DressContext): void {
  const pick = random(9104);
  for (let x = -124; x < 124; x += 22) {
    for (let z = 136; z < 256; z += 22) {
      const px = x + 16 * pick(), pz = z + 16 * pick();
      const chance = pick(), h = ctx.track.natural(px, pz);
      if (chance > 0.62 || h < 8 || h > 68 || !isClearOffTrack(px, pz, ctx, 4.5)) continue;
      const variant = Math.floor(pick() * 3);
      const scale = 0.85 + 0.35 * pick();
      putMade(out, ctx.track, 'trunk', px, pz, 6.28 * pick(), variant, scale);
    }
  }
}

/** Standard burnt trees, rocks and scrub across the wider 704 x 704 m volcano region. */
function wildVolcano(out: Prop[], ctx: DressContext): void {
  const { region, track, crater } = ctx;
  const pick = random(9207);
  const grove = lumps(915, 58);

  for (let x = region.x0 + 8; x < region.x1 - 8; x += 15) {
    for (let z = region.z0 + 8; z < region.z1 - 8; z += 15) {
      const px = x + 12 * pick(), pz = z + 12 * pick();
      const chance = pick(), size = pick();
      const dCrater = Math.hypot(px - crater.x, pz - crater.z);
      // Keep the research camp apron and crater lake clear.
      if (dCrater < 38 || (px > -180 && px < -118 && pz > -130 && pz < 15)) continue;
      if (!isClearOffTrack(px, pz, ctx, 7)) continue;

      const h = track.natural(px, pz);
      // Burnt forest concentrated on north/west mid-slopes; rocks and sparse scrub elsewhere.
      const forestZone = pz > 80 && px < 130 && h > 8 && h < 66;
      const treeChance = forestZone ? 0.34 + 0.32 * grove(px, pz) : h < 45 && pz > -120 ? 0.06 : 0;
      if (chance < treeChance && track.clearOf(px, pz) > 9) {
        out.push({ kind: 'tree', x: px, z: pz, heading: 6.28 * size, scale: 0.75 + 0.55 * size, variant: Math.floor(pick() * 5) });
      } else if (chance > 0.72) {
        out.push({ kind: 'rock', x: px, z: pz, heading: 6.28 * size, scale: 0.7 + 1.6 * size * size, variant: Math.floor(pick() * 3) });
      } else if (h < 34 && chance > 0.67) {
        out.push({ kind: 'bush', x: px, z: pz, heading: 6.28 * size, scale: 0.55 + 0.55 * size, variant: Math.floor(pick() * 3) });
      }
    }
  }
}

/** Places gates, trackside markers, research camp, summit landmarks, tunnel and volcanic wilds. */
export function dressEmberPeak(d: Dresser, ctx: DressContext): void {
  const { line, track, freeride, featureMarkers, cornerCount } = ctx;
  const { length, bend } = line;

  d.gate(0, 'START · FINISH');
  d.gate(line.straight(17).from + 48, 'EMBER PEAK');
  d.row('fence', length - 56, length + 26, 2.5, 1, 1.5);
  // None on the right: those who jump the volcano come back to the track there.
  for (const s of [-44, -36, -28]) d.beside('tent', length + s, 1, 6, { turn: -Math.PI / 2, variant: -s % 3 });
  for (const s of [10, 18, 26]) d.beside('banner', s, 1, 1.2, { text: 'EMBER' });

  // Corner arrows, hay bales on sharp outsides, and inside tyre stacks.
  for (let i = 0; i < cornerCount; i++) {
    const { from: a, to, turn, radius } = bend(i);
    if (i !== 10 && i !== 11) {
      for (const back of radius < 24 ? [14, 8] : [10]) {
        d.beside('arrow', a - back, -turn as 1 | -1, 1.4, { variant: turn > 0 ? 0 : 1 });
      }
    }
    if (radius < 25) d.row('bale', a + 4, to - 4, 2.4, -turn as 1 | -1, 1.5, { variant: 0 });
    else for (let s = a + 8; s < to - 6; s += 12) d.beside('flag', s, -turn as 1 | -1, 1.2, { variant: i % 3 });
    if (radius < 36) d.row('tyres', (a + to) / 2 - 3, (a + to) / 2 + 3, 1.5, turn as 1 | -1, 0.7);
  }

  // Named feature signs and lip flags.
  for (const [text, at, lip] of featureMarkers) {
    d.beside('sign', at - 3, 1, 1.3, { text });
    if (lip !== undefined) {
      for (const side of [1, -1] as const) d.beside('flag', at + lip, side, 0.5, { variant: 1 });
    }
  }

  // Route guide posts all round the volcano.
  for (let s = 12; s < length; s += 18) {
    for (const side of [1, -1] as const) {
      const p = line.at(s);
      if (side < 0 && p.x < -180 && p.z > -45 && p.z < 112) continue;
      d.beside('post', s, side, 0.6, { variant: 1 });
    }
  }

  // Flags marking the off-track freeride kickers.
  for (const l of freeride) {
    const mid = l.shape.length * 0.45;
    for (const side of [1, -1]) {
      const v = side * (l.halfWidth + l.sides + 0.5);
      d.props.push({
        kind: 'flag', heading: l.heading, variant: 2,
        x: l.x + mid * Math.sin(l.heading) + v * Math.cos(l.heading),
        z: l.z + mid * Math.cos(l.heading) - v * Math.sin(l.heading),
      });
    }
  }

  // Signs and flags that lead to the second volcano from the last corner, and flags along its rim.
  const { x: vx, z: vz } = ctx.volcano;
  for (const side of [1, -1]) {
    d.props.push({ kind: 'sign', x: vx + side * 13, z: vz - 100, heading: 0, text: 'VOLCANO JUMP' });
    for (const z of [-88, -64, -40, -13, 14, 40, 66]) d.props.push({ kind: 'flag', x: vx + side * 12.5, z: vz + z, heading: 0, variant: 1 });
  }

  // The way back to the track from its foot, along the outside of the turn.
  for (const [x, z] of [[-294, -14], [-291, 10], [-282, 34], [-268, 56], [-250, 76], [-230, 94], [-212, 108]] as const)
    d.props.push({ kind: 'flag', x, z, heading: 0, variant: 1 });

  researchCamp(d.props, track);
  craterCrown(d.props, track, ctx.crater.x, ctx.crater.z);
  zonesAndLandmarks(d, ctx);
  burntShowcase(d.props, ctx);
  wildVolcano(d.props, ctx);
}
