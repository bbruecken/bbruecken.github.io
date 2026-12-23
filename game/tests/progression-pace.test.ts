import { expect, test } from 'vitest';
import type { SimEvent, SimStep, Telemetry } from '../src/contracts/sim.ts';
import { levelForRep, repForLevel } from '../src/progression/levels.ts';
import { RunScorer } from '../src/tricks/scorer.ts';

/**
 * Simulated careers. The riders are ASSUMPTIONS, not measurements: nobody has
 * ridden the bike yet. Skill stays constant over a career, par is 75 s, and
 * ranges are drawn evenly.
 */
interface Rider {
  time: [number, number]; // finish time as a share of par
  jumps: number;
  air: [number, number]; // s
  fault: [number, number]; // 0 perfect landing, 1 worst
  gap: [number, number]; // s of plain riding between features
  crash: number; // chance per jump
  whip: number; whipDeg: [number, number];
  flip: number; spin: number;
  pose: number; poseTime: [number, number];
  wheelies: number; wheelieTime: [number, number];
  drifts: number; nearMisses: number;
}
const RIDERS: Record<string, Rider> = {
  beginner: {
    time: [1.15, 1.4], jumps: 8, air: [0.35, 0.9], fault: [0.3, 1], gap: [2, 6], crash: 0.12,
    whip: 0.1, whipDeg: [35, 50], flip: 0, spin: 0, pose: 0.05, poseTime: [0.25, 0.4],
    wheelies: 1, wheelieTime: [0.7, 1.5], drifts: 0, nearMisses: 1,
  },
  average: {
    time: [0.95, 1.15], jumps: 10, air: [0.6, 1.4], fault: [0.1, 0.6], gap: [1, 5], crash: 0.05,
    whip: 0.35, whipDeg: [40, 75], flip: 0.1, spin: 0.03, pose: 0.15, poseTime: [0.3, 0.5],
    wheelies: 2, wheelieTime: [1.5, 3], drifts: 1, nearMisses: 2,
  },
  strong: {
    time: [0.8, 0.95], jumps: 12, air: [0.8, 1.8], fault: [0, 0.3], gap: [0.4, 3], crash: 0.03,
    whip: 0.4, whipDeg: [60, 90], flip: 0.35, spin: 0.15, pose: 0.35, poseTime: [0.4, 0.8],
    wheelies: 4, wheelieTime: [2, 5], drifts: 2, nearMisses: 3,
  },
};

const DT = 1 / 60;
const TURN = 2 * Math.PI;

function random(seed: number) {
  let a = (seed * 7919 + 1) % 2147483647;
  for (let i = 0; i < 5; i++) a = (a * 48271) % 2147483647;
  return () => (a = (a * 48271) % 2147483647) / 2147483647;
}

