/** Props, landmarks, wildlife and solid bounds for Lost Temple. */
import type { Prop, SolidPart, TrackPoint } from '../../contracts/map.ts';
import type { BuiltTrack, Region } from '../build.ts';
import type { Line } from '../line.ts';
import { lumps, random } from '../noise.ts';

/** Solid parts at natural size matching `render/places/jungle-*.ts`. */
export const TEMPLE_PARTS: readonly SolidPart[] = [
  { kind: 'building', shape: 'box', x: 0, z: 0, radius: 16.2, half: 16.2, bottom: 0, top: 22 },
  { kind: 'building', shape: 'box', x: 0, z: 0, radius: 4.2, half: 4.2, bottom: 20, top: 28.5 },
];
export const STONE_HEAD_PARTS: readonly SolidPart[] = [
  { kind: 'wall', shape: 'round', x: 0, z: 0, radius: 1.45, half: 0, bottom: 0, top: 3.6 },
];
export const COLUMN_UPRIGHT_PARTS: readonly SolidPart[] = [
  { kind: 'wall', shape: 'round', x: 0, z: 0, radius: 0.95, half: 0, bottom: 0, top: 4.9 },
];
export const COLUMN_FALLEN_PARTS: readonly SolidPart[] = [
  { kind: 'rock', shape: 'box', x: 0, z: 0, radius: 0.65, half: 2.3, bottom: 0, top: 1.2 },
];
export const COLUMN_TWIN_PARTS: readonly SolidPart[] = [
  { kind: 'wall', shape: 'box', x: 0, z: 0, radius: 1.6, half: 0.85, bottom: 0, top: 3.8 },
];
export const ARCH_PARTS: readonly SolidPart[] = [
  { kind: 'wall', shape: 'box', x: -2.9, z: 0, radius: 1.0, half: 1.15, bottom: 0, top: 6.4 },
  { kind: 'wall', shape: 'box', x: 2.9, z: 0, radius: 1.0, half: 1.15, bottom: 0, top: 6.4 },
  { kind: 'wall', shape: 'box', x: 0, z: 0, radius: 3.9, half: 1.2, bottom: 4.6, top: 6.6 },
];
export const SNAKE_PARTS: readonly SolidPart[] = [
  { kind: 'wall', shape: 'box', x: 0, z: 0, radius: 2.25, half: 2.7, bottom: 0, top: 3.8 },
];
export const WATERFALL_PARTS: readonly SolidPart[] = [
  { kind: 'rock', shape: 'box', x: -7.2, z: -1.0, radius: 2.2, half: 3.1, bottom: 0, top: 20.5 },
  { kind: 'rock', shape: 'box', x: 7.2, z: -1.0, radius: 2.2, half: 3.1, bottom: 0, top: 20.5 },
  { kind: 'rock', shape: 'box', x: 0, z: -1.6, radius: 5.7, half: 1.5, bottom: 0, top: 20.5 },
];
export const TORCH_PARTS: readonly SolidPart[] = [
  { kind: 'pole', shape: 'round', x: 0, z: 0, radius: 0.36, half: 0, bottom: 0, top: 2.5 },
];
export const GIANT_TREE_A_PARTS: readonly SolidPart[] = [
  { kind: 'tree', shape: 'round', x: 0, z: 0, radius: 1.65, half: 0, bottom: 0, top: 16 },
];
export const GIANT_TREE_B_PARTS: readonly SolidPart[] = [
  { kind: 'tree', shape: 'round', x: 0, z: 0, radius: 1.9, half: 0, bottom: 0, top: 18 },
];
export const BAMBOO_PARTS: readonly SolidPart[] = [
  { kind: 'bush', shape: 'round', x: 0, z: 0, radius: 0.7, half: 0, bottom: 0, top: 8 },
];
export const MONKEY_PARTS: readonly SolidPart[] = [
  { kind: 'rock', shape: 'box', x: 0, z: 0, radius: 0.75, half: 0.65, bottom: 0, top: 1.5 },
];
export const BRIDGE_PARTS: readonly SolidPart[] = [
  // The deck lies on solid ground, a causeway across the gully: only the railings are in the way.
  { kind: 'plank', shape: 'box', x: -7.7, z: 0, radius: 0.12, half: 11.4, bottom: 0, top: 1.1 },
  { kind: 'plank', shape: 'box', x: 7.7, z: 0, radius: 0.12, half: 11.4, bottom: 0, top: 1.1 },
];
export const TENT_PARTS: readonly SolidPart[] = [
  { kind: 'tent', shape: 'box', x: 0, z: 0, radius: 1.85, half: 2.6, bottom: 0, top: 2.65 },
];
export const JEEP_PARTS: readonly SolidPart[] = [
  { kind: 'car', shape: 'box', x: 0, z: 0, radius: 1.0, half: 2.25, bottom: 0, top: 1.95 },
];
export const CANOE_PARTS: readonly SolidPart[] = [
  { kind: 'plank', shape: 'box', x: 0, z: 0, radius: 0.55, half: 2.45, bottom: 0, top: 0.6 },
];
export const CRATES_PARTS: readonly SolidPart[] = [
  { kind: 'crate', shape: 'box', x: 0, z: 0, radius: 1.2, half: 1.0, bottom: 0, top: 1.55 },
];

