# Motocross game: architecture and build plan

Descenders' structure (short runs, tricks, rep, unlocks) with dirt bikes whose
handling comes from simulated forces, in the direction of MX Bikes. Gas and
electric bikes, with component upgrades that change how the bike performs.

Status: approved, in progress. Numbers marked *(start)* are first guesses to be tuned.

## 1. Decisions

| Area | Choice | Why | What we give up |
|---|---|---|---|
| Platform | Browser, desktop first, keyboard + gamepad | Runs from a link, and agents can build and test all of it in a headless container | Peak graphics and native force feedback |
| Language and build | TypeScript, Vite, Vitest, Playwright | Typed contracts let agents work in parallel | – |
| Graphics | Three.js, WebGL2 renderer | Mature, small, easy to test headless | Custom shaders need porting if we later move to WebGPU |
| Rigid bodies and collision | Our own code (was Rapier) | Tested as accurate for one bike, and it reads the terrain directly. Rapier stays the fallback for ragdolls or bikes that collide | – |
| Bike dynamics | Our own code | This is the game's feel, and no library provides it | The largest risk in the project (see section 3) |
| Saves | Local, versioned JSON | No server needed | Rep can be edited by players, so no trusted global leaderboard |

**When to choose differently:** if the real target is MX Bikes-level realism,
large online races or a Steam release, use Unity or Unreal from the start.
Section 4's design would carry over; the code would not.

### What was tested before choosing

Throwaway tests in the development container, 2026-12-23:

- Rapier in Node, 512×512 terrain grid, one body and two wheel raycasts at
  240 steps/s: median 0.01–0.02 ms per step, against 4.2 ms available. Two runs
  ended at the same position. Rotation was locked and there was no tyre model,
  so this shows that there is room in the budget, not that a bike works.
- Three.js in headless Chromium renders and takes screenshots, but on a software
  renderer (49 ms for a simple 131k-triangle scene at 720p). Agents can check
  **what** is drawn there. Frame rate has to be checked on a real GPU.

## 2. Architecture

```
input ──► sim (fixed 240 Hz) ──► telemetry + events ──┬─► tricks ─► rep ─► unlocks
             ▲                        │                └─► audio, HUD
             │                        ▼
   resolved bike spec          render (display rate, interpolated)
             ▲
   base bike + upgrades fitted ◄── garage ◄── inventory ◄── unlocks
```

Rules that keep the parts independent:

1. `sim`, `tricks` and `progression` never import Three.js or touch the DOM.
   They run in Node, so they can be tested without a browser.
2. Data flows one way. Rendering reads the simulation and never changes it.
3. Upgrades never add special cases to the physics. A pure function turns
   *base bike + upgrades* into a `BikeSpec`, and the sim only sees the result.
4. Bikes, upgrades, tricks, levels and rewards are data files, checked on load.
5. All randomness is seeded, so any run or track can be reproduced in a test.

```
game/
  src/contracts/     shared types; changed only by the lead
  src/sim/           chassis, suspension, tyres, rider, assists
  src/sim/powertrain/  gas and electric
  src/track/         seeded track generation, terrain heights, surfaces
  src/tricks/        trick detection, combos
  src/progression/   rep, levels, rewards, saves
  src/garage/        upgrades, spec resolution
  src/render/  src/audio/  src/ui/  src/input/
  data/              bikes, upgrades, tricks, levels
  tests/             unit, physics scenarios, browser
```

## 3. Physics

**Model.** Bike and rider are one rigid body with a movable rider mass. Each
wheel is a sprung contact point found by a shape or ray query against the
terrain, not a jointed body; stiff joints at these forces tend to go unstable.

- **Suspension:** spring, separate compression and rebound damping, progressive
  bottom-out, anti-squat from chain force at the rear.
- **Tyres:** longitudinal and lateral grip from slip, sharing one friction
  limit, scaled by surface (hardpack, loam, sand, mud, grass).
- **Wheel spin:** each wheel has its own rotation and inertia. Throttle and brake
  in the air therefore pitch the bike, as on a real one.
- **Rider:** a moving mass on sprung legs and arms, pushed forward/back and
  left/right by the player. This drives wheelies, preload, whips and landings.
- **Balance:** two wheels fall over unaided, so a controller applies limited
  steering and lean corrections. Its strength is the difficulty setting, from
  *Assisted* to *Sim*. It is a capped torque, so mistakes still cause crashes.
