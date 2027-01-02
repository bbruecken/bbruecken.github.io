# A deeper garage: design

> Since this plan, charge and heat (`batteryEnergy`, `heatRate`) have been taken out of the game. `data/upgrades.json` has the numbers that hold.

Built, with changes: the numbers that count are in `game/data/upgrades.json`, and what follows is the design it began from.
Bike weights and top speeds in it are from before the bikes were set further apart. Names of finishes must not be real brands.

## 1. What Exists Now — and Where It Is Thin

### Current Systems (Verified File & Line Map)

| Area | Files & Lines | What Exists Today |
|---|---|---|
| **Bikes** | [bikes.json], [bike.ts], [bikes.ts] | 5 bikes (`bike-gas-125` 94 kg, `bike-electric-mx` 112 kg, `bike-gas-250` 104 kg, `bike-electric-pro` 122 kg, `bike-gas-450` 110 kg). All 5 share identical stock tire grip tables and `stability: 1`. |
| **Upgrades & Settings** | [upgrades.json], [upgrades.ts], [progression/upgrades.ts], [resolve.ts] | 10 path definitions (3 gas-only, 3 electric-only, 4 shared) = **7 paths × 3 stages (21 linear upgrades) per bike**, with fixed stage shares `[0.4, 0.72, 1]`. Plus **3 free settings** (`gearing`, `springs`, `tread`) available from level 1. |
| **Track Challenges** | [challenges.json], [challenges.ts], [challenges-view.ts] | 7 tracks (`test-track`, `pine-ridge`, `stadium-cross`, `dust-bowl`, `iowa`, `city`, `snowline`), strictly **1 path per track per bike** (`parseChallenges` L32 checks `mine.length !== 1`). 3 challenges (`easy`, `trick`, `fast`) unlock stages 1–3 in any order. |
| **Progression & Cosmetics** | [items.json], [scoring.json], [levels.ts], [profile.ts], [career.ts] | Max level 110 (`350 × (L-1)^2.3` to level 6, then +80 rep/level). Bikes at levels `18, 37, 60, 86`; `livery-gold` at `110`. **56 cosmetics** across 12 `LOOK_SLOTS`; 19 are starters (`scoring.json` L26–33), leaving **36 random unlockables** + 1 milestone (`lookEvery: 2`). |
| **3D Bike & Rider Rendering** | [bike.ts], [bike-mesh.ts], [rider-mesh.ts], [bike-material.ts], [model-kit.ts], [decals.ts], [stickers.ts], [style.ts] | Each bike+rider is **1 `SkinnedMesh` + 1 `MeshStandardMaterial`** (`bikeMaterial`) = **1 draw call per rider**. Colors use `uTints[16]` (`TINT` 0–15). Graphics bake to one `1024×768` `CanvasTexture` (`SHEET` with 8 pages). Geometry swaps (`bars`, `guards`, `tread`) cache modular `BufferGeometry` pieces via `piece()` and merge with `joinShapes()`, keeping `SPARE = 10` idle combos. |
| **Multiplayer Look Sync** | [looks.ts], [host.py], [online.ts], [riders.ts] | Sent as `"1.<code1>.<code2>...r<1-999>"` (debounced `LOOK_SETTLES = 1200 ms`). Validated by `^[0-9A-Za-z.]{0,80}$` (**80-char max**) in both `looks.ts` L89 and `host.py` L256. `readLook` L103 deduplicates by first character `c[0]`. Up to `MOST_RIDERS = 7` remote riders. |
| **Garage & Customize UI** | [garage.ts], [upgrades-view.ts], [customize.ts], [menu.ts], [studio.ts] | Garage is a single tall scrolling sheet (modes, rewards, bikes, totals, 7 paths, 3 settings). Customize is a 400px side panel with 12 flat wrap tabs next to the `Studio` 3D turntable. `padNavigator` steps linearly through every visible button (`now ± 1`), with no `L1/R1` tabbing or 2D grid nav. |

### Where It Is Thin

1. **Upgrades have zero trade-offs.** `parsePaths` ([upgrades.ts]) forbids any stat from getting worse, and `fittedNow` ([choice.ts]) auto-equips the highest stage in Career. There is no build identity (torque vs. screamer pipe, light vs. heavy flywheel, sprint vs. long-range battery, flickable vs. planted chassis).
2. **Existing `BikeSpec` levers sit unused.**
   - `BikeSpec.stability` ([bike.ts]) is validated in `bikes.ts` L20 and **never read anywhere in `src/sim/`**.
   - `GasSpec.engineBraking`, `BikeSpec.wheelbase`, `comHeight`, `comForward`, `grip.loam`, `grip.grass`, and independent front/rear `brakeTorque` / `suspension` already work in `src/sim/`, yet no upgrade or setting touches them (`resolve.ts` forces `both(...)` on wheels and suspension).
   - `ElectricSpec.inertia` is validated in `bikes.ts` L49 but never read in [electric.ts].
3. **Zero visual feedback from performance upgrades.** Fitting big rotors, sand tires, factory forks, or a works pipe changes nothing on the 3D bike.
4. **Rider & bike customization is coarse.**
   - All rider gear is collapsed into one `gear` slot (`jersey` + `trousers`). Helmet shell borrows `TINT.jersey`, peak borrows `TINT.trim`, goggle lens (`0xd86a1c`), boots (`0xeeece6`), and gloves (`0x131416`) are hardcoded in [rider-mesh.ts].
   - Frame/swingarm (`0x8f959c`), engine covers (`0xb9bec4`), fork tubes (`0x101113`/`0xc9983a`), and electric fairing strips (`0xff6a10`) are hardcoded in [bike-mesh.ts].
   - `BikeModel.setLivery` ([bike.ts]) disposes and redraws the entire `1024×768` canvas even when only a `uTints` color changes.
5. **Cosmetic progression dries up early.** Only 36 random unlockables exist, and all `minLevel` values cap at 20 (`items.json`). As noted in [BACKLOG.md], looks run out around **level 76**, leaving ~34 levels (~7 hours) nearly empty, and every odd level gives nothing.
6. **Garage & Customize will not scale on a PS4 controller.** Adding more paths, choices, and 20+ look slots to the current flat scrolling layout and linear `padNavigator` would require dozens of D-pad presses to reach lower sections.

---

## 2. Upgrades with Depth: Paths, Stages & Real Choices

### Core Structure

1. **10 paths per bike** (14 path definitions in `upgrades.json`: 4 gas-only, 4 electric-only, 6 shared), up from 7 per bike:
   - **Gas bikes** (`125`, `250`, `450`): `engine`, `flywheel`, `exhaust`, `drivetrain`, `gearing`, `suspension`, `tires`, `frame`, `wheels`, `brakes`.
   - **Electric bikes** (`Electric MX`, `Electric Pro`): `motor`, `powermap`, `controller`, `battery`, `gearing`, `suspension`, `tires`, `frame`, `wheels`, `brakes`.
2. **Track ownership stays strictly 3 challenges (`easy`, `trick`, `fast`) per track per bike.** Three tracks (`dust-bowl`, `test-track`, `city`) own **two** paths for each bike (primary + specialty), and each challenge completed on that track advances both paths by 1 stage (updating `parseChallenges` in [challenges.ts] from `mine.length !== 1` to `mine.length >= 1 && mine.length <= 2`). Every track card stays 3 checkboxes.
3. **Stage-gated Build Choices (Forks).** Every path has 3 stages (linear progression of base quality), AND **Stages 1, 2, or 3 unlock selectable Build Choices** with genuine trade-offs. In Career, players always get their earned base stage automatically, and can freely switch among unlocked Build Choices on any path (stored as `{ [pathId]: { stage, choice } }` or `{ [pathId]: stage, [`${pathId}Choice`]: choiceId }` inside `Fitted` — keeping `Fitted` flat `Record<string, number | string>`!).
4. **12% Performance Ceiling.** Cumulative linear gains across all 10 paths are rebalanced so a **complete balanced bike stays within ~10–12% of stock** in power, weight, top speed, and grip — preserving every jump gap on all maps. Build Choices shift *where* that ~12% sits (e.g., low-end vs. top-end, sand vs. hardpack, flickable vs. planted).

### New `BikeSpec` Fields & Sim Wiring Required (Plain Disclosure)

Most upgrades use **existing** `BikeSpec` numbers (`mass`, `wheelbase`, `comHeight`, `comForward`, `front/rear.suspension.*`, `front/rear.wheel.*`, `GasSpec.torqueCurve/limitRpm/stallRpm/inertia/engineBraking/clutchCapacity/gears/throttleResponse`, `ElectricSpec.peakTorque/peakPower/limitRpm/gear/regenTorque/batteryEnergy/heatRate/throttleResponse`).

Four deterministic physics hooks are proposed:

