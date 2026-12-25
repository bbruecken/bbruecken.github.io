/** The report as compact text. */
import type { AttemptReport, Report, Row } from './analyse.ts';

const pad = (v: string | number, n: number) => String(v).padStart(n);

function table(rows: Row[]): string[] {
  const columns: [keyof Row, string, number][] = [
    ['t', 't', 7], ['s', 's', 6], ['speed', 'km/h', 6], ['pitch', 'nose', 6], ['pitchToGround', 'toGnd', 6],
    ['lean', 'lean', 6], ['yaw', 'yaw/s', 6], ['slide', 'slide', 6], ['slip', 'slipR', 6], ['frontSlip', 'slipF', 6], ['grounded', 'gnd', 4],
    ['frontLoad', 'loadF', 6], ['load', 'loadR', 6], ['frontGripUsed', 'gripF', 6], ['gripUsed', 'gripR', 6],
    ['fork', 'fork', 5], ['shock', 'shock', 6],
    ['throttle', 'thr', 5], ['frontBrake', 'fbr', 5], ['rearBrake', 'rbr', 5], ['steer', 'steer', 6],
    ['leanForward', 'fwd', 6], ['leanSide', 'side', 6],
  ];
  return [
    columns.map(([, name, n]) => pad(name, n)).join(''),
    ...rows.map((r) => columns.map(([key, , n]) => pad(r[key], n)).join('')),
  ];
}

function attempt(a: AttemptReport): string[] {
  const out = [
    '',
    `== Attempt ${a.n} at ${a.at} s: ${a.map === 'test-track' ? '' : `${a.map}, `}${a.bike}, assist ${Math.round(a.assist * 100)}%${a.practising ? `, practising ${a.practising}` : ''}`,
    !a.match.sameBuild
      ? 'from another build: not checked'
      : a.match.exact
      ? `replay matches all ${a.match.checked} checkpoints exactly`
      : `REPLAY DIFFERS: ${a.match.firstMismatch
        ? `first at tick ${a.match.firstMismatch.tick} (${a.match.firstMismatch.field}: recorded ${a.match.firstMismatch.recorded}, replayed ${a.match.firstMismatch.replayed})`
        : `only ${a.match.checked} checkpoints reached`}; worst position error ${a.match.worstPosition.toExponential(2)} m. The figures below are from the replay.`,
    `${a.seconds} s, ${a.distance} m, got to ${a.furthest} m${a.reached.length ? ` (past ${a.reached.join(', ')})` : ''}; top ${a.maxSpeed} km/h, mean ${a.meanSpeed}; ended: ${a.end}`,
  ];
  if (a.crash) out.push(`CRASH at ${a.crash.at} s, ${a.crash.s} m along: ${a.crash.reason}${a.crash.kind ? `, ${a.crash.kind}` : ''}`);
  for (const j of a.jumps) {
    const i = j.inputs;
    out.push(`jump at ${j.t} s, ${j.s} m along: ${j.airTime} s air, ${j.height} m; takeoff ${j.takeoff.speed} km/h at ${j.takeoff.angle}°, nose ${j.takeoff.pitch}°; ` +
      (j.landing
        ? `landing ${j.landing.speed} km/h, ${j.landing.pitchError}° off the slope, ${j.landing.slip}° crossed, bottom-out ${j.landing.bottomOut}: ${j.landing.quality}`
        : 'not landed') +
      `; in air fwd ${i.leanForward.join('..')}, steer ${i.steer}, side ${i.leanSide}, throttle ${i.throttle}, rear brake ${i.rearBrake}`);
  }
  for (const p of a.features)
    out.push(`${p.id}: in ${p.entry}, slowest ${p.slowest}, out ${p.exit} km/h; nose ${p.nose.join('..')}°, lean ${p.lean}°, ` +
      `${p.wide} m off centre, fork ${Math.round(p.fork * 100)}%, shock ${Math.round(p.shock * 100)}%`);
  if (a.turns.length) {
    out.push(`turns (${a.turns.length}): km/h / stick -> peak yaw°/s, lean°, seconds to 50% and 90%`);
    for (const t of a.turns.slice(0, 12))
      out.push(`  ${pad(t.t, 6)} s ${pad(t.s, 6)} m ${pad(t.speed, 5)} / ${pad(t.steer, 5)} -> ${pad(t.peakYaw, 5)} ${pad(t.peakLean, 5)}  ${t.to50} ${t.to90}`);
  }
  const w = a.wheel;
  out.push(`rear wheel: spinning ${w.spinSeconds} s (worst ${Math.round(w.maxSpin * 100)}% over ground speed), locked ${w.lockSeconds} s, largest slide ${w.maxSlide}°`);
  for (const b of a.braking.slice(0, 8))
    out.push(`braking at ${b.t} s: ${b.from} -> ${b.to} km/h in ${b.distance} m (${b.decel} m/s²), front ${b.front}, rear ${b.rear}`);
  if (a.controller) {
    const c = a.controller;
    const say = (name: string, x: { min: number; max: number; fullShare: number; jitter: number | null }) =>
      `${name} ${x.min}..${x.max} full ${Math.round(x.fullShare * 100)}%${x.jitter === null ? '' : ` jitter ${x.jitter}`}`;
    out.push(`controller: ${[...Object.entries(c.axes).map(([n, x]) => say(n, x)), say('L2', c.l2), say('R2', c.r2)].join('; ')}`);
  }
  const f = a.frames;
  out.push(`frames: ${f.count}, median ${f.medianMs} ms, worst ${f.worstMs} ms` +
    (f.slow.length ? `; slow at ${f.slow.map((s) => `${s.t} s (${s.ms} ms)`).join(', ')}` : ''));
  if (a.beforeCrash) out.push('last 3 s before the crash:', ...table(a.beforeCrash));
  for (const m of a.marks)
    out.push(`MARK "${m.kind === 'bad' ? 'felt wrong' : 'felt good'}" at ${m.t} s${m.note ? `: ${m.note}` : ''}`, ...table(m.rows));
  if (a.now) {
    out.push(`on the current sim: ${a.now.divergedAt === null ? 'same path' : `leaves the recorded path at ${a.now.divergedAt} s, up to ${a.now.maxApart} m apart`}`);
    out.push(...a.now.differences.map((d) => `  ${d}`));
  }
  return out;
}

export function reportText(r: Report): string {
  return [
    `Ride session saved ${r.saved}; ${r.browser}; ${r.pad ?? 'no controller'}`,
    `build ${r.build.recorded.page}, sim ${r.build.recorded.sim} (now ${r.build.simNow})`,
    ...(r.note ? [`note: ${r.note}`] : []),
    ...r.warnings.map((w) => `WARNING: ${w}`),
    ...r.attempts.flatMap(attempt),
  ].join('\n');
}
