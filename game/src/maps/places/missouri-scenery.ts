/** Missouri scenery: solid footprints, rideable riverboat wooden dock, off-track jumps, landmarks and oak woods. */
import type { Prop, SolidPart, TrackPoint } from '../../contracts/map.ts';
import type { BuiltTrack, Loose, Region } from '../build.ts';
import { leap, mound, together } from '../build.ts';
import { lumps, random } from '../noise.ts';

const round = (kind: SolidPart['kind'], radius: number, top: number, x = 0, z = 0, bottom = 0): SolidPart =>
  ({ kind, shape: 'round', x, z, radius, half: 0, bottom, top });

const box = (kind: SolidPart['kind'], wide: number, long: number, top: number, x = 0, z = 0, bottom = 0): SolidPart =>
  ({ kind, shape: 'box', x, z, radius: wide / 2, half: long / 2, bottom, top });

// ---- Solid parts matching the 24 custom models in render/places/missouri-*.ts ----

/** Giant puppy footprint: matches body, rump, chest, stretched paws and overhead chin/head (leaving Paw Alley open!). */
export const PUPPY_PARTS: readonly SolidPart[] = [
  box('rock', 20.0, 34.0, 16.0, 0, -5),
  round('rock', 9.2, 15.5, 0, -18),
  round('rock', 9.5, 15.5, 0, 7),
  box('rock', 6.0, 16.0, 7.5, 12.2, 19),
  box('rock', 6.0, 16.0, 7.5, -12.2, 19),
  round('rock', 4.0, 5.2, 13.5, 29.5),
  round('rock', 4.0, 5.2, -13.5, 29.5),
  round('rock', 5.0, 9.0, 10.0, -15),
  round('rock', 5.0, 9.0, -10.0, -15),
  // Overhead head & chin: bottom at 9.5 m so riders can ride right under the chin between the two front paws!
  round('rock', 8.0, 24.5, 0, 17, 9.5),
];

export const PARTS = {
  silverArch: [round('building', 4.4, 60, -28, 0), round('building', 4.4, 60, 28, 0)],
  riverboat: [box('plank', 8.6, 26.0, 10.0, 0, 1)],
  redBarn: [box('building', 11.2, 17.2, 9.6)],
  windmill: [box('pole', 2.8, 2.8, 11.5)],
  waterTower: [round('building', 5.2, 28.0)],
  grainSilo: [round('building', 3.0, 18.5)],
  // Only the two outer walls at x = 0 and x = -21 are solid (>= 3 m clear of the 6 m lane); roof is 7 m overhead.
  coveredBridge: [box('wall', 2.8, 27.0, 7.5, 0, 0), box('wall', 2.8, 27.0, 7.5, -21, 0)],
  farmhouse: [box('building', 8.2, 10.0, 7.6), box('building', 8.2, 2.8, 3.4, 0, 6.2)],
  doghouse: [box('building', 12.4, 15.2, 10.8)],
  caboose: [box('building', 3.1, 12.4, 5.2)],
  hammerWoman: [round('building', 0.45, 3.3)],
  hammerMan: [round('building', 0.45, 3.3)],
  schnauzer: [box('rock', 1.36, 1.44, 1.35)],
  dogBowl: [round('rock', 4.2, 1.9)],
  tennisBall: [{ kind: 'rock', shape: 'ball', x: 0, z: 0, radius: 2.35, half: 0, bottom: 0, top: 4.5 }],
  giantBone: [box('rock', 12.5, 3.6, 2.5)],
  hayBale: [box('roundbale', 1.6, 1.75, 1.65)],
  limestoneBluff: [box('rock', 9.6, 6.4, 6.0)],
  picnicTable: [box('bench', 1.85, 2.35, 0.9)],
  bbqPit: [box('wall', 2.7, 1.7, 3.2)],
  dogwood: [round('bush', 0.35, 1.8)],
  crossingSign: [round('pole', 0.25, 4.4)],
} as const satisfies Record<string, readonly SolidPart[]>;

