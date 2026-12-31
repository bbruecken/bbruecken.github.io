/** Razorback scenery: solid footprints, off-route freeride kickers, landmarks, chute walls and desert dressing. */
import type { Prop, SolidPart } from '../../contracts/map.ts';
import type { BuiltTrack, Loose, Region } from '../build.ts';
import { leap, mound } from '../build.ts';
import { lumps, random } from '../noise.ts';

const round = (kind: SolidPart['kind'], radius: number, top: number, x = 0, z = 0, bottom = 0): SolidPart =>
  ({ kind, shape: 'round', x, z, radius, half: 0, bottom, top });

const box = (kind: SolidPart['kind'], wide: number, long: number, top: number, x = 0, z = 0, bottom = 0): SolidPart =>
  ({ kind, shape: 'box', x, z, radius: wide / 2, half: long / 2, bottom, top });

/** Solid parts matching the 18 custom models in `render/places/ridge-*.ts`. */
export const RIDGE_PARTS = {
  butte: [round('rock', 9.2, 20.0)],
  spire: [round('rock', 4.4, 26.0)],
  // Left abutment at x = 0, far abutment at x = -34 m; clear 26 m x 15 m span overhead.
  stone_arch: [round('rock', 4.4, 18.0, 0, 0), round('rock', 4.4, 18.0, -34, 0)],
  hoodoo: [round('rock', 1.7, 9.6)],
  balanced_rock: [round('rock', 2.4, 13.0)],
  chute_wall: [box('rock', 3.6, 12.2, 8.2)],
  start_hut: [box('building', 6.4, 6.0, 6.8)],
  // Rideable wooden plank bridge: entry ramp (-12..-7), level deck (-7..+7), exit ramp (+7..+12).
  plank_bridge: [
    { kind: 'plank', shape: 'box', x: 0, z: -9.5, radius: 2.1, half: 2.5, bottom: 0, top: 0.85, rise: 1.62, deck: true },
    { kind: 'plank', shape: 'box', x: 0, z: 0, radius: 2.1, half: 7.0, bottom: 0, top: 1.68, deck: true },
    { kind: 'plank', shape: 'box', x: 0, z: 9.5, radius: 2.1, half: 2.5, bottom: 0, top: 0.85, rise: -1.62, deck: true },
  ],
  helicopter: [round('machine', 4.2, 3.8)],
  camera_crane: [box('pole', 2.6, 2.6, 4.8)],
  // Left tower at x = 0, right tower at x = -22 m; overhead truss at y = 6.0..8.2 m.
  finish_arch: [box('gate', 2.0, 2.0, 8.2, 0, 0), box('gate', 2.0, 2.0, 8.2, -22, 0)],
  rider_tent: [box('tent', 4.2, 4.2, 3.4)],
  camper_van: [box('car', 2.2, 5.6, 2.8)],
  cottonwood: [round('tree', 0.52, 5.0)],
  juniper: [round('tree', 0.42, 2.6)],
  agave: [round('bush', 0.55, 1.0)],
  hawk: [round('rock', 0.55, 1.2)],
  log_stand: [box('stand', 11.4, 4.6, 5.0)],
} as const satisfies Record<string, readonly SolidPart[]>;

/** Four extra natural freeride kickers & drops on the open sandstone faces with clean downhill landings. */
export const FREERIDE: readonly Loose[] = [
  // West upper open sandstone bowl under the summit ridge (heading south down the face).
  { x: 118, z: 122, heading: 0.08, halfWidth: 5.0, sides: 4.5, shape: mound(1.6, 12, 1.2, 10) },
  // Mid-west open face above the Big Drop shelf.
  { x: 132, z: 244, heading: -0.05, halfWidth: 5.0, sides: 4.5, shape: leap({ height: 1.9, up: 14, deck: 6, slope: 0.24, out: 10 }) },
  // Wide open east sandstone face below the Rock Garden bench.
  { x: 322, z: 282, heading: 0.12, halfWidth: 5.2, sides: 4.5, shape: mound(1.8, 13, 1.4, 11) },
  // Lower central red-rock apron facing into the scree flats.
  { x: 304, z: 364, heading: -0.1, halfWidth: 5.0, sides: 4.5, shape: leap({ height: 1.7, up: 13, deck: 6, slope: 0.23, out: 9 }) },
];

