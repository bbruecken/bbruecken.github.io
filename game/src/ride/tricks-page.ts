/** The tricks guide: every trick, what it pays, and how to do it on the controller. */
import type { StickTrick } from '../input/trick-hold.ts';
import { PAD_PRESETS, type PadPresetName } from '../input/bindings.ts';
import { el } from '../lab/dom.ts';
import { number } from '../lab/text.ts';
import { SCORING, TRICKS, type TrickDef, type TrickId } from '../tricks/catalog.ts';

/** Left out: nothing reports a near miss. */
export type HiddenTrickId = 'near-miss';
export type ShownTrickId = Exclude<TrickId, HiddenTrickId>;

export interface TrickRow {
  id: ShownTrickId;
  name: string;
  pays: string;
  how: string;
}
export interface TrickGroup {
  title: string;
  tricks: readonly TrickRow[];
}
export interface RuleLine {
  title: string;
  text: string;
}
export interface TricksGuide {
  groups: readonly TrickGroup[];
  rules: readonly RuleLine[];
}

const GROUPS: readonly { title: string; ids: readonly ShownTrickId[] }[] = [
  { title: 'Riding well', ids: ['corner', 'clean-landing'] },
  { title: 'On the ground', ids: ['wheelie', 'stoppie', 'drift', 'bunny-hop'] },
  {
    title: 'In the air',
    ids: ['air-time', 'whip', 'scrub', 'spin-360', 'backflip', 'frontflip', 'one-hander', 'no-footer', 'no-hander', 'can-can', 'nac-nac', 'heel-clicker', 'superman', 'volcano'],
  },
];

const stickName = (axis: number | null) => (axis === 2 || axis === 3 ? 'right stick' : 'left stick');

function paysText(def: TrickDef): string {
  const cap = def.points * def.max;
  if (def.per === 'second') return `${number(def.points)}/s, max ${number(cap)}`;
  if (def.per === 'second in the air') return `${number(def.points)}/s in air, max ${number(cap)}`;
  if (def.per === 'rotation') return `${number(def.points)} each, max ${number(cap)}`;
  if (def.max === 1) return `${number(cap)} each`;
  return `up to ${number(cap)}`;
}

function poseHow(pose: StickTrick, labels: readonly string[], preset: PadPresetName): string {
  const P = PAD_PRESETS[preset];
  const button = (...ids: readonly number[]) => ids.map((n) => labels[n] ?? '').join(' + ');
  const hold = P.tricks.flatMap((t) => Object.entries(t.ways)
    .filter(([, p]) => p === pose)
    .map(([way]) => `Hold ${button(t.hold)} and push the left stick ${way}`));
  const buttons = P.poses
    .filter((p) => p.pose === pose)
    .map((p) => `hold ${button(...p.hold)}`);
  const [first = '', ...rest] = [...hold, ...buttons];
  return `${rest.length ? `${first}, or ${rest.join(', or ')}` : first}. Let go before you land.`;
}

function howMap(labels: readonly string[], preset: PadPresetName): Record<ShownTrickId, string> {
  const P = PAD_PRESETS[preset];
  const button = (n: number) => labels[n] ?? '';
  const steer = stickName(P.steer);
  const bodyFB = stickName(P.leanForward);
  const bodySide = stickName(P.leanSide);
  const gas = button(P.throttle);
  const front = button(P.frontBrake);
  const rear = button(P.rearBrake);
  return {
    corner: `Take a turn fast. Push the ${bodySide} outside on flat ground, or inside in a berm.`,
    'clean-landing': `Land straight on the slope after a jump. Move the ${bodyFB} in the air for more.`,
    wheelie: bodyFB === bodySide
      ? `Pull the ${bodyFB} back with ${gas}. Move it side to side to steer.`
      : `Pull the ${bodyFB} back with ${gas}. Use the ${bodySide} side to side to steer.`,
    stoppie: `Squeeze ${front} hard while upright and push the ${bodyFB} forward.`,
    drift: `Push the ${steer} all the way to one side and hold full ${gas} or ${rear}.`,
    'bunny-hop': `Quickly pull the ${bodyFB} back, then flick it forward.`,
    'air-time': 'Hit a jump fast and stay in the air, then land on your tires.',
    whip: `${poseHow('whip', labels, preset).replace(' Let go before you land.', '')} The ${bodySide} picks the side. Or push both sticks the same way. Let go to straighten before you land.`,
    scrub: `Off a jump, push the ${steer} to one side and the ${bodySide} to the other, and hold ${rear}. The bike lies down flat. Let go before you land.`,
    'spin-360': `Off a big jump, push both sticks all the way to the same side and hold ${rear}. Hold on until you are half way round; it comes round straight by itself.`,
    backflip: `Off a big jump, pull the ${bodyFB} all the way back and hold ${gas}. In Weekend and Pro, let go when you are most of the way round; Training finishes it for you.`,
    frontflip: `Off a big jump, push the ${bodyFB} all the way forward and hold ${rear}. Let go to stop turning.`,
    'no-hander': poseHow('no-hander', labels, preset),
    'no-footer': poseHow('no-footer', labels, preset),
    superman: poseHow('superman', labels, preset),
    'one-hander': poseHow('one-hander', labels, preset),
    'nac-nac': poseHow('nac-nac', labels, preset),
    'heel-clicker': poseHow('heel-clicker', labels, preset),
    'can-can': poseHow('can-can', labels, preset),
    volcano: `At the end of Ember Peak, ride up the second volcano on the right. Thick smoke means it is about to erupt: fly over between two eruptions. All that is at stake pays ${SCORING.volcanoPays}x.`,
  };
}