export interface PlaceConfig {
  region: Region;
  track: BuiltTrack;
  line: Line;
  templeAt: TrackPoint;
  waterfallAt: TrackPoint;
  bridgeAt: TrackPoint;
  inWater: (x: number, z: number) => boolean;
  inLoose: (x: number, z: number, pad: number) => boolean;
  out: Prop[];
}

function solidReach(parts?: readonly SolidPart[]): number {
  if (!parts || parts.length === 0) return 0;
  let r = 0;
  for (const p of parts) {
    const ext = p.shape === 'box' ? Math.hypot(p.radius, p.half) : p.radius;
    r = Math.max(r, Math.hypot(p.x, p.z) + ext);
  }
  return r;
}

/** Places all custom landmarks, camp gear, ruins, giant trees, foliage, wildlife and jungle canopy. */
export function populateJungle(cfg: PlaceConfig): void {
  const { region, track, line, templeAt, waterfallAt, bridgeAt, inWater, inLoose, out } = cfg;
  const { route } = track;
  const solidPlaced: { x: number; z: number; r: number }[] = [];

  const safeMade = (
    make: string, x: number, z: number, heading: number,
    opts: { scale?: number; variant?: number; parts?: readonly SolidPart[]; minClear?: number; allowWater?: boolean } = {},
  ): boolean => {
    const scale = opts.scale ?? 1;
    const reach = solidReach(opts.parts) * scale;
    const minClear = opts.minClear ?? 2.2;
    if (x < region.x0 + 8 || x > region.x1 - 8 || z < region.z0 + 8 || z > region.z1 - 8) return false;
    if (!opts.allowWater && inWater(x, z)) return false;
    if (inLoose(x, z, reach + 3)) return false;
    const loc = route.locate(x, z);
    if (loc.off - route.halfWidth(loc.s) < (reach > 0 ? minClear + reach : 1.8)) return false;
    if (reach > 0 && solidPlaced.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + reach + 1.2)) return false;
    out.push({
      kind: 'made', make, x, z, heading,
      ...(scale !== 1 ? { scale } : {}),
      ...(opts.variant ? { variant: opts.variant } : {}),
      ...(opts.parts ? { parts: opts.parts } : {}),
    });
    if (reach > 0) solidPlaced.push({ x, z, r: reach });
    return true;
  };

  // ---- Major landmarks ----
  // Stepped temple towering above the canopy beside Temple Square.
  out.push({
    kind: 'made', make: 'temple', x: templeAt.x, z: templeAt.z, heading: templeAt.heading, parts: TEMPLE_PARTS,
  });
  solidPlaced.push({ x: templeAt.x, z: templeAt.z, r: 23 });

  // Moving waterfall cliff beside the east straight.
  out.push({
    kind: 'made', make: 'waterfall', x: waterfallAt.x, z: waterfallAt.z, heading: waterfallAt.heading, parts: WATERFALL_PARTS,
  });
  solidPlaced.push({ x: waterfallAt.x, z: waterfallAt.z, r: 10 });

  // Rideable log bridge deck spanning the western gully.
  out.push({
    kind: 'made', make: 'logBridge', x: bridgeAt.x, z: bridgeAt.z, heading: bridgeAt.heading, parts: BRIDGE_PARTS,
  });

  // ---- Explorers' Camp (kept within patch (-2, -2) for tight draw-call count) ----
  const campTents: readonly (readonly [number, number, number, number])[] = [
    [-226, -214, Math.PI, 0],
    [-204, -212, Math.PI - 0.12, 1],
    [-182, -212, Math.PI + 0.08, 0],
    [-160, -214, Math.PI - 0.18, 1],
    [-212, -256, 0.1, 0],
  ];
  for (const [x, z, h, v] of campTents) safeMade('campTent', x, z, h, { variant: v, parts: TENT_PARTS });

  safeMade('jeep', -192, -218, 1.9, { parts: JEEP_PARTS });
  safeMade('jeep', -142, -216, -2.5, { parts: JEEP_PARTS });
  // A third expedition jeep parked in the central sanctuary ruin clearing.
  safeMade('jeep', 42, 42, 0.65, { parts: JEEP_PARTS });

  for (const [x, z, h] of [
    [-218, -220, 0.4], [-172, -219, 1.2], [-148, -220, 2.1], [-232, -222, -0.5], [-198, -256, 0.8],
  ] as const) safeMade('crates', x, z, h, { parts: CRATES_PARTS });

  // Camp & Temple Square flickering fire torches (2 patches total: (-2, -2) and (0, 1)).
  for (const [x, z] of [
    [-212, -226], [-190, -226], [-168, -226], [-144, -226], [-212, -254], [-182, -254],
    [118, 184], [90, 178], [62, 172], [34, 166], [110, 212], [78, 204], [46, 198],
    [80, 176], [102, 180],
  ] as const) safeMade('torch', x, z, 0, { parts: TORCH_PARTS, minClear: 2.0 });

  // ---- River canoes (kept in patch (1, -2) along the ford banks) ----
  for (const [x, z, h] of [
    [160, -212, 0.55], [208, -234, -2.2], [174, -246, 1.1], [222, -216, -1.6],
  ] as const) safeMade('canoe', x, z, h, { parts: CANOE_PARTS, allowWater: true, minClear: 3.0 });

  // ---- Ancient Ruins: Temple Square, Causeway, Fallen Columns, Central Sanctuary ----
  // Guardian coiled snake statues flanking the temple plaza and central altar.
  safeMade('snakeStatue', 110, 168, -0.25, { parts: SNAKE_PARTS });
  safeMade('snakeStatue', 64, 158, -0.2, { parts: SNAKE_PARTS });
  safeMade('snakeStatue', 20, 134, 2.8, { parts: SNAKE_PARTS });

  // Vine-draped stone arches framing the causeway approaches and central sanctuary trail.
  for (const [x, z, h] of [
    [214, 28, -0.2], [198, 80, -0.25], [178, 138, -0.6], [134, 162, -0.35], [54, 136, 0.1], [90, 118, 1.4],
  ] as const) safeMade('arch', x, z, h, { parts: ARCH_PARTS, minClear: 3.0 });

  // Monolithic stone heads guarding Temple Square, the causeway and the inner jungle ruins.
  for (const [x, z, h] of [
    [122, 184, -0.2], [100, 212, Math.PI - 0.2], [50, 200, Math.PI - 0.2], [22, 162, 0.3],
    [218, 10, 1.4], [204, 62, 1.3], [226, 145, -2.2], [158, 132, 2.4],
    [60, 78, 0.4], [18, 60, -0.5], [92, 56, 2.1],
  ] as const) safeMade('stoneHead', x, z, h, { parts: STONE_HEAD_PARTS });

  // Broken upright columns around Temple Square (0, 1) and Causeway (1, 1).
  for (const [x, z, h] of [
    [120, 216, 0.4], [88, 210, 1.7], [56, 204, 2.6], [28, 196, 0.9],
    [114, 136, 1.1], [66, 132, 2.1], [142, 178, 0.3], [166, 160, 2.8], [190, 136, 1.5],
  ] as const) safeMade('column', x, z, h, { variant: 0, parts: COLUMN_UPRIGHT_PARTS });

  // Fallen column drums lining both sides of the Fallen Columns Whoops (C9 -> C10, patch (-1, 1)).
  const colFrom = line.straight(9).from + 18;
  for (let i = 0; i < 6; i++) {
    const s = colFrom + i * 8.2;
    const p = line.at(s);
    const side = i % 2 ? 1 : -1;
    const off = side * (route.halfWidth(s) + 6.6);
    const px = p.x + off * Math.cos(p.heading);
    const pz = p.z - off * Math.sin(p.heading);
    safeMade('column', px, pz, p.heading + Math.PI / 2 + (i % 3 - 1) * 0.18, { variant: 1, parts: COLUMN_FALLEN_PARTS, minClear: 2.0 });
  }
  // Twin ruin columns in the Central Sanctuary (patch (0, 0)).
  for (const [x, z, h] of [
    [32, 74, 0.3], [76, 66, 1.2], [52, 30, 2.4], [94, 24, -0.4],
  ] as const) safeMade('column', x, z, h, { variant: 2, parts: COLUMN_TWIN_PARTS });

  // Curious jungle monkeys sitting on mossy ruins around Temple Square (patch (0, 1)).
  for (const [x, z, h] of [
    [118, 194, -1.6], [82.1, 177.4, 0.2], [42, 168, 0.5], [68, 136, 2.9], [106, 138, -2.5], [22, 146, 0.9],
  ] as const) safeMade('monkey', x, z, h, { parts: MONKEY_PARTS });

  // ---- Wildlife: Soaring parrots (2 patches) & fluttering butterflies (2 patches) ----
  for (const [x, z] of [
    [86, 144], [40, 158], [202, -172], [164, -240],
  ] as const) safeMade('parrot', x, z, 0, { minClear: 6.0 });

  for (const [x, z] of [
    [-208, -222], [-156, -224], [-212, 192], [-182, 146],
  ] as const) safeMade('butterfly', x, z, 0, { minClear: 3.5 });

  // ---- Custom Jungle Flora (clustered into 2-3 patches per species to stay well under 60 draw calls) ----
  const pick = random(9412);

  // Giant Kapok buttressed trees (patches (-1, -2), (-1, -1), (-2, -1)).
  const kapokZones: readonly (readonly [number, number, number, number, number])[] = [
    [-125, -10, -255, -135, 10],
    [-125, -10, -125, -10, 10],
    [-255, -135, -125, -10, 9],
  ];
  for (const [x0, x1, z0, z1, n] of kapokZones) {
    for (let i = 0; i < n * 4; i++) {
      const x = x0 + (x1 - x0) * pick();
      const z = z0 + (z1 - z0) * pick();
      const scale = 0.85 + 0.3 * pick();
      safeMade('giantTreeA', x, z, 6.28 * pick(), { scale, parts: GIANT_TREE_A_PARTS, minClear: 4.0 });
    }
  }

  // Giant Banyan strangler-fig trees (patches (1, -1), (-2, 1), (-1, 1)).
  const banyanZones: readonly (readonly [number, number, number, number, number])[] = [
    [135, 255, -125, -10, 10],
    [-255, -135, 135, 255, 9],
    [-125, -10, 135, 255, 9],
  ];
  for (const [x0, x1, z0, z1, n] of banyanZones) {
    for (let i = 0; i < n * 4; i++) {
      const x = x0 + (x1 - x0) * pick();
      const z = z0 + (z1 - z0) * pick();
      const scale = 0.85 + 0.25 * pick();
      safeMade('giantTreeB', x, z, 6.28 * pick(), { scale, parts: GIANT_TREE_B_PARTS, minClear: 4.0 });
    }
  }

  // Swaying bamboo groves along the river & waterfall (patches (1, -2) and (2, -1)).
  const bambooZones: readonly (readonly [number, number, number, number, number])[] = [
    [135, 255, -255, -135, 18],
    [262, 326, -125, -12, 14],
  ];
  for (const [x0, x1, z0, z1, n] of bambooZones) {
    for (let i = 0; i < n * 3; i++) {
      const x = x0 + (x1 - x0) * pick();
      const z = z0 + (z1 - z0) * pick();
      safeMade('bamboo', x, z, 6.28 * pick(), { scale: 0.85 + 0.35 * pick(), parts: BAMBOO_PARTS, minClear: 2.8 });
    }
  }

  // Giant fern & elephant-ear clumps (3 patches: (-1, -2), (1, -2), (-2, 1)).
  const fernZones: readonly (readonly [number, number, number, number, number])[] = [
    [-125, -10, -255, -135, 24],
    [135, 255, -255, -135, 20],
    [-255, -135, 135, 255, 20],
  ];
  for (const [x0, x1, z0, z1, n] of fernZones) {
    for (let i = 0; i < n * 2; i++) {
      const x = x0 + (x1 - x0) * pick();
      const z = z0 + (z1 - z0) * pick();
      safeMade('fern', x, z, 6.28 * pick(), { scale: 0.8 + 0.45 * pick(), minClear: 2.0 });
    }
  }

  // Overhanging mossy vine curtains beside the muddy trail & waterfall gorge (2 patches: (-1, -2) and (2, -1)).
  for (const [x, z, h] of [
    [-74, -195, 1.5], [-106, -172, -1.6], [-52, -162, 0.2], [-30, -196, -1.4], [-52, -126, 3.0],
    [266, -106, -1.4], [268, -74, -1.5], [266, -148, -1.5], [268, -32, -1.4],
  ] as const) safeMade('hangingVine', x, z, h, { scale: 0.9 + 0.2 * pick(), minClear: 2.4 });

  // ---- Dense surrounding rainforest canopy using batched standard trees, bushes & mossy rocks ----
  const density = lumps(955, 64);
  const campBox = (x: number, z: number) => x > -245 && x < -120 && z > -268 && z < -200;
  const squareBox = (x: number, z: number) => x > 10 && x < 142 && z > 125 && z < 220;
  const sanctuaryTrail = (x: number, z: number) => Math.abs(x - 44) < 16 && z > -45 && z < 125;
  const gullyBand = (x: number, z: number) => Math.abs(x - bridgeAt.x) < 16 && Math.abs(z - bridgeAt.z) < 42;

  for (let x = region.x0 + 10; x < region.x1 - 10; x += 15) {
    for (let z = region.z0 + 10; z < region.z1 - 10; z += 15) {
      const px = x + 12 * pick();
      const pz = z + 12 * pick();
      const roll = pick();
      const size = pick();
      if (campBox(px, pz) || squareBox(px, pz) || sanctuaryTrail(px, pz) || gullyBand(px, pz)) continue;
      if (inWater(px, pz) || inLoose(px, pz, 6)) continue;
      const clear = track.clearOf(px, pz);
      if (clear < 5.5) continue;
      if (solidPlaced.some((o) => Math.hypot(o.x - px, o.z - pz) < o.r + 3.5)) continue;
      const lush = 0.36 + 0.26 * density(px, pz);
      if (clear > 7.5 && roll < lush) {
        out.push({
          kind: 'tree', x: px, z: pz, heading: 6.28 * size,
          scale: 0.78 + 0.48 * size, variant: Math.floor(pick() * 5),
        });
      } else if (roll > 0.84 && roll <= 0.94) {
        out.push({
          kind: 'bush', x: px, z: pz, heading: 6.28 * size,
          scale: 0.7 + 0.65 * size, variant: Math.floor(pick() * 5),
        });
      } else if (roll > 0.96 && clear > 6.5) {
        out.push({
          kind: 'rock', x: px, z: pz, heading: 6.28 * size,
          scale: 0.8 + 1.4 * size * size, variant: Math.floor(pick() * 2),
        });
      }
    }
  }
}
