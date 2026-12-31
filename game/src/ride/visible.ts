/** What fitted upgrades and settings show on the bike, and how that packs for the other players. */
import type { Fitted } from '../contracts/upgrades.ts';
import { BIKES } from '../garage/bikes.ts';
import { STOCK, type PackShape, type PipeShape, type RotorShape, type SpokeSet, type Style, type Tread } from '../render/style.ts';

/** Option ids of settings that change how the bike looks; unknown ids change nothing. */
const TREADS: Readonly<Record<string, Tread>> = {
  all: 'knobs',
  loam: 'knobs',
  hardpack: 'blocks',
  street: 'blocks',
  sand: 'paddle',
  mud: 'spikes',
};
const PIPES: Readonly<Record<string, PipeShape>> = {
  standard: 'stock',
  torque: 'torque',
  screamer: 'screamer',
};
const WHEEL_SETS: Readonly<Record<string, SpokeSet>> = {
  standard: 'stock',
  race: 'race',
  rally: 'rally',
};
const PACKS: Readonly<Record<string, PackShape>> = {
  standard: 'stock',
  sprint: 'sprint',
  long: 'long',
};

/** Colors used by upgraded parts when no chosen look paints over them. */
export const WORKS_PIPE = 0xb8a389;
export const GOLD_FORK = 0xc9983a;
export const LIGHT_HUB = 0xe0b55c;

const lookup = <T>(table: Readonly<Record<string, T>>, value: unknown): T | undefined =>
  typeof value === 'string' && Object.hasOwn(table, value) ? table[value] : undefined;

const stageOf = (fitted: Fitted, path: string): number => {
  const v = fitted[path];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};

/** Turns fitted upgrades and settings into visible bike style changes. */
export function partsSeen(bike: string, fitted: Fitted): Partial<Style> {
  const out: Partial<Style> = {};
  const electric = BIKES.get(bike)?.powertrain.kind === 'electric';

  const tread = lookup(TREADS, fitted.tread);
  if (tread && tread !== STOCK.tread) out.tread = tread;

  const brakes = stageOf(fitted, 'brakes');
  if (brakes >= 3) out.rotors = 'wave';
  else if (brakes >= 2) out.rotors = 'big';

  const suspension = stageOf(fitted, 'suspension');
  if (suspension >= 2) out.reservoir = true;
  if (suspension >= 3) out.fork = GOLD_FORK;

  if (!electric) {
    const pipe = lookup(PIPES, fitted.pipe);
    if (pipe && pipe !== STOCK.pipeShape) out.pipeShape = pipe;
    const exhaust = stageOf(fitted, 'exhaust');
    if (exhaust >= 2) out.pipe = WORKS_PIPE;
    if (exhaust >= 3) out.pipeCap = true;
  }

  const spokeSet = lookup(WHEEL_SETS, fitted['wheel-set']);
  if (spokeSet && spokeSet !== STOCK.spokeSet) out.spokeSet = spokeSet;

  if (stageOf(fitted, 'steering') >= 3) out.damper = true;

  if (electric) {
    const pack = lookup(PACKS, fitted.pack);
    if (pack && pack !== STOCK.pack) out.pack = pack;
  }

  if (stageOf(fitted, 'chassis') >= 2) out.hub = LIGHT_HUB;

  return out;
}

