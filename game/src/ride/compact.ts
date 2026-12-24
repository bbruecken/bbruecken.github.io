/**
 * The short plain-text report kept beside each recording, small enough to read
 * whole: marks and notes first, then crashes, then each feature; and the index
 * of a sitting's attempts. No DOM.
 */
import type { AttemptReport, Report, Row } from './analyse.ts';
import { TICK_HZ } from '../contracts/sim.ts';
import type { Attempt, Mark } from './record.ts';
import { perfText, summarise } from './perf.ts';

/** Bytes a report aims to stay under. */
export const BUDGET = 6000;

const percent = (v: number) => Math.round(v * 100);
const short = (bike: string) => bike.replace(/^bike-/, '');

/** Whole numbers only; controls, slip and suspension as percentages. */
const COLUMNS: [string, number, (r: Row, end: number) => string | number][] = [
  ['t', 4, (r, end) => (r.t - end).toFixed(1)],
  ['kmh', 4, (r) => Math.round(r.speed)],
  ['thr', 4, (r) => percent(r.throttle)],
  ['fbr', 4, (r) => percent(r.frontBrake)],
  ['rbr', 4, (r) => percent(r.rearBrake)],
  ['str', 5, (r) => percent(r.steer)],
  ['bfwd', 5, (r) => percent(r.leanForward)],
  ['bsd', 5, (r) => percent(r.leanSide)],
  ['lean', 5, (r) => Math.round(r.lean)],
  ['nose', 5, (r) => Math.round(r.pitch)],
  ['slpF', 5, (r) => percent(r.frontSlip)],
  ['slpR', 5, (r) => percent(r.slip)],
  ['gnd', 4, (r) => r.grounded],
  ['frk', 4, (r) => percent(r.fork)],
  ['shk', 4, (r) => percent(r.shock)],
];
const LEGEND = 't=s before; thr/brakes/str(+left)/body fwd,side/slip/fork/shock in %; lean(+right), nose(+up) in deg; gnd=Front/Rear touching.';

function table(rows: Row[], step: number): string[] {
  const end = rows.at(-1)?.t ?? 0;
  // Counted from the last row, which is the moment itself.
  const kept = rows.filter((_, i) => (rows.length - 1 - i) % step === 0);
  return [
    COLUMNS.map(([name, width]) => name.padStart(width)).join(''),
    ...kept.map((r) => COLUMNS.map(([, width, value]) => String(value(r, end)).padStart(width)).join('')),
  ];
}

/** Said only of maps other than the usual one. */
const where = (map: string | undefined) => (map && map !== 'test-track' ? ` ${map}` : '');

const result = (a: AttemptReport) => (a.crash ? `crash ${a.crash.reason} at ${a.crash.at}s` : `${a.seconds}s, no crash`);

interface Block { head: string; rows: Row[] | null }