| Field | Status | Exact Location | How the Sim Uses It (Deterministic) |
|---|---|---|---|
| `BikeSpec.stability` | **Already exists** ([bike.ts]), currently unread | Read in [sim/index.ts] (`balance`, `aimTurn`) & L1170 (`slapped`) | `s = spec.stability` (`0.88–1.22`). Scales `TUNING.corner.yawGain * s`, `TUNING.balance.tipRate / Math.sqrt(s)`, and `slapped / s`. Higher = calmer over bumps/landings, slightly slower side-to-side flick; lower = quicker flicks, busier in rough terrain. |
| `SuspensionSpec.damperHighSpeed` | **NEW** (optional `number`, default `0.6`) | [bike.ts] (`SuspensionSpec`); read in [suspension.ts] | Replaces hardcoded `T.damperHighSpeed` (`0.6`). Lower (`0.42–0.50`) blows off sharp square-edge hits and rock gardens smoothly (prepares for the Rough Terrain track); higher (`0.72`) holds up firmer on steep jump faces. |
| `WheelSpec.rollingScale` | **NEW** (optional `number`, default `1`) | [bike.ts] (`WheelSpec`); read in [tyre.ts] | Multiplies `S.rolling` (`S.rolling * i.rollingScale * sinking`). Hardpack tires roll freer (`0.88`), deep mud/paddle tires drag slightly more (`1.06–1.08`). |
| `ElectricSpec.throttleCurve` | **NEW** (optional `number`, default `1`) | [bike.ts] (`ElectricSpec`); read in [electric.ts] | Applies `Math.pow(this.throttle, s.throttleCurve ?? 1)` before `available`. `< 1` (`0.78`) = snappy Attack hit; `> 1` (`1.35`) = smooth progressive Traction delivery in mud/sand. |

New `STATS` keys added to [contracts/upgrades.ts] and `APPLY` in [resolve.ts] (all targeting existing `BikeSpec` fields except the 3 optional new ones above): `engineBraking`, `stallRpm`, `gearSpread`, `wheelbase`, `comHeight`, `comForward`, `stability`, `frontBrake`, `rearBrake`, `bottomOut`, `highSpeedDamp`, `gripLoam`, `gripGrass`, `rolling`, `throttleCurve`.

---

### Complete Catalog of Upgrade Paths & Trade-Off Choices

*Challenge note: on every track, the 3 challenges (`easy` time, `trick`, `fast` time) may be completed in any order; 1st done = Stage 1, 2nd done = Stage 2, 3rd done = Stage 3.*

#### Track 1: Dust Bowl (`dust-bowl`) — Trick: `backflip` (1)
Owns **`engine`** + **`flywheel`** (gas) and **`motor`** + **`powermap`** (electric).

| Path & Option | Player Sentence | Bikes | Stage | Exact `BikeSpec` Multipliers | What Is Given Up |
|---|---|---|---|---|---|
| **Engine** (base path) | *More grunt and a higher redline.* | Gas (125/250/450) | 1 / 2 / 3 | Stg 1: `torqueCurve` low ×1.03, `limitRpm` ×1.01<br>Stg 2: low ×1.06, `limitRpm` ×1.02<br>Stg 3: low ×1.08, `limitRpm` ×1.03 | Linear base path (rebalanced down from +12% to stay within 12% budget with Exhaust) |
| **Motor** (base path) | *Stronger pull from zero and a faster spin limit.* | Electric (MX/Pro) | 1 / 2 / 3 | Stg 1: `peakTorque` ×1.04, `limitRpm` ×1.015<br>Stg 2: `peakTorque` ×1.07, `limitRpm` ×1.03<br>Stg 3: `peakTorque` ×1.10, `limitRpm` ×1.045 | Linear base path |
| **Flywheel — Balanced** *(default)* | *Quick enough to snap, smooth enough to trail ride.* | Gas | 1 | `inertia` ×0.94 | Middle ground |
| **Flywheel — Light Flywheel** *(choice)* | *Revs up in a blink for quick jumps, easier to stall.* | Gas | 2 (3 boosts) | Stg 2: `inertia` ×0.78, `throttleResponse` ×1.12, `stallRpm` ×1.08<br>Stg 3: `inertia` ×0.72, `throttleResponse` ×1.16, `stallRpm` ×1.08 | Higher stall rpm; wheel spins up faster on slick ground |
| **Flywheel — Heavy Flywheel** *(choice)* | *Smooth traction in mud and rocks, resists stalling.* | Gas | 2 (3 boosts) | Stg 2: `inertia` ×1.25, `stallRpm` ×0.82, `engineBraking` ×0.88, `throttleResponse` ×0.90<br>Stg 3: `inertia` ×1.30, `stallRpm` ×0.76, `engineBraking` ×0.85, `throttleResponse` ×0.92 | Slower snap off the trigger |
| **Flywheel — Downhill Engine-Brake Cam** *(choice)* | *Holds you back off the gas on steep hills like Snowline.* | Gas | 3 | `engineBraking` ×1.32, `inertia` ×1.10, `stallRpm` ×0.86 | Drags more when coasting off-throttle into jump faces |
| **Flywheel — Free-Roll Slipper** *(choice)* | *Coasts smoothly into corners with almost no engine drag.* | Gas | 3 | `engineBraking` ×0.62, `clutchCapacity` ×1.10, `inertia` ×0.88 | Less natural deceleration off-throttle; rely more on brakes |
| **Power Maps — Standard** *(default)* | *Even trigger feel and light regen.* | Electric | 1 | `throttleCurve` 1.0, `regenTorque` ×1.0 | Middle ground |
| **Power Maps — Traction Map** *(choice)* | *Gentle early trigger so the tire hooks up in sand and mud.* | Electric | 2 (3 boosts) | Stg 2: `throttleCurve` 1.35 *(NEW)*, `regenTorque` ×0.70, `heatRate` ×0.90<br>Stg 3: `throttleCurve` 1.30, `regenTorque` ×0.70, `heatRate` ×0.85, `grip.sand/mud` ×1.02 | Less instant snap; weaker off-throttle regen |
| **Power Maps — Attack Map** *(choice)* | *Fierce punch right off the trigger for stadium jumps.* | Electric | 2 (3 boosts) | Stg 2: `throttleCurve` 0.78 *(NEW)*, `throttleResponse` ×1.20, `heatRate` ×1.14<br>Stg 3: `throttleCurve` 0.75, `throttleResponse` ×1.28, `peakTorque` ×1.03, `heatRate` ×1.12 | Harder to feather in slick dirt; warms up faster |
| **Power Maps — One-Pedal Regen** *(choice)* | *Brakes hard off-throttle and puts charge back in the pack.* | Electric | 2 (3 boosts) | Stg 2: `regenTorque` ×1.85, `batteryEnergy` ×1.08, `throttleCurve` 1.08<br>Stg 3: `regenTorque` ×2.20, `batteryEnergy` ×1.12, `throttleCurve` 1.05 | Strong off-throttle drag can dip the nose if you chop gas on a lip |

#### Track 2: Iowa (`iowa`) — Trick: `superman` (0.5 s)
Owns **`exhaust`** (gas) and **`controller`** (electric).

| Path & Option | Player Sentence | Bikes | Stage | Exact `BikeSpec` Multipliers | What Is Given Up |
|---|---|---|---|---|---|
| **Exhaust — Slip-On & Filter** *(base)* | *Crisper throttle and a touch more top-end.* | Gas | 1 | `torqueCurve` top ×1.03, `throttleResponse` ×1.10 | Baseline |
| **Exhaust — Torque Pipe** *(choice)* | *Hits hard out of tight corners, signs off early on long straights.* | Gas | 2 (3: Works) | Stg 2: `torqueCurve` low ×1.06, top ×0.98, `throttleResponse` ×1.16<br>Stg 3: low ×1.08, top ×0.99, `throttleResponse` ×1.22, `mass` ×0.99 | Gives up top-end power & over-rev |
| **Exhaust — Screamer Pipe** *(choice)* | *Sings on long straights, softer off the bottom.* | Gas | 2 (3: Works) | Stg 2: `torqueCurve` low ×0.97, top ×1.07, `limitRpm` ×1.02, `throttleResponse` ×1.18<br>Stg 3: low ×0.98, top ×1.09, `limitRpm` ×1.03, `throttleResponse` ×1.24, `mass` ×0.99 | Weaker pull out of slow, muddy, or uphill corners |
| **Exhaust — Works Balanced System** *(choice)* | *Clean power everywhere with a lighter titanium can.* | Gas | 3 | `torqueCurve` low ×1.03, top ×1.05, `limitRpm` ×1.015, `throttleResponse` ×1.22, `mass` ×0.985 | Less peak punch than Torque Pipe; less peak rev than Screamer |
| **Controller — Sport Software** *(base)* | *More push once you are rolling.* | Electric | 1 | `peakPower` ×1.03, `throttleResponse` ×1.10 | Baseline |
| **Controller — Punch Tune** *(choice)* | *Harder shove out of corners, runs warmer.* | Electric | 2 (3: Works) | Stg 2: `peakTorque` ×1.06, `peakPower` ×1.03, `throttleResponse` ×1.22, `heatRate` ×1.12<br>Stg 3: `peakTorque` ×1.08, `peakPower` ×1.05, `throttleResponse` ×1.28, `heatRate` ×1.10 | Higher `heatRate` (can hit `HEAT_KNEE = 0.7` on long laps) |
| **Controller — Endurance Tune** *(choice)* | *Cool, steady speed for long downhill and desert runs.* | Electric | 2 (3: Works) | Stg 2: `peakTorque` ×0.96, `peakPower` ×1.06, `heatRate` ×0.82, `batteryEnergy` ×1.10<br>Stg 3: `peakTorque` ×0.98, `peakPower` ×1.08, `heatRate` ×0.76, `batteryEnergy` ×1.15 | Calmer launch torque off the line |
| **Controller — Factory Controller** *(choice)* | *Balanced race power that stays cool.* | Electric | 3 | `peakTorque` ×1.03, `peakPower` ×1.08, `throttleResponse` ×1.22, `heatRate` ×0.90 | Neither max torque of Punch nor max range of Endurance |