function rideRun(r: Rider, rnd: () => number): number {
  const scorer = new RunScorer();
  const between = ([lo, hi]: [number, number]) => lo + (hi - lo) * rnd();
  const tick = (t: Partial<Telemetry> = {}, ...events: SimEvent[]) => {
    const step: SimStep = {
      telemetry: {
        dt: DT, speed: 14, frontGrounded: true, rearGrounded: true,
        pitchRate: 0, yawRate: 0, roll: 0, yawOffset: 0, pose: 'seated', ...t,
      },
      events,
    };
    scorer.step(step);
  };
  const hold = (s: number, t: Partial<Telemetry> = {}) => {
    for (let i = Math.round(s / DT); i > 0; i--) tick(t);
  };
  const jump = () => {
    const seconds = between(r.air);
    const n = Math.round(seconds / DT);
    const big = seconds > 0.8;
    const flip = big && rnd() < r.flip;
    const spin = big && !flip && rnd() < r.spin;
    const whip = !flip && !spin && rnd() < r.whip ? between(r.whipDeg) : 0;
    const pose = rnd() < r.pose ? between(r.poseTime) : 0;
    const kind = (['no-footer', 'no-hander', 'superman'] as const)[Math.floor(rnd() * 3)]!;
    for (let i = 0; i < n; i++) {
      const at = i * DT;
      tick({
        frontGrounded: false, rearGrounded: false,
        pitchRate: flip ? TURN / seconds : 0, yawRate: spin ? TURN / seconds : 0,
        yawOffset: ((whip * Math.PI) / 180) * Math.sin((Math.PI * i) / n),
        pose: at > 0.2 && at < Math.min(0.2 + pose, seconds - 0.1) ? kind : 'seated',
      });
    }
    if (rnd() < r.crash) {
      tick({ speed: 0 }, { type: 'crash' });
      hold(1, { speed: 0 });
      tick({}, { type: 'respawn' });
    } else tick({}, { type: 'landing', slopeError: (between(r.fault) * Math.PI) / 4, slip: 0, bottomOut: 0 });
  };
  const features: (() => void)[] = [];
  const add = (n: number, f: () => void) => { for (let i = 0; i < n; i++) features.push(f); };
  add(r.jumps, jump);
  add(r.wheelies, () => hold(between(r.wheelieTime), { frontGrounded: false }));
  add(r.drifts, () => hold(1.2, { yawOffset: 0.5 }));
  add(r.nearMisses, () => tick({}, { type: 'near-miss' }));
  for (let i = features.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [features[i], features[j]] = [features[j]!, features[i]!];
  }
  for (const f of features) { hold(between(r.gap)); f(); }
  tick({}, { type: 'finish', time: 75 * between(r.time), parTime: 75 });
  return scorer.banked;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

function career(name: string) {
  const rnd = random(name.length);
  const runs = Array.from({ length: 500 }, () => rideRun(RIDERS[name]!, rnd));
  const runsTo = (level: number) =>
    median(Array.from({ length: 200 }, () => {
      let rep = 0;
      let n = 0;
      while (levelForRep(rep) < level) { rep += runs[Math.floor(rnd() * runs.length)]!; n++; }
      return n;
    }));
  return {
    repPerRun: median(runs),
    firstRunReachesLevel2: runs.filter((x) => x >= repForLevel(2)).length / runs.length,
    runsTo: Object.fromEntries([2, 5, 10, 20, 30].map((l) => [l, runsTo(l)])),
  };
}
const CAREERS = Object.fromEntries(Object.keys(RIDERS).map((n) => [n, career(n)]));
if (process.env.SHOW_PACE) process.stderr.write(`${JSON.stringify(CAREERS, null, 1)}\n`);

test('average and strong riders reach level 2 in their first run', () => {
  expect(CAREERS.average!.firstRunReachesLevel2).toBeGreaterThan(0.8);
  expect(CAREERS.strong!.firstRunReachesLevel2).toBeGreaterThan(0.99);
});

test('better riders level faster, and every level is reachable', () => {
  for (const l of [5, 10, 20, 30]) {
    const [b, a, s] = ['beginner', 'average', 'strong'].map((n) => CAREERS[n]!.runsTo[l]!);
    expect(b).toBeGreaterThan(a!);
    expect(a).toBeGreaterThan(s!);
  }
});

// docs/PLAN.md section 4: "A first run should reach level 2."
// 80% is this test's reading of "should"; the simulated beginner manages about half.
test.fails('DEFECT: a beginner often does not reach level 2 in the first run', () => {
  expect(CAREERS.beginner!.firstRunReachesLevel2).toBeGreaterThan(0.8);
});
test.fails('DEFECT: a clean first run at par without tricks does not reach level 2', () => {
  const s = new RunScorer();
  s.step({
    telemetry: {
      dt: DT, speed: 14, frontGrounded: true, rearGrounded: true,
      pitchRate: 0, yawRate: 0, roll: 0, yawOffset: 0, pose: 'seated',
    },
    events: [{ type: 'finish', time: 75, parTime: 75 }],
  });
  expect(levelForRep(s.banked)).toBe(2); // 200 + 100 + 100 = 400 of 500
});