// ---- Key landmarks and off-track freeride jumps -----------------------------

export const PUPPY_AT: TrackPoint = { x: 0, z: 0, heading: 0 };
export const ARCH_AT: TrackPoint = { x: 304, z: 290, heading: -0.68 };
export const RIVERBOAT_AT: TrackPoint = { x: 268, z: 12, heading: 0.04 };

/** Extra jumps off the racing loop for open exploration across the Missouri hills and fields. */
export const MISSOURI_JUMPS: readonly Loose[] = [
  { x: -182, z: 86, heading: 0.2, halfWidth: 4.8, sides: 4.2, shape: leap({ height: 1.8, up: 14, deck: 7, slope: 0.22, out: 9 }) },
  { x: -58, z: 88, heading: Math.PI / 2, halfWidth: 5.0, sides: 4.5, shape: together([0, mound(1.9, 13, 0.6, 10)], [20, mound(1.8, 8, 2, 14)]) },
  { x: 162, z: -58, heading: 0.25, halfWidth: 5.0, sides: 4.5, shape: mound(1.9, 13, 2, 14) },
  { x: 274, z: -268, heading: -1.15, halfWidth: 4.8, sides: 4.2, shape: mound(1.7, 12, 2, 13) },
  { x: 34, z: -286, heading: -Math.PI / 2, halfWidth: 5.0, sides: 4.5, shape: leap({ height: 2.0, up: 15, deck: 8, slope: 0.23, out: 10 }) },
  { x: 84, z: 282, heading: Math.PI / 2, halfWidth: 4.5, sides: 4.0, shape: mound(1.6, 12, 2, 12) },
];

const clearOfJumps = (x: number, z: number, pad: number): boolean =>
  MISSOURI_JUMPS.every((l) => {
    const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
    const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
    return v > l.halfWidth + l.sides + pad || u < -36 || u > l.shape.length + 32;
  });

/** One wooden plank segment matching exact world heights `y0` -> `y1` (rideable deck). */
function plankSpan(
  track: BuiltTrack, ax: number, az: number, bx: number, bz: number, wide: number, y0: number, y1: number,
): Prop {
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  const long = Math.hypot(bx - ax, bz - az);
  const foot = track.ground.height(mx, mz);
  return {
    kind: 'plank', x: mx, z: mz, heading: Math.atan2(bx - ax, bz - az),
    size: { wide, high: Math.max(0.06, y0 - foot), long },
    ...(Math.abs(y1 - y0) > 1e-4 ? { rise: y1 - y0 } : {}),
  };
}

/** Rideable wooden riverboat landing dock parallel to Straight 6 (`off = -11.5 m`, east/river side). */
export function addRiverDock(track: BuiltTrack, dockStart: number, out: Prop[]): TrackPoint {
  const off = -11.5;
  const p0 = track.beside(dockStart, off);
  const p1 = track.beside(dockStart + 10, off);
  const p2 = track.beside(dockStart + 44, off);
  const p3 = track.beside(dockStart + 54, off);
  const y0 = track.ground.height(p0.x, p0.z) + 0.04;
  const y3 = track.ground.height(p3.x, p3.z) + 0.04;
  const yDeck = Math.max(y0, y3, track.ground.height(p1.x, p1.z), track.ground.height(p2.x, p2.z)) + 0.82;
  out.push(
    plankSpan(track, p0.x, p0.z, p1.x, p1.z, 4.4, y0, yDeck),
    plankSpan(track, p1.x, p1.z, p2.x, p2.z, 4.4, yDeck, yDeck),
    plankSpan(track, p2.x, p2.z, p3.x, p3.z, 4.4, yDeck, y3),
  );
  // Flags guiding riders onto the wooden riverboat dock and off-track jumps.
  for (const s of [dockStart - 3, dockStart + 57]) {
    const f = track.beside(s, off - 2.6);
    out.push({ kind: 'flag', x: f.x, z: f.z, heading: f.heading, variant: 2 });
  }
  for (const l of MISSOURI_JUMPS) {
    const lip = 11;
    for (const side of [-1, 1]) {
      const v = side * (l.halfWidth + l.sides + 0.5);
      out.push({
        kind: 'flag', heading: l.heading, variant: 2,
        x: l.x + lip * Math.sin(l.heading) + v * Math.cos(l.heading),
        z: l.z + lip * Math.cos(l.heading) - v * Math.sin(l.heading),
      });
    }
  }
  const run = track.beside(dockStart - 22, off);
  return { x: run.x, z: run.z, heading: run.heading };
}

