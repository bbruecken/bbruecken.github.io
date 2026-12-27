/** The page's side of players kept by the host, against a small host in memory. */
import { describe, expect, it, vi } from 'vitest';
import { CareerStore } from '../src/progression/career-store.ts';
import { findPlayer, HostStore, ID_KEY, WHO_KEY, type Ask, type Player } from '../src/ride/player-store.ts';

function small() {
  const players = new Map<string, Player>();
  let down = false;
  const ask: Ask = async (path, body) => {
    if (down) throw new Error('down');
    const ok = (b: unknown) => ({ status: 200, body: structuredClone(b) }), no = (status: number) => ({ status, body: null });
    if (path === '/players' && !body) return ok([...players.values()].map(({ id, name }) => ({ id, name })));
    if (path === '/players') {
      const p = { id: `id${players.size}`, name: (body as Player).name, born: 'b0', data: {} };
      players.set(p.id, p);
      return ok(p);
    }
    if (!body) return players.has(path.slice(11)) ? ok(players.get(path.slice(11))) : no(404);
    const b = body as { id: string; born: string; key: string; text: string; was?: string | null; name?: string }, p = players.get(b.id);
    if (!p) return no(404);
    if (p.born !== b.born) return no(410);
    if ('was' in b && (p.data[b.key] ?? null) !== b.was) return ok({ saved: false, now: p.data[b.key] ?? null });
    p.data[b.key] = b.text;
    if (b.name) p.name = b.name;
    return ok({ saved: true });
  };
  return { players, ask, down: (d: boolean) => (down = d), reset(id: string) { players.set(id, { ...players.get(id)!, born: `b${Math.random()}`, data: {} }); } };
}
const shelf = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

describe('players kept by the host', () => {
  it('asks once who plays, and remembers only the id', async () => {
    const h = small(), here = shelf(), choose = vi.fn(async (_: unknown, ask: Ask) => ((await ask('/players', { name: 'Ann' })).body as Player).id);
    const go = () => findPlayer(choose, { ask: h.ask, remembered: () => here, wait: async () => {} });
    expect((await go())!.player.name).toBe('Ann');
    expect((await go())!.player.name).toBe('Ann');
    expect(choose).toHaveBeenCalledTimes(1);
    expect([...here.m]).toEqual([[ID_KEY, 'id0']]);
    h.players.clear();
    await go();
    expect(choose, 'taken off the list').toHaveBeenCalledTimes(2);
  });

  it('leaves everything in the browser where the host keeps no players, and never starts empty when it is only slow', async () => {
    const choose = vi.fn(), options = { remembered: shelf, wait: async () => {} };
    expect(await findPlayer(choose, { ...options, ask: async () => ({ status: 404, body: null }) })).toBeNull();
    await expect(findPlayer(choose, { ...options, ask: async () => ({ status: 500, body: null }) })).rejects.toThrow();
    expect(choose).not.toHaveBeenCalled();
  });

  it('sends changes, tries again when the host was away, and passes a new name on', async () => {
    const h = small(), { body } = await h.ask('/players', { name: 'Ann' }), again: (() => void)[] = [];
    const s = new HostStore(body as Player, h.ask, () => {}, (f) => again.push(f));
    h.down(true);
    s.setItem('moto.a', '1');
    s.setItem('moto.b', '2');
    await settle();
    expect(h.players.get('id0')!.data).toEqual({});
    h.down(false);
    again.shift()!();
    await settle();
    expect(h.players.get('id0')!.data).toEqual({ 'moto.a': '1', 'moto.b': '2' });
    s.setItem(WHO_KEY, '{"name":"Anna"}');
    await settle();
    s.setItem(WHO_KEY, '{"name":"Rider"}');
    await settle();
    expect(h.players.get('id0')!.name).toBe('Anna');
  });

  it('adds up a career ridden on two computers', async () => {
    const h = small(), { body } = await h.ask('/players', { name: 'Ann' });
    const open = () => new CareerStore(new HostStore(structuredClone(body) as Player, h.ask, () => {}).keeper(), { later: () => {} });
    const a = open(), b = open();
    await settle();
    a.award(100);
    await settle();
    b.award(50);
    await settle();
    await a.refresh();
    expect(a.profile.rep).toBe(150);
    expect(b.profile.rep).toBe(150);
  });

  it('after a reset an open page saves nothing old, and starts again once', async () => {
    const h = small(), { body } = await h.ask('/players', { name: 'Ann' }), begin = vi.fn();
    const s = new HostStore(body as Player, h.ask, begin), career = new CareerStore(s.keeper(), { later: () => {} });
    career.award(100);
    await settle();
    h.reset('id0');
    career.award(100);
    s.setItem('moto.ride.best', '{}');
    await settle();
    expect(h.players.get('id0')!.data).toEqual({});
    expect(begin).toHaveBeenCalledTimes(1);
  });
});