function scoringRules(): RuleLine[] {
  const repeats = SCORING.repeatFactors.map((f) => `${Math.round(f * 100)}%`).join(', ');
  const drop = Math.round((1 - SCORING.repeatTail) * 100);
  const more = (pays: number) => `${Math.round((pays - 1) * 100)}%`;
  return [
    {
      title: 'Modes',
      text: `The amounts here are for Training. Weekend pays ${more(SCORING.modePays.weekend)} more and Pro ${more(SCORING.modePays.pro)} more, for laps too.`,
    },
    {
      title: 'Combos',
      text: `Each different trick adds +${SCORING.comboStep}x, up to ${SCORING.comboMax}x. Ride clean for ${SCORING.bankDelay} seconds to keep it, or a crash loses what is at stake.`,
    },
    {
      title: 'Repeats',
      text: `Doing the same trick again pays ${repeats}, then ${drop}% less each time. Ride to new ground or finish a lap to freshen it up.`,
    },
    {
      title: 'Landings',
      text: `Tricks from a jump pay ${SCORING.landingMin}x for a rough landing up to ${SCORING.landingMax}x for a smooth, straight one.`,
    },
    {
      title: 'Laps',
      text: `${number(SCORING.finishRep)} rep to finish, up to +${number(SCORING.speedRep)} for a fast time, +${number(SCORING.noCrashRep)} with no crash, and +${number(SCORING.bestLapRep)} for a new best lap.`,
    },
  ];
}

/** Plain data for the Tricks page, with button names from the active pad and layout. */
export function tricksGuide(labels: readonly string[], preset: PadPresetName): TricksGuide {
  const how = howMap(labels, preset);
  return {
    groups: GROUPS.map((g) => ({
      title: g.title,
      tricks: g.ids.map((id) => ({
        id,
        name: TRICKS[id].name,
        pays: paysText(TRICKS[id]),
        how: how[id],
      })),
    })),
    rules: scoringRules(),
  };
}

/** Menu page listing every trick, what it pays, and how to do it. */
export function tricksPage() {
  const node = el('div', { class: 'page', 'data-test': 'tricks-page' });
  let shown = '';
  return {
    node,
    update(labels: readonly string[], preset: PadPresetName): void {
      const key = `${labels.join()}|${preset}`;
      if (key === shown) return;
      shown = key;
      const guide = tricksGuide(labels, preset);
      const rows = guide.groups.flatMap((g) => [
        el('tr', { class: 'tricks-group' }, el('th', { colspan: '3' }, g.title)),
        ...g.tricks.map((t) => el('tr', { 'data-trick': t.id },
          el('td', { class: 'trick-name' }, t.name),
          el('td', { class: 'trick-pays' }, t.pays),
          el('td', {}, t.how))),
      ]);
      node.replaceChildren(
        el('table', { class: 'controls tricks-table' },
          el('tr', {}, el('th', {}, 'Trick'), el('th', {}, 'Rep'), el('th', {}, 'How to do it')),
          ...rows),
        el('ul', { class: 'tricks-rules' },
          ...guide.rules.map((r) => el('li', {}, el('strong', {}, `${r.title}: `), r.text))),
      );
    },
  };
}
