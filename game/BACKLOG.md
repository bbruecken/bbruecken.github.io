# Backlog

Wanted, not started. Newest requests are not first in line: order is decided when a round is planned.

- **Reward for matching the landing slope.** A wrong angle costs little on a down slope today.
- **Rep and levels, next**: the pace wants real riders (`data/scoring.json`, `data/tricks.json`). With scripted ones the first new
  bike comes after about 1.7 hours and the last after 14. Near misses and objectives pay in the rules but nothing reports them.
- **Challenges**: the times in `data/challenges.json` come from scripted riders and want real ones, those of Iowa a first measuring.
  Looks run out after about level 76, so few levels bring anything from there on.
- **Complete bikes** (`UPGRADED=1`) miss 6 handling checks. Five are narrow (125: power slide 12.8 degrees for 13, whip 65.1 for 65, front
  wheel set down at 272 for 260 degrees a second, wheel lock after a wheelie 0.75 for 0.7; quickness at 15 km/h 20.7 for 18). One is real:
  on sand, body a little back lifts the Electric MX's front instead of adding drive.
- **The stock 250** is about 0.6 s slower to 100 km/h than a complete Electric MX, so getting it may feel like a step back at first.
- **Snowline**: some banks under the hairpins are steep enough to stall on from below; cutting down the snow skips checkpoints, so that is not
  timed; not raced by people yet, nor measured on a real computer.
- **A new tread on another rider** takes 30 to 45 ms to build the first time it is seen.
- **Careers on the home server**, one for each computer: a second `CareerKeeper` (`src/progression/keeper.ts`). Each visit
  leaves about 20 bytes in the document; after years they may want to be added up.
- **Better bumps**: nobody's fall is
  pushed by a bike riding into it. Feel and knock-down speeds (`BUMP` in `src/sim/bump.ts`) want real riders.
- **Breaking things, more of it**: benches and planters in the city, branches higher up in the crowns, and
  the flags at the gates (these are drawn only, not part of the map). The baked shade under a broken sign or fence stays.
  How hard things are (`BREAKS` in `src/sim/breaks.ts`) and how they sound want real riders.
- Falls seen by other players end within half a meter of the true place: where the rider lies is sent with the bike (`body` in `RiderState`). The last bounces are still each computer's own.
- An arm of a fallen rider can jump by 35 degrees in one frame as it comes to rest (`tests/fall-look.test.ts`, 'across'). Seen since the bikes got their new weights.
- Flat out on Snowline, the last jump lands at 9 to 12 m/s, hardest on the heavy bikes. Nobody crashes, but its landing could be longer.
- **Loose things stay where they were knocked** until a restart from the line. A bale shoved into the lane is still there when practising one
  feature, and caught a rider so on Iowa (s 881). `startAt` in `src/ride/session.ts` could put back what lies in the lane.
- **Copper Pit, s 889 to 896**: the slope steepens from about 13 to 37% just before the bend at 902, so everyone flies into it. Easing that crest
  would help. Iowa's last bend (s 1070 to 1083) may have a bump that unsettles leaned bikes; not confirmed.
- **Replays in Node** of long rides recorded in Chrome sometimes drift, though the page calls them exact. Cause unknown.
- **A long whip in Pro on the 125**: held to within 0.7 s of landing after 2.4 s of air it does not come back in time and the rider falls. Known, not new.