export function compactReport(report: Report, budget = BUDGET): string {
  const top = [
    `RIDE REPORT ${report.saved} | build ${report.build.recorded.page}.${report.build.recorded.sim} | ${report.browser}`,
    ...(report.note ? [`NOTE: ${report.note.slice(0, 500)}`] : []),
    ...report.warnings.map((w) => `WARNING: ${w}`),
  ];
  const off = report.attempts.filter((a) => a.match.sameBuild && !a.match.exact);
  if (report.attempts.every((a) => a.match.sameBuild)) top.push(off.length
    ? `REPLAY DIFFERS on attempt ${off.map((a) => a.n).join(', ')}: figures are approximate there.`
    : 'Replay matches the ride exactly.');

  const marks: Block[] = report.attempts.flatMap((a) => a.marks.map((m) => ({
    head: `MARK ${m.kind === 'bad' ? 'WRONG' : 'GOOD'} a${a.n} at ${m.t}s${m.note ? `: ${m.note.slice(0, 200)}` : ''}`,
    rows: m.rows,
  })));
  const crashes: Block[] = report.attempts.flatMap((a) =>
    (a.crash ? [{ head: `CRASH a${a.n}: ${a.crash.reason} at ${a.crash.at}s, ${a.crash.s}m along${where(a.map)}`, rows: a.beforeCrash }] : []));
  const rest = report.attempts.flatMap((a) => [
    `a${a.n} ${short(a.bike)} assist ${percent(a.assist)}%${where(a.map)}${a.practising ? ` ${a.practising}` : ''}: ${result(a)}; ` +
      `${a.distance}m, top ${a.maxSpeed} km/h; spin ${a.wheel.spinSeconds}s, slide ${a.wheel.maxSlide}deg`,
    ...a.features.map((p) => `  ${p.id}: in ${p.entry} min ${p.slowest} out ${p.exit} kmh, nose ${p.nose.join('..')}, ` +
      `lean ${p.lean}, off ${p.wide}m, fork ${percent(p.fork)} shock ${percent(p.shock)}`),
    ...a.jumps.map((j) => `  jump at ${j.s}m: ${j.airTime}s ${j.height}m, off at ${j.takeoff.speed}kmh ${j.takeoff.angle}deg; ` +
      (j.landing ? `landed ${j.landing.quality}, ${j.landing.pitchError}deg off slope, ${j.landing.slip}deg crossed` : 'never landed') +
      `; air stick fwd ${j.inputs.leanForward.join('..')} str ${j.inputs.steer} side ${j.inputs.leanSide}`),
    ...(a.turns.length
      ? [`  turns ${a.turns.length}: e.g. ${a.turns.slice(0, 2).map((t) => `at ${t.s}m ${t.speed}kmh stick ${t.steer} -> ${t.peakYaw}deg/s lean ${t.peakLean}, 90% in ${t.to90}s`).join('; ')}`]
      : []),
    ...(a.perf ? [`  ${perfText(a.perf)}`] : []),
    ...(a.frames.worstMs > 40 ? [`  slow frames: worst ${a.frames.worstMs}ms`] : []),
  ]);

  // Every mark and crash is listed; tables take what room the rest leaves, and
  // then the measurements are cut from the end if they still do not fit.
  const bytes = (lines: string[]) => lines.reduce((n, l) => n + new TextEncoder().encode(l).length + 1, 0);
  let room = budget - bytes(top) - bytes([...marks, ...crashes].map((b) => b.head)) - bytes([LEGEND]) -
    Math.min(bytes(rest), budget * 0.3);
  let omitted = 0;
  const render = (blocks: Block[]) => blocks.flatMap((b) => {
    if (!b.rows?.length) return [b.head];
    // 10 Hz if it fits, else 5 Hz, else left to the recording.
    for (const step of [1, 2]) {
      const lines = table(b.rows, step);
      if (bytes(lines) <= room) {
        room -= bytes(lines);
        return [b.head, ...lines];
      }
    }
    omitted++;
    return [b.head];
  });
  const out = [
    ...top,
    '', `MARKS (${marks.length})`, ...render(marks),
    '', `CRASHES (${crashes.length})`, ...render(crashes),
    ...(marks.length + crashes.length ? [LEGEND] : []),
    ...(omitted ? [`(${omitted} tables left out for size; scripts/replay.mjs prints them all.)`] : []),
    '', 'MEASUREMENTS',
  ];
  let cut = 0;
  let used = bytes(out);
  for (const line of rest) {
    if (cut === 0 && used + bytes([line]) <= budget - 80) {
      out.push(line);
      used += bytes([line]);
    } else cut++;
  }
  if (cut) out.push(`(${cut} more lines left out for size.)`);
  return `${out.join('\n')}\n`;
}

/** One line for each attempt, newest first. */
export function indexText(
  attempts: readonly Attempt[], marks: readonly Mark[], build: string, started: string, files: ReadonlyMap<number, string>,
): string {
  const lines = [...attempts].reverse().slice(0, 50).map((a) => {
    const mine = marks.filter((m) => m.attempt === a.n);
    const flags = (['bad', 'good'] as const).flatMap((kind) => {
      const n = mine.filter((m) => m.kind === kind).length;
      return n ? [`${n} ${kind === 'bad' ? 'wrong' : 'good'}`] : [];
    });
    const speed = summarise(a.perf);
    const seconds = (a.ticks / TICK_HZ).toFixed(1);
    return [
      `a${a.n}`, short(a.config.bike), `assist ${percent(a.assist)}%`, `${a.feature ?? 'run'}${where(a.ground?.id)}`,
      flags.length ? `marks: ${flags.join(', ')}` : 'no marks',
      a.crash ? `crash ${a.crash.reason} at ${(a.crash.tick / TICK_HZ).toFixed(1)}s` : `${a.end === 'open' ? 'riding' : 'ok'} ${seconds}s`,
      ...(speed ? [`${Math.round(speed.fps)} fps${speed.spare === null ? '' : `, ${Math.round(speed.spare * 100)}% spare`}`] : []),
      files.get(a.n) ?? '(not yet written)',
    ].join(' | ');
  });
  return `Sitting ${started} | build ${build} | newest first\n${lines.join('\n')}\n`;
}
