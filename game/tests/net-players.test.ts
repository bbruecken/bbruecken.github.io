/** `host.py` keeping players: on disk, compared before saving, reset by hand while it runs. */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Player } from '../src/ride/player-store.ts';
import { PYTHON, folder, host, port, python, startHost } from './net-peer.ts';

const ask = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, body === undefined ? { headers } : { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, body: (r.ok ? JSON.parse(text) : null) as never };
};
const tool = (...args: string[]) => spawnSync(PYTHON, ['play/MotoX Host.app/Contents/Resources/players.py', folder, ...args], { encoding: 'utf8' });

describe.skipIf(!python)('host.py and its players', () => {
  beforeAll(() => startHost(['--idle', '0']), 20_000);
  afterAll(() => {
    host.kill();
    rmSync(folder, { recursive: true, force: true });
  });
  const add = async (name: string) => (await ask('/players', { name })).body as Player;

  it('adds players, each name once, and lists them', async () => {
    const ann = await add('  Ann \n Lee ');
    expect(ann).toMatchObject({ name: 'Ann Lee', data: {} });
    expect((await ask('/players', { name: 'ann lee' })).status).toBe(409);
    for (const bad of [{ name: ' ' }, { name: 5 }, [], 'nonsense']) expect((await ask('/players', bad)).status).toBe(400);
    expect((await ask('/players')).body).toEqual([{ id: ann.id, name: 'Ann Lee' }]);
  });

  it('keeps texts, and with `was` only if nobody else saved', async () => {
    const { id, born } = await add('Bo'), save = (more: object) => ask('/player', { id, born, key: 'moto.career', ...more });
    expect((await save({ text: 'one', was: null })).body).toEqual({ saved: true });
    expect((await save({ text: 'two', was: null })).body).toEqual({ saved: false, now: 'one' });
    expect((await save({ text: 'two', was: 'one' })).body).toEqual({ saved: true });
    expect((await save({ text: 'x', key: 'moto.net', name: 'Bob' })).body).toEqual({ saved: true });
    expect((await ask(`/player?id=${id}`)).body).toMatchObject({ name: 'Bob', data: { 'moto.career': 'two', 'moto.net': 'x' } });
    await save({ text: 'x', name: 'Ann Lee' });
    expect((await ask(`/player?id=${id}`)).body, 'a name in use').toMatchObject({ name: 'Bob' });
  });

  it('refuses what is not for it', async () => {
    const { id, born } = await add('Cy');
    for (const bad of ['../host', 'a'.repeat(32), '', `${id}\n`]) expect((await ask(`/player?id=${encodeURIComponent(bad)}`)).status, bad).toBe(404);
    for (const key of ['../x', 'other', 'moto.', 'moto.A', 5]) expect((await ask('/player', { id, born, key, text: '' })).status, String(key)).toBe(400);
    expect((await ask('/player', { id, born, key: 'moto.a', text: 'x'.repeat(201 * 1024) })).status).toBe(400);
    expect((await ask('/player', 'x'.repeat(500 * 1024))).status).toBe(413);
    for (const Origin of ['https://example.com', 'null', 'http://127.0.0.1:1']) expect((await ask('/players', undefined, { Origin })).status, Origin).toBe(403);
    expect((await ask('/players', undefined, { Origin: `http://127.0.0.1:${port}` })).status).toBe(200);
  });

  it('a file that cannot be read is an error, not an empty player', async () => {
    const { id } = await add('Di'), path = join(folder, 'players', `${id}.json`), text = readFileSync(path);
    writeFileSync(path, 'half a fi');
    expect((await ask(`/player?id=${id}`)).status).toBe(500);
    writeFileSync(path, text);
  });

  it('is reset by hand while running: one or all, kept aside, and an old page is told', async () => {
    const eve = await add('Eve'), flo = await add('Flo');
    const save = (p: Player) => ask('/player', { id: p.id, born: p.born, key: 'moto.career', text: p.name });
    await save(eve);
    await save(flo);
    expect(tool('reset', 'nobody').status).toBe(1);
    expect(tool('reset', 'eve').stdout).toContain('Eve: starts from zero');
    expect((await save(eve)).status).toBe(410);
    expect((await save(flo)).status).toBe(200);
    expect((await ask(`/player?id=${eve.id}`)).body).toMatchObject({ name: 'Eve', data: {} });
    const before = join(folder, 'players', 'before');
    expect(readdirSync(before).map((f) => (JSON.parse(readFileSync(join(before, f), 'utf8')) as Player).data)).toEqual([{ 'moto.career': 'Eve' }]);
    expect(tool('reset', '--everyone').status).toBe(0);
    expect((await save(flo)).status).toBe(410);
    expect(tool('remove', 'Flo').status).toBe(0);
    expect((await ask(`/player?id=${flo.id}`)).status).toBe(404);
    expect(tool('list').stdout).not.toContain('Flo');
  });
});
