# New ideas: first review and plan

A first look at what is under **New** in [IDEAS.md](IDEAS.md). Nothing here is started; the owner picks. Sizes compare the ideas with each other.

## Suggested order

1. Real training wheels (small, quick win)
2. Grand Tour (medium; mostly built from what is there)
3. Missouri (large; its moving obstacles are new)
4. Baby and Mommy (largest; in three steps, each playable by itself)
5. Rough terrain track (large; the owner wants to talk it through first)

## 1. Real training wheels (small)

- **What:** two small wheels on arms at the back, seen by everyone while a rider is in Training.
- **Catch:** bikes lean up to about 60 degrees, so stiff ones would dig into the ground. They swing up on a spring as the bike leans.
- **Plan:** the model for all five bikes; follow lean and ground; tell the other players which help mode a rider uses; hide the arms in a fall or let them come off.
- **Ride:** for looks only, so Training rides as it does today.
- **Question:** should a rider be able to turn them off?

## 2. Grand Tour (medium)

- **What:** one long list of challenges over all the maps, in steps from easy to very hard.
- **There already:** each track has an easy time, a trick and a fast time for each bike, kept with the player on the server. The tour is a second list beside those, so nobody loses anything.
- **Plan:** four steps (Rookie, Rider, Expert, Legend) with one challenge a map in each. New kinds beside time and trick: rep in one lap, a clean lap, a combo, a jump distance, the volcano, a race against your own ghost. A Tour page with a map list, progress and a "ride this one" button. A small item a step, a big one at the end.
- **Items:** small ones are looks nobody can earn otherwise; the big one is a whole golden outfit for bike and rider with a trail, or a bike of its own.
- **Catch:** the numbers must be hard but fair, which takes scripted rides on every map and then real riders.
- **Questions:** what should the big prize be? One tour a player on any bike, or one for each bike? Must it be done in Pro at the top?

## 3. Missouri (large)

- **What:** a track wrapped around a puppy the size of a hill, with things to dodge.
- **Plan:**
  - The ground and the lap: green hills, a river, a barn, woods, in the shared map tests like the others.
  - The puppy: a big model that breathes, blinks, licks and wags. The tongue sweeps over one stretch and the tail over another.
  - Two people with big hammers, on a steady rhythm with a wind-up you can read.
  - The schnauzer: turns its head after you, growls when near, does nothing else.
- **How:** obstacles in the game stand still today. Moving ones run on the clock everyone in a game shares, as the volcano does, and a hit reaches the ride as a push, which keeps recordings exact.
- **Catch:** the puppy must be cute and still leave 60 frames a second; fur is drawn as tufts, not hair by hair. Being hit should be funny: the tongue slows and slobbers you, the tail and hammers knock you flying.
- **Questions:** may the names be shown in the game? The page is public. Does a hit always put you down, or only in Pro?

## 4. Baby and Mommy (largest)

- **What:** a two-minute family game inside the Iowa farmhouse, with a baby to win.
- **Plan, in three steps:**
  1. **You against the computer.** Stop at the front door, press A or X, pick a role. One room with a window; the baby has four things to do, each on a button, and the mommy answers each with the right one in time. A happiness bar decides after 2 minutes. Win, and a baby in a seat with a helmet rides on the back of your bike, seen by all.
  2. **Two players.** The second one at the door takes the other role, and the others are seen riding past the window.
  3. **Taking the baby along.** A rider picks up the player who is the baby; that player rides along on the back, looking around, and can cry, laugh and wave.
- **Catch:** step 1 needs a new kind of screen, a room and two characters. Steps 2 and 3 need new messages through the host, so a change of `host.py` and a restart. The mommy needs about as much to do as the baby, or one role gets dull; to be tuned with players.
- **Kind to the baby:** it never gets hurt. In a fall it floats down with a little parachute, giggling.
- **Questions:** is the baby on the bike a look you keep for good? Should "Daddy" be a choice too?

## 5. Rough terrain track (large)

- **Plan:** first measure and improve how the suspension deals with sharp rocks and big drops, without changing the other tracks. Then a short test slope to ride and judge. Then the full mountain with several lines, and rep for smoothness.
- **Catch:** the ground is a net of points some meters apart, too coarse for rocks; it needs a finer one near the lines. Handling is what the owner is most particular about, so it goes in small steps.
- **Question:** when do we talk it through?

## The smaller ones

| Idea | Size | First thought |
|---|---|---|
| More trick poses (one-hander, nac-nac, heel clicker, can-can, tail whip) | Medium | Five poses and a place on the stick for each; good for the Grand Tour |
| Tune the rep of each trick | Small | Read it from the rides already recorded |
| Reward for matching the slope when landing | Small | The landing angle is measured already; add rep and a word on screen |
| 360 and scrub | Medium | Needs more turning in the air without making normal jumps twitchy |
| Second rider on a shared computer | Small | Names are on the server now, so "Not you?" may be enough; ask what is missing |
| More things that break | Medium | Benches, planters and flags have to become part of the map |
| Ride into a fallen rider | Medium | Today only the fallen bike can be hit |
| Fast falls end in the same place on every screen | Medium | A message at the moment of the fall |
| Several games at once | Medium | A change of the host; little use until many play |