- **Controls:** gamepad first, with analog throttle, brakes, steering and rider
  lean passed through unrounded. Keyboard works too, with keys ramped smoothly.
- **Crash:** triggered by impact force, rider contact or tip-over angle, then a
  ragdoll and a quick respawn.

**Gas and electric** share one interface: controls and wheel speed in, wheel
torque out.

| | Gas | Electric |
|---|---|---|
| Torque | Curve with a power band | Full from zero, falling off at constant power |
| Drivetrain | Clutch, 5 gears, stall, flywheel | Single gear, no clutch |
| Off throttle | Engine braking | Adjustable regen |
| Limits | Rev limiter, being in the wrong gear | Battery charge and heat reduce power |
| Character | Harder to ride, higher top speed | Easier launch, heavier, quiet |

**Handling target (owner's choice):** default handling closer to MX Bikes than to
Descenders. The rider's weight is a full-time control on the right stick, preload
and body position matter, slides and front-end washouts are possible, and mistakes
cause crashes. Assist can be raised for learners.

**Main risk: feel.** Tests can show that a bike is stable and plausible but not
that it is fun. So the bike is built on a plain grey test track before any art,
and you ride it and approve it before other work depends on it.

## 4. Rep and progression (in the game)

**A run** is a lap. Rep comes from speed round the track and body position first, then
from tricks. Nothing is taken away for leaning too far or braking hard. It counts on every
map, alone and in a room, never from a replay.

**Riding well** (`src/tricks/style.ts`)

- *Fast corner:* paid by the angle turned and by speed, from 22 km/h up. The body in the right
  place (outside in a flat corner, along with a berm: what the controller buzzes for) pays
  nearly three times as much as leaving it still.
- *Clean landing:* after half a second in the air or more; half as much again if the body was used.
- Each corner and landing pays once in each place until a lap is done. Turning past 200 degrees is
  a circle and pays no more.
- *Lap:* 200, up to 200 more against par time, 100 without a crash, 150 for beating your best.
  Only a lap begun at or behind the start line counts, not one from a practice spot.
- Trick repeats (below) are eased by one step for every 120 m of new ground, so roaming pays and
  one spot does not.

**Combos**

- Tricks go into a *pending* pot. Riding away cleanly for 1.5 s *(start)* banks it.
- Each different trick in a combo adds ×0.5, to a maximum of ×5 *(start)*.
- Repeating a trick in the same run pays 100%, 70%, 50%, 30%, then a fifth less each
  time *(start)*, so no loop pays forever. Finishing the lap clears this; abandoning
  it does not, or restarting after one big trick would pay best.
- A crash loses the pending pot. Banked rep is never taken away.
- Landing quality (angle, sideways slip, suspension bottom-out) scales that jump's
  tricks from ×0.5 to ×1.5 *(start)*. It does not scale the whole pot, or a string
  of small perfect hops would multiply it without limit.

**Trick list, first version:** air time, wheelie, stoppie, whip, scrub, backflip,
frontflip, 360, no-hander, no-footer, superman, drift, plus combinations.

**Levels.** Total rep needed for level *L* is `350 × (L − 1)^2.3` *(start)* up to level 6; from there each
level costs 80 more than the one before. The top level is 110.

| Level | 2 | 5 | 10 | 18 | 37 | 60 | 86 | 110 |
|---|---|---|---|---|---|---|---|---|
| Total rep | 350 | 8,490 | 37,740 | 88,700 | 230,250 | 440,240 | 728,580 | 1,042,740 |
| Hours of ordinary riding | | 0.2 | 0.7 | 1.7 | 4.5 | 8.6 | 14.2 | 20.3 |
| New bike | | | | Electric MX | 250 | 450 | Electric Pro | |

A first lap should come close to level 2. Rep is never spent. The hours are measured with the scripted riders of
the map tests on four tracks (`tests/rep-pace.test.ts`), with a crash every 25 s: 20 minutes at ordinary lap
times reach level 6, then there is a level every 6 to 15 minutes. A very careful rider
reaches level 3 in 20 minutes, a clean and fast one takes two thirds of the time. Real people have not been measured yet.

**Upgrade paths** (`data/upgrades.json`, `src/progression/upgrades.ts`). Every bike has seven paths of three
stages, 21 upgrades: engine, exhaust and intake, clutch and drivetrain (gas) or motor, controller, battery
(electric); suspension, tires, brakes, frame and wheels. Stages come in order. The data gives for each bike what a
whole path is worth; the stages bring 40, 72 and 100 % of it, so a new bike soon catches up. Nothing gets
worse with any stage: the data check refuses it. An upgrade belongs to the bike it was earned for.

| Bike | Power, hp | Weight, kg | 0 to 100 km/h, s | Top speed, km/h |
|---|---|---|---|---|
| 125 | 38 → 42 | 94 → 88 | 4.7 → 4.1 | 109 → 113 |
| Electric MX | 40 → 43 | 112 → 102 | 4.4 → 3.8 | 114 → 119 |
| 250 | 44 → 50 | 104 → 98 | 4.4 → 3.9 | 121 → 126 |
| 450 | 57 → 65 | 110 → 102 | 4.0 → 3.5 | 136 → 141 |
| Electric Pro | 58 → 67 | 122 → 109 | 3.6 → 3.2 | 124 → 130 |

All of them: 8 to 9 % more grip, 30 % more brake for the same squeeze, and landings taken a third better.
More grip or less weight than that, and a rider doing everything wrong at 95 km/h in the city sometimes loops out.
`UPGRADED=1 npx vitest run tests/sim-*.test.ts` runs the handling tests with every bike complete; a few
limits set for stock bikes are then missed by a little.

**Challenges** (`data/challenges.json`, `src/progression/challenges.ts`). Each track owns one path, and three challenges
there earn its three stages: finish under a relaxed time, a trick that suits the track, finish under a fast time.

| Track | Path (gas / electric) | Trick |
|---|---|---|
| Test track | drivetrain / battery | no-footer, 0.5 s |
| Pine Ridge | tires | drift, 1.5 s |
| Stadium Cross | suspension | whip |
| Dust Bowl | engine / motor | backflip |
| Concrete City | frame and wheels | wheelie, 5 s |
| Snowline | brakes | stoppie, 1.5 s |
| Iowa | exhaust / controller | superman, 0.5 s |

They are done for the bike being ridden, each with its own times, in any order, once: whichever is done brings the next
missing stage. Only in Career, on full laps timed from the start line, in every ride mode, alone or in a room. A trick
counts when its combo is kept. The easy time is 1.35 times that of an ordinary scripted rider on the stock bike; the
fast one is about a good lap of the people who play: they need 0.7 of the time of the hardest-riding script *(start)*. `tests/challenges-ride.test.ts` rides them.
A stage earned goes on the bike at the next start, so that the lap or race under way still counts. What was done is
kept among the items (`won/bike/path/map/challenge`), as an older page in another tab hands on every id there;
stages are counted from that, so copies of a career add up.

**Rewards.** Levels give bikes, at the levels above, and on every second level a look, chosen by rarity, until all are
owned; the top level has one of its own. Other levels give nothing and are passed over. Offers depend only on seed,
level and what is owned, so they cannot be re-rolled. There is no paid currency. Levels once gave upgrades: those
owned stay, and levels reached before the change but not claimed still bring their pick of three.

**Settings** are taste, free on every bike and combine with the stages: gearing (short, standard, tall), suspension feel (soft,
standard, firm), tire type (all-round, hardpack, sand, mud).

**Career and Open garage.** Career is the game, for everyone: only earned bikes can be ridden, always with every stage
earned. The Open garage has every bike, each path at any stage; challenges do not count there. Rep and rewards count in both. Those with
settings from before careers see a line that says so until level 2 is claimed. Laps with anything fitted or set have a best time and ghost of their own,
apart from those of the bike as it comes. A lap on which bike, upgrades or settings were changed is not timed.
Recordings hold what was fitted (`config.parts`).

**Saving.** The whole career is one versioned JSON document (`src/progression/career.ts`) behind a small
interface that may answer late or fail (`src/progression/keeper.ts`: load, save-if-unchanged, set
aside). The browser is the only keeper so far; a home server can be another. Rep is noted per visit
(one opening of the page), and a visit only adds to its own number. Two copies are joined by taking the
larger number of each visit, the items of both, and the garage changed most often. Two different
careers are not mixed: the kept one stays and gets this visit's rep and items.

Descenders' unlocks are mostly cosmetic; ours make the bikes better, so veterans are faster. Times are
therefore compared per bike, stock and changed apart.

## 5. Tracks and graphics

- **Track:** a seeded path is laid out, shaped into terrain, then given jumps,
  berms, whoops and ruts. Jump gaps are sized from the speed the bike can really
  reach, and a simulated rider must finish a track before it is offered.
- **One height source** feeds both physics and graphics, so wheels never float
  or sink. Finer ruts are visual only at first.
- **Look:** stylised rather than photoreal. Clean shapes, strong light and
  shadow, fog, dust and roost particles. Achievable without an art team.
- **Assets:** original or CC0 only, with a licence list. No real bike brands.
- **Budget:** 60 fps at 1080p on a mid-range laptop GPU, under 300 draw calls,
  under 1M triangles, first load under 25 MB *(start)*.

## 6. Milestones

Each ends in something you can open and judge.

| # | Result | Done when |
|---|---|---|
| M0 | Project skeleton, contracts, automated checks | An empty scene runs; type, test and build checks pass |
| M1a | Rep system | Scripted runs give the exact expected rep, levels and items; saves survive reload and version change; a debug page lets you play with it |
| M1b | Rideable bike on a grey test track, gas and electric | Physics scenarios pass, and **you approve the feel** |
| M2 | Joined up: ride, trick, crash, earn rep, unlock, fit a part | A full loop works in the browser, and a fitted part measurably changes the bike |
| M2b | Local network play | Two browsers join one host and ride together; you confirm it across two real computers |
| M3 | Generated tracks, first biome | 100 seeds are completed by the simulated rider |
| M4 | Art, audio, particles, menus | Frame rate confirmed on your machine |
| M5 | Content and balance | Simulated careers match the intended level pace |

M1a and M1b run at the same time. Replays, mobile and a track editor are out of
scope until M5.

### Multiplayer: local network (M2b, after the full single-player loop)

One computer on the network hosts; the others open its address in a browser.
Nothing is public and there is no hosting bill.

- **Host:** one Node command that serves the built game and relays players over
  WebSockets. Only the host needs Node installed.
- **First version:** everyone rides the same track and sees each other, without
  collisions. Each player's browser simulates its own bike and sends its position.
- **Later, if wanted:** bikes that collide, with the host running the physics. This
  is much more work, though low network lag makes it easier than over the internet.
- **Rep** stays in each player's own browser. Fine among people who know each other.
- **To settle by testing:** some browsers only allow gamepads on secure pages, so
  the host may need a local HTTPS certificate that joining computers accept. The
  host's firewall may also have to allow the port.

The design already allows for it: the sim has no graphics in it and runs in Node,
ticks are fixed, control goes through one small `RiderInput`, and tracks rebuild
from a seed.

## 7. Working with multiple agents

**Roles**

- **Lead** (main session): writes contracts, assigns work, merges, reports to you.
- **Models:** Sonnet for well-defined work (UI, data, powertrain formulas); the
  stronger model for bike dynamics and verification.
- **Builders:** one per folder, each in its own git worktree. A builder edits only
  its own folder and asks the lead for contract changes.
- **Verifiers:** separate agents that did not write the code. They get the
  requirement and the code but not the builder's reasoning, and must try to break it.

| Wave | Parallel builders | Verifier's focus |
|---|---|---|
| 1 (M0) | Lead only | – |
| 2 (M1) | Rep lab page · Bike dynamics · Powertrains and garage · Input | Rep exploits, lost or corrupted saves; energy gain, instability |
| 3 (M2) | HUD and garage UI · Integration | Full loop in a real browser |
| 4 (M3–M4) | Tracks · Rendering · Audio | Impossible tracks, draw-call budget, screenshots |

At most four builders at once: beyond that, merging costs more than it saves.

**A task is finished only when all of these hold**

1. Type check, lint, unit tests and build pass from a clean checkout.
2. A verifier has confirmed each acceptance point with evidence (test output,
   numbers or a screenshot).
3. Tests were not weakened to pass; the verifier reads test changes first.
4. The lead has run the merged result.

**Physics scenarios** (run in Node on every change): settles at rest without
jitter; coasting never gains energy; 0–60 km/h time, top speed and braking distance
in range; a 20 m jump matches the expected arc; throttle and brake pitch the bike
the correct way in the air; survives whoops at speed; no invalid numbers after 10
minutes of random input; same input gives the same result.

**What agents cannot judge:** handling feel, whether it is fun, and real frame rate.
Those are your calls at M1b and M4.

## 8. This repository

- The game lives in `game/`. The existing root files stay as they are.
- `.well-known/appspecific/com.tesla.3p.public-key.pem` must stay reachable at its
  current URL. Any deployment we add has to include it and be checked for it,
  since dot-folders are easily dropped from build uploads.
- The repository is public, so all code and assets will be too.
- Nothing goes live until you say so.
