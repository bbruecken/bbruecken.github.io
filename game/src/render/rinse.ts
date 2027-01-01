/**
 * Where a bike and its rider have been washed clean: a fine grid round each bone,
 * which moves with it, so only what water or a tongue touched comes clean. New
 * dirt covers it again. Looks only: it has no part in the ride.
 */
import { Data3DTexture, LinearFilter, Matrix4, RedFormat, Vector3, type BufferGeometry, type Object3D } from 'three';
import type { Vec3 } from '../contracts/bike.ts';
import type { MapDef } from '../contracts/map.ts';
import type { Mud } from './mud.ts';

/** A tongue: a thick line. */
export interface Lick { from: Vec3; to: Vec3; thick: number }
/** What there is to wash with. */
export interface Wetting {
  /** How high water stands over a spot, or null where there is none. */
  water(x: number, z: number): number | null;
  licks: readonly Lick[];
}

/** The water of a map, never its lava. */
export function waterOf(map: Pick<MapDef, 'waters' | 'farm'>): Wetting['water'] {
  const sheets = (map.waters ?? []).filter((w) => w.kind !== 'lava'), pond = map.farm?.pond;
  return (x, z) => {
    let level: number | null = null;
    for (const w of sheets) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1 && (level === null || w.level > level)) level = w.level;
    if (pond && ((x - pond.x) / pond.rx) ** 2 + ((z - pond.z) / pond.rz) ** 2 < 1 && (level === null || pond.level > level)) level = pond.level;
    return level;
  };
}

/** How far a wet tongue reaches round itself, m. */
const SLOBBER = 0.12;
function licked(l: Lick, x: number, y: number, z: number, more = 0): boolean {
  const dx = l.to.x - l.from.x, dy = l.to.y - l.from.y, dz = l.to.z - l.from.z;
  const t = Math.min(1, Math.max(0, ((x - l.from.x) * dx + (y - l.from.y) * dy + (z - l.from.z) * dz) / Math.max(1e-6, dx * dx + dy * dy + dz * dz)));
  const ox = x - l.from.x - dx * t, oy = y - l.from.y - dy * t, oz = z - l.from.z - dz * t;
  return ox * ox + oy * oy + oz * oz < (l.thick + SLOBBER + more) ** 2;
}
/** Whether a spot is touched; `more` for a ball that wide round it. */
export function touched(by: Wetting, x: number, y: number, z: number, more = 0): boolean {
  const level = by.water(x, z);
  return (level !== null && y - more < level) || by.licks.some((l) => licked(l, x, y, z, more));
}

/** What is left of a clean spot after new dirt: none goes past the dirtiest this ground can make it. */
export function soiled(clean: number, mud: Mud, zone: number): number {
  const cover = mud.cover[zone * 4 + 3]!, least = cover > 0 ? Math.max(0, 1 - mud.most[zone]! / cover) : 0;
  return clean <= least ? clean : least + (clean - least) * Math.exp(-mud.fresh[zone]!);
}

/** Cells each way round a bone. */
export const CELLS = 12;
const EACH = CELLS ** 3;

interface Frame { low: Vector3[]; size: Vector3[]; zones: Uint8Array }
const frames = new WeakMap<BufferGeometry, Frame>();

/** The box round what hangs on each bone, and which part's dirt lies in each cell. */
function frameOf(g: BufferGeometry, bones: number): Frame {
  const known = frames.get(g);
  if (known) return known;
  const at = g.getAttribute('position'), index = g.getAttribute('skinIndex'), weight = g.getAttribute('skinWeight'), grime = g.getAttribute('grime');
  const low = Array.from({ length: bones }, () => new Vector3(Infinity, Infinity, Infinity)), high = low.map(() => new Vector3(-Infinity, -Infinity, -Infinity));
  const p = new Vector3();
  const each = (f: (bone: number, vertex: number) => void) => {
    for (let v = 0; v < at.count; v++) {
      p.fromBufferAttribute(at, v);
      for (let k = 0; k < 4; k++) if (weight.getComponent(v, k) > 0) f(index.getComponent(v, k), v);
    }
  };
  each((b) => {
    low[b]!.min(p);
    high[b]!.max(p);
  });
  const size = low.map((l, b) => {
    if (!(high[b]!.x >= l.x)) l.copy(high[b]!.set(0, 0, 0));
    // Other handlebars and seats reach a little further.
    l.addScalar(-0.04);
    return high[b]!.addScalar(0.04).sub(l);
  });
  const zones = new Uint8Array(bones * EACH).fill(255), cell = (v: number, l: number, s: number) => Math.round(((v - l) / s) * (CELLS - 1));
  each((b, v) => {
    const l = low[b]!, s = size[b]!;
    zones[b * EACH + (cell(p.z, l.z, s.z) * CELLS + cell(p.y, l.y, s.y)) * CELLS + cell(p.x, l.x, s.x)] = grime.getX(v);
  });
  // Cells between take after their neighbors.
  for (let b = 0; b < bones; b++) {
    const own = zones.subarray(b * EACH, (b + 1) * EACH);
    for (const step of [1, -1, CELLS, -CELLS, CELLS * CELLS, -CELLS * CELLS, 1, -1, CELLS, -CELLS]) {
      const was = own.slice();
      for (let i = 0; i < EACH; i++) if (was[i] === 255 && was[i + step] !== undefined) own[i] = was[i + step]!;
    }
    const some = own.find((z) => z !== 255) ?? 0;
    for (let i = 0; i < EACH; i++) if (own[i] === 255) own[i] = some;
  }
  const made = { low, size, zones };
  frames.set(g, made);
  return made;
}