export interface DressMissouriArgs {
  track: BuiltTrack;
  region: Region;
  bridgeAt: number;
  riverDist(x: number, z: number): number;
  inWater(x: number, z: number): boolean;
  out: Prop[];
}

/** Places the giant puppy, workers, schnauzer, landmarks, buildings, toys, bluffs, hay, dogwood and oak woods. */
export function dressMissouri({ track, region, bridgeAt, riverDist, inWater, out }: DressMissouriArgs): void {
  const { route } = track;

  const put = (
    make: keyof typeof PARTS | 'puppy' | 'puppyHead',
    x: number, z: number, heading: number,
    opts?: { variant?: number; scale?: number; parts?: readonly SolidPart[]; force?: boolean },
  ) => {
    const scale = opts?.scale ?? 1;
    const parts = opts?.parts ?? (make === 'puppy' ? PUPPY_PARTS : make === 'puppyHead' ? undefined : PARTS[make]);
    if (!opts?.force && parts) {
      const rad = Math.max(...parts.map((p) => Math.hypot(p.x, p.z) + Math.max(p.radius, p.half))) * scale;
      const loc = route.locate(x, z);
      if (loc.off - rad < route.halfWidth(loc.s) + 1.55) return;
    }
    out.push({
      kind: 'made', make, x, z, heading,
      ...(opts?.variant ? { variant: opts.variant } : {}),
      ...(scale !== 1 ? { scale } : {}),
      ...(parts ? { parts } : {}),
    });
  };

  // ---- Centerpiece: Giant Cute Golden Puppy at (0, 0) in patch (0, 0) ----
  put('puppy', PUPPY_AT.x, PUPPY_AT.z, PUPPY_AT.heading, { parts: PUPPY_PARTS, force: true });
  put('puppyHead', PUPPY_AT.x, PUPPY_AT.z, PUPPY_AT.heading, { force: true });

  // Flags framing Paw Alley (between the two outstretched front paws and under the chin!).
  for (const sx of [-8.8, 8.8]) {
    for (const z of [20, 29]) out.push({ kind: 'flag', x: sx, z, heading: 0, variant: 1 });
  }

  // ---- Moving hammer workers & watching miniature schnauzer ----
  put('hammerWoman', -142.1, -128, Math.PI / 2, { force: true });
  put('hammerMan', -121.9, -88, -Math.PI / 2, { force: true });
  put('schnauzer', -118.2, -168, -Math.PI / 2, { force: true });

  // ---- Far Skyline 60 m Silver Arch at NE corner (patch (2, 2)) ----
  put('silverArch', ARCH_AT.x, ARCH_AT.z, ARCH_AT.heading, { force: true });

  // ---- Paddle-Wheel Riverboat moored in the brown river beside the wooden dock (patch (2, 0)) ----
  put('riverboat', RIVERBOAT_AT.x, RIVERBOAT_AT.z, RIVERBOAT_AT.heading, { force: true });

  // ---- Old Red Covered Bridge spanning Straight 15 (origin +10.5 m left of lane, patch (-2, -1)) ----
  const br = track.beside(bridgeAt, 10.5);
  put('coveredBridge', br.x, br.z, br.heading, { force: true });

  // ---- Vintage Railway Caboose & Crossing Signs beside Straight 15 (patch (-2, -1)) ----
  put('caboose', -222, -78, Math.PI / 2 + 0.08);
  put('crossingSign', -208, -70, Math.PI / 2);
  put('crossingSign', -182, -70, -Math.PI / 2);

  // ---- County Fairgrounds on the West (patches (-3, 0), (-3, -1), (-2, 0)) ----
  put('redBarn', -296, 36, Math.PI / 2);
  put('grainSilo', -312, 46, 0);
  put('windmill', -288, 76, 0.35);
  put('waterTower', -298, 112, 0.2);
  put('farmhouse', -296, -84, Math.PI / 2);
  put('bbqPit', -284, -8, Math.PI / 2);
  put('bbqPit', -284, 14, Math.PI / 2);
  // Picnic tables at the Fairground (patches (-3, 0) and (-2, 0)).
  for (const [x, z, h] of [
    [-276, 22, 0], [-276, 34, 0.1], [-276, 48, -0.1], [-276, 62, 0.05],
    [-234, 14, 0.2], [-234, 28, -0.1], [-234, 42, 0.15],
  ] as const) put('picnicTable', x, z, h);

  // ---- South Hayfield Farmstead (patch (-1, -2)) ----
  put('redBarn', -44, -278, 0.15);
  put('grainSilo', -58, -288, 0);
  put('windmill', -74, -268, 0.8);
  put('farmhouse', -86, -286, 0.05);

  // ---- Giant Puppy's Yard: Barn-sized Doghouse, Giant Water & Food Bowls, Tennis Balls, Giant Bones ----
  put('doghouse', 38, -96, -0.25);
  put('dogBowl', 52, 10, 0, { variant: 0 }); // Giant blue water bowl in patch (0, 0)
  put('dogBowl', 54, -18, 0.5, { variant: 1 }); // Giant red kibble food bowl in patch (0, -1)
  // Giant fuzzy tennis balls lying about as round landmarks/obstacles (patches (0,0), (0,-1), (-1,0)).
  for (const [x, z, h] of [
    [42, 26, 0.4], [64, 18, 1.8], [32, 68, 2.5], [76, 72, 0.9],
    [22, -24, 1.2], [68, -22, 3.1], [8, -82, 0.6],
    [-44, 12, 2.1], [-72, 6, 0.5], [-36, 72, 1.5],
  ] as const) put('tennisBall', x, z, h);
  // Giant dog bones: beside the Giant Bone Double on the River Bank (patch (0, 1)) & near the puppy (patch (0, 0)).
  put('giantBone', 84, 226, 0.05);
  put('giantBone', 46, 78, -0.35);

  // ---- Golden Round Hay Bales across the South Hayfield (patches (-1, -2) and (0, -2)) ----
  const haySpots: readonly (readonly [number, number, number])[] = [
    [-108, -262, 0.4], [-92, -252, 1.1], [-66, -248, 0.2], [-42, -254, 1.7], [-24, -264, 0.8],
    [-104, -296, 2.0], [-60, -304, 0.6], [-18, -300, 1.4],
    [14, -256, 0.5], [38, -250, 1.3], [62, -258, 0.9], [20, -206, 2.1], [44, -208, 0.3], [68, -268, 1.6],
  ];
  for (const [x, z, h] of haySpots) put('hayBale', x, z, h);

  // ---- Layered Pale Missouri Limestone Bluffs (patches (1,-2), (2,-2), (1,-1)) ----
  const bluffSpots: readonly (readonly [number, number, number, number])[] = [
    // Patch (1, -2): south bluff overlook & ridge
    [152, -254, 0.3, 1.15], [184, -252, -0.2, 1.25], [218, -244, 0.5, 1.2], [136, -182, -0.6, 1.1],
    [176, -190, 0.15, 1.2], [208, -198, -0.4, 1.15], [148, -288, 0.2, 1.3], [204, -290, -0.3, 1.25],
    // Patch (2, -2): SE headland crag
    [270, -172, -0.9, 1.3], [292, -214, -0.6, 1.35], [286, -298, 0.4, 1.35], [306, -256, -0.8, 1.25],
    // Patch (1, -1): bluff climb shoulder
    [188, -124, 0.4, 1.1], [192, -92, -0.3, 1.05], [142, -112, 0.7, 1.1], [250, -126, -0.8, 1.15],
  ];
  for (const [x, z, h, sc] of bluffSpots) put('limestoneBluff', x, z, h, { scale: sc });

  // ---- Flowering Missouri Dogwood Bushes in Oak Woods & Meadow (patches (-2,1), (-1,1), (0,1), (-1,0)) ----
  const dogwoodSpots: readonly (readonly [number, number, number])[] = [
    // Patch (-2, 1): west oak woods edge
    [-222, 152, 0.4], [-196, 188, 1.8], [-172, 224, 3.1], [-148, 158, 0.9], [-210, 212, 2.2],
    // Patch (-1, 1): heart of oak woods
    [-92, 188, 0.7], [-68, 166, 2.1], [-48, 218, 4.0], [-84, 242, 1.3], [-24, 186, 3.5], [-64, 134, 5.1],
    // Patch (0, 1): east oak woods & north riverbank
    [16, 154, 1.0], [42, 178, 2.6], [68, 162, 4.4], [108, 178, 0.3], [46, 242, 3.2],
    // Patch (-1, 0): meadow edges north of puppy
    [-92, 92, 1.5], [-36, 98, 3.8], [-116, 78, 0.6], [-82, 12, 2.4],
  ];
  for (const [x, z, h] of dogwoodSpots) put('dogwood', x, z, h);

  // ---- Missouri Oak Woods (`tree`), Natural Rocks & Meadow Bushes (all trees >= 8.5 m clear of lane!) ----
  const pick = random(7419);
  const grove = lumps(742, 56);
  for (let x = region.x0 + 16; x < region.x1 - 16; x += 15) {
    for (let z = region.z0 + 16; z < region.z1 - 16; z += 15) {
      const px = x + 12 * pick();
      const pz = z + 12 * pick();
      const chance = pick();
      const size = pick();
      const variant = Math.floor(pick() * 5);

      // Keep the giant puppy meadow, Paw Alley, fairground apron, arch plaza and river channel open.
      if (Math.hypot(px, pz) < 42) continue;
      if (Math.hypot(px - ARCH_AT.x, pz - ARCH_AT.z) < 44) continue;
      if (px < -260 && pz > -145 && pz < 130) continue;
      if (inWater(px, pz) || riverDist(px, pz) < 25) continue;
      if (!clearOfJumps(px, pz, 4)) continue;

      const loc = route.locate(px, pz);
      const fromLane = loc.off - route.halfWidth(loc.s);
      if (fromLane < 8.5 || track.clearOf(px, pz) < 6.0) continue;

      // Avoid colliding with placed buildings/landmarks.
      if (out.some((p) => p.kind === 'made' && Math.hypot(p.x - px, p.z - pz) < 11)) continue;

      // Dense oak woods in the north-west/north, scattered shade oaks in the meadow, sparse on hayfield & bluffs.
      const inWoods = pz > 105 && px < 115;
      const inHay = pz < -160 && px > -120 && px < 80;
      const inBluffs = pz < -120 && px > 100;
      const treeProb = inWoods ? 0.44 + 0.32 * grove(px, pz) : inHay ? 0.05 : inBluffs ? 0.14 : 0.18 + 0.16 * grove(px, pz);

      if (chance < treeProb) {
        out.push({ kind: 'tree', x: px, z: pz, heading: 6.28 * size, scale: 0.8 + 0.55 * size, variant });
      } else if (inBluffs && chance > 0.78) {
        out.push({ kind: 'rock', x: px, z: pz, heading: 6.28 * size, scale: 0.8 + 1.5 * size * size, variant: variant % 3 });
      } else if (!inHay && chance > 0.90) {
        out.push({ kind: 'bush', x: px, z: pz, heading: 6.28 * size, scale: 0.65 + 0.65 * size, variant: variant % 3 });
      }
    }
  }
}
