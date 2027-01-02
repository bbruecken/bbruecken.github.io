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
- `node scripts/walk/look.cjs snowline high` rides one map and takes a picture, with draw calls and errors.
- A build is named after the hash of its script; the Development page shows it.

## Publishing

The hosts fetch `game/builds/MotoX.html` from the branch at each start. So:

1. `npm run check`, then `npm run host-kit`.
2. Copy `dist/host/motox.html` to `game/builds/MotoX.html`.
3. Commit and push, and compare the file GitHub serves with the local one.

What is new goes in `CHANGES` in `game/src/ride/app.ts`, in a rider's words. `host.py` is not fetched: a server gets a new one with `git pull` and a restart.

## The state of things

The branch is `claude/adoring-albattani-l0vhyu`. Everything built so far is merged there and published; nothing is half done.
All tests passed on it, and a fresh clone builds the very same page. New work goes on that branch. `main` is the owner's website.

Published last: electric bikes without charge and heat (recordings still have both columns, always 1 and 0). Before that: **Catch That Baby!**, the house game anew. `src/family/house.ts` is the contract all parts share (room layout, numbers, state); `rules.ts` the game and both
computer players (the parent is handed only what its screen shows: `sightOf`), `link.ts` the eleven bytes between two players, `room.ts` and `people.ts` what is seen, `hud.ts` the words.
The room stands 14 m before the porch (`roomAt`). With it new graphics, looks only: bike and rider, ground, light (`theme.ts` sets the light of four places over
their own files, see `lit()`), and water (`src/render/water.ts`; on Low and Medium it reads one wave pattern and has no wake).
Before that: tire stacks inside the corners stand 2.6 m clear of the lane. At 1.9 a leaning rider's head met them, which is worse than the bike doing so;
measured along real rides, as replays go their own way once anything differs.
Before that: whips and 360s come back on every bike, stock and complete (`tests/sim-spin.test.ts` rides both; a handling test on stock bikes alone missed it).
Before that: washing. `src/render/rinse.ts` keeps where a bike is clean in a grid round each bone; `src/family/grubby.ts` is the baby's dirt. Looks only: the sim knows nothing of it.
Before that: the tail whip is out, and a whip is on the right bumper with the left stick back (`'whip'` in `src/input/trick-hold.ts`: to the sim it is both sticks to one side).
Before that: feedback from the menu. Before that: Missouri's dog picks a rider (`Dog` in `src/ride/swings.ts`; each player's game works out for itself whom it goes for), its look is `src/render/places/missouri-dog.ts`.
Before that: Razorback (`src/maps/places/razorback.ts`), a first draft of the rough terrain track, and benches, planters and gate flags that break.
Before that: Missouri (`src/maps/places/missouri.ts`) and things that swing and knock you off (`src/ride/swings.ts`, told to the sim as a push), the
Grand Tour (`data/tour.json`, `src/progression/tour.ts`), the family game in the Iowa farmhouse (`src/family/`: `visit.ts` is the visit,
`link.ts` what two players tell each other inside the forty bytes of a rider's state, so the host needed no change), five air tricks and training wheels.
Before that: things on the five new maps are seen to break when hit (`src/render/stand-ins.ts`). Before that: a message in the menu when no controller is found (`noPad` in `game/src/ride/front.ts`), and room to land behind the volcano. Before that: the leaderboard (`game/src/ride/leaderboard.ts`; it reads what the host keeps of each player, so the host needed no change).
Before that: five big maps (`game/src/maps/places/`, their models in `game/src/render/places/`), lava that burns and the volcano jump
(`game/src/ride/lava.ts`, `game/src/render/fire.ts`), and the deeper garage of [GARAGE.md](GARAGE.md): twelve upgrade paths a bike, choices
(`game/data/upgrades.json`), and upgrades seen on the bike (`game/src/ride/visible.ts`). Before that: 68 new looks, Iowa, upgrades earned by
goals on the tracks, players kept on the server (see [SERVER.md](SERVER.md)).

A new map goes through the shared tests in `game/tests/map-suite.ts`, in a file of its own. Burning reaches the sim as a push, which
recordings keep, so a replay needs no eruption clock.

**Next, in this order:**

1. **The always-on host** on the home server ([SERVER.md](SERVER.md)). Another Claude there looks after that computer's network and
   services: agree with it on the service, the name, the proxy, backups and the firewall. Not every computer in the house can be on
   Tailscale, so the address has to work for those too, over HTTPS (a browser may keep the controller from a plain http page, and an
   installed app needs it). Suggested: the Tailscale certificate, an HTTPS proxy on the home network, and a name the home DNS knows.
   The firewall is opened for the home network only.
2. **An icon on each computer** (PWA): manifest, icons, full window. Needs the HTTPS address.
3. **One rider per computer**: the owner gives a name for each computer and the server keeps each one's career. `CareerKeeper` in
   `src/progression/keeper.ts` is made for a second, server-side kind; careers live in the browser today (`src/ride/browser-keeper.ts`).
   Everyone should use the one address from the start, or careers begin again there.
4. **Razorback**, the rough terrain track: a first draft is in the game. Talk it through with the owner after they have ridden it. The suspension itself was not changed.

## How the owner likes to work

- Plain words, short answers, no jargon. They ride, say "check", and expect the recordings to be read and the fault found and fixed
  without being asked to explain it.
- Fast rounds: publish as soon as it is tested, no repeated asking for approval. Ask only when it is truly their choice.
- Bigger jobs: one lead who plans, merges and publishes, with several agents side by side in their own worktrees, and a cheaper model
  for the easier ones. Usage limits are real: after a reset they say "go" and the work goes on.
- Every idea goes into [IDEAS.md](IDEAS.md) at once. "Just captured" means: do not start on it.
- Before anything on their own computers outside the game's folder: ask. Never ask for a password in the chat.
- Riding is with a PlayStation 4 controller, on Macs with Chrome.

## Reading rides

A host writes `recordings/net-<date_time>/`: `summary.txt` (who, frame rate, network), `index.txt` (one line a ride), `session.jsonl`
(events) and for each ride a `.txt` report and a `.json.gz`. The marks "felt wrong" and "felt good" (Triangle and Circle) come first.
`node scripts/replay.mjs <ride.json.gz>` runs a ride again exactly, `--against` compares it with the code as it is now: that is how a
fault is reproduced, turned into a test, and fixed. `node scripts/build-ids.mjs` tells which commit a recording's build came from.
Recordings are private and never go into this repository.

**Feedback** sent from the menu (`src/ride/feedback.ts`) is kept with each player on the host, under `moto.feedback`, with the map, the place and the
ride it is about. `node scripts/feedback.mjs <folder with players/> [since]` lists it. It is private too: only the idea itself goes into IDEAS.md.

## What was learned the hard way

- Browser tests of the host in a cloud container need `no_proxy=localhost,127.0.0.1,...` or the container's proxy cuts the connection.
- "Site can't be reached" from another Mac, though ping works: Chrome lacks the Local Network permission in macOS.
- The host program inside the Mac apps is a copy: a new `host.py` needs a new app or a `git pull`. An older one has no `/room`, and the page
  then shows only Join.
- Merging agents: `git merge-tree --write-tree --merge-base=<base> HEAD <theirs>`, check out the result without `game/builds`, then build.
  Leave `CHANGES` and `game/builds` to the lead.
- `UPGRADED=1 npx vitest run` rides every handling test on complete bikes. All but 6 pass; the misses are in BACKLOG.md.
- Headless browsers show what is drawn, not how fast: frame rates come from recordings on real computers. The last long session with
  two players held 60 frames a second with no network loss, on a build from before the newest features.
- Riders like the camera calm and slides longer than real. Leaning to the outside was too weak three times before it felt right.

## Rules that hold

- Never delete `.well-known` on `main`, and do not merge the game into `main` or publish it on the site unless asked.
- The game is for the home network only.
- The simulation (`src/sim`) runs at 240 steps a second and must give the same ride again from the same input: no DOM, no Three.js, no clock and no `Math.random` in it.
- No falling as a punishment for leaning or braking too hard. The right stick to the outside of the turn is rewarded. Hard knocks from other riders still put you down in Pro.
- Damage to the bike is for show. High graphics lose nothing visible without asking.
- American spelling in what players read ("tire", "color").
- Every idea goes into IDEAS.md with its status.