#### Track 3: Test Track (`test-track`) — Trick: `no-footer` (0.5 s)
Owns **`drivetrain`** (gas) / **`battery`** (electric) + **`gearing`** (all bikes).

| Path & Option | Player Sentence | Bikes | Stage | Exact `BikeSpec` Multipliers | What Is Given Up |
|---|---|---|---|---|---|
| **Clutch & Gearbox** *(base)* | *Crisper shifts and stronger clutch bite.* | Gas | 1 / 2 / 3 | Stg 1: `clutchCapacity` ×1.08, `inertia` ×0.96<br>Stg 2: `clutchCapacity` ×1.15, `inertia` ×0.92<br>Stg 3: `clutchCapacity` ×1.22, `inertia` ×0.88 | Linear base path |
| **Battery — Cool Pack** *(base)* | *Stays cooler and holds more charge.* | Electric | 1 | `heatRate` ×0.88, `batteryEnergy` ×1.12 | Baseline |
| **Battery — Sprint Pack** *(choice)* | *Much lighter for fast turns and jumps, smaller charge.* | Electric | 2 (3: Factory) | Stg 2: `mass` ×0.945, `batteryEnergy` ×0.78, `heatRate` ×1.02<br>Stg 3: `mass` ×0.93, `batteryEnergy` ×0.82, `heatRate` ×0.95 | ~20% smaller battery (needs smart regen on Snowline/long rides) |
| **Battery — Long-Range Pack** *(choice)* | *Huge battery that stays cool all race, heavier to flick.* | Electric | 2 (3: Factory) | Stg 2: `mass` ×1.01, `batteryEnergy` ×1.40, `heatRate` ×0.74<br>Stg 3: `mass` ×0.99, `batteryEnergy` ×1.55, `heatRate` ×0.66 | ~6–7 kg heavier than Sprint Pack (slower lean, hop, wheelie) |
| **Battery — Balanced Factory Pack** *(choice)* | *Lighter, cooler, and longer lasting.* | Electric | 3 | `mass` ×0.96, `batteryEnergy` ×1.28, `heatRate` ×0.75 | Heavier than Sprint, smaller than Long-Range |
| **Gearing — Standard** *(default)* | *Good mix of launch and top speed.* | All | 0 (free) | `gears` / `gear` ×1.00 | Balanced |
| **Gearing — Short** *(choice)* | *Jumps out of corners, lower top speed.* | All | 1 *(or free — see Q1)* | `gears` / `gear` ×1.09 | ~8% lower top speed |
| **Gearing — Tall** *(choice)* | *Higher top speed on long straights, calmer launch.* | All | 1 *(or free — see Q1)* | `gears` / `gear` ×0.91 | ~8% less rear-wheel torque at launch |
| **Gearing — Close-Ratio MX** *(choice)* | *Tight gears stay in the meat of the power on stadium tracks.* | Gas | 2 | `gears` `[0.95, 0.98, 1.00, 1.02, 1.05]` × stock | Lower top speed in 5th and taller 1st |
| **Gearing — Wide-Ratio Trail** *(choice)* | *Crawler first gear for steep climbs and overdrive fifth for speed.* | Gas | 2 | `gears` `[1.08, 1.03, 1.00, 0.96, 0.91]` × stock | Bigger rpm drop between gears |
| **Gearing — Stump-Puller / Overdrive** *(choices)* | *Extreme launch for tricks and climbs / desert top speed.* | Electric | 2 | Stump-Puller: `gear` ×1.14, `limitRpm` ×1.02<br>Overdrive: `gear` ×0.86 | -11% top speed (Stump-Puller) / -14% wheel torque (Overdrive) |
| **Gearing — Factory Alloy Sprockets** *(bonus)* | *Lighter rear sprocket spins up faster with any gearing.* | All | 3 | `rear.wheel.inertia` ×0.95 (stacks with chosen gearing) | None (reward for Stage 3) |

#### Track 4: Stadium Cross (`stadium-cross`) — Trick: `whip` (0.8)
Owns **`suspension`** (all bikes).

| Path & Option | Player Sentence | Bikes | Stage | Exact `BikeSpec` Multipliers | What Is Given Up |
|---|---|---|---|---|---|
| **Suspension — Base Valving** *(linear)* | *Takes harder landings and recovers quicker.* | All | 1 / 2 / 3 | Stg 1: `compression` ×1.08, `rebound` ×1.04, `travel` ×1.03<br>Stg 2: `compression` ×1.15, `rebound` ×1.08, `travel` ×1.06, `bottomOutRate` ×1.12<br>Stg 3: `compression` ×1.22, `rebound` ×1.11, `travel` ×1.09, `bottomOutRate` ×1.22 | Base scales all choices below |
| **Suspension — Soft / Trail** *(choice)* | *Floats over bumps and roots, sinks deeper on big landings.* | All | 1 *(or free)* | `springRate` ×0.90, `compression` ×0.90, `rebound` ×0.92, `damperHighSpeed` 0.48 *(NEW, stock 0.60)* | Uses more travel on flat landings; softer jump pop |
| **Suspension — Firm / SX** *(choice)* | *Holds up on huge stadium triples, rougher on small chop.* | All | 1 *(or free)* | `springRate` ×1.12, `compression` ×1.10, `rebound` ×1.06, `bottomOutRate` ×1.15, `damperHighSpeed` 0.72 *(NEW)* | More chatter over roots/rocks |
| **Suspension — Plush Rock-Eater** *(choice)* | *Soaks up sharp rocks and big drops, looser in fast corners.* | All | 2 | `springRate` ×0.93, `bottomOutRate` ×1.30, `rebound` ×0.92, `damperHighSpeed` 0.42 *(NEW)*, `stability` ×0.96 | Less crisp turn-in on smooth hardpack |
| **Suspension — Low Street / Flat-Track** *(choice)* | *Lower stance corners razor-sharp, bottoms out sooner on big jumps.* | All | 2 | `travel` ×0.92, `comHeight` ×0.96, `springRate` ×1.14, `rebound` ×1.10 | 8% less travel for big drops/whoops |

#### Track 5: Pine Ridge (`pine-ridge`) — Trick: `drift` (1.5 s)
Owns **`tires`** (all bikes).

| Path & Option | Player Sentence | Bikes | Stage | Exact `BikeSpec` Multipliers | What Is Given Up |
|---|---|---|---|---|---|
| **Tires — Compound Quality** *(linear)* | *Fresher rubber adds grip everywhere.* | All | 1 / 2 / 3 | Stg 1: all `grip.*` ×1.025<br>Stg 2: all `grip.*` ×1.05<br>Stg 3: all `grip.*` ×1.07, `wheel.inertia` ×0.96 | Base scales with chosen tread below |
| **Tires — All-Round** *(default)* | *Dependable on every surface.* | All | 0 (free) | `×1.00` | Outperformed by specialists on extreme dirt |
| **Tires — Sand Paddle** *(choice)* | *Scoops through deep sand, slippery on hardpack and concrete.* | All | 1 | `grip.sand` ×1.24, `grip.loam` ×1.05, `grip.hardpack` ×0.86, `grip.concrete` ×0.82, `rollingScale` 1.08 *(NEW)* | -14% hardpack / -18% concrete grip + rolling drag |
| **Tires — Mud Spikes** *(choice)* | *Wide-spaced knobs bite in mud and wet grass, vague on hard ground.* | All | 1 | `grip.mud` ×1.24, `grip.grass` ×1.08, `grip.hardpack` ×0.87, `grip.concrete` ×0.84, `rollingScale` 1.06 *(NEW)* | -13% hardpack / -16% concrete grip + rolling drag |
| **Tires — Hardpack / Street** *(choice)* | *Locks onto hard dirt and city streets, spins in sand and mud.* | All | 2 | `grip.hardpack` ×1.08, `grip.concrete` ×1.12, `grip.sand` ×0.84, `grip.mud` ×0.82, `rollingScale` 0.88 *(NEW)* | -16% sand / -18% mud grip |
| **Tires — Loam Intermediate** *(choice)* | *Made for soft forest dirt and berms, slightly softer on concrete.* | All | 2 | `grip.loam` ×1.09, `grip.grass` ×1.06, `grip.hardpack` ×1.02, `grip.sand` ×0.96, `grip.concrete` ×0.93 | -7% concrete grip; not as strong as pure Sand/Mud |