/** Leaves out upgrade visuals that a chosen look already hides. */
export function unhiddenParts(seen: Partial<Style>, over: Partial<Style>): Partial<Style> {
  const out: Partial<Style> = { ...seen };
  if (over.tread !== undefined) delete out.tread;
  if (over.fork !== undefined) delete out.fork;
  if (over.hub !== undefined) delete out.hub;
  if (over.pipe !== undefined) delete out.pipe;
  if (over.pipeShape !== undefined) {
    delete out.pipeShape;
    delete out.pipeCap;
  }
  return out;
}

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ROTOR_LIST: readonly RotorShape[] = ['stock', 'big', 'wave'];
const SPOKE_LIST: readonly SpokeSet[] = ['stock', 'race', 'rally'];
const PACK_LIST: readonly PackShape[] = ['stock', 'sprint', 'long'];
const TREAD_LIST: readonly Tread[] = ['knobs', 'paddle', 'blocks', 'spikes'];
const PIPE_LIST: readonly PipeShape[] = ['stock', 'torque', 'screamer'];
const RADICES = [ROTOR_LIST.length, 2, SPOKE_LIST.length, 2, PACK_LIST.length, TREAD_LIST.length, 2, 2, PIPE_LIST.length, 3, 2] as const;
const MAX_PACK = RADICES.reduce((a, b) => a * b, 1);

/** Packs visible upgrade changes into 2 to 3 base-62 characters, or empty if stock. */
export function packParts(seen: Partial<Style>): string {
  const pipe = seen.pipeShape === 'torque' || seen.pipeShape === 'screamer' ? seen.pipeShape : 'stock';
  const values = [
    Math.max(0, ROTOR_LIST.indexOf(seen.rotors ?? 'stock')),
    seen.reservoir ? 1 : 0,
    Math.max(0, SPOKE_LIST.indexOf(seen.spokeSet ?? 'stock')),
    seen.damper ? 1 : 0,
    Math.max(0, PACK_LIST.indexOf(seen.pack ?? 'stock')),
    Math.max(0, TREAD_LIST.indexOf(seen.tread ?? 'knobs')),
    seen.fork === GOLD_FORK ? 1 : 0,
    seen.hub === LIGHT_HUB ? 1 : 0,
    Math.max(0, PIPE_LIST.indexOf(pipe)),
    seen.pipeCap ? 2 : seen.pipe === WORKS_PIPE ? 1 : 0,
    seen.stabilizers ? 1 : 0,
  ] as const;
  let n = 0;
  for (let i = values.length - 1; i >= 0; i--) n = n * RADICES[i]! + values[i]!;
  if (n === 0) return '';
  let out = '';
  for (let x = n; x > 0; x = Math.floor(x / 62)) out = B62[x % 62]! + out;
  return out.padStart(2, '0');
}

/** Reads a packed code (without its leading kind letter); any garbage gives stock. */
export function unpackParts(payload: string | undefined): Partial<Style> {
  if (!payload || payload.length < 2 || payload.length > 4) return {};
  let n = 0;
  for (let i = 0; i < payload.length; i++) {
    const d = B62.indexOf(payload[i]!);
    if (d < 0) return {};
    n = n * 62 + d;
  }
  if (n <= 0 || n >= MAX_PACK) return {};
  const digits: number[] = [];
  for (const r of RADICES) {
    digits.push(n % r);
    n = Math.floor(n / r);
  }
  const out: Partial<Style> = {};
  const rotors = ROTOR_LIST[digits[0]!]!;
  if (rotors !== 'stock') out.rotors = rotors;
  if (digits[1] === 1) out.reservoir = true;
  const spokeSet = SPOKE_LIST[digits[2]!]!;
  if (spokeSet !== 'stock') out.spokeSet = spokeSet;
  if (digits[3] === 1) out.damper = true;
  const pack = PACK_LIST[digits[4]!]!;
  if (pack !== 'stock') out.pack = pack;
  const tread = TREAD_LIST[digits[5]!]!;
  if (tread !== 'knobs') out.tread = tread;
  if (digits[6] === 1) out.fork = GOLD_FORK;
  if (digits[7] === 1) out.hub = LIGHT_HUB;
  const pipeShape = PIPE_LIST[digits[8]!]!;
  if (pipeShape !== 'stock') out.pipeShape = pipeShape;
  if (digits[9]! >= 1) out.pipe = WORKS_PIPE;
  if (digits[9] === 2) out.pipeCap = true;
  if (digits[10] === 1) out.stabilizers = true;
  return out;
}
