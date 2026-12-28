/** Palm Island scenery: solid footprints, off-track jumps, rideable decks, marina, village and palms. */
import type { Prop, SolidPart, TrackPoint } from '../../contracts/map.ts';
import type { BuiltTrack, Loose, Region } from '../build.ts';
import { mound, profile, together } from '../build.ts';
import { lumps, random } from '../noise.ts';

// ---- Solid footprints for custom island models ------------------------------

export const LIGHTHOUSE_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'round', x: 0, z: 0, radius: 3.3, half: 0, bottom: 0, top: 24.5 },
  { kind: 'building', shape: 'box', x: 0, z: -5.2, radius: 3.1, half: 2.5, bottom: 0, top: 4.4 },
];
export const FISH_MARKET_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'box', x: 0, z: 0, radius: 6.0, half: 3.5, bottom: 0, top: 4.6 },
];
export const BEACH_HUT_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'box', x: 0, z: 0, radius: 2.6, half: 3.2, bottom: 0, top: 5.4 },
];
export const CABANA_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'box', x: 0, z: 0, radius: 2.2, half: 1.9, bottom: 0, top: 3.8 },
];
export const LIFEGUARD_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'box', x: 0, z: 0, radius: 1.7, half: 1.7, bottom: 0, top: 6.2 },
];
export const PIER_PARTS: readonly SolidPart[] = [
  { kind: 'plank', shape: 'box', x: 0, z: 0, radius: 2.0, half: 9.0, bottom: 0, top: 1.2, deck: true },
];
export const SHIPWRECK_PARTS: readonly SolidPart[] = [
  { kind: 'plank', shape: 'box', x: 0, z: 0, radius: 2.7, half: 8.0, bottom: 0, top: 1.5, deck: true },
  { kind: 'pole', shape: 'round', x: 2.45, z: 1.5, radius: 0.35, half: 0, bottom: 0, top: 9.5 },
  { kind: 'plank', shape: 'box', x: 2.45, z: -5.0, radius: 0.35, half: 2.2, bottom: 1.5, top: 3.2 },
];
export const SAILBOAT_PARTS: readonly SolidPart[] = [
  { kind: 'plank', shape: 'box', x: 0, z: 0, radius: 1.3, half: 4.1, bottom: 0, top: 1.8 },
];
export const SEAPLANE_PARTS: readonly SolidPart[] = [
  { kind: 'machine', shape: 'box', x: 0, z: 0, radius: 1.5, half: 4.0, bottom: 0, top: 3.2 },
];
export const SURF_RACK_PARTS: readonly SolidPart[] = [
  { kind: 'fence', shape: 'box', x: 0, z: 0, radius: 1.4, half: 0.45, bottom: 0, top: 2.1 },
];
export const UMBRELLA_PARTS: readonly SolidPart[] = [
  { kind: 'pole', shape: 'round', x: 0, z: 0, radius: 0.08, half: 0, bottom: 0, top: 2.5 },
];
export const TORCH_PARTS: readonly SolidPart[] = [
  { kind: 'post', shape: 'round', x: 0, z: 0, radius: 0.08, half: 0, bottom: 0, top: 2.4 },
];
export const ROWBOAT_PARTS: readonly SolidPart[] = [
  { kind: 'plank', shape: 'box', x: 0, z: 0, radius: 0.7, half: 1.75, bottom: 0, top: 0.75 },
];
export const ROCK_ARCH_PARTS: readonly SolidPart[] = [
  { kind: 'rock', shape: 'round', x: -5.4, z: 0, radius: 2.0, half: 0, bottom: 0, top: 8.5 },
  { kind: 'rock', shape: 'round', x: 5.4, z: 0, radius: 2.0, half: 0, bottom: 0, top: 8.5 },
  { kind: 'rock', shape: 'box', x: 0, z: 0, radius: 5.6, half: 1.9, bottom: 5.8, top: 9.0 },
];
export const PALM_TALL_PARTS: readonly SolidPart[] = [
  { kind: 'tree', shape: 'round', x: 0, z: 0, radius: 0.28, half: 0, bottom: 0, top: 9.5 },
];
export const PALM_BENT_PARTS: readonly SolidPart[] = [
  { kind: 'tree', shape: 'round', x: 0, z: 0, radius: 0.30, half: 0, bottom: 0, top: 5.5 },
];
export const PALM_CLUSTER_PARTS: readonly SolidPart[] = [
  { kind: 'tree', shape: 'round', x: 0, z: 0, radius: 0.55, half: 0, bottom: 0, top: 6.5 },
];
export const BUOY_PARTS: readonly SolidPart[] = [
  { kind: 'post', shape: 'round', x: 0, z: 0, radius: 0.55, half: 0, bottom: 0, top: 3.2 },
];
export const SEAGULL_POST_PARTS: readonly SolidPart[] = [
  { kind: 'post', shape: 'round', x: 0, z: 0, radius: 0.16, half: 0, bottom: 0, top: 2.4 },
];