const to = new Matrix4(), p = new Vector3();

export class Rinse {
  /** 1 where it is washed clean. */
  readonly clean: Float32Array;
  readonly texture: Data3DTexture;
  readonly low: Vector3[];
  readonly size: Vector3[];
  private zones: Uint8Array;
  private bytes: Uint8Array;
  /** Whether any of it is washed at all. */
  private any = false;

  constructor(geometry: BufferGeometry, private bones: readonly Object3D[], private rest: readonly Matrix4[]) {
    ({ low: this.low, size: this.size, zones: this.zones } = frameOf(geometry, bones.length));
    this.clean = new Float32Array(bones.length * EACH);
    this.texture = new Data3DTexture(this.bytes = new Uint8Array(this.clean.length), CELLS, CELLS, CELLS * bones.length);
    this.texture.format = RedFormat;
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }

  /** Washes what is touched, where the bones are now in the world. */
  wash(by: Wetting): void {
    let some = false;
    for (let b = 0; b < this.bones.length; b++) {
      const low = this.low[b]!, size = this.size[b]!;
      to.multiplyMatrices(this.bones[b]!.matrixWorld, this.rest[b]!);
      p.copy(size).multiplyScalar(0.5).add(low).applyMatrix4(to);
      // Only what comes near this bone, asked for once: there are many cells.
      const wide = size.length() / 2, { x: cx, y: cy, z: cz } = p, licks = by.licks.filter((l) => licked(l, cx, cy, cz, wide));
      const level = by.water(cx, cz) ?? -Infinity;
      if (!licks.length && cy - wide >= level) continue;
      const { elements: e } = to;
      let i = b * EACH;
      for (let z = 0; z < CELLS; z++) for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++, i++) {
        if (this.clean[i]! > 0.995) continue;
        const k = 1 / (CELLS - 1), lx = low.x + size.x * x * k, ly = low.y + size.y * y * k, lz = low.z + size.z * z * k;
        const wy = e[1]! * lx + e[5]! * ly + e[9]! * lz + e[13]!;
        if (wy >= level) {
          if (!licks.length) continue;
          const wx = e[0]! * lx + e[4]! * ly + e[8]! * lz + e[12]!, wz = e[2]! * lx + e[6]! * ly + e[10]! * lz + e[14]!;
          if (!licks.some((l) => licked(l, wx, wy, wz))) continue;
        }
        this.clean[i] = 1;
        this.bytes[i] = 255;
        some = true;
      }
    }
    if (!some) return;
    this.texture.needsUpdate = true;
    this.any = true;
  }

  /** New dirt on top of what was clean. */
  soil(mud: Mud): void {
    if (!this.any) return;
    let left = false;
    for (let i = 0; i < this.clean.length; i++) {
      const was = this.clean[i]!;
      if (was === 0) continue;
      const now = soiled(was, mud, this.zones[i]!);
      this.clean[i] = now < 0.004 ? 0 : now;
      left ||= now >= 0.004;
    }
    this.show();
    this.any = left;
  }

  /** As another, on a bike of another shape. */
  copy(from: Rinse): void {
    this.clean.set(from.clean);
    this.show();
  }

  reset(): void {
    if (!this.any) return;
    this.clean.fill(0);
    this.show();
    this.any = false;
  }

  private show(): void {
    for (let i = 0; i < this.bytes.length; i++) this.bytes[i] = this.clean[i]! * 255;
    this.texture.needsUpdate = true;
    this.any = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
