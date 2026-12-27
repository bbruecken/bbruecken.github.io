/** Remembers where something was last earned, so that staying in one place does not pay again and again. */
export class Places {
  private kept: { x: number; z: number }[] = [];

  /** Places closer than `radius` metres count as the same; the last `most` are kept. */
  constructor(private radius: number, private most: number) {}

  add(x: number, z: number): void {
    this.kept.push({ x, z });
    if (this.kept.length > this.most) this.kept.shift();
  }

  /** Whether this is a new place, which it then no longer is. */
  fresh(x: number, z: number): boolean {
    if (this.kept.some((p) => Math.hypot(p.x - x, p.z - z) < this.radius)) return false;
    this.add(x, z);
    return true;
  }

  clear(): void {
    this.kept = [];
  }
}
