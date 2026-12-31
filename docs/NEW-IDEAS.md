# New ideas: first review and plan

A first look at what is under **New** in [IDEAS.md](IDEAS.md). Nothing here is started; the owner picks. Sizes compare the ideas with each other.

**All five are built** (December 2026), and so are most of the smaller ones: see [IDEAS.md](IDEAS.md). The plans stay here for the reasons behind them.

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
- **Also:** the arms fold up in the air, so they never clip a jump.
- **Question:** should a rider be able to turn them off?

## 2. Grand Tour (medium)

- **What:** one long list of challenges over all the maps, in steps from easy to very hard.
- **There already:** each track has an easy time, a trick and a fast time for each bike, kept with the player on the server. The tour is a second list beside those, so nobody loses anything.
- **Plan:** four steps (Rookie, Rider, Expert, Legend) with one challenge a map in each. New kinds beside time and trick: rep in one lap, a clean lap, a combo, air time and the volcano. Rep goals count before the bonus for riding with less help. A Tour page with a map list, progress and a "ride this one" button. A small item a step, a big one at the end.
- **Items:** small ones are looks nobody can earn otherwise; the big one is a whole outfit for bike and rider that shifts color, with a trail (gold is taken), or a bike of its own.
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
- **Fair:** in Training a hit only shoves you, and nobody is put back on the track in front of a hammer.
- **Catch:** the puppy must be cute and still leave 60 frames a second; fur is drawn as tufts, not hair by hair. Being hit should be funny: the tongue slows and slobbers you, the tail and hammers knock you flying.
- **Questions:** may the names be shown in the game? The page is public. Does a hit always put you down, or only in Pro?

## 4. Baby and Mommy (largest)

- **What:** a two-minute family game inside the Iowa farmhouse, with a baby to win.
- **Plan, in three steps:**
  1. **You against the computer.** Stop at the front door, press A or X, pick a role. One room with a window; the baby has four things to do, each on a button, and the mommy answers each with the right one in time. A happiness bar decides after 2 minutes. Win, and a baby in a seat with a helmet rides on the back of your bike, seen by all.
  2. **Two players.** The second one at the door takes the other role, and the others are seen riding past the window.
  3. **Taking the baby along.** A rider picks up the player who is the baby; that player rides along on the back, looking around, and can cry, laugh and wave.
- **Catch:** step 1 needs a new kind of screen, a room and two characters. Steps 2 and 3 need new messages through the host, so a change of `host.py` and a restart. The mommy needs about as much to do as the baby, or one role gets dull; to be tuned with players.
- **Rules around it:** the door opens in free ride only, not in a race; it says when two are already playing; if one leaves, the computer takes over; the baby on a bike can hop off.
- **Kind to the baby:** it never gets hurt. In a fall it floats down with a little parachute, giggling.
- **Questions:** is the baby on the bike a look you keep for good? Should "Daddy" be a choice too?

## 5. Rough terrain track (large)

- **Plan:** first measure and improve how the suspension deals with sharp rocks and big drops, without changing the other tracks. Then a short test slope to ride and judge. Then the full mountain with several lines, and rep for smoothness, only above a certain speed so crawling does not pay.
- **Catch:** the ground is a net of points some meters apart, too coarse for rocks; it needs a finer one near the lines. Handling is what the owner is most particular about, so it goes in small steps.
- **Question:** when do we talk it through?

## The smaller ones

| Idea | Size | First thought |
|---|---|---|
| More trick poses (one-hander, nac-nac, heel clicker, can-can, tail whip) | Medium | Eight poses are too many for one stick with one button, so perhaps four on each bumper; good for the Grand Tour |
| Tune the rep of each trick | Small | Read it from the rides already recorded |
| Reward for matching the slope when landing | Small | The landing angle is measured already; add rep and a word on screen |
| 360 and scrub | Medium | Needs more turning in the air without making normal jumps twitchy |
| Second rider on a shared computer | Small | Names are on the server now, so "Not you?" may be enough; ask what is missing |
| More things that break | Medium | Benches, planters and flags have to become part of the map |
| Ride into a fallen rider | Medium | Today only the fallen bike can be hit |
| Fast falls end in the same place on every screen | Medium | A message at the moment of the fall |
| Several games at once | Medium | A change of the host; little use until many play |

## Drafts to start from

A first proposal; every number is a guess until it has been ridden or played.

### Grand Tour: the list

Times derive from `bike-gas-125` fast times in `challenges.json` (rounded to whole seconds): **Rookie 1.60×**, **Rider 1.30×**, **Expert 1.10×**, **Legend 0.97×**. Timed clean laps use one step looser (1.30× Expert, 1.10× Legend). Only working `tricks.json` IDs appear (`scrub` and `spin-360` omitted). Lap-rep goals use base rep (1x, multiples of 5) and are guesses to playtest; combos assume `comboMax: 5` means five chained tricks (guess).