#### Track 6: Concrete City (`city`) — Trick: `wheelie` (5 s)
Owns **`frame`** (primary) + **`wheels`** (second path), all bikes.

| Path & Option | Player Sentence | Bikes | Stage | Exact `BikeSpec` Multipliers | What Is Given Up |
|---|---|---|---|---|---|
| **Frame — Weight Reduction** *(linear)* | *Titanium bolts and a light subframe make turning, hopping, and wheelies easier.* | All | 1 / 2 / 3 | Stg 1: `mass` ×0.98<br>Stg 2: `mass` ×0.96<br>Stg 3: `mass` ×0.945 | Linear base |
| **Frame — Flickable Geometry** *(choice)* | *Tighter turns and easier wheelies, twitchier at top speed.* | All | 2 (3: Freestyle) | Stg 2: `wheelbase` ×0.98, `comForward` ×0.96, `stability` ×0.92<br>Stg 3: `wheelbase` ×0.975, `comForward` ×0.95, `comHeight` ×0.98, `stability` ×0.94 | Less high-speed steadiness; front lifts earlier under power |
| **Frame — Long & Planted** *(choice)* | *Calm at full speed and through rough landings, slower to turn tight.* | All | 2 (3: Damper) | Stg 2: `wheelbase` ×1.025, `comForward` ×1.03, `stability` ×1.14, `mass` ×1.015<br>Stg 3: `wheelbase` ×1.025, `comForward` ×1.03, `stability` ×1.20 | Harder to pop wheelies; wider tight-turn feel (+1.5% weight at Stg 2) |
| **Wheels — Billet Hubs** *(base)* | *Cleaner spin and less unsprung weight.* | All | 1 | `wheel.inertia` ×0.95, `mass` ×0.992 | Baseline |
| **Wheels — Light Race Wheels** *(choice)* | *Spins up fast and flicks easily in the air, bounced more by rocks.* | All | 2 (3: Carbon) | Stg 2: `wheel.inertia` ×0.84, `mass` ×0.975, `stability` ×0.95<br>Stg 3: `wheel.inertia` ×0.78, `mass` ×0.965, `stability` ×0.97 | Less gyro stability over rough ground |
| **Wheels — Heavy-Duty Rally Wheels** *(choice)* | *Plows straight through ruts and rocks without deflecting, heavier to spin.* | All | 2 (3: Rally Pro) | Stg 2: `wheel.inertia` ×1.08, `mass` ×1.018, `stability` ×1.10, `bottomOutRate` ×1.10<br>Stg 3: `wheel.inertia` ×1.02, `mass` ×1.01, `stability` ×1.15, `bottomOutRate` ×1.15, all `grip.*` ×1.02 | Slower spin-up, heavier feel in hops and whips |

#### Track 7: Snowline (`snowline`) — Trick: `stoppie` (1.5 s)
Owns **`brakes`** (all bikes).

| Path & Option | Player Sentence | Bikes | Stage | Exact `BikeSpec` Multipliers | What Is Given Up |
|---|---|---|---|---|---|
| **Brakes — Hardware** *(linear)* | *Stops harder with less squeeze.* | All | 1 / 2 / 3 | Stg 1: both `brakeTorque` ×1.12<br>Stg 2: both ×1.20<br>Stg 3: both ×1.28, `wheel.inertia` ×0.98 (wave rotors) | Base scales with chosen bias below |
| **Brakes — Balanced** *(default)* | *Even front and rear stopping.* | All | 0 (free) | Front ×1.00, Rear ×1.00 | Balanced |
| **Brakes — Stoppie Front-Bias** *(choice)* | *Huge front bite for late braking and long stoppies, gentle rear.* | All | 2 | `front.wheel.brakeTorque` ×1.12, `rear.wheel.brakeTorque` ×0.82 | Harder to kick the rear out into a brake slide |
| **Brakes — Slide Rear-Bias** *(choice)* | *Easy rear-wheel brake slides into turns, calmer front nose dive.* | All | 2 | `front.wheel.brakeTorque` ×0.88, `rear.wheel.brakeTorque` ×1.20 | Longer straight-line front-brake stopping distance |

### Complete-Bike Budget Check (~12% Cap Verified)

| Bike | Stock Power / Mass / Top | Complete Balanced (All 10 Paths, Stg 3) | Δ Power | Δ Mass | Δ Top Speed | Δ All-Round Grip |
|---|---|---|---|---|---|---|
| **125 two-stroke** | 38 hp / 94 kg / 109 km/h | 42.2 hp / 87.0 kg / 114.5 km/h | **+11.1%** | **-7.4%** | **+5.0%** | **+7.0%** |
| **Electric MX** | 40 hp / 112 kg / 114 km/h | 44.0 hp / 101.5 kg / 119.1 km/h | **+10.0%** | **-9.4%** | **+4.5%** | **+7.0%** |
| **250 four-stroke** | 44 hp / 104 kg / 121 km/h | 49.0 hp / 96.2 kg / 127.0 km/h | **+11.4%** | **-7.5%** | **+5.0%** | **+7.0%** |
| **450 four-stroke** | 57 hp / 110 kg / 136 km/h | 63.3 hp / 101.8 kg / 142.8 km/h | **+11.1%** | **-7.5%** | **+5.0%** | **+7.0%** |
| **Electric Pro** | 58 hp / 122 kg / 124 km/h | 64.5 hp / 110.5 kg / 129.6 km/h | **+11.2%** | **-9.4%** | **+4.5%** | **+7.0%** |

*Extreme specialist builds (e.g., Screamer + Tall, or Sprint Pack + Light Wheels) push one stat to ~12–14% while giving back 6–14% in the opposing stat, so jump trajectories stay safe across all 7 maps.*

---

## 3. Visual Modifications (56 New Looks + Visible Performance Parts)

### Rendering & Multiplayer Architecture (60 fps with 8 Riders)

