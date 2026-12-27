# Backlog

Wanted, not started. Newest requests are not first in line: order is decided when a round is planned.

- **Reward for matching the landing slope.** A wrong angle costs little on a down slope today.
- **Rep and levels, next**: the pace wants real riders (`data/scoring.json`, `data/tricks.json`). Near misses and
  objectives pay in the rules but nothing in the game reports them. Others in a room see neither parts nor looks.
- **Careers on the home server**, one for each computer: a second `CareerKeeper` (`src/progression/keeper.ts`). Each visit
  leaves about 20 bytes in the document; after years they may want to be added up.
- **Better bumps**: a fallen *rider* cannot be ridden into yet (only the fallen bike), and nobody's fall is
  pushed by a bike riding into it. Feel and knock-down speeds (`BUMP` in `src/sim/bump.ts`) want real riders.
- **Engine sounds of other riders.**
- **Breaking things, more of it**: benches and planters in the city, branches higher up in the crowns, and
  the flags at the gates (these are drawn only, not part of the map). The baked shade under a broken sign or fence stays.
  How hard things are (`BREAKS` in `src/sim/breaks.ts`) and how they sound want real riders.
- Falls seen by other players: over a planter or nose-first above about 85 km/h they can still end up 1 to 10 m from where they really did. Closing that needs a crash message through the host (exact state at the moment of parting, then the hips a few times a second).
