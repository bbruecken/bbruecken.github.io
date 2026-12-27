# Working on MotoX

For whoever continues the work, on any computer. This page is public: no names, addresses, rides or server names.

**Start here:** [IDEAS.md](IDEAS.md) (what is wanted and where it stands), [PLAN.md](PLAN.md), [SERVER.md](SERVER.md) (hosting at home), [game/BACKLOG.md](../game/BACKLOG.md) (technical notes).

## Setting up

Needs git, Node 22 or newer and Python 3.

```bash
cd game && npm ci && npm run check
```

`npm run check` is what GitHub runs on every push that touches `game/`. A red run sends mail, so run it first.
In parts, side by side: `npx vitest run --shard=1/12` and so on.

## Looking at the game

- `npm run host-kit` builds one file, `dist/host/motox.html`, with everything in it.
- `scripts/walk/run.sh solo` and `scripts/walk/run.sh together 8011` host it here and walk a browser through every page
  of the menu, with one and with two players. They need Playwright with Chromium. Anything after `ERR` or `FAILED` is a fault.
- A build is named after the hash of its script; the Development page shows it.

## Publishing

The hosts fetch `game/builds/MotoX.html` from the branch at each start. So:

1. `npm run check`, then `npm run host-kit`.
2. Copy `dist/host/motox.html` to `game/builds/MotoX.html`.
3. Commit and push, and compare the file GitHub serves with the local one.

What is new goes in `CHANGES` in `game/src/ride/app.ts`, in a rider's words. `host.py` is not fetched: a server gets a new one with `git pull` and a restart.

## Rules that hold

- Never delete `.well-known` on `main`, and do not merge the game into `main` or publish it on the site unless asked.
- The game is for the home network only.
- The simulation (`src/sim`) runs at 240 steps a second and must give the same ride again from the same input: no DOM, no Three.js, no clock and no `Math.random` in it.
- No falling as a punishment for leaning or braking too hard. The right stick to the outside of the turn is rewarded. Hard knocks from other riders still put you down in Pro.
- Damage to the bike is for show. High graphics lose nothing visible without asking.
- American spelling in what players read ("tire", "color").
- Every idea goes into IDEAS.md with its status.