|Map ID|Rookie|Rider|Expert|Legend|
|---|---|---|---|---|
|`test-track`|Time ≤53s|2-trick (`no-footer`)|`no-footer` 1.2s|Clean lap ≤36s|
|`pine-ridge`|`drift` 1.5s|Clean lap|Time ≤80s|1500 rep/lap|
|`stadium-cross`|2-trick (`air-time`+`clean-landing`)|`whip` 45°|900 rep/lap|Time ≤36s|
|`dust-bowl`|Clean lap|`backflip` ×1|3-trick (`backflip`)|Time ≤50s|
|`iowa`|450 rep/lap|Time ≤85s|`superman` 1.0s|4-trick (`superman`)|
|`city`|`wheelie` 4s|750 rep/lap|Clean lap ≤70s|4-trick (`near-miss`)|
|`snowline`|Time ≤144s|`stoppie` 1.5s|1400 rep/lap|Clean lap ≤99s|
|`palm-island`|Clean lap|Time ≤133s|`no-hander` 1.2s|2200 rep/lap|
|`copper-pit`|Clean lap|1100 rep/lap|Time ≤118s|`frontflip` ×1|
|`ember-peak`|Time ≤182s|`volcano` ×1|Clean lap ≤148s|3-trick (`volcano`)|
|`lost-temple`|`bunny-hop` ×2|Clean lap|Time ≤113s|4-trick (`corner`)|
|`fun-fair`|600 rep/lap|`air-time` 1.8s|3-trick (`backflip`)|Time ≤99s|

### Trick poses

- **One-hander:** One hand grips a bar while the other reaches wide; feet stay pegged, hips stay centered, and the bike flies level. *Vs. `no-hander`:* one arm stays anchored for an uneven shape readable on short jumps.
- **Nac-nac:** Both hands grip the bars; one foot stays pegged while the other leg kicks back over the rear fender to the same side, twisting the hips as the bike tilts slightly away. *Vs. `no-footer`/`superman`:* one leg crosses behind the seat side-saddle rather than both feet splitting or trailing back.
- **Heel clicker:** Both hands hold the bars; both legs swing forward past the arms to tap heels ahead of the bars, hips tucked low over a flat bike. *Vs. `no-footer`/`superman`:* feet shoot in front of the bars rather than out or behind.
- **Can-can:** Both hands hold the bars; one leg crosses forward over the tank to hang beside the other on one side, hips turned sideways on an upright bike. *Vs. `no-footer`/`superman`:* both legs stack forward on one side (unlike nac-nac's rear kick).
- **Tail whip:** Both hands grip the bars while both feet lift off the pegs, hips hover over the stem, and the bike spins 360° underneath before the feet catch the pegs. *Vs. `whip`:* `whip` keeps feet pegged and kicks sideways and back; tail whip spins the frame full circle under a hovering rider.

### Baby and Mommy: the rules

**Rules:** Matches last **120 seconds**. Happiness runs **0–100**, starting at **50** (clamped; play always runs the full 2 minutes). At 0:00, **Mommy wins ≥50**, **Baby wins <50**. One baby action runs at a time, with a **1.0s** breather after. A wrong button counts as a miss and locks Mommy for **0.5s**.

|Baby action (button)|Mommy answer (button)|React|Hit/Miss|Cooldown|
|---|---|---|---|---|
|**Cry** (A/Cross): wails|**Rock/Pacifier** (A/Cross)|2.5s|+8/-10|3s|
|**Messy diaper** (B/Circle): stink cloud|**Change** (hold B/Circle 0.6s)|3.0s|+10/-12|5s|
|**Food mess** (X/Square): flings puree|**Wipe up** (X/Square)|2.2s|+8/-10|4s|
|**Play with toy** (Y/Triangle): tosses rattle|**Catch/Play** (Y/Triangle)|1.8s|+12/-6|3s|

**Keeping both roles fun:**
- **Baby:** Has **Fake-out** (RB/R1, 8s cooldown)—a 0.6s wiggle that docks Mommy **-6** if she bites. Idling 5s makes the baby sleepy (**+4** every 3s), stopping stalls. In the final **30s ("Bedtime Rush")**, cooldowns drop 30% and react windows shrink **0.4s**.
- **Mommy:** Earns **+2** for answering in the first half of the window, and **+5** plus +1s on Baby's next cooldown for a 3-streak. Between prompts, **Peek-a-boo** (LB/L1, 6s cooldown) gives **+3** unless Baby interrupts with Cry or Food mess.

**Computer play:**
- **AI Mommy — Easy:** Reacts in **1.4–2.4s** (often missing Toy and late rushes), slips **20%**, bites **60%** of fake-outs, skips Peek-a-boo. **Hard:** Reacts in **0.6–1.3s**, slips **5%**, bites **15%** of fake-outs, uses Peek-a-boo after any 3s pause.
- **AI Baby — Easy:** Acts every **3.5–5.0s**, favors Cry/Diaper, uses no fake-outs, skips the final-30s rush. **Hard:** Acts every **1.5–2.5s**, chains Toy/Food prompts after Diaper holds, fires fake-outs every **10–12s**, and uses the full Bedtime Rush.
