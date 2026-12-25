/**
 * How hard the computer works for each frame. The frame rate alone cannot show
 * what is to spare, because the browser never goes above the screen's own rate:
 * so this also times the work, on the processor and on the graphics chip.
 */

/** Counts of times in ms: slot `i` holds those from `i * BIN` up; the last also all longer ones. */
const BIN = 0.25;
const SLOTS = 401;
/** Longer gaps are a hidden tab or loading, not a frame, ms. */
const GAP = 1000;

export interface Perf {
  /** Between one frame and the next, page code, and drawing on the graphics chip. */
  interval: number[];
  cpu: number[];
  /** Empty where the browser does not tell. */
  gpu: number[];
  /** What was drawn at the last frame. */
  drawn: Drawn;
}
export interface Drawn { width: number; height: number; graphics: string; calls: number; triangles: number }

export interface Spread { median: number; p95: number; p99: number }
export interface PerfSummary {
  frames: number;
  fps: number;
  /** Rate over the slowest hundredth of frames. */
  low: number;
  /** Share of frames that missed 60 a second. */
  late: number;
  cpu: Spread | null;
  gpu: Spread | null;
  /** Share of a 60 fps frame left unused in a typical frame, by the busier of the two. Below 0 is too slow. */
  spare: number | null;
  drawn: Drawn;
}

const FRAME = 1000 / 60;

const add = (counts: number[], ms: number) => {
  while (counts.length < SLOTS) counts.push(0);
  counts[Math.min(SLOTS - 1, Math.floor(ms / BIN))]!++;
};

export const newPerf = (): Perf =>
  ({ interval: [], cpu: [], gpu: [], drawn: { width: 0, height: 0, graphics: '', calls: 0, triangles: 0 } });

export function addFrame(p: Perf, interval: number, cpu: number, gpu: readonly number[], drawn: Drawn): void {
  if (interval > 0 && interval < GAP) add(p.interval, interval);
  if (cpu >= 0) add(p.cpu, cpu);
  for (const ms of gpu) add(p.gpu, ms);
  p.drawn = drawn;
}

/** The time that `share` of all frames stay within, ms. */
function within(counts: readonly number[], share: number): number {
  const total = counts.reduce((a, b) => a + b, 0);
  let seen = 0;
  for (let i = 0; i < counts.length; i++) {
    seen += counts[i]!;
    if (seen >= total * share) return (i + 0.5) * BIN;
  }
  return 0;
}

const spread = (counts: readonly number[]): Spread | null => (counts.some((n) => n > 0)
  ? { median: within(counts, 0.5), p95: within(counts, 0.95), p99: within(counts, 0.99) } : null);

/** Null for recordings from before this was measured, or damaged ones. */
export function summarise(p: Perf | undefined): PerfSummary | null {
  const good = (v: unknown) => Array.isArray(v) && v.every((n) => Number.isFinite(n));
  if (!p || !good(p.interval) || !good(p.cpu) || !good(p.gpu) || !p.drawn) return null;
  const frames = p.interval.reduce((a, b) => a + b, 0);
  if (frames === 0) return null;
  const mean = p.interval.reduce((sum, n, i) => sum + n * (i + 0.5) * BIN, 0) / frames;
  const slowest = Math.max(1, frames / 100);
  let left = slowest;
  let time = 0;
  for (let i = p.interval.length - 1; i >= 0 && left > 0; i--) {
    const n = Math.min(left, p.interval[i]!);
    time += n * (i + 0.5) * BIN;
    left -= n;
  }
  const late = p.interval.reduce((sum, n, i) => sum + (i * BIN > FRAME + 2 ? n : 0), 0) / frames;
  const cpu = spread(p.cpu);
  const gpu = spread(p.gpu);
  // Some chips count the wait behind earlier frames too, so drawing can seem to
  // take longer than there was between frames. It cannot, over many frames.
  const busy = Math.max(cpu?.median ?? 0, Math.min(mean, gpu?.median ?? 0));
  return {
    frames, fps: 1000 / mean, low: (1000 * slowest) / time, late, cpu, gpu,
    // The processor alone says little: drawing is nearly always the slower part.
    spare: gpu ? 1 - busy / FRAME : null, drawn: p.drawn,
  };
}

const times = (s: Spread | null) => (s ? `${s.median.toFixed(1)}/${s.p95.toFixed(1)}/${s.p99.toFixed(1)}ms` : 'not given');

export function perfText(s: PerfSummary): string {
  const { width, height, graphics, calls, triangles } = s.drawn;
  return `fps ${Math.round(s.fps)}, slowest 1% ${Math.round(s.low)}, late ${(s.late * 100).toFixed(1)}%; ` +
    `work per frame (median/95%/99%) cpu ${times(s.cpu)} gpu ${times(s.gpu)}; ` +
    `spare at 60 fps ${s.spare === null ? 'unknown' : `${Math.round(s.spare * 100)}%`}; ` +
    `${width}x${height} ${graphics}, ${calls} draws, ${Math.round(triangles / 1000)}k triangles`;
}

interface TimerExtension { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
/** Most results waited for at once; frames beyond that go untimed. */
const WAITING = 8;

/** Times drawing on the graphics chip. The answers come some frames later. */
export function gpuTimer(gl: WebGL2RenderingContext | null) {
  const ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null | undefined;
  const free: WebGLQuery[] = [];
  const waiting: WebGLQuery[] = [];
  const ready: number[] = [];
  let timing = false;
  return {
    /** Whether this browser tells at all. */
    exact: Boolean(ext),
    begin(): void {
      timing = false;
      if (!gl || !ext || waiting.length >= WAITING || gl.isContextLost()) return;
      const query = free.pop() ?? gl.createQuery();
      if (!query) return;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      waiting.push(query);
      timing = true;
    },
    end(): void {
      if (timing) gl!.endQuery(ext!.TIME_ELAPSED_EXT);
      timing = false;
    },
    /** Times that have come in since the last call, ms. The list is reused. */
    results(): readonly number[] {
      ready.length = 0;
      if (!gl || !ext) return ready;
      // Set when something else disturbed the chip's clock: those answers are worthless.
      const disturbed = waiting.length > 0 && gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
      while (waiting.length && gl.getQueryParameter(waiting[0]!, gl.QUERY_RESULT_AVAILABLE)) {
        const query = waiting.shift()!;
        if (!disturbed) ready.push((gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6);
        free.push(query);
      }
      return ready;
    },
  };
}

/** The last second or so, for the meter on screen. */
export class Meter {
  private perf = newPerf();
  private since = 0;
  text = '';

  frame(now: number, interval: number, cpu: number, gpu: readonly number[], drawn: Drawn): void {
    addFrame(this.perf, interval, cpu, gpu, drawn);
    if (now - this.since < 1000) return;
    const s = summarise(this.perf);
    if (s) {
      const row = (name: string, v: Spread | null) => `${name} ${v ? `${v.median.toFixed(1).padStart(5)} ms` : '    ?'}`;
      this.text = [
        `${Math.round(s.fps)} fps   slowest ${Math.round(s.low)}`, row('cpu', s.cpu), row('gpu', s.gpu),
        `spare ${s.spare === null ? '?' : `${Math.round(s.spare * 100)}%`} at 60 fps`,
        `${drawn.width}x${drawn.height} ${drawn.graphics}`,
      ].join('\n');
    }
    this.perf = newPerf();
    this.since = now;
  }
}