// ---- Off-track jumps and rideable deck sites --------------------------------

export const ISLAND_JUMPS: readonly Loose[] = [
  // Central palm clearing tabletop.
  { x: -12, z: 108, heading: 0.3, halfWidth: 5, sides: 4.5, shape: mound(2.1, 13, 8, 16) },
  // East dunes twin kicker line.
  { x: 284, z: 138, heading: Math.PI, halfWidth: 5, sides: 5, shape: together([0, mound(2.2, 13, 1, 10)], [22, mound(2.0, 9, 2, 16)]) },
  // South-east hill lookout launch toward the bay.
  { x: 224, z: -102, heading: 2.35, halfWidth: 5, sides: 4.5, shape: mound(2.0, 13, 2, 14) },
  // South lagoon sandbar step-up.
  { x: -34, z: -136, heading: -0.2, halfWidth: 4.5, sides: 4, shape: profile([[0, 0], [5, 0.5], [11, 1.8], [12, 1.8], [16, 1.4], [21, 2.2], [26, 2.2], [40, 0]], 1) },
  // North-west headland beach kicker.
  { x: -112, z: 228, heading: 1.05, halfWidth: 4.5, sides: 4, shape: mound(1.7, 12, 3, 13) },
];

export const SHIPWRECK_AT: TrackPoint = { x: -138, z: -208, heading: Math.atan2(-115, 30) };
export const LIGHTHOUSE_AT = { x: 140, z: -225, heading: 0.4 } as const;

const clearOfJumps = (x: number, z: number, pad: number): boolean =>
  ISLAND_JUMPS.every((l) => {
    const u = (x - l.x) * Math.sin(l.heading) + (z - l.z) * Math.cos(l.heading);
    const v = Math.abs((x - l.x) * Math.cos(l.heading) - (z - l.z) * Math.sin(l.heading));
    return v > l.halfWidth + l.sides + pad || u < -38 || u > l.shape.length + 34;
  });

/** One wooden plank segment matching exact world heights `y0` -> `y1`. */
function plankSpan(
  track: BuiltTrack, ax: number, az: number, bx: number, bz: number, wide: number, y0: number, y1: number,
): Prop {
  const mx = (ax + bx) / 2, mz = (az + bz) / 2;
  const long = Math.hypot(bx - ax, bz - az);
  const foot = track.ground.height(mx, mz);
  return {
    kind: 'plank', x: mx, z: mz, heading: Math.atan2(bx - ax, bz - az),
    size: { wide, high: Math.max(0.05, y0 - foot), long },
    ...(Math.abs(y1 - y0) > 1e-4 ? { rise: y1 - y0 } : {}),
  };
}

