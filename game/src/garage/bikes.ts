import rawBikes from '../../data/bikes.json';
import type { BikeSpec, Surface } from '../contracts/bike.ts';
import { ITEMS } from '../progression/catalog.ts';

const SURFACES: readonly Surface[] = ['hardpack', 'loam', 'sand', 'mud', 'grass', 'concrete'];

/** Checks bike data once at start-up, so a bad entry fails loudly. */
export function parseBikes(raw: unknown): BikeSpec[] {
  if (!Array.isArray(raw)) throw new Error('bikes: expected a list');
  const seen = new Set<string>();
  for (const b of raw as BikeSpec[]) {
    const fail = (why: string): never => {
      throw new Error(`bike "${String(b?.id)}": ${why}`);
    };
    const positive = (v: unknown, what: string) => {
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) fail(`${what} must be a positive number`);
    };
    const optional = (v: unknown, what: string) => {
      if (v !== undefined) positive(v, what);
    };
    if (typeof b.id !== 'string' || typeof b.name !== 'string') fail('missing id or name');
    if (seen.has(b.id)) fail('duplicate id');
    seen.add(b.id);
    for (const k of ['mass', 'riderMass', 'wheelbase', 'comHeight', 'comForward', 'stability'] as const) positive(b[k], k);
    if (b.comForward >= 1) fail('comForward must be below 1');
    for (const end of ['front', 'rear'] as const) {
      const { suspension, wheel } = b[end] ?? fail(`missing ${end}`);
      for (const k of ['travel', 'springRate', 'compression', 'rebound', 'bottomOutRate'] as const)
        positive(suspension?.[k], `${end} ${k}`);
      optional(suspension?.sharpDamping, `${end} sharpDamping`);
      for (const k of ['radius', 'inertia', 'brakeTorque'] as const) positive(wheel?.[k], `${end} ${k}`);
      optional(wheel?.rolling, `${end} rolling`);
      for (const s of SURFACES) positive(wheel.grip?.[s], `${end} grip ${s}`);
    }
    const p = b.powertrain ?? fail('missing powertrain');
    const item = ITEMS.find((i) => i.id === b.id);
    if (item?.type !== 'bike') fail('no matching bike item');
    else if (item.powertrain !== p.kind) fail('powertrain differs from the item');
    if (p.kind === 'gas') {
      for (const k of ['idleRpm', 'limitRpm', 'stallRpm', 'inertia', 'engineBraking', 'clutchCapacity', 'throttleResponse'] as const)
        positive(p[k], k);
      if (!(p.stallRpm < p.idleRpm && p.idleRpm < p.limitRpm)) fail('need stallRpm < idleRpm < limitRpm');
      if (!Array.isArray(p.torqueCurve) || p.torqueCurve.length < 2) fail('torqueCurve needs two points');
      p.torqueCurve.forEach(([rpm, torque], i) => {
        positive(rpm, 'curve rpm');
        positive(torque, 'curve torque');
        if (i > 0 && rpm <= p.torqueCurve[i - 1]![0]) fail('curve rpm must rise');
      });
      if (!Array.isArray(p.gears) || p.gears.length === 0) fail('needs gears');
      p.gears.forEach((g, i) => {
        positive(g, 'gear');
        if (i > 0 && g >= p.gears[i - 1]!) fail('gear ratios must fall');
      });
    } else if (p.kind === 'electric') {
      for (const k of ['peakTorque', 'peakPower', 'limitRpm', 'gear', 'inertia', 'regenTorque', 'batteryEnergy', 'heatRate', 'throttleResponse'] as const)
        positive(p[k], k);
      optional(p.throttleCurve, 'throttleCurve');
    } else fail('unknown powertrain');
  }
  for (const i of ITEMS) if (i.type === 'bike' && !seen.has(i.id)) throw new Error(`bikes: no data for "${i.id}"`);
  return raw as BikeSpec[];
}

export const BIKES: ReadonlyMap<string, BikeSpec> = new Map(parseBikes(rawBikes).map((b) => [b.id, b]));
