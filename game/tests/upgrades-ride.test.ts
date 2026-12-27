/** Bikes with every upgrade on the real maps: they get round, jump no worse and are quicker than in stock. */
import '../src/ride/same-math.ts';
import { afterAll, expect, test } from 'vitest';
import { BIKES_IN_ORDER } from '../src/garage/choice.ts';
import { city } from '../src/maps/city.ts';
import { desert } from '../src/maps/desert.ts';
import { national } from '../src/maps/national.ts';
import { supercross } from '../src/maps/supercross.ts';
import { BRISK, rideMap, type Manner } from './maps-rider.ts';
import { FULL } from './sim-rider.ts';

const MODES = [0.25, 0.5, 1];
const measured: string[] = [];
afterAll(() => console.log(['Laps, stock and upgraded:', ...measured].join('\n  ')));

/** Uses what the bike has: as fast as it goes on a straight, and brakes late for it. */
const PUSHING: Manner = { ...BRISK, top: 40, slowing: 5 };

test.each([['city', city], ['desert', desert], ['national', national], ['supercross', supercross]] as const)('%s: every upgraded bike gets round, sooner than in stock', (name, build) => {
  const built = build();
  BIKES_IN_ORDER.forEach((id, i) => {
    const assist = MODES[(i + name.length) % 3]!;
    const [stock, full] = [rideMap(built, id, PUSHING, assist), rideMap(built, id + FULL, PUSHING, assist)];
    measured.push(`${name}, ${id}, assist ${assist}: ${stock.time} ${stock.crash ?? ''} ${full.time} ${full.crash ?? ''}`);
    expect(full.crash, `${id}, assist ${assist}`).toBeNull();
    expect(full.laps, id).toBe(1);
    expect(full.time, `${id}, assist ${assist}`).toBeLessThan(stock.time);
  });
}, 120_000);