/** Rideable low wooden boardwalk beside Straight 0, and wooden ramps onto/off the Shipwreck deck. */
export function addDecks(track: BuiltTrack, boardStart: number, out: Prop[]): { boardwalk: TrackPoint; shipwreck: TrackPoint } {
  // Boardwalk parallel to Straight 0 on the ocean side (off = -11.5 m, > 2.5 m past lane edge).
  const off = -11.5;
  const p0 = track.beside(boardStart + 10, off);
  const p1 = track.beside(boardStart + 20, off);
  const p2 = track.beside(boardStart + 52, off);
  const p3 = track.beside(boardStart + 60, off);
  const y0 = track.ground.height(p0.x, p0.z) + 0.03;
  const yDeck = Math.max(y0, track.ground.height(p1.x, p1.z), track.ground.height(p2.x, p2.z)) + 0.82;
  const yLip = yDeck + 0.78;
  out.push(
    plankSpan(track, p0.x, p0.z, p1.x, p1.z, 4.4, y0, yDeck),
    plankSpan(track, p1.x, p1.z, p2.x, p2.z, 4.4, yDeck, yDeck),
    plankSpan(track, p2.x, p2.z, p3.x, p3.z, 4.4, yDeck, yLip),
  );
  // Shipwreck hull + wooden entry & bow launch ramps in Wreck Bay.
  const { x: sx, z: sz, heading: sh } = SHIPWRECK_AT;
  const sin = Math.sin(sh), cos = Math.cos(sh);
  const along = (d: number) => [sx + d * sin, sz + d * cos] as const;
  const deckY = track.ground.height(sx, sz) + 1.5;
  const [a0x, a0z] = along(-20);
  const [a1x, a1z] = along(-7.9);
  const [b0x, b0z] = along(7.9);
  const [b1x, b1z] = along(15);
  const rampStartY = track.ground.height(a0x, a0z) + 0.03;
  out.push(
    { kind: 'made', make: 'shipwreck', x: sx, z: sz, heading: sh, parts: SHIPWRECK_PARTS },
    plankSpan(track, a0x, a0z, a1x, a1z, 3.6, rampStartY, deckY),
    plankSpan(track, b0x, b0z, b1x, b1z, 3.6, deckY, deckY + 0.65),
  );
  // Flags marking the off-track jumps and decks.
  for (const l of ISLAND_JUMPS) {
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
  const bwRun = track.beside(boardStart - 16, off);
  const [wrx, wrz] = along(-44);
  return {
    boardwalk: { x: bwRun.x, z: bwRun.z, heading: bwRun.heading },
    shipwreck: { x: wrx, z: wrz, heading: sh },
  };
}

/** Places all island landmarks, marina, beach village, custom palms, wildlife and natural trees. */
export function dressIsland(
  track: BuiltTrack, region: Region, lagoon: { x: number; z: number; rx: number; rz: number; level: number }, out: Prop[],
): void {
  const { route } = track;
  const inLagoon = (x: number, z: number, pad = 0) =>
    Math.hypot((x - lagoon.x) / (lagoon.rx + pad), (z - lagoon.z) / (lagoon.rz + pad)) < 1;

  const isClear = (x: number, z: number, margin: number): boolean => {
    if (x < region.x0 + 10 || x > region.x1 - 10 || z < region.z0 + 10 || z > region.z1 - 10) return false;
    const { s, off } = route.locate(x, z);
    if (off < route.halfWidth(s) + margin) return false;
    if (Math.hypot(x - SHIPWRECK_AT.x, z - SHIPWRECK_AT.z) < 24) return false;
    if (!clearOfJumps(x, z, 3)) return false;
    return true;
  };

  const put = (make: string, x: number, z: number, heading: number, parts?: readonly SolidPart[], scale = 1, variant = 0) => {
    out.push({ kind: 'made', make, x, z, heading, ...(scale !== 1 ? { scale } : {}), ...(variant ? { variant } : {}), ...(parts ? { parts } : {}) });
  };

  // ---- Hero landmarks ----
  put('lighthouse', LIGHTHOUSE_AT.x, LIGHTHOUSE_AT.z, LIGHTHOUSE_AT.heading, LIGHTHOUSE_PARTS);
  // Harbor fish market & marina piers along Harbor Bay (west of Start/Finish straight).
  put('fish_market', -168, -42, -Math.PI / 2, FISH_MARKET_PARTS);
  put('pier', -222, -40, -Math.PI / 2, PIER_PARTS);
  put('pier', -224, 18, -Math.PI / 2, PIER_PARTS);
  put('pier', -222, 68, -Math.PI / 2, PIER_PARTS);
  // Moored tropical seaplane in Harbor Bay (patch [-2, 0]).
  put('seaplane', -248, 44, 0.35, SEAPLANE_PARTS);

  // Sailboats rocking gently in Harbor Bay and Wreck Bay (3 patches total).
  const boats: readonly (readonly [number, number, number])[] = [
    [-272, -62, 0.4], [-294, -18, -0.3], [-278, 28, 0.7], [-296, 78, -0.5],
    [-264, 112, 0.9], [-162, -246, -0.6], [-212, -242, 0.3],
  ];
  for (const [x, z, h] of boats) put('sailboat', x, z, h, SAILBOAT_PARTS);

  // Channel buoys marking Harbor Bay & Wreck Bay (3 patches: [-3,-1], [-3,0], [-2,-2]).
  for (const [x, z, h] of [[-268, -108, 0.2], [-302, 52, 1.1], [-272, 118, 2.0], [-146, -240, 0.5], [-194, -228, 1.8]] as const)
    put('buoy', x, z, h, BUOY_PARTS);

  // Two scenic coastal rock arches to ride through! (2 patches: [2,0] and [1,-2]).
  put('rock_arch', 294, 86, 0.15, ROCK_ARCH_PARTS);
  put('rock_arch', 216, -220, 0.85, ROCK_ARCH_PARTS);

  // Lifeguard towers along North Beach (2 patches: [0,1], [1,1]).
  put('lifeguard_tower', 18, 258, 0.1, LIFEGUARD_PARTS);
  put('lifeguard_tower', 168, 252, -0.4, LIFEGUARD_PARTS);

  // Beach huts on stilts in the South-West village (2 patches: [-2,-2], [-1,-2]).
  const huts: readonly (readonly [number, number, number])[] = [
    [-176, -152, -1.35], [-151.7, -160.9, -0.45], [-126, -160, -0.2],
    [-198, -214, 0.35], [-174, -222, 0.25], [-104, -228, 0.2],
  ];
  for (const [x, z, h] of huts) if (isClear(x, z, 6.5)) put('beach_hut', x, z, h, BEACH_HUT_PARTS);

  // Cabanas at North Beach and Beach Village (2 patches: [-1,1], [-2,-2]).
  for (const [x, z, h] of [[-24, 252, -0.15], [-46, 250, 0.1], [-164, -158, -0.4], [-172, -138, -1.2]] as const)
    if (isClear(x, z, 5.2)) put('cabana', x, z, h, CABANA_PARTS);

  // Surfboard racks (2 patches: [-2,-2], [0,1]).
  for (const [x, z, h] of [[-162, -168, -0.4], [-142, -166, -0.3], [10, 252, 0.1], [48, 256, -0.2], [86, 258, 0.05]] as const)
    if (isClear(x, z, 3.5)) put('surfboard_rack', x, z, h, SURF_RACK_PARTS);

  // Beach umbrellas along North Beach and the village shore (3 patches: [-1,1], [0,1], [-2,-2]).
  const umbrellas: readonly (readonly [number, number, number])[] = [
    [-34, 248, 0.4], [-12, 254, 1.2], [28, 255, 2.1], [62, 257, 0.7], [96, 258, 1.9], [116, 258, 0.3],
    [-176, -206, 1.1], [-168, -164, 1.6], [-134, -168, 0.8], [-148, -172, 2.4],
  ];
  for (const [x, z, h] of umbrellas) if (isClear(x, z, 3.0)) put('umbrella', x, z, h, UMBRELLA_PARTS);

  // Beached rowboats (3 patches: [-2,0], [-1,-2], [1,1]).
  for (const [x, z, h] of [
    [-212, 42, -1.2], [-210, 84, -1.7], [-214, 8, -1.4],
    [-108, -218, 0.5], [-92, -228, 0.2], [148, 256, -0.7], [186, 240, -0.9],
  ] as const) if (isClear(x, z, 3.5)) put('rowboat', x, z, h, ROWBOAT_PARTS);

  // Glowing tiki torches lining harbor road, hut village, lagoon shore & beach (4 patches).
  const torches: readonly (readonly [number, number])[] = [
    // Harbor road [-2,-1]
    [-182, -110], [-182, -78], [-182, -46], [-182, -18], [-209, -68], [-209, -24],
    // Beach village [-2,-2]
    [-180, -166], [-164, -172], [-146, -174], [-132, -172], [-184, -200], [-168, -204],
    // Lagoon shore [-1,-1]
    [-54, -56], [-44, -84], [-18, -94], [-28, -18], [-4, -18], [-52, -24],
    // North beach [0,1]
    [4, 248], [34, 252], [68, 255], [102, 258],
  ];
  for (const [x, z] of torches) if (isClear(x, z, 2.2)) put('tiki_torch', x, z, 0, TORCH_PARTS);

  // Beach crab clusters on sand & lagoon shore (3 patches: [0,2], [-1,-1], [-1,-2]; decorative).
  for (const [x, z, h] of [
    [22, 266, 0.5], [58, 270, 1.7], [92, 272, 2.8], [112, 272, 0.9],
    [-50, -52, 1.1], [-12, -90, 2.2], [-6, -20, 0.3], [-34, -82, 3.0],
    [-98, -216, 0.8], [-118, -218, 2.4], [-72, -232, 1.5],
  ] as const) if (isClear(x, z, 2.5)) put('crab', x, z, h);

  // Circling seagull flocks over harbor, beach & shipwreck bay (3 patches x 2 = 6 draw calls).
  for (const [x, z, h] of [[-238, 12, 0.4], [48, 258, 1.6], [-118, -238, 2.3]] as const)
    put('seagulls', x, z, h, SEAGULL_POST_PARTS);

  // ---- Custom swaying palms (three kinds, clustered into <= 10 patches total) ----
  const pick = random(8421);
  const placePalm = (make: string, parts: readonly SolidPart[], x: number, z: number, minScale: number, maxScale: number) => {
    const h = track.natural(x, z);
    if (h < 1.2 || inLagoon(x, z, 6) || !isClear(x, z, 7.0)) return;
    if (out.some((p) => p.kind === 'made' && Math.hypot(p.x - x, p.z - z) < 5.5)) return;
    put(make, x, z, pick() * 6.28, parts, minScale + pick() * (maxScale - minScale));
  };

  // 1. Tall swaying coconut palms in Palm Grove & Central Island (4 patches: [0,0], [1,0], [0,1], [1,1]).
  for (let i = 0; i < 95; i++) {
    const x = 8 + pick() * 215;
    const z = 8 + pick() * 210;
    placePalm('palm_tall', PALM_TALL_PARTS, x, z, 0.85, 1.22);
  }
  // 2. Wind-bent beach palms leaning along the North & North-West Coast (3 patches: [-1,1], [0,1], [1,1]).
  for (let i = 0; i < 65; i++) {
    const x = -115 + pick() * 340;
    const z = 145 + pick() * 105;
    placePalm('palm_bent', PALM_BENT_PARTS, x, z, 0.88, 1.2);
  }
  // 3. Multi-stem palm clusters around the Lagoon & Palm Grove interior (3 patches: [0,0], [1,0], [0,-1]).
  for (let i = 0; i < 70; i++) {
    const x = 4 + pick() * 210;
    const z = -110 + pick() * 225;
    placePalm('palm_cluster', PALM_CLUSTER_PARTS, x, z, 0.85, 1.18);
  }

  // ---- Broad island palms (`tree`), coastal boulders (`rock`) and tropical scrub (`bush`) ----
  const thick = lumps(915, 52);
  for (let x = region.x0 + 18; x < region.x1 - 18; x += 14) {
    for (let z = region.z0 + 18; z < region.z1 - 18; z += 14) {
      const px = x + pick() * 11, pz = z + pick() * 11;
      const chance = pick(), size = pick(), variant = Math.floor(pick() * 5);
      const h = track.natural(px, pz);
      if (h < 0.7 || inLagoon(px, pz, 5) || !isClear(px, pz, 7.5)) continue;
      if (Math.hypot(px - LIGHTHOUSE_AT.x, pz - LIGHTHOUSE_AT.z) < 22) continue;
      const clear = track.clearOf(px, pz);
      if (clear < 7.5) continue;
      // Lush canopy on hills and palm grove, sparser on dunes and open beaches.
      const density = (h > 4 ? 0.34 : 0.16) + 0.28 * thick(px, pz);
      if (chance < density) {
        out.push({ kind: 'tree', x: px, z: pz, heading: 6.28 * chance, scale: 0.78 + 0.55 * size, variant });
      } else if (chance > 0.935 && h < 18) {
        out.push({ kind: 'rock', x: px, z: pz, heading: 6.28 * size, scale: 0.7 + 1.5 * size * size, variant: variant % 4 });
      } else if (chance > 0.86 && h > 2.2) {
        out.push({ kind: 'bush', x: px, z: pz, heading: 6.28 * size, scale: 0.65 + 0.7 * size, variant: variant % 3 });
      }
    }
  }
}