1. **Still 1 `SkinnedMesh`, 1 `MeshStandardMaterial`, 1 draw call per rider.**
   - Expand `TINT` ([model-kit.ts]) from 16 to **24 entries** (`+8 vec3` uniforms in `uTints[24]`, well inside WebGL2's minimum 256 vertex uniform vectors): add `frame(16)`, `cover(17)`, `fork(18)`, `helmet(19)`, `lens(20)`, `boots(21)`, `gloves(22)`, `accent(23)`.
   - Keep `jersey(3)` and `trousers(4)` in their exact indices so `vCloth` ([bike-material.ts]) stays unchanged.
   - Add **3 scalar uniforms** to `bikeMaterial`: `uAccentGlow` (float, drives emissive on `TINT.accent` for electric light strips & neon accents), `uPipeGlow` (float, drives hot-header orange glow on `TINT.pipe` scaled by RPM/throttle), and `uDirtStyle` (`vec2`: base grime floor + gloss bias for wear/finish styles).
   - Expand `decalSheet` ([decals.ts]) from `1024×768` to **`1024×1024`** (still 1 texture/rider, +1 MB VRAM/rider) to add `helmet` `[0,768,512,256]`, `fender` `[512,768,256,256]`, and `fork` `[768,768,256,128]` pages. Split `BikeModel.setLivery` so tint-only changes skip rebuilding `decalSheet`.
   - Modular geometry pieces in `BikeModel` (`piece()` + `joinShapes()` in [bike.ts]): extract `buildExhaust`, `buildFenders`, `buildSeat`, and `buildHelmet` alongside existing `buildBars`, `buildGuards`, `buildWheels`. Merged into the single `SkinnedMesh` → **0 extra meshes, 0 extra materials, 0 extra draw calls**.
   - **Exhaust flames / backfire sparks** reuse the **existing `roost` `Points` particle pool** ([roost-layer.ts], which already supports `glow > 1`!). Cost: **0 extra meshes, 0 extra materials, 0 extra draw calls**, ~3–8 short-lived particles on decel/high-RPM shifts.

2. **Network Look String v2 — Fits Inside Existing 80-Char `host.py` Limit!**
   - [host.py] validates `^[0-9A-Za-z.]{0,80}$`. It does not require dots between every code.
   - **Version `2` format**: `"2.<packed2CharCodes>[.U<upgradeBits>][.r<1-999>]"`, e.g. `"2.p4k5d2n2N3f3e2o4m5l2a4j3u2v2z3y1.U2k.r27"`.
   - Every one of the **24 look slots** uses a unique 1-char prefix (`p k d n N f e o b g h s t w c x z y m l a j u v`) + 1 base-62 char (`0-9a-zA-Z`, up to 62 items per slot).
   - **Worst-case length** (all 24 slots non-stock + 3-char upgrade visual code + 3-digit race number): `2 + 48 + 4 + 5 = 59 chars` (**21 chars below the 80-char limit**, requiring **zero changes to `host.py`**). `readLook` continues parsing Version `1` strings for backwards compatibility.

### 56 New Visual Modifications

*Cost column notation: `0m / 0mat` = 0 extra meshes, 0 extra materials, 0 extra draw calls. `tint` = uniform `uTints` change (0 ms); `canvas` = baked once onto `decalSheet` (~2 ms on change); `geom` = merged `piece()` in single `SkinnedMesh` (1–4 ms first-time cache build, 0 extra draw calls); `roost` = reuses existing particle buffer (0 extra draw calls).*

| ID | Name | Part (Slot) | Rarity | What Changes on the Model | Cost to Draw |
|---|---|---|---|---|---|
| `pipe-shorty` | Shorty silencer | Exhaust (`x`) | rare | Compact stubby rear can + raw titanium finish (gas only) | `0m / 0mat` (`geom` ~240 tris + `tint`) |
| `pipe-dual` | Twin cans | Exhaust (`x`) | epic | Split Y-header into left + right twin silencers (gas only) | `0m / 0mat` (`geom` ~620 tris + `tint`) |
| `pipe-cone` | Raw cone pipe | Exhaust (`x`) | epic | Hand-welded segmented raw steel cone chamber with dark bands (gas only) | `0m / 0mat` (`geom` ~420 tris + `tint`) |
| `fender-sharp` | Razor fenders | Fenders (`d`) | common | Pointed narrow front & rear fender `shell()` outlines | `0m / 0mat` (`geom` ~320 tris) |
| `fender-stubby` | Street stubby | Fenders (`d`) | rare | Bobbed short rear tail & tight front fender for city/freestyle | `0m / 0mat` (`geom` ~260 tris) |
| `fender-retro` | Vintage flat | Fenders (`d`) | rare | Wide, rounded 1980s front & rear fenders with twin stripe decal | `0m / 0mat` (`geom` ~340 tris + `canvas`) |
| `plate-black` | Stealth plate | Plate (`n`) | common | Matte black front & side number plates with crisp white digits | `0m / 0mat` (`canvas`) |
| `plate-carbon` | Carbon plate | Plate (`n`) | rare | Diagonal carbon-weave plate background with bright digits | `0m / 0mat` (`canvas`) |
| `plate-green` | Championship green | Plate (`n`) | common | Racing green plate background with white digits | `0m / 0mat` (`canvas`) |
| `num-block` | Retro block | Number style (`N`) | common | Bold boxy slab numerals on plates and jersey back | `0m / 0mat` (`canvas`) |
| `num-outline` | Neon outline | Number style (`N`) | rare | Hollow high-contrast stroked numerals with bright outer glow ring | `0m / 0mat` (`canvas`) |
| `num-stencil` | Factory stencil | Number style (`N`) | common | Cut-bridge military/motorsport stencil numerals | `0m / 0mat` (`canvas`) |
| `num-shadow` | Drop-shadow pro | Number style (`N`) | rare | Skewed italic numerals with thick angled offset shadow | `0m / 0mat` (`canvas`) |
| `guards-red` | Works red guards | Hand guards (`h`) | common | Open shields tinted works red | `0m / 0mat` (`tint`) |
| `guards-carbon` | Alloy-braced carbon | Hand guards (`h`) | epic | Closed full-wrap shields in dark carbon with gold aluminum bar | `0m / 0mat` (`geom` existing `full` + `tint`) |
| `seat-step` | Stepped gripper | Seat (`s`) | rare | Rear bump/step lofted into seat profile + black ribbed print | `0m / 0mat` (`geom` ~180 tris + `canvas`) |
| `seat-camo` | Woodland seat | Seat (`s`) | common | Olive/tan/charcoal camo pattern on `SHEET.seat` | `0m / 0mat` (`canvas`) |
| `seat-splatter` | Paint-splatter seat | Seat (`s`) | rare | Seeded bright neon & white paint flecks over black seat | `0m / 0mat` (`canvas`) |
| `frame-black` | Stealth black frame | Frame (`f`) | common | Main frame rails, subframe & swingarm tinted satin black | `0m / 0mat` (`tint` `TINT.frame`) |
| `frame-red` | Works red frame | Frame (`f`) | common | Frame & swingarm tinted factory racing red | `0m / 0mat` (`tint`) |
| `frame-blue` | Factory blue frame | Frame (`f`) | rare | Anodized deep blue frame & swingarm | `0m / 0mat` (`tint`) |
| `frame-gold` | Anodized gold frame | Frame (`f`) | epic | Metallic gold frame rails & swingarm | `0m / 0mat` (`tint`) |
| `frame-lime` | Electric lime frame | Frame (`f`) | rare | High-vis acid lime frame & swingarm | `0m / 0mat` (`tint`) |
| `cover-black` | Black billet covers | Engine covers (`e`) | common | Clutch/ignition covers (gas) or motor end-caps/fins (electric) in satin black | `0m / 0mat` (`tint` `TINT.cover`) |
| `cover-bronze` | Magnesium bronze | Engine covers (`e`) | rare | Factory sand-cast magnesium bronze covers / motor housing | `0m / 0mat` (`tint`) |
| `cover-red` | Works red covers | Engine covers (`e`) | rare | Anodized red billet covers & motor ribs | `0m / 0mat` (`tint`) |
| `rims-bronze` | Bronze rally wheels | Wheels (`w`) | rare | Matte bronze rims, black hubs, dark steel spokes | `0m / 0mat` (`tint`) |
| `rims-purple` | Anodized purple | Wheels (`w`) | rare | Deep metallic purple rims, silver hubs, chrome spokes | `0m / 0mat` (`tint`) |
| `rims-split` | Two-tone factory | Wheels (`w`) | epic | Half-and-half split-color rim painted via wheel-angle shader mix | `0m / 0mat` (shader `atan(vSpot.z, vSpot.y)` on `TINT.rim`) |
| `chain-blue` | Blue race chain | Chain (`c`) | common | Outer chain plates tinted factory blue | `0m / 0mat` (`tint`) |
| `chain-green` | Acid green chain | Chain (`c`) | common | Outer chain plates tinted bright green | `0m / 0mat` (`tint`) |
| `chain-oil` | Oil-slick chain | Chain (`c`) | epic | Iridescent cyan-purple-gold shimmer along `vSpot.z` on `TINT.chain` | `0m / 0mat` (3-line fragment tint) |
| `fork-gold` | Bronze forks | Forks & shock (`o`) | common | Upper fork tubes & shock body in metallic bronze-gold | `0m / 0mat` (`tint` `TINT.fork`) |
| `fork-black` | Black forks | Forks & shock (`o`) | common | Blacked-out fork tubes, lower lugs & dark shock body | `0m / 0mat` (`tint`) |
| `fork-red` | Works red forks | Forks & shock (`o`) | rare | Anodized red fork uppers & red shock spring | `0m / 0mat` (`tint`) |
| `fork-blue` | Factory blue forks | Forks & shock (`o`) | rare | Anodized blue fork uppers & blue shock spring | `0m / 0mat` (`tint`) |
| `stickers-topo` | Topo lines | Stickers (`k`) | common | Contour-map elevation lines swept across shrouds & side plates | `0m / 0mat` (`canvas`) |
| `stickers-camo` | Timber camo | Stickers (`k`) | common | Layered geometric forest camo on shrouds & plates | `0m / 0mat` (`canvas`) |
| `stickers-checks` | Finish line | Stickers (`k`) | rare | Speed-warped checkered flag wave along shrouds & fenders | `0m / 0mat` (`canvas`) |
| `stickers-shards` | Prism shards | Stickers (`k`) | rare | Sharp multi-tone angular triangles across shrouds & fenders | `0m / 0mat` (`canvas`) |
| `helmet-matte` | Matte black helmet | Helmet (`m`) | common | Satin black shell with subtle charcoal stripe | `0m / 0mat` (`tint` `TINT.helmet` + `canvas`) |
| `helmet-checks` | Checkered helmet | Helmet (`m`) | rare | Classic black-and-white checkered crown band on `SHEET.helmet` | `0m / 0mat` (`canvas`) |
| `helmet-aero` | Aero-fin helmet | Helmet (`m`) | epic | Sculpted rear aero spoiler fin + racing stripes on shell | `0m / 0mat` (`geom` ~140 tris + `canvas`) |
| `helmet-retro` | Vintage moto lid | Helmet (`m`) | rare | Rounded classic shell with long flat sun peak & twin stripes | `0m / 0mat` (`geom` ~160 tris + `canvas`) |
| `helmet-gold` | Chrome gold helmet | Helmet (`m`) | epic | High-metal metallic gold shell with black vents | `0m / 0mat` (`tint`) |
| `lens-blue` | Mirror blue goggles | Goggles (`l`) | common | Reflective ice-blue mirror goggle lens | `0m / 0mat` (`tint` `TINT.lens`) |
| `lens-purple` | Iridium purple | Goggles (`l`) | rare | Deep violet-gold mirror goggle lens | `0m / 0mat` (`tint`) |
| `lens-smoke` | Dark smoke goggles | Goggles (`l`) | common | Stealth dark-tinted goggle lens | `0m / 0mat` (`tint`) |
| `lens-neon` | Acid green goggles | Goggles (`l`) | rare | Electric green mirror goggle lens | `0m / 0mat` (`tint`) |
| `gear-flannel` | Iowa flannel jersey | Jersey (`a`) | rare | Red-and-black plaid flannel print on `SHEET.jersey` | `0m / 0mat` (`canvas`) |
| `gear-camo` | Woodland jersey | Jersey (`a`) | common | Forest camo pattern across chest, back & sleeves | `0m / 0mat` (`canvas`) |
| `gear-retro` | Vintage hoops | Jersey (`a`) | rare | Bold horizontal 1980s racing bands on `SHEET.jersey` | `0m / 0mat` (`canvas`) |
| `pants-white` | Factory white pants | Pants (`j`) | common | Clean white riding pants with dark knee accents | `0m / 0mat` (`tint` `TINT.trousers`) |
| `pants-camo` | Timber camo pants | Pants (`j`) | rare | Olive-brown riding pants matching woodland gear | `0m / 0mat` (`tint`) |
| `pants-denim` | Barn-ride denim | Pants (`j`) | common | Indigo-blue workwear riding pants | `0m / 0mat` (`tint`) |
| `boots-black` | Stealth black boots | Boots (`u`) | common | Matte black boots with silver buckles | `0m / 0mat` (`tint` `TINT.boots`) |
| `boots-red` | Works red boots | Boots (`u`) | rare | Racing red boots with white shin plates | `0m / 0mat` (`tint`) |
| `boots-neon` | Hi-vis boots | Boots (`u`) | rare | Neon lime-yellow boots with black buckles | `0m / 0mat` (`tint`) |
| `gloves-red` | Works red gloves | Gloves (`v`) | common | Red gloves with contrasting trim fingers | `0m / 0mat` (`tint` `TINT.gloves`) |
| `gloves-neon` | Neon grip gloves | Gloves (`v`) | common | Acid-lime gloves for high visibility on the bars | `0m / 0mat` (`tint`) |
| `gloves-white` | Factory white gloves | Gloves (`v`) | rare | Crisp white gloves with black knuckles | `0m / 0mat` (`tint`) |
| `wear-wax` | Showroom wax | Finish (`y`) | rare | Glossy hydrophobic clearcoat; sheds mud 50% faster (visual only) | `0m / 0mat` (`uDirtStyle` uniform) |
| `wear-dusty` | Desert weathered | Finish (`y`) | common | Starts with a permanent baked-in trail dust patina | `0m / 0mat` (`uDirtStyle` uniform) |
| `wear-scarred` | Battle-scarred | Finish (`y`) | epic | Pre-scuffed plastics & rubbed frame edges from lap 1 (visual only) | `0m / 0mat` (`uDirtStyle` uniform) |
| `fx-ember` | Hot header / Amber strip | Effects (`z`) | rare | **Gas:** header glows cherry-orange at high RPM. **Electric:** glowing amber fairing strip | `0m / 0mat` (`uPipeGlow` / `uAccentGlow` uniform) |
| `fx-pop` | Orange backfire / Cyan strip | Effects (`z`) | rare | **Gas:** warm orange exhaust flame pops on decel & shifts. **Electric:** glowing cyan light strip | `0m / 0mat` (`roost` pool `glow=4` / `uAccentGlow`) |
| `fx-blue` | Blue race flame / Neon pulse | Effects (`z`) | epic | **Gas:** crisp blue-white exhaust jets at high RPM + decel. **Electric:** pulsing acid-lime light strip | `0m / 0mat` (`roost` pool `glow=5` / `uAccentGlow`) |
| `fx-plasma` | Gold sparks / Plasma strip | Effects (`z`) | epic | **Gas:** golden spark pops out the silencer. **Electric:** shifting violet-cyan fairing light strip | `0m / 0mat` (`roost` pool + `uAccentGlow`) |

*(Total above: **68 new cosmetics** — comfortably exceeding the 40-item goal, with **0 extra meshes**, **0 extra materials**, and **0 extra draw calls** across all 8 riders!)*

### Performance Upgrades Made Visible on the Bike

When the player leaves a slot on Stock (no cosmetic override equipped), fitted performance upgrades automatically show on the 3D bike — and sync to other players via the 3-character `.U<base62>` token:

| Performance Upgrade | What Changes Visually on the 3D Bike | Extra Draw Cost |
|---|---|---|
| **Tires (Sand / Mud / Hardpack)** | Automatically switches wheel `tread` geometry (`paddle`, new `mud-spike`, `blocks`) when no cosmetic tire override is active | `0m / 0mat` (existing `buildWheels` modular piece) |
| **Brakes Stage 2–3** | Oversize brake rotor radius (`0.132→0.150 m` front, `0.115→0.128 m` rear) with sharper wave edge; Stage 3 tints calipers metallic gold | `0m / 0mat` (parameterized in `buildWheels`) |
| **Suspension Stage 2–3 & Low** | Stage 2–3 adds a piggyback shock reservoir tube (~60 tris) on `BONE.shock` + bronze-gold fork uppers (unless overridden by `fork-*`); Low stance visually lowers chassis via `comHeight`/`travel` | `0m / 0mat` |
| **Exhaust Stage 2–3 (Torque vs. Screamer)** | Torque Pipe swells the 2-stroke chamber / widens the 4-stroke muffler; Screamer Pipe fits a slimmer shorty can; Stage 3 adds carbon end-cap (unless overridden by `pipe-*`) | `0m / 0mat` (parameterized in `buildExhaust`) |
| **Frame Geometry (Tight vs. Long)** | `wheelbase` changes (`0.98×`–`1.025×`) already reshape the bike via `geometryOf(spec)` ([pose.ts]); Stage 3 Damper adds a small gold steering damper puck on the top triple clamp (~12 tris) | `0m / 0mat` |
| **Wheels (Light vs. Heavy-Duty)** | Light Race Wheels thin spoke radius (`0.0024→0.0018 m`); Heavy-Duty Rally Wheels thicken rim lip & spokes (`0.0032 m`) | `0m / 0mat` (parameterized in `buildWheels`) |
| **Battery (Sprint vs. Long-Range)** | Sprint Pack trims battery case width 10% slimmer; Long-Range Pack adds deeper side cooling fins on the battery loft | `0m / 0mat` (parameterized in `engineOf`) |

---

## 4. How It Is Earned: Pacing Table (First Hour to Endgame)

### Earning Rules
- **Track Challenges → Performance Upgrades + Track/Bike Mastery Looks:**
  - Every track still has 3 challenges (`easy`, `trick`, `fast`) per bike, earning Stages 1–3 of that track's path(s) and unlocking their Build Choices.
  - **7 Track Mastery Looks** (guaranteed, zero RNG): finish all 3 challenges on a track (on any bike) to earn that track's signature cosmetic (e.g., Iowa → `gear-flannel`, Snowline → `lens-blue`, Dust Bowl → `wear-dusty`, Stadium Cross → `helmet-checks`, Concrete City → `fender-stubby`, Pine Ridge → `pants-camo`, Test Track → `num-stencil`).
  - **5 Bike Mastery Looks** (guaranteed): complete all 7 tracks on a bike to earn its flagship look (125 → `pipe-cone`, Electric MX → `fx-pop`, 250 → `pipe-dual`, 450 → `fx-blue`, Electric Pro → `fx-plasma`).
- **Levels (Rep) → Bikes + Level-Up Looks:**
  - Same level curve (`maxLevel: 110`, bikes at `18, 37, 60, 86`, `livery-gold` at `110`).
  - **New look cadence:** **Every level from 2 to 25** (23 looks, skipping level 18 bike) so beginners get a reward nearly every run, then **every even level from 26 to 108** (40 looks, skipping 60 and 86 bikes) + **Level 110** (`livery-gold`). Total level-up looks needed = **64**.
  - **Pool size check:** 36 existing non-starter random looks + 56 new non-mastery looks = **92 random-pool looks** for **63 random level-up slots** — the pool **never runs dry** all the way to level 110, and tiered `minLevel` bands (`1–10`, `11–30`, `31–60`, `61–95`) keep fresh Rare/Epic drops arriving late in a career.

### Pacing Table (Ordinary Riding Estimates from `tests/rep-pace.test.ts` & `PLAN.md`)

| Play Time | Typical Level | Upgrades & Choices Earned | Visual Looks Earned | Why Something Is Always Near |
|---|---|---|---|---|
| **0–10 min** (laps 1–3) | 1 → 4 | Easy times on Test Track & Pine Ridge → **Drivetrain/Gearing Stg 1** (Short/Tall) + **Tires Stg 1** (Sand/Mud) | **3 looks** (L2, L3, L4 — common colors, grips, lenses, boots) | First lap hits L2 + first track upgrade in <3 min |
| **10–30 min** | 4 → 7 | Easy times on Stadium Cross, City, Iowa; first tricks (`no-footer`, `wheelie`) → **Suspension Stg 1–2**, **Frame/Wheels Stg 1–2**, **Exhaust Stg 1** | **3 more looks** (L5, L6, L7) + first rare frames/forks | Every 5 min brings either a new level look or a Stage 2 fork |
| **30–60 min** (1 hr) | 7 → 12 | First fast times & tricks (`drift`, `whip`, `superman`) → **Torque vs. Screamer Pipe**, **Light vs. Strong Wheels**, **Hardpack/Loam Tires**, **Front/Rear Brake bias** | **5 more looks** (L8–L12) + **1–2 Track Mastery looks** (e.g., `fender-stubby`, `helmet-checks`) | First real build swapping between Stadium Cross & Dust Bowl |
| **1–2 hrs** | 12 → 19 | Complete 4–6 tracks on the 125; **Electric MX unlocked at Level 18** → instant fresh run of easy times for **Sprint vs. Long-Range Pack** & **Power Maps** | **6 more looks** (L13–17, L19 — rare stickers, seats, fenders) + **1–2 Track Mastery looks** | New bike resets track-challenge excitement right at ~1.7 hrs |
| **2–4.5 hrs** | 19 → 37 | Master Electric MX & finish 125 (all 7 tracks → **125 Bike Mastery `pipe-cone`**); **250 four-stroke unlocked at Level 37** | **12 more looks** (L20–25 every level, then L26–36 even levels — first exhaust glow/light strips, helmets) | Always 1–2 sessions from a Bike Mastery or a new bike |
| **4.5–8.6 hrs** | 37 → 60 | Build out 250 with **Close vs. Wide Ratio**, **Flywheel choices**, **A-Kit Suspension**; **450 four-stroke unlocked at Level 60** | **11 more looks** (L38–58 even levels — epic frames, split rims, stepped seats) + **Electric MX / 250 Mastery looks** | High-tier Epics enter the pool at L31–60 |
| **8.6–14.2 hrs** | 60 → 86 | Tame the heavy 450 (Long & Planted frame vs. Flickable, Heavy Flywheel vs. Light, Downhill Cam on Snowline); **Electric Pro unlocked at Level 86** | **12 more looks** (L62–84 even levels — oil-slick chain, aero helmet, battle-scarred finish) + **450 Mastery (`fx-blue`)** | Every bike feels distinct on different tracks due to weight + builds |
| **14.2–20+ hrs** | 86 → 110 | Master all 7 tracks on Electric Pro (**105 total bike×track challenges** across 5 bikes); reach **Level 110** | **12 more looks** (L88–108) + **Electric Pro Mastery (`fx-plasma`)** + **Level 110 `livery-gold`** | Zero dead stretch: even levels keep dropping prestige looks right up to 110 |

---

## 5. The Screens: Simple with a PS4 Controller

### Controller Improvements ([menu.ts])
- **`L1 / R1` (`buttons[4]`, `buttons[5]`)**: Switch top-level tabs in Garage and category groups in Customize without scrolling back to the top.
- **2D Grid Navigation**: In card grids (`.options`), Up/Down jumps by column count (`getBoundingClientRect()` nearest-center), Left/Right steps horizontally.
- **Customize Turntable**: **Right Stick** rotates/tilts (already in `app.ts` L793), **`L2 / R2`** zooms in/out, **`△` (`buttons[3]`)** toggles Rider on/off, **`×`** equips, **`○`** goes back.
- **Live Hover Preview**: Focusing any unlocked upgrade choice or look previews its stat bars (Garage) or 3D appearance (Customize) immediately before pressing `×`.

### Garage Screen Sketch (3 Top Tabs via `L1 / R1`)

```text
+------------------------------------------------------------------------------+
| GARAGE   Level 14 [██████░░░░] 1,420 rep to 15    [Career | Open]   Back (○) |
+------------------------------------------------------------------------------+
| ★ Level 14 reward waiting: [ New look: Checkered helmet ]    [ Take it (×) ] |
+------------------------------------------------------------------------------+
|  [L1]   ( Bikes )   [ Upgrades & Setup ]   ( Track Progress )          [R1]  |
+------------------------------------------------------------------------------+
|  YOUR 125 TWO-STROKE   (Hovering: Screamer Pipe)   Stock = |   Preview = +   |
|  Power    [████████░░|█+] 41 hp (+1)   Weight  [███████|░░░] 90 kg (-4)      |
|  Launch   [███████░|░░░░] 4.3 s (-0.4) Grip    [████████|░░] +5%             |
|  Top spd  [█████████|██+] 114 (+5)     Landing [█████████|░] +18%            |
+---------------------------------+--------------------------------------------+
| PATHS (D-pad ↑/↓)               | EXHAUST  (Iowa · ●●○ Stage 2 of 3)         |
| > Exhaust      ●●○ Torque Pipe  |  ✓ Finish under 1:55   ✓ Superman 0.5 s    |
|   Engine       ●●● Complete     |  ○ Go fast: under 1:17                     |
|   Flywheel     ●●○ Heavy        |                                            |
|   Drivetrain   ●●● Complete     |  Choose your pipe (D-pad ←/→, × to fit):   |
|   Gearing      ●●○ Short        |  +------------------+ +------------------+ |
|   Suspension   ●○○ Soft         |  | [✓] Torque Pipe  | | [ ] Screamer     | |
|   Tires        ●●○ Sand Paddle  |  | Hits hard out of | | Sings on long    | |
|   Frame        ●○○ Stock        |  | tight corners.   | | straights.       | |
|   Wheels       ●○○ Stock        |  | +6% low pull     | | +7% top power    | |
|   Brakes       ○○○ Stock        |  | -2% top power    | | +2% revs         | |
|                                 |  |                  | | -3% low pull     | |
|                                 |  +------------------+ +------------------+ |
|                                 |  [🔒 Stage 3: Works Balanced · Fast lap]   |
+---------------------------------+--------------------------------------------+
|  [L1/R1] Tabs   [D-pad] Pick   [×] Fit   [△] Customize   [○] Back            |
+------------------------------------------------------------------------------+
```

*Why this stays simple for a child:*
- **Bikes tab**: 5 big bike cards + `[△] Customize` button.
- **Upgrades & Setup tab**: One unified place (no separate confusing "Upgrades" vs. "Settings" split). Only the currently focused path expands on the right, showing 2–3 plain cards with green `+` gains and amber `-` trade-offs. Kids who don't want to tweak can just leave defaults on and still get stronger automatically.
- **Track Progress tab**: 7 track rows showing `✓/○` for Easy / Trick / Fast and what each track unlocks, with a `[×] Ride this track` shortcut.

### Customize Screen Sketch (4 Groups via `L1 / R1`, Turntable on Left)

```text
+------------------------------------------+-----------------------------------+
|                                          | CUSTOMIZE                Back (○) |
|                                          | [L1] Body | Parts | [Wheels] |    |
|                                          |      Rider                   [R1] |
|                                          +-----------------------------------+
|                                          | [Tires] Wheels  Chain  Pipe  FX   |
|          3D BIKE TURNTABLE               +-----------------------------------+
|         (auto-zooms to part)             | TIRES (cosmetic look)             |
|                                          | +--------------+ +--------------+ |
|                                          | | [✓] Stock    | | [ ] Letters  | |
|                                          | | (uses tread) | | [####|####]  | |
|                                          | +--------------+ +--------------+ |
|                                          | +--------------+ +--------------+ |
|                                          | | [ ] Tan-wall | | [ ] Checks   | |
|                                          | | [####|####]  | | [####|####]  | |
|                                          | +--------------+ +--------------+ |
|                                          | +--------------+ +--------------+ |
|  [R-stick] Turn   [L2/R2] Zoom           | | 🔒 Paddle    | | 🔒 Mud-look  | |
|  [△] Show Rider                          | | Level 12     | | Pine Ridge ✓ | |
|                                          | +--------------+ +--------------+ |
+------------------------------------------+-----------------------------------+
|  [L1/R1] Group   [←/→] Slot / Card   [×] Equip   [△] Rider   [○] Back        |
+------------------------------------------------------------------------------+
```

*4 groups keep every pill row to 5–7 items:*
- **Body (6):** Paint, Stickers, Fenders, Plate, Number style, Finish/Dirt
- **Parts (7):** Handlebars, Grips, Hand guards, Seat, Frame, Engine covers, Forks
- **Wheels & Power (5):** Tires, Wheels, Chain, Exhaust *(hidden on electric)*, Effects (Flames / Light strip)
- **Rider (6):** Helmet, Goggles, Jersey, Pants, Boots, Gloves *(auto-sets `rider: true`)*

---

## 6. Build Order (Small Publishable Parts + Parallel Work)

Each part compiles, passes `npm run check`, and can be published independently. **Parts inside the same Wave touch completely disjoint files** and can run side-by-side in separate git worktrees.

```text
Part 0 (Lead: Contracts)
  ├──► Part 1 (Sim Physics Hooks)         ─┐
  ├──► Part 2 (Upgrades & Challenges Data) ├─► Wave A (3 parallel worktrees, zero file overlap)
  └──► Part 3 (3D Tints, Decals & Pieces) ─┘
            │
            ├──► Part 4 (Cosmetics, Look v2 Codec & Pacing) ─┐ Wave B (2 parallel worktrees)
            └──► Part 5 (Visible Performance Upgrades)      ─┘
                      │
                      ├──► Part 6 (Garage UI & Pad Nav)     ─┐ Wave C (2 parallel worktrees)
                      └──► Part 7 (Customize UI & Studio)   ─┘
                                │
                                └──► Part 8 (UPGRADED=1 Balance Audit, Walk & Publish)
```

| Part | Goal & Publishable Value | Files Touched | Tests Needed | Parallel With |
|---|---|---|---|---|
| **0 (Lead)** | Add optional `BikeSpec` fields (`damperHighSpeed`, `rollingScale`, `throttleCurve`), expand `STATS` & `Path` choice types, expand `LOOK_SLOTS` | [contracts/bike.ts], [contracts/upgrades.ts], [progression/career.ts] | Existing `npm run check` stays green | None (Lead first) |
| **1 (Wave A)** | Wire `stability`, `damperHighSpeed`, `rollingScale`, `throttleCurve` deterministically into sim | [sim/index.ts], [sim/suspension.ts], [sim/tyre.ts], [sim/powertrain/electric.ts], [garage/bikes.ts] | Unit tests in `tests/sim-handling.test.ts`, `tests/powertrain.test.ts`, `tests/sim-surfaces.test.ts` verifying stock = identical output and each new field measurably & deterministically changes behavior | **Parts 2 & 3** |
| **2 (Wave A)** | 10 paths/bike, stage-gated Build Choices, ~12% rebalanced totals, multi-path `challenges.json` | [data/upgrades.json], [data/challenges.json], [progression/upgrades.ts], [progression/challenges.ts], [garage/resolve.ts], [garage/choice.ts], [lab/text.ts] | `tests/garage.test.ts` (every choice moves its promised stats + trade-offs; complete bike within 12%), `tests/challenges.test.ts` (multi-path tracks unlock cleanly in any order), `tests/upgrades-ride.test.ts` | **Parts 1 & 3** |
| **3 (Wave A)** | Expand `TINT[24]`, `uAccentGlow`/`uPipeGlow`/`uDirtStyle`, `1024×1024` `decalSheet`, split tint vs. decal updates, modular `buildExhaust`/`buildFenders`/`buildSeat`/`buildHelmet`, exhaust flames via `roost` pool | [render/model-kit.ts], [render/bike-material.ts], [render/bike-mesh.ts], [render/rider-mesh.ts], [render/bike.ts], [render/style.ts], [render/decals.ts], [render/stickers.ts], [render/roost-layer.ts] | `tests/customize.test.ts` (still 1 mesh, `<48k` fine / `<24k` coarse tris, valid indices/attributes, tint-only changes keep `uDecals` untouched, lost parts inherit new tints) | **Parts 1 & 2** |
| **4 (Wave B)** | Add 68 new cosmetics, v2 compact look codec (≤59 chars), level 2–25 every-level cadence, 7 Track & 5 Bike Mastery rewards | [data/items.json], [data/scoring.json], [progression/catalog.ts], [progression/profile.ts], [progression/career-store.ts], [ride/looks.ts] | `tests/progression.test.ts`, `tests/progression-pace.test.ts` (no empty look pool through L110; mastery rewards trigger once), `tests/net.test.ts` (worst-case 24-slot v2 look string ≤80 chars & matches `host.py` regex; v1 still decodes) | **Part 5** |
| **5 (Wave B)** | Connect fitted performance upgrades to visible bike parts (tread, big rotors, shock reservoir, exhaust shape, damper, wheels, battery) for player & remote riders | [ride/pose.ts], [ride/scene.ts], [ride/studio.ts], [render/riders.ts] | `tests/customize.test.ts` (upgraded spec changes visible parts; explicit cosmetic overrides cleanly) | **Part 4** |
| **6 (Wave C)** | 3-tab Garage UI (Bikes / Upgrades & Setup / Track Progress), live choice hover preview, `L1/R1` + 2D grid `padNavigator` | [ride/garage.ts], [ride/upgrades-view.ts], [ride/challenges-view.ts], [ride/garage.css], [ride/upgrades.css], [ride/menu.ts] | `tests/garage-choice.test.ts` + `scripts/walk/run.sh solo` verifying all tabs, choices, Open Garage, and controller navigation | **Part 7** |
| **7 (Wave C)** | 4-group Customize panel, camera angles for all 24 slots, `L2/R2` zoom, `△` Rider toggle, live hover preview | [ride/customize.ts], [ride/customize.css], [ride/app.ts] | `scripts/walk/run.sh solo` + `scripts/walk/run.sh together 8011` (all 24 slots equip & sync cleanly between two browsers) | **Part 6** |
| **8 (Lead)** | Full `UPGRADED=1` & extreme-build handling pass, pre-warm tire treads, `look.cjs` screenshots, `CHANGES`, publish `MotoX.html` | `tests/upgrades-ride.test.ts`, [ride/app.ts] (`CHANGES`), `game/builds/MotoX.html` | `npm run check`, `UPGRADED=1 npx vitest run`, `scripts/walk/run.sh solo`, `scripts/walk/run.sh together 8011`, `node scripts/walk/look.cjs`, real-Mac 60 fps test with 4+ riders | None (Lead integration) |

---

## 7. Risks & Questions for the Owner

### Key Risks & Mitigations
1. **Extreme build combos breaking jumps or handling tests (`UPGRADED=1`):** As [BACKLOG.md] notes, complete bikes already sit near handling margins (e.g., Electric MX front lift on sand). *Mitigation:* Cap cumulative linear gains at ~11%, keep trade-offs zero-sum, and add extreme-build sweeps (`Short + Torque + Flickable + Light Wheels` and `Tall + Screamer + Long + Rally Wheels`) to `tests/upgrades-ride.test.ts`.
2. **First-time geometry build stutter in multiplayer:** [BACKLOG.md] records 30–45 ms when building an unseen tire tread. *Mitigation:* Keep new exhaust/fender/helmet/seat pieces under ~650 tris (<3 ms build), pre-warm the 4 tire treads during map load, and keep `SPARE = 10` cache + `LOOK_SETTLES = 1200 ms`.
3. **Customize hover-preview lag:** Currently `BikeModel.setLivery` rebuilds `decalSheet` on every change. *Mitigation:* Separate `uTints` updates from `decalSheet` repaints (Part 3) and throttle canvas repaints to once per frame during D-pad scrolling.
4. **Menu complexity for younger players:** 10 paths + Build Choices + 24 look slots could feel busy. *Mitigation:* Auto-equip a solid "Balanced" default on every unlocked stage so tuning is always optional; keep every card to one plain sentence and green/amber stat lines; group Garage into 3 tabs and Customize into 4 groups.
5. **Multiplayer sync with older host apps:** An un-updated Mac `host.py` enforces `^[0-9A-Za-z.]{0,80}$`. *Mitigation:* Version `2` compact look strings max out at **59 chars**, so they pass through existing hosts untouched.

### Questions Only the Owner Can Answer (Max 5)

1. **Free basic settings vs. track-earned choices:** Should basic gearing (`short`/`tall`) and suspension (`soft`/`firm`) stay free from level 1 (with deeper Pro variants earned on tracks), or should all specialized options be earned on tracks?
   - **Suggested answer:** Keep basic Short/Tall gearing and Soft/Firm suspension free for instant experimenting, and earn Tire types on Pine Ridge plus all Stage 2–3 Pro forks on tracks.
2. **Two paths on one track:** On the three tracks that own two paths (`Dust Bowl`, `Test Track`, `Concrete City`), should the existing 3 challenges (`easy`, `trick`, `fast`) advance both paths together, or should the second path have its own 3 challenges?
   - **Suggested answer:** Advance both paths on the same 3 challenges — keeps every track card to 3 simple checkboxes and makes each win feel generous.
3. **Track & Bike Mastery cosmetics:** Should finishing all 3 challenges on a track (7 Track Mastery looks) or all 7 tracks on a bike (5 Bike Mastery looks) unlock a guaranteed themed look, or should all looks come strictly from level-ups?
   - **Suggested answer:** Yes — guaranteed themed rewards (like the Iowa Flannel Jersey or 450 Blue Backfire Flame) give exciting, concrete goals beyond random level drops.
4. **Exhaust flames & electric light strips style:** Do you prefer restrained realism (glowing hot header, subtle decel pops, clean electric status strips) or louder arcade flair (vivid colored jets, bright pulsing neon strips)?
   - **Suggested answer:** Restrained by default (`fx-ember`, `fx-pop`), with louder rare/epic ones (`fx-blue`, `fx-plasma`) unlocked at higher levels so each player can pick their taste.
5. **Visible performance upgrades vs. cosmetics:** When you fit Big Rotors, Gold Forks, or Sand Paddles, should they show automatically on the bike (with cosmetics able to override them), or should performance parts stay visually invisible?
   - **Suggested answer:** Show automatically whenever that visual slot is on Stock, and let any equipped cosmetic override it.
