import { expect, test } from 'vitest';
import { newCareer, writeCareer } from '../src/progression/career.ts';
import { board, everyone, placeOf } from '../src/ride/leaderboard.ts';

const rider = (id: string, rep: number, laps: Record<string, number>) => ({
  id, name: id, data: { 'moto.career': writeCareer({ ...newCareer(1), rep: { a: rep } }), 'moto.ride.best': JSON.stringify(laps) },
});

test('riders by rep, and one fastest lap a rider on each track, whatever the bike', () => {
  const b = board([
    rider('Ann', 100, { 'iowa/bike-gas-125': 80, 'iowa/bike-gas-450+parts': 70.5, 'pine-ridge/bike-gas-125': 90 }),
    rider('Bo', 9000, { 'iowa/bike-gas-250': 71 }),
    rider('Cy', 0, { 'iowa/bike-gas-250': 70.5, 'gone/bike-gas-125': 5, 'iowa/nobike': 3 }),
  ]);
  expect(b.riders.map((r) => [r.name, r.rep, r.records])).toEqual([['Bo', 9000, 0], ['Ann', 100, 2], ['Cy', 0, 1]]);
  expect(b.riders[0]!.level).toBeGreaterThan(b.riders[1]!.level);
  const iowa = b.tracks.iowa!;
  expect(iowa.map((r) => [r.name, r.time, r.bike, r.upgraded])).toEqual([
    ['Ann', 70.5, 'bike-gas-450', true], ['Cy', 70.5, 'bike-gas-250', false], ['Bo', 71, 'bike-gas-250', false]]);
  expect(iowa.map((_, i) => placeOf(iowa, i, (r) => r.time))).toEqual([1, 1, 3]);
  expect(b.tracks.snowline).toEqual([]);
});

test('new players and texts that make no sense count as nothing', () => {
  const b = board([{ id: 'x', name: 'New', data: {} }, { id: 'y', name: 'Odd', data: { 'moto.career': '{', 'moto.ride.best': 'null' } }]);
  expect(b.riders).toMatchObject([{ name: 'New', rep: 0, level: 1, records: 0 }, { name: 'Odd', rep: 0 }]);
});

test('someone who cannot be read is left out; a host that does not answer is an error', async () => {
  const ask = async (path: string) => (path === '/players' ? { status: 200, body: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] }
    : path.endsWith('a') ? { status: 200, body: rider('a', 5, {}) } : { status: 500, body: null });
  expect((await everyone(ask)).map((p) => p.id)).toEqual(['a']);
  await expect(everyone(async () => ({ status: 503, body: null }))).rejects.toThrow('503');
});