export const clearOfFreeride = (x: number, z: number, pad: number): boolean =>
  FREERIDE.every((l) => {
    const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
    const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
    return v > l.halfWidth + l.sides + pad || u < -38 || u > l.shape.length + 42;
  });

export interface DressRazorbackArgs {
  track: BuiltTrack;
  region: Region;
  chuteFrom: number;
  chuteTo: number;
  canyonAt: number;
  washFrom: number;
  finishAt: number;
  out: Prop[];
}

/** Places all 18 custom models and sparse desert flora/rocks while staying under 60 draw calls and 2200 props. */
export function dressRazorback({
  track, region, chuteFrom, chuteTo, canyonAt, washFrom, finishAt, out,
}: DressRazorbackArgs): void {
  const { route } = track;

  const put = (
    make: keyof typeof RIDGE_PARTS,
    x: number, z: number, heading: number,
    opts?: { scale?: number; variant?: number; force?: boolean },
  ) => {
    const scale = opts?.scale ?? 1;
    const parts = RIDGE_PARTS[make];
    if (!opts?.force) {
      const rad = Math.max(...parts.map((p) => Math.hypot(p.x, p.z) + Math.max(p.radius, p.half))) * scale;
      const loc = route.locate(x, z);
      if (loc.off - rad < route.halfWidth(loc.s) + 1.6) return;
      if (!clearOfFreeride(x, z, rad + 2)) return;
    }
    out.push({
      kind: 'made', make, x, z, heading, parts,
      ...(scale !== 1 ? { scale } : {}),
      ...(opts?.variant ? { variant: opts.variant } : {}),
    });
  };

  // ---- 1. Summit Start Hut, Tents, Helicopter & Circling Hawk (patch (0, 0)) ----
  const startPt = track.beside(-22, 12.8);
  put('start_hut', startPt.x, startPt.z, startPt.heading - Math.PI / 2, { force: true });
  const topTent = track.beside(-18, -12.6);
  put('rider_tent', topTent.x, topTent.z, topTent.heading + Math.PI / 2, { force: true });
  put('hawk', 110, 82, 0.4);

  // ---- 2. Steep Chute Sandstone Walls (3.0 m clear of the 6.0 m lane on both sides!) ----
  for (let s = chuteFrom + 4; s <= chuteTo - 4; s += 11.5) {
    for (const side of [-1, 1] as const) {
      const p = track.beside(s, side * (route.halfWidth(s) + 3.0 + 1.85));
      put('chute_wall', p.x, p.z, p.heading, { force: true });
    }
  }

  // ---- 3. Broadcast Camera Cranes overlooking The Big Drop & Canyon Gap ----
  const dropCrane = track.beside(976, -15.5);
  put('camera_crane', dropCrane.x, dropCrane.z, dropCrane.heading + Math.PI / 2, { force: true });
  const gapCrane = track.beside(canyonAt + 14, -15.5);
  put('camera_crane', gapCrane.x, gapCrane.z, gapCrane.heading + Math.PI / 2, { force: true });

  // ---- 4. Monumental Natural Stone Arch spanning high over the Canyon Gap approach ----
  const archPt = track.beside(canyonAt - 18, 17.0);
  put('stone_arch', archPt.x, archPt.z, archPt.heading, { force: true });

  // ---- 5. Rideable Plank Bridge beside the left Easy Line across the Canyon Gap ----
  const bridgePt = track.beside(canyonAt + 21.0, route.halfWidth(canyonAt + 21.0) + 4.4);
  put('plank_bridge', bridgePt.x, bridgePt.z, bridgePt.heading, { force: true });
  for (const s of [canyonAt + 6, canyonAt + 36]) {
    const f = track.beside(s, route.halfWidth(s) + 6.8);
    out.push({ kind: 'flag', x: f.x, z: f.z, heading: f.heading, variant: 2 });
  }

  // ---- 6. Second Circling Hawk high over the lower canyon & scree face ----
  put('hawk', 310, 485, 1.9);

  // ---- 7. Sponsor-Free Finish Arch, Log Crowd Stands, Paddock Tents, Camper Vans & Helicopter ----
  const archFin = track.beside(finishAt, route.halfWidth(finishAt) + 3.0);
  put('finish_arch', archFin.x, archFin.z, archFin.heading, { force: true });

  for (const s of [finishAt - 24, finishAt - 8]) {
    const st = track.beside(s, -(route.halfWidth(s) + 5.8));
    put('log_stand', st.x, st.z, st.heading + Math.PI / 2, { force: true });
  }
  const heli = track.beside(finishAt + 22, -(route.halfWidth(finishAt) + 14.5));
  put('helicopter', heli.x, heli.z, heli.heading + 0.6, { force: true });

  for (const [s, off, turn] of [
    [finishAt - 36, 14.5, 0.2],
    [finishAt - 24, 15.0, -0.15],
  ] as const) {
    const pt = track.beside(s, off);
    put('rider_tent', pt.x, pt.z, pt.heading + turn, { force: true });
  }
  for (const [s, off, turn] of [
    [finishAt + 10, 15.5, 0.35],
    [finishAt + 22, 16.5, -0.25],
  ] as const) {
    const pt = track.beside(s, off);
    put('camper_van', pt.x, pt.z, pt.heading + turn, { force: true });
  }

  // ---- 8. Cottonwood Trees shading both banks of the Dry Wash (localized to z > 545 => 3 patches!) ----
  const pick = random(8411);
  for (let s = washFrom; s < finishAt - 18; s += 13) {
    for (const side of [-1, 1] as const) {
      if (pick() < 0.28) continue;
      const p = track.beside(s + (pick() - 0.5) * 5, side * (route.halfWidth(s) + 5.2 + 4.0 * pick()));
      put('cottonwood', p.x, p.z, pick() * 6.28, { scale: 0.85 + 0.35 * pick() });
    }
  }

  // ---- 9. Dramatic Layered Red Sandstone Buttes, Spires, Hoodoos & Balanced Rocks ----
  // Placed in compact clusters to frame every vista while keeping instanced patch count tight!
  const buttes: readonly (readonly [number, number, number, number])[] = [
    [22, 165, 0.4, 1.15], [28, 285, 1.2, 1.2], [442, 130, -0.5, 1.15], [438, 335, 0.8, 1.25],
    [325, 135, 0.2, 1.05], [148, 412, -0.7, 1.0],
  ];
  for (const [x, z, h, sc] of buttes) put('butte', x, z, h, { scale: sc });

  const spires: readonly (readonly [number, number, number, number])[] = [
    [168, 108, 0.5, 1.0], [268, 132, 1.4, 1.1], [358, 138, 2.2, 1.05],
    [282, 268, 0.9, 1.15], [144, 284, 2.5, 1.0], [248, 385, 0.2, 1.05], [372, 348, 1.7, 1.1],
  ];
  for (const [x, z, h, sc] of spires) put('spire', x, z, h, { scale: sc });

  const balanced: readonly (readonly [number, number, number, number])[] = [
    [348, 118, 0.4, 1.0], [164, 258, 1.8, 1.05], [355, 526, -0.6, 1.0],
  ];
  for (const [x, z, h, sc] of balanced) put('balanced_rock', x, z, h, { scale: sc });

  const hoodoos: readonly (readonly [number, number, number, number])[] = [
    [118, 86, 0.2, 1.0], [246, 98, 1.1, 1.1], [376, 112, 2.3, 0.95], [362, 174, 0.7, 1.05],
    [296, 168, 1.9, 1.0], [272, 238, 0.5, 1.1], [156, 224, 2.8, 0.95], [122, 368, 1.3, 1.05],
    [152, 496, 0.9, 1.0], [234, 488, 2.1, 1.1], [338, 488, 0.4, 0.95], [386, 536, 1.6, 1.0],
  ];
  for (const [x, z, h, sc] of hoodoos) put('hoodoo', x, z, h, { scale: sc });

  // ---- 10. Clustered Junipers & Agaves inside 6 clean 130 m patches (keeps draw calls well under 60!) ----
  const floraClusters: readonly (readonly [cx: number, cz: number, r: number, junipers: number, agaves: number])[] = [
    [82, 88, 28, 7, 9],
    [332, 92, 28, 8, 10],
    [325, 205, 30, 7, 10],
    [175, 328, 30, 7, 9],
    [325, 458, 30, 7, 10],
    [192, 560, 26, 6, 9],
  ];
  for (const [cx, cz, r, nj, na] of floraClusters) {
    for (let i = 0; i < nj; i++) {
      const a = pick() * 6.28, d = (0.25 + 0.75 * pick()) * r;
      put('juniper', cx + Math.cos(a) * d, cz + Math.sin(a) * d, pick() * 6.28, { scale: 0.8 + 0.45 * pick() });
    }
    for (let i = 0; i < na; i++) {
      const a = pick() * 6.28, d = (0.2 + 0.8 * pick()) * r;
      put('agave', cx + Math.cos(a) * d, cz + Math.sin(a) * d, pick() * 6.28, { scale: 0.75 + 0.5 * pick() });
    }
  }

  // ---- 11. Flags marking the 4 off-route freeride kickers ----
  for (const l of FREERIDE) {
    const lip = 11;
    for (const side of [-1, 1]) {
      const v = side * (l.halfWidth + l.sides + 0.6);
      out.push({
        kind: 'flag', heading: l.heading, variant: 2,
        x: l.x + lip * Math.sin(l.heading) + v * Math.cos(l.heading),
        z: l.z + lip * Math.cos(l.heading) - v * Math.sin(l.heading),
      });
    }
  }

  // ---- 12. Sparse native desert rocks & scrub bushes across the red-rock mountain ----
  const madeAt: [number, number][] = out.filter((p) => p.kind === 'made').map((p) => [p.x, p.z]);
  const scrub = lumps(842, 48);
  for (let x = region.x0 + 14; x < region.x1 - 14; x += 17) {
    for (let z = region.z0 + 14; z < region.z1 - 14; z += 17) {
      const px = x + 13 * pick();
      const pz = z + 13 * pick();
      const roll = pick();
      const size = pick();
      if (!clearOfFreeride(px, pz, 4)) continue;
      const loc = route.locate(px, pz);
      const clear = loc.off - route.halfWidth(loc.s);
      if (clear < 5.5 || track.clearOf(px, pz) < 3.5) continue;
      let tooClose = false;
      for (const [mx, mz] of madeAt) {
        const dx = mx - px, dz = mz - pz;
        if (dx * dx + dz * dz < 81) { tooClose = true; break; }
      }
      if (tooClose) continue;

      if (roll < 0.28) {
        out.push({ kind: 'rock', x: px, z: pz, heading: 6.28 * size, scale: 0.75 + 1.8 * size * size, variant: Math.floor(pick() * 3) });
      } else if (roll < 0.42 + 0.14 * scrub(px, pz)) {
        out.push({ kind: 'bush', x: px, z: pz, heading: 6.28 * size, scale: 0.6 + 0.65 * size, variant: Math.floor(pick() * 3) });
      }
    }
  }
}
