/**
 * Real training wheels: two small wheels on arms at the back. They swing up as far as the bike leans, so
 * they roll beside it on the ground however far it goes over, and fold up out of the way in the air. For looks only.
 */
import { Group, Mesh, MeshStandardMaterial, TorusGeometry, Matrix4, type BufferGeometry } from 'three';
import { Kit } from './kit.ts';

/** The wheel: how big, how far out, m. The arm hangs from the axle and slopes down to it. */
const WHEEL = { radius: 0.15, half: 0.035 }, HINGE = 0.14, REACH = 0.36;
/** How far the arms go up in the air, rad, and how quickly they follow, 1/s. */
const FOLDED = 1.15, FOLLOWS = 18;
/** The most an arm goes down and up from level, rad. */
const LIMITS = [-1.1, 1.35] as const;

let shapes: { arm: BufferGeometry; wheel: BufferGeometry } | null = null;
let material: MeshStandardMaterial | null = null;
function build() {
  if (shapes) return shapes;
  const arm = new Kit(), wheel = new Kit();
  // Along +X from the hinge; the wheel's axle is at its end.
  arm.color(0xb9bec4).bar([0, 0, 0], [REACH - 0.05, 0, 0], 0.017).bar([0, 0, 0.09], [REACH - 0.05, 0, 0.01], 0.012)
    .color(0xc4201c).bar([REACH - 0.07, 0, 0], [REACH + 0.05, 0, 0], 0.026);
  wheel.color(0x1a1b1d).add(new TorusGeometry(WHEEL.radius - WHEEL.half, WHEEL.half, 8, 20), new Matrix4().makeRotationY(Math.PI / 2))
    .color(0xf2c230).bar([-0.02, 0, 0], [0.02, 0, 0], WHEEL.radius - WHEEL.half * 1.6, undefined, 16)
    .color(0xf4f2ec);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, y = 0.055 * Math.cos(a), z = 0.055 * Math.sin(a);
    wheel.bar([-0.024, y, z], [0.024, y, z], 0.018);
  }
  shapes = { arm: arm.build(), wheel: wheel.build() };
  return shapes;
}

export class Stabilizers {
  /** At the middle of the rear axle, in the bike's own space. */
  readonly group = new Group();
  private sides = [1, -1].map((way) => {
    const { arm, wheel } = build();
    material ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const hinge = new Group(), rolling = new Mesh(wheel, material), bar = new Mesh(arm, material);
    // Seen from the other side it is the same arm turned round.
    if (way < 0) hinge.rotation.y = Math.PI;
    hinge.position.x = way * HINGE;
    rolling.position.x = REACH;
    rolling.castShadow = bar.castShadow = true;
    const swing = new Group();
    swing.add(bar, rolling);
    hinge.add(swing);
    this.group.add(hinge);
    return { way, swing, rolling, angle: 0 };
  });

  /** Where the arms want to be: `lean` is + to the left, `high` how far the axle is above the ground when the bike stands. */
  static angle(way: number, lean: number, high: number, grounded: boolean): number {
    if (!grounded) return FOLDED;
    // Seen from the leaned bike the ground slopes: sin(arm) - cos(arm) * slope is then what is left over the arm's length.
    const slope = way * Math.tan(lean);
    const over = (HINGE * slope - high + WHEEL.radius / Math.cos(lean)) / REACH;
    const a = Math.atan(slope) + Math.asin(Math.max(-1, Math.min(1, over / Math.hypot(1, slope))));
    return Math.max(LIMITS[0], Math.min(LIMITS[1], a));
  }

  update(lean: number, high: number, grounded: boolean, rolled: number, dt: number): void {
    const k = 1 - Math.exp(-FOLLOWS * dt), steady = Math.max(-1.25, Math.min(1.25, lean));
    for (const s of this.sides) {
      s.angle += (Stabilizers.angle(s.way, steady, high, grounded) - s.angle) * k;
      s.swing.rotation.z = s.angle;
      s.rolling.rotation.x = s.way * rolled * 2.1;
    }
  }
}
