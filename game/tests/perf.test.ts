import { expect, test } from 'vitest';
import { addFrame, gpuTimer, newPerf, perfText, summarise } from '../src/ride/perf.ts';

const drawn = { width: 2560, height: 1600, graphics: 'auto step 0', calls: 200, triangles: 400_000 };

test('a steady 60 fps that needs half the frame has about half to spare', () => {
  const p = newPerf();
  for (let i = 0; i < 1000; i++) addFrame(p, 16.7, 3, [8.3], drawn);
  const s = summarise(p)!;
  expect(s.fps).toBeCloseTo(60, 0);
  expect(s.late).toBe(0);
  expect(s.spare).toBeCloseTo(0.5, 1);
  expect(perfText(s)).toContain('2560x1600');
});

test('slow frames show in the slowest 1% and as late, a hidden tab does not', () => {
  const p = newPerf();
  for (let i = 0; i < 990; i++) addFrame(p, 16.7, 3, [], drawn);
  for (let i = 0; i < 10; i++) addFrame(p, 50, 3, [], drawn);
  addFrame(p, 30_000, 3, [], drawn);
  const s = summarise(p)!;
  expect(s.low).toBeCloseTo(20, 0);
  expect(s.late).toBeCloseTo(0.01, 3);
  // Without the graphics chip's time, nothing is claimed.
  expect(s.spare).toBeNull();
  expect(perfText(s)).toContain('unknown');
});

test('work over the frame time is less than nothing to spare', () => {
  const p = newPerf();
  for (let i = 0; i < 100; i++) addFrame(p, 33, 4, [25], drawn);
  expect(summarise(p)!.spare).toBeLessThan(0);
});

test('a graphics clock that counts waiting frames is held to the time between frames', () => {
  const p = newPerf();
  for (let i = 0; i < 100; i++) addFrame(p, 25.6, 2, [43], drawn);
  expect(summarise(p)!.spare).toBeCloseTo(-0.54, 1);
});

test('older recordings and damaged figures give nothing', () => {
  expect(summarise(undefined)).toBeNull();
  expect(summarise({} as never)).toBeNull();
  expect(summarise(newPerf())).toBeNull();
});

test('a browser that cannot time the graphics chip is no trouble', () => {
  const t = gpuTimer(null);
  t.begin();
  t.end();
  expect(t.results()).toEqual([]);
});

test('results come in order and are dropped when the clock was disturbed', () => {
  let disturbed = false;
  let ready = 0;
  const gl = {
    getExtension: () => ({ TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 }), isContextLost: () => false,
    createQuery: () => ({}), beginQuery() {}, endQuery() {}, getParameter: () => disturbed,
    QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4,
    getQueryParameter: (_: unknown, what: number) => (what === 3 ? ready-- > 0 : 5e6),
  };
  const t = gpuTimer(gl as unknown as WebGL2RenderingContext);
  const draw = () => { t.begin(); t.end(); };
  draw(); draw();
  ready = 1;
  expect(t.results()).toEqual([5]);
  ready = 1;
  disturbed = true;
  expect(t.results()).toEqual([]);
});
