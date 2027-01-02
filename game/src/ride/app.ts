import { createSound } from '../audio/sound.ts';
import { createInput } from '../input/input.ts';
import { createMixer, sampleBike } from '../input/rumble-mix.ts';
import { createRumble, DEFAULT_RUMBLE, type ActuatorPad } from '../input/rumble.ts';
import type { Ground } from '../contracts/bike.ts';
import type { MapDef, Swing } from '../contracts/map.ts';
import type { FamilyButton, Hands } from '../family/house.ts';
import { packHome, readHome } from '../family/link.ts';
import { FamilyGame } from '../family/rules.ts';
import { atDoor, FAMILY_BUTTONS, FAMILY_KEYS, FamilyVisit, walk, type Neighbor } from '../family/visit.ts';
import { visitView } from '../family/visit-view.ts';
import { el, setText } from '../lab/dom.ts';
import { lapText, number } from '../lab/text.ts';
import { rideOf } from '../garage/choice.ts';
import { CareerStore } from '../progression/career-store.ts';
import type { Feat } from '../progression/challenges.ts';
import { SCORING } from '../tricks/catalog.ts';
import { modePays, roundRep } from '../tricks/scorer.ts';
import { getMap, MAPS } from '../maps/index.ts';
import { createOnline } from '../net/online.ts';
import { riderState } from '../net/state.ts';
import { onlineUi, playerKey } from '../net/ui.ts';
import type { RemoteRider } from '../contracts/map.ts';
import type { RiderInput } from '../contracts/bike.ts';
import { createCapture } from './capture.ts';
import { challengeList, wonText } from './challenges-view.ts';
import { customizePanel } from './customize.ts';
import { createUploader, soloTarget, type RideFiles } from '../net/rides.ts';
import { wheelGaps } from './gaps.ts';
import { checkText, GraphicsCheck } from './check.ts';
import { garagePanel } from './garage.ts';
import { graphicsPanel, loadGraphics, saveGraphics } from './graphics.ts';
import { frontPage } from './front.ts';
import { connectedPad, feelPanel, mapPicker, modePicker, padNavigator, setupPanel, soundPanel, startButtons, vibrationPanel } from './menu.ts';
import type { TourFeat } from '../progression/tour.ts';
import { FAMILY_LOOK } from '../progression/catalog.ts';
import { tourPage, tourWonText } from './tour-view.ts';
import { carriedBy, lookOf, lookText } from './looks.ts';
import { Recorder } from './record.ts';
import { repLine } from './rep.ts';
import { trickFeed } from './trick-feed.ts';
import { leaderboardPage } from './leaderboard.ts';
import { tricksPage } from './tricks-page.ts';
import { replayView } from './replay-view.ts';
import { Rival } from './rival.ts';
import { playerLivery } from '../render/riders.ts';
import { RideScene } from './scene.ts';
import { careerKeeper, hostStore } from './player-store.ts';
import { feedbackPage, keepWith } from './feedback.ts';
import { bestLap, loadRival, loadSettings, loadSound, loadStabilizers, loadTools, noteLap, rodeBefore, saveRival, saveSettings, saveSound, saveStabilizers, saveTools } from './settings.ts';
import { DT, RideSession, type RideEvent } from './session.ts';
import { defaultConfig, lapClass, type RideConfig } from './setup.ts';
import { gpuTimer, Meter } from './perf.ts';
import { telemetryPanel, type Readable } from './telemetry.ts';
import type { FeatureId } from './track.ts';

/** The bike while its rider is in the menu and others ride on: held where it is. */
const HANDS_OFF: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 1, clutch: 1, steer: 0, leanForward: 0, leanSide: 0,
  shiftUp: false, shiftDown: false, pose: 'seated',
};

/** What the map's own swings say when they put a rider down. */
const SWATTED: Record<Swing['kind'], string> = { tongue: 'LICKED off the bike', tail: 'WAGGED off the bike', hammer: 'HAMMERED!' };
const CRASHES: Record<string, string> = {
  rider: 'the rider hit the ground',
  bars: 'the handlebars hit the ground',
  frame: 'the frame hit hard',
  impact: 'too hard a landing for the suspension',
  pose: 'landed before getting back on the bike',
  sideways: 'landed sideways',
  'tip-over': 'fell over',
  'loop-out': 'looped out or went over the bars',
  burned: 'burned up in the fire',
  swatted: 'swatted',
};

/** Shown on the start screen. */
const CHANGES = [
  'Electric bikes: charge and heat are gone, from the screen and from the ride. Full power, always. They still slow down when you let off the gas.',
  'The Battery and Cooling upgrades now do things you can feel: Battery makes the bike lighter with more punch, Cooling gives more power and more top speed. All you have earned stays.',
  'NEW: real water. Waves, foam on the shore, a bottom you can see where it is shallow, and a big splash when you ride through it.',
  'Better light and sky: brighter clouds, mist between far hills, a gloomier Ember Peak, and shade you can see more in.',
  'A finer bike and rider: a real motocross helmet and boots, guards on knees and elbows, rounder shoulders, slotted brake discs, glossier plastic.',
  'The ground looks more real: torn-up track edges with grass creeping in, loose dirt along the sides, dark wet mud.',
  'NEW: Catch That Baby! The game in the farmhouse in Iowa is all new. Walk around the room with the left stick. The baby crawls under things to hide and makes a mess; Mommy or Daddy looks for it, catches it and cleans up. Alone or with two.',
  'Tire stacks on the inside of corners stand further back on ten maps: cutting in a little while leaned over no longer throws you off.',
  'Fixed: a full whip on a long jump in Pro could go over too far and never come back, above all on an upgraded bike. Let go in time and it straightens, on every bike.',
  'After a 360 the bike stays straight, even with the sticks still held over.',
  'Practising one part of a track starts with a clear lane: a bale you shoved into it last time is back in its place.',
  'Copper Pit: the edge before the long way down into the pit is rounder, so you are not thrown off it into the bend.',
  'Water and licks wash you: ride through a pond or get licked in Missouri, and you and your bike come clean just where you were touched.',
  'The baby on the back gets dirty too, and needs a wash as much as you do.',
  'Fixed: a 360 could spin on past straight and throw you off. Now it stops straight, goes on round when you let go of the brake but keep the sticks over, and always counts as a 360, not as a whip.',
  'NEW: an easy motocross whip. In the air, hold the right bumper and pull the left stick back; the right stick picks the side. Let go to straighten before you land.',
  'The tail whip is gone: that is for bicycles and scooters. The last Grand Tour goal in Iowa asks for a superman instead.',
  'NEW: send feedback or an idea right from the game. Pause, choose Send feedback or an idea, type it and press Send.',
  'Missouri: the puppy looks and moves like a real dog. It goes for you with its tongue, its whole body behind it. The tail goes up and down: time it and ride under. The hammers are bigger and come down in the middle of the track.',
  'Baby and Mommy: the meter starts at 50, and the game is over as soon as it reaches 0 (the baby wins) or 100 (the mommy wins).',
  'NEW: Razorback, a rough ride down a red desert mountain: ledges, a rock garden, a steep chute, a big drop and a canyon gap. Smooth beats fast. Blue flags show the easy way, orange the big one.',
  'Fixed: the 360 and the scrub turned into a no-hander when the bumper was pressed in the air.',
  'Benches, planters and the flags at the gates break when you hit them.',
  'NEW: Missouri, a map around a giant puppy. Dodge its tongue, its wagging tail and two people with big hammers, and do not wake up the schnauzer.',
  'NEW: the Grand Tour, on the first page: a goal on every track in four steps, from Rookie to Legend. Each step brings a look, and all four the big one.',
  'NEW: Baby and Mommy, a small game in the farmhouse in Iowa. Stop at the front door (look for the heart) and press Cross. Play against the computer, or against whoever comes in after you.',
  'NEW: win Baby and Mommy and the baby rides on the back of your bike, helmet on. In a fall it floats down with a parachute. Take it off in Customize.',
  'NEW: is another player the baby in the house? Stop at the door and press Square to take them along for a ride. They look around with the right stick.',
  'NEW: four more air tricks: one-hander, nac-nac, heel clicker and can-can. Hold the left or right bumper and push the left stick; the Tricks page shows which way.',
  'NEW: the 360 and the scrub work now. Off a big jump, both sticks to one side with the rear brake spin you round; sticks apart with the rear brake lay the bike flat.',
  'NEW: real training wheels on the bike in Training. Settings turns them off.',
  'Signs, torches, crates, barriers, benches, bamboo and more on the five new maps now really go down when you hit them. Before, you rode right through the picture.',
  'The menu now tells you when it cannot find your controller, and what to do about it.',
  'Iowa: the tire stacks on the inside of the corners stand further back, so they no longer catch you when you lean over them.',
  'Ember Peak: the volcano now has a clear place to land. No more rocks, trees or fence behind it, and flags lead you back to the track, so the lap counts.',
  'NEW: a leaderboard! Who has the most rep, and who holds the fastest lap on each track. Find it at the top of the menu.',
  'NEW: five big maps, each about 2 km a lap! Palm Island (beaches, dunes, a lighthouse, a shipwreck), Ember Peak (up and down a volcano), Lost Temple (jungle, river, ruins), Copper Pit (down into an open mine and out again) and Fun Fair (mega-ramps, a funnel, a half-pipe).',
  'NEW: lava burns! Ride or fall into it on Ember Peak and you go up in flames.',
  'NEW: the volcano jump. At the end of the Ember Peak lap, ride up the second volcano on the right, 28 m high, and fly over its crater. It erupts every 8 seconds, and thick glowing smoke tells you it is about to. Make it and everything at stake pays 3 times the rep. Too slow or badly timed, and you burn.',
  'NEW: a deeper garage. Twelve upgrades for each bike instead of seven, and choices inside them, such as an exhaust for pull or for revs. The five new ones are earned on the new maps, and you can see upgrades on the bike.',
  'NEW: 68 new looks. Fenders, exhausts, frames, forks, engine covers, number styles, helmets, goggles, pants, boots, gloves, finishes, and fire from the exhaust or a light strip. Ten are yours from the start.',
  'NEW: every level now brings a look. Do all three challenges on a track with one bike, or every track with one bike, and you get a special one.',
  'Customize has pages, and All looks lists everything there is and how to get it.',
  'NEW: everything you earn is kept on the server under your name: rep, upgrades, bikes, looks, best laps and settings. Pick your name on any computer here and ride on. Everyone starts fresh.',
  'NEW: upgrades are earned on the tracks. Each track has three goals for each bike: an easy time, a trick and a fast time. Each one you make adds a part to that track\'s upgrade. The track cards and the garage show what is left. Everything you already have stays yours.',
  'NEW MAP: Iowa! Corn higher than your head, a red barn, tractors and a combine, cows, horses and pigs, and a pond to jump. Tires flatten the corn.',
  'NEW: MotoX can be an app with its own icon. Look for "Install MotoX on this computer" on the first page in Chrome.',
  'NEW: a Tricks page in the menu: every trick, what it pays and how to do it.',
  'NEW: bunny hop! Pull the right stick down and flick it up quickly: both wheels leave the ground. It works standing still too, and earns rep.',
  'Wheelies turn much quicker with the right stick to the side.',
  'The bikes are further apart now. Bigger bikes are heavier: they turn, lean over, hop and wheelie more slowly, and have a higher top speed, from 109 km/h on the 125 to 148 on the 450. Pick the bike that suits the track.',
  'Tricks and laps earn more rep the less help you have: 25% more in Weekend, 50% more in Pro. Rep now comes in fives.',
  'Landing a whip is more forgiving, in every mode: you can come down further sideways and leaned over further.',
  'Backflips now need timing in Weekend and Pro: let go when you are most of the way round. Too early and you land short, too late and you go too far. Training still finishes them for you.',
  'NEW: air tricks are on the left bumper and the left stick, no longer on the D-pad. In the air, hold L1 and push the stick: up for Superman, left for No-hander, right for No-footer. Let go before you land. On the ground L1 is still the rear brake.',
  'NEW: your tricks are named on screen, with the rep each one pays and the combo building up. Ride on cleanly to keep it; a crash shows what you lost.',
  'The camera no longer tilts or looks to the side when you move the sticks. It only follows the bike.',
  'NEW: rides you do alone are now saved by the host too, as in Ride together (controls, bike motion, name, controller and browser version), to improve the game. Only when you play from the host\'s address.',
  'New map: Snowline. One long ride down a mountain, from a snowy summit through rock and pines to the valley.',
  'NEW: customize your bike: handlebars, grips, tires, wheels, seat, stickers, hand guards, chain, exhaust and your own race number. Others see it in multiplayer. Looks only: the bike rides the same.',
  'NEW: a simple first page: ride solo; ride together, where you start a game or join the one that is on; or Development, where the tuning, recordings and replays went. Sound, graphics and controls are under Settings.',
  'NEW RIDING, first version: you no longer fall or slide out from leaning, braking or gas, in any mode. Come in too fast and you run wide.',
  'Move your body to the outside with the right stick and the bike turns much tighter at speed. In a berm, lean with the berm. A light buzz tells you when it is right.',
  'NEW: earn rep for fast corners, clean landings, good laps and tricks. Body to the outside pays most. Levels bring new bikes and looks.',
  'NEW: Career. Start on the 125, build it up in seven ways, and earn four more bikes one by one. The Garage shows what each upgrade brings; gearing, suspension feel and tire type are free to set. The Open garage still has every bike, with any upgrades. Changed bikes have their own best laps and ghost.',
  'Leaning hard into a turn right after a landing no longer makes you fall while both tires are down.',
  'NEW: race your best lap. A see-through rider replays your fastest lap on each map and bike, and you see how far ahead or behind you are. Switch it off in the menu.',
  'Crashes should stutter less: broken glass, straw, pieces and parts are now made ready while the map opens.',
  'In multiplayer, a rider who falls ends up in much the same place on every screen.',
  'NEW: broken and loose things sit firmly on the ground, with a soft shadow under them.',
  'NEW: shop windows in the city shatter when you hit them at speed.',
  'NEW: in multiplayer you hear the engines of riders near you, gas and electric, from the side they are on.',
  'NEW: in a wheelie you can ride up and over low things: planters, benches, crates, low walls, even cars if the front wheel is high enough.',
  'NEW: hit something solid and the bike falls over once instead of tumbling on the spot. Over something low, the rider flies on.',
  'NEW: Auto keeps the picture sharp: short stutters no longer lower it, and it recovers within seconds. Leaves, grass and dust right in front of the camera thin out.',
  'NEW: falls look human. The rider reaches for the ground, tucks and rolls, and props up to look around afterwards.',
  'NEW stoppie: brake hard with the right stick forward and the rear comes up at once, at any speed. How far forward sets how high.',
  'NEW wheelie: the right stick does it all. Back sets how high, sideways leans and steers, tight if you push it all the way. The left stick only turns the bars until the front is down again.',
  'NEW: in the air the bike lines itself up with the landing unless you move the right stick. A rough landing no longer throws you off by itself.',
  'NEW: hay bales are heavy and soft. They get shoved, topple and tumble in one piece, with loose straw; only a very hard hit bursts one. Banners crumple and boxes squash.',
  'NEW: Graphics check, under Graphics in the menu. It takes about a minute and shows what costs your computer the most. High and Ultra now lower only the sharpness when they get too slow.',
  'NEW: Ultra goes for depth instead of extra pixels: deeper ruts, shade under everything, hazier distance. High should run smoother again on Macs.',
  'NEW: leaning out pays more the faster the corner, most of all above 75 km/h. The camera is calmer.',
  'More grip, stronger brakes and sharper turns everywhere.',
  'On concrete the tires leave a mark only when they skid: in a burnout, a slide or under hard braking.',
  'Speed feels faster: the camera moves in and opens up. Choose Off, Normal or Strong under Graphics.',
  'New graphics level Ultra, for strong graphics cards: soft shading, glow, sun rays and blur at speed. Auto never picks it.',
  'You hear the speed: wind that roars when you are fast, tires on dirt, sand and concrete, and a whoosh when you pass something close.',
  'Things beside the track break: posts, cones, flags, signs, banners, fences, barriers, hay bales and tire stacks. Light ones fly off at speed; heavy ones cost speed and can upset the bike, most on Pro.',
  'What you broke stays broken when you restart. The Start button, a race or another map sets it all up again. A broken fence is no shortcut: nothing counts until you are back where you left the track.',
  'More to hit: low branches that bend and snap, young trees, bushes and small cactuses, and crates, pallets, barrels, bins, boxes, plant pots and street signs. Trunks stay solid; a hard hit shakes their leaves down.',
  'Heavy hits knock parts off the bike: front fender, number plate, levers and hand guards. They lie there until you press Start. Looks only: the bike rides the same.',
  'In multiplayer everyone sees the same things broken, also those who join later. The host needs the new MotoX Host for that.',
  'A new look for every map: skies, distances, trees, ruts and meadows, spectators, city shops, and the rider.',
  'Bikes bump into each other in multiplayer. A hard hit from the side or behind can put a rider down. The host can switch it off.',
  'The rider comes off the bike in a crash, thrown the way it happened, and bikes show their damage.',
];

export function startRide(root: HTMLElement): void {
  const saved = loadSettings();
  const career = new CareerStore(careerKeeper(), { rode: rodeBefore(), later: (again, ms) => void setTimeout(again, ms) });
  /** The map on screen: the one being ridden, or that of a replay. */
  let shown = getMap(saved.map);
  // Always the ground of the map on screen, for the parts that outlive a change of map.
  const ground: Ground = {
    height: (x, z) => shown.ground.height(x, z),
    normal: (x, z) => shown.ground.normal(x, z),
    surface: (x, z) => shown.ground.surface(x, z),
  };
  const input = createInput({ preset: saved.preset, tuning: saved.tuning });
  const recorder = new Recorder();
  const controller = () => ({ preset: input.preset, tuning: structuredClone(input.tuning) });
  const session = new RideSession(shown, { ...defaultConfig(), ...saved.config, ...rideOf(career.career) }, recorder, controller);
  const capture = createCapture(recorder, () => recorder.finalCheck(session.sim), (text) => say(text));
  // Vibration only reads the sim: it has no part in what is ridden or recorded.
  const vibration = { ...DEFAULT_RUMBLE, ...saved.rumble };
  const mixer = createMixer({ engine: () => vibration.engine });
  const rumble = createRumble(() =>
    input.padIndex === null ? null : (navigator.getGamepads?.()[input.padIndex] ?? null) as ActuatorPad | null);
  rumble.strength = vibration.strength;
  let rumbleRespawns = -1;
  /** After the frame's ticks: `seconds` is the time they simulated. */
  function vibrate(seconds: number): void {
    if (session.respawns !== rumbleRespawns) {
      rumbleRespawns = session.respawns;
      mixer.reset();
      rumble.stop();
    }
    if (input.device !== 'gamepad') return rumble.stop();
    if (seconds > 0)
      rumble.play(mixer.update({
        ...sampleBike(session.sim.view, session.sim.tyres, session.spec, ground, session.input?.throttle ?? 0, session.sim.bodyRight),
        knocks: session.knocks, knock: session.knock, smashes: session.smashes, smash: session.smash,
      }, seconds));
  }

  const canvas = el('canvas', { role: 'img' });
  root.append(el('h1', { class: 'hidden' }, 'Moto'), canvas);
  let scene: RideScene;
  try {
    scene = new RideScene(canvas, shown);
  } catch {
    root.append(el('p', { class: 'fatal' }, 'This browser cannot draw 3D graphics.'));
    return;
  }
  canvas.setAttribute('aria-label', shown.name);
  function show(map: MapDef): void {
    shown = map;
    canvas.setAttribute('aria-label', map.name);
    scene.setMap(map);
  }

  // ---- Heads-up display ----------------------------------------------------
  const speed = el('strong', { class: 'speed', 'data-test': 'speed' });
  const gear = el('div', { 'data-test': 'gear' });
  const engine = el('div', { class: 'bar' }, el('span'));
  const rep = repLine(career);
  const tricks = trickFeed();
  const build = el('small', { class: 'build', 'data-test': 'build' }, `build ${capture.build}`);
  const laps = el('div', { class: 'laps', 'data-test': 'laps' });
  const rivalGap = el('strong');
  const rivalLine = el('div', { class: 'laps', hidden: '', 'data-test': 'rival' }, el('span'), rivalGap);
  const drive = el('div', { class: 'panel drive' }, el('div', {}, speed, el('small', {}, ' km/h')), gear, engine, laps, rivalLine, rep.node);
  const banner = el('div', { class: 'banner', role: 'status', hidden: '', 'data-test': 'banner' });
  const readout = telemetryPanel();
  const fps = el('pre', { class: 'panel telemetry fps', hidden: '', 'data-test': 'fps' });
  let repWanted = true;
  const toast = el('div', { class: 'toast', role: 'status', hidden: '', 'data-test': 'toast' });
  let toastUntil = 0;
  const say = (text: string, seconds = 1.5) => {
    toast.textContent = text;
    toast.hidden = false;
    toastUntil = performance.now() + seconds * 1000;
  };
  const toggle = (label: string, on: boolean, test: string, set: (on: boolean) => void) => {
    const box = el('input', { type: 'checkbox', 'data-test': test });
    box.checked = on;
    set(on);
    box.addEventListener('change', () => {
      set(box.checked);
      box.blur();
    });
    return el('label', { class: 'check' }, box, ` ${label}`);
  };

  let paused = true;
  let started = false;

  // ---- Menu and feel -------------------------------------------------------
  let config = session.config;
  const remember = () => {
    recorder.change({ controller: controller() });
    saveSettings(config, { preset: input.preset, tuning: input.tuning, rumble: vibration, map: session.map.id });
  };
  const change = (next: RideConfig) => {
    config = next;
    session.configure(next);
    dress();
    remember();
    lastLap = null;
    showBests();
  };
  // ---- Career and garage -----------------------------------------------------
  let who = { name: 'Rider', colour: 0 };
  let look = '';
  let trainingWheels = loadStabilizers();
  /** The player who sits on the back as the baby, 0 for nobody, and since when, s. */
  let carrying = 0, carriedFor = 0;
  /** The players who are in the house. */
  let neighbors: Neighbor[] = [];
  let visit: FamilyVisit | null = null;
  const dress = () => {
    const also = { ...(trainingWheels && config.assist >= 1 ? { stabilizers: true } : {}), ...(carrying ? { passenger: true } : {}) };
    const livery = { ...playerLivery(who), ...lookOf(career.career, also) }, now = JSON.stringify(livery);
    if (now !== look) scene.setLivery(livery);
    look = now;
    online.setLook(lookText(career.career, also, carrying));
  };
  /** The bike to ride has changed, but not yet the one being ridden: by another tab, a late answer or a stage just earned. */
  let late = false;
  /** Whether what is ridden is of the career or of the open garage. */
  let rides = career.career.garage.mode;
  const inRace = () => online.racing && online.room?.phase !== 'results';
  /**
   * Puts the bike and parts of the garage under the rider. What came by itself waits for a new start
   * if a lap is under way, unless it is `now`. In a room there is no starting over: only a race is waited for.
   */
  function takeGarage(now = false): void {
    const ride = rideOf(career.career);
    const same = ride.bike === config.bike && JSON.stringify(ride.parts) === JSON.stringify(config.parts);
    if (paused) dress();
    late = !now && (!paused || (!same && (inRace() || (!online.active && session.fromLine && !session.onLine))));
    if (late) return;
    rides = career.career.garage.mode;
    if (!same) change({ ...config, ...ride });
    dress();
  }
  const garage = garagePanel(career, {
    opened: () => (sheet.hidden = true),
    closed: () => (sheet.hidden = false),
    customize: (slot) => customize.open(slot),
  });
  /** Back to wherever it was opened from. */
  let fromGarage = false;
  const customize = customizePanel(career, {
    color: () => who.colour,
    opened: () => {
      fromGarage = garage.open;
      garage.node.hidden = sheet.hidden = true;
      menu.classList.add('staged');
      root.classList.add('staging');
    },
    closed: () => {
      scene.strike();
      menu.classList.remove('staged');
      root.classList.remove('staging');
      if (fromGarage) return garage.show();
      sheet.hidden = false;
      front.focus();
    },
  });
  career.onChange = (changed) => {
    rep.update();
    // Choosing something in the garage is wanting it at once.
    takeGarage(changed && paused);
    if (!paused) return;
    tour.update(career.career.owned, { map: session.map.id });
    showBests();
    garage.update();
    customize.update();
  };
  const setup = setupPanel(() => config, change, input, remember, vibrationPanel(vibration, () => {
    rumble.strength = vibration.strength;
    remember();
  }, () => rumble.test()), {
    on: trainingWheels,
    change: (on) => {
      trainingWheels = on;
      saveStabilizers(on);
      dress();
    },
  });
  const leaderboard = leaderboardPage();
  const tricksGuide = tricksPage();
  tricksGuide.update(input.buttonLabels, input.preset);
  const feel = feelPanel(() => config, change, input, remember, (path, value) => session.setTuning(path, value));
  const graphics = loadGraphics();
  const applyGraphics = () => scene.setGraphics(graphics);
  applyGraphics();
  const graphicsBlock = graphicsPanel(graphics, () => {
    applyGraphics();
    saveGraphics(graphics);
  }, () => startCheck());
  // ---- Multiplayer: nothing connects until the player asks ------------------
  const online = createOnline({
    mapId: () => session.map.id,
    useMap: (id) => {
      if (!MAPS.some((m) => m.id === id)) return false;
      if (replay.active) replay.close();
      switchMap(id);
      return true;
    },
    place: (p, passed) => {
      if (late) takeGarage(true);
      session.startAt(null);
      session.placeAt(p.x, p.z, p.heading, passed);
    },
    raceStarting: () => {
      if (replay.active) replay.close();
      scene.wash();
      resume();
    },
    stopping: () => capture.flush(),
    wrecked: (b) => session.wrecked({ ...b, at: session.world.tick }),
    adopt: (packed) => session.adopt(packed),
  }, { key: playerKey, build: capture.build });
  session.onBreak = (b) => online.broke(b);
  const uploader = createUploader({ say: (text) => say(text) });
  const sendRides = (files: RideFiles) => uploader.add(files);
  // A host that keeps rides says so; then those ridden alone go there too.
  let keepsSolo = false;
  if (location.protocol.startsWith('http') && !document.querySelector('meta[name="moto-play"]'))
    void fetch('/room', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
      .then(async (reply) => (keepsSolo = reply.ok && ((await reply.json()) as { solo?: unknown }).solo === true)).catch(() => {});
  const askSolo = () => soloTarget(location.origin, { key: playerKey(), name: who.name, build: capture.build });
  const net = onlineUi(online, {
    onColour: (player) => {
      who = player;
      dress();
    },
    mapId: () => session.map.id,
    say,
  });
  let others = 0;
  /** Those whose engines can be heard this frame. */
  let audible: readonly RemoteRider[] = [];
  /** Sends this ride and draws the others. Does nothing in single player. */
  function onlineFrame(dt: number, menuOpen: boolean): void {
    session.progress.racing = online.racing;
    session.shared = online.shares;
    session.sharedClock = online.clock;
    const off = online.status === 'off' || online.status === 'stopped';
    const to = off && keepsSolo ? null : online.upload;
    if (to) {
      uploader.to(to);
      capture.share(sendRides);
    } else if (off && keepsSolo) {
      uploader.alone(askSolo);
      capture.share(sendRides);
    } else if (online.status === 'off') capture.share(null);
    const riders: RemoteRider[] = online.active
      ? online.frame({ state: visit ? { ...riderState(session), pose: 'indoors', home: packHome(visit.home) } : riderState(session), respawns: session.respawns, bike: config.bike, cut: session.progress.cut }, dt * 1000)
      : [];
    neighbors = riders.flatMap((r) => {
      const home = readHome(r.state.home, neighbors.find((n) => n.id === r.id)?.home.state, dt);
      return home ? [{ id: r.id, name: r.name, home }] : [];
    });
    audible = replay.active ? [] : riders;
    if (riders.length || others)
      scene.setRemote(replay.active ? [] : visit && visit.phase !== 'carried' ? riders.filter((r) => !r.state.home) : riders);
    if (riders.length || others) {
      session.me = online.me;
      // In the house nobody can knock the parked bike over: it would take its rider out of the game.
      session.meet(replay.active || visit ? [] : online.solid);
    }
    others = riders.length;
    net.frame(menuOpen, !!visit);
  }
  const startAt = (feature: FeatureId | null) => {
    // No jumping about the track in the middle of a race.
    if (online.racing && online.room?.phase !== 'results') return;
    // From the start line is a new outing, on a clean bike.
    if (feature === null) {
      scene.wash();
      if (online.shares && online.isHost) online.mend();
    }
    if (late) takeGarage(true);
    session.startAt(feature);
    resume();
  };
  const menuStarts = startButtons(startAt);
  const sideStarts = startButtons(startAt);
  const rival = new Rival(loadRival());
  const rivalBox = el('input', { type: 'checkbox', 'data-test': 'race-best' });
  rivalBox.checked = rival.on;
  rivalBox.addEventListener('change', () => saveRival((rival.on = rivalBox.checked)));
  const rivalSwitch = el('label', { class: 'check' }, rivalBox, ' Race your best lap');
  /** Shows the ghost and the gap to it; neither in a room or a replay. */
  function rivalFrame(blend: number): void {
    const moment = online.active || replay.active ? null : rival.now(session, blend);
    scene.setGhost(moment && { ...moment, spec: session.spec, body: rival.ghost!.body });
    const racing = rival.on && rival.ghost !== null && session.fromLine && !online.active && !replay.active;
    rivalLine.hidden = !racing;
    if (!racing) return;
    const gap = rival.behind(session);
    setText(rivalLine.firstElementChild!, `Ghost ${lapText(rival.ghost!.time)}`);
    setText(rivalGap, gap === null ? '' : ` ${gapText(gap)}`);
    rivalGap.className = (gap ?? 0) > 0 ? 'behind' : 'ahead';
  }
  const maps = mapPicker((id) => switchMap(id));
  const modes = modePicker(() => config, change);
  let lastLap: number | null = null;
  let best: number | null = null;
  const gapText = (t: number) => `${t > 0 ? '+' : '−'}${Math.abs(t).toFixed(2)}`;
  function showBests(): void {
    const laps = lapClass(config), on = laps === config.bike ? 'on this bike' : 'with upgrades';
    best = bestLap(session.map.id, laps);
    maps.update(session.map.id, (id) => {
      const time = bestLap(id, laps);
      return time === null ? `No lap yet ${on}` : `Best ${on} ${lapText(time)}`;
    }, (id) => challengeList(career.career.owned, id, config.bike),
    career.career.garage.mode === 'open' ? 'You are in the Open garage: challenges do not count. Choose Career in the Garage to do them.' : '');
  }
  /** Moves to another map's start line. The menu stays open. */
  function switchMap(id: string): void {
    const map = getMap(id);
    if (map === session.map) return;
    session.setMap(map);
    show(map);
    menuStarts.show(map.spots);
    sideStarts.show(map.spots);
    lastLap = null;
    showBests();
    remember();
    // Moved along by the one who runs the game, a rider in the middle of a ride stays in it.
    started = !paused;
    front.refresh();
  }
  menuStarts.show(shown.spots);
  sideStarts.show(shown.spots);
  showBests();
  let telemetryWanted = false;
  const replay = replayView(show, () => {
    pause('');
    rumble.stop();
    for (const node of [menu, side, pauseButton, rep.node, tricks.node, banner, capture.dialog]) node.hidden = true;
    side.after(readout.node);
    readout.node.classList.add('floating');
    readout.node.hidden = false;
  }, () => {
    show(session.map);
    side.append(readout.node);
    readout.node.classList.remove('floating');
    banner.hidden = true;
    readout.node.hidden = !telemetryWanted;
    // The same Esc press is waiting in the input layer: it must not also resume.
    while (input.takePause());
    rep.node.hidden = !repWanted;
    menu.hidden = false;
    side.hidden = !loadTools();
    front.focus();
  });
  // ---- Sound ---------------------------------------------------------------
  const sound = createSound(ground, loadSound());
  const soundControls = () => soundPanel(sound, () => saveSound(sound));
  const menuSound = soundControls();
  const sideSound = soundControls();
  const soundFrame = (src: Parameters<typeof sound.frame>[0], count: number, dt: number) => {
    sound.pad(connectedPad()?.buttons);
    sound.frame(src, count, dt);
    sound.riders(audible, scene.ears(src?.sim.view.velocity));
    menuSound.update();
    sideSound.update();
  };

  const saveButtons = () => [
    el('button', { type: 'button', 'data-test': 'save', click: (e) => {
      (e.currentTarget as HTMLElement).blur();
      pause('');
      capture.openDialog();
    } }, 'Save session (F2)'),
    el('button', { type: 'button', 'data-test': 'watch', click: (e) => {
      (e.currentTarget as HTMLElement).blur();
      pause('');
      replay.file.click();
    } }, 'Watch a replay'),
  ];
  const tools = toggle('Show the tools while riding', loadTools(), 'show-tools', (on) => {
    saveTools(on);
    // Runs once before there is anything to show.
    queueMicrotask(() => (side.hidden = build.hidden = !on));
  });
  const tour = tourPage({
    ride: (id) => {
      const room = online.status === 'off' || online.status === 'stopped' ? null : online.room;
      // In a game with others, whoever runs it picks the track.
      if (room && !online.chooseMap(id)) return say('Whoever started the game picks the track.');
      switchMap(id);
      front.show(room ? 'together' : 'solo');
    },
  });
  const feedback = feedbackPage(keepWith(hostStore()), () => {
    const p = session.sim.view.position, a = recorder.attempts.at(-1);
    return {
      build: capture.build, map: session.map.id, bike: config.bike, assist: config.assist, mode: online.active ? online.room?.mode ?? 'together' : 'solo',
      x: Math.round(p.x), y: Math.round(p.y), z: Math.round(p.z),
      ...(started && a ? { sitting: capture.started, attempt: a.n, second: Math.round(a.ticks / 24) / 10 } : {}),
    };
  });
  const front = frontPage({
    riding: () => started,
    room: () => (online.status === 'off' || online.status === 'stopped' ? 'none' : online.active && online.room && !net.busy ? 'joined' : 'joining'),
    offer: () => net.offer,
    race: () => online.room?.mode === 'race' && (online.room.phase === 'lobby' || online.room.phase === 'results'),
    // Alone in charge without having chosen, as after typing an address: choose first.
    waits: () => online.room?.mode === 'race' || (online.isHost && net.offer === 'join'),
    join: net.join,
    leave: () => online.leave(),
    ride: () => resume(),
    restart: () => startAt(null),
    quit: () => {
      started = false;
      scene.wash();
      session.startAt(null);
    },
    ready: () => net.focusReady(),
    // Over a ride, the track being ridden is what they want to know about.
    tour: () => tour.update(career.career.owned, { map: session.map.id }),
    feedback: () => feedback.open(),
    leaders: () => void leaderboard.open(started ? session.map.id : ''),
  }, {
    notes: [net.top], career: garage.strip, maps: maps.node, modes: modes.node, rival: rivalSwitch, you: net.you, room: net.panel,
    settings: [menuSound.node, graphicsBlock.node, setup.node],
    tricks: [tricksGuide.node], leaderboard: leaderboard.node, tour: tour.node, feedback: feedback.node,
    development: [
      tools,
      el('p', { class: 'marking' }, 'Handling sliders, telemetry, frame rate and places to start, at the right of the screen.'),
      el('h3', {}, 'Practice one part of the track'), menuStarts.node,
      el('h3', {}, 'Recordings'),
      capture.folderControls ?? '', capture.hostNote, el('div', { class: 'row' }, ...saveButtons()),
      el('p', { class: 'marking' }, 'While riding, mark the last few seconds: M or Triangle = felt wrong, ' +
        'N or Circle = felt good (Classic layout: R3 and L3).'),
      capture.status, replay.message,
      el('h3', {}, 'Graphics check'), graphicsBlock.tools,
      el('div', { class: 'changes', 'data-test': 'changes' },
        el('h3', {}, `New in this build (${capture.build})`),
        el('ul', {}, ...CHANGES.map((c) => el('li', {}, c)))),
    ],
  });
  const sheet = front.node;
  const menu = el('div', { class: 'menu', role: 'dialog', 'aria-label': 'Setup', 'data-test': 'menu' }, sheet, garage.node, customize.node);
  customize.drag(menu);
  const side = el('div', { class: 'side' }, el('div', { class: 'panel' }, sideStarts.node), feel.node,
    el('div', { class: 'panel row' },
      toggle('Telemetry', false, 'show-telemetry', (on) => (readout.node.hidden = !(telemetryWanted = on))),
      toggle('Rep', true, 'show-rep', (on) => (rep.node.hidden = !(repWanted = on))),
      toggle('FPS', false, 'show-fps', (on) => (fps.hidden = !on)),
      toggle('Dirt spray', true, 'show-dirt', (on) => (scene.roost.on = on))),
    el('div', { class: 'panel row' }, ...saveButtons()),
    el('div', { class: 'panel' }, sideSound.node),
    readout.node);
  const pauseButton = el('button', { type: 'button', class: 'pause', click: () => pause('') }, 'Pause');
  root.append(drive, fps, banner, tricks.node, toast, side, pauseButton, build, net.hud, menu, replay.node, replay.file, capture.dialog);
  const navigate = padNavigator(menu);

  function pause(reason: string): void {
    if (paused) return;
    if (visit) leaveHouse();
    paused = true;
    if (late) takeGarage();
    showBests();
    garage.update();
    rumble.stop();
    menu.hidden = false;
    pauseButton.hidden = true;
    front.paused([reason || (online.active ? 'The others ride on while you are in here.' : ''),
      late ? `Your new part goes on ${inRace() ? 'after the race' : 'when you start over'}.` : ''].filter(Boolean).join(' '));
    capture.flush();
  }
  function resume(): void {
    customize.close();
    garage.close();
    capture.dialog.hidden = true;
    // Presses made in the menu are not for the bike. Cross, which pressed
    // "Ride", is also gear up: reading a few times empties the queued shifts.
    while (input.takeRestart());
    for (let i = 0; i < 3; i++) input.read(0);
    while (input.takeMark());
    rumble.stop();
    mixer.reset();
    paused = false;
    started = true;
    menu.hidden = true;
    pauseButton.hidden = false;
    (document.activeElement as HTMLElement | null)?.blur();
  }
  pauseButton.hidden = true;
  front.show(net.invited ? 'together' : 'home');

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && check) endCheck();
    if (document.hidden && started) pause('Paused while the tab was hidden.');
  });
  // The input layer ignores keys while a list or slider has focus; still let Esc close.
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.code !== 'Escape') return;
    if (replay.active) return replay.close();
    if (paused && (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || (t as HTMLInputElement).type === 'range')) front.back();
  });

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F2' || e.repeat || replay.active) return;
    e.preventDefault();
    // Straight to files, with no questions: the dialog is there for notes.
    void capture.save();
  });

  // ---- The house in Iowa ------------------------------------------------------
  /** What the room shows before anyone has chosen: a baby and its mommy. */
  const atHome = new FamilyGame({ random: () => 0.5, baby: 'player', adult: 'player', parent: 'mommy', hard: false }).state;
  const pressedKeys = new Set<string>(), heldKeys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (!e.repeat) pressedKeys.add(e.code);
    heldKeys.add(e.code);
  });
  window.addEventListener('keyup', (e) => heldKeys.delete(e.code));
  window.addEventListener('blur', () => heldKeys.clear());
  let padDown: boolean[] = [];
  /** The six buttons and the left stick of the family game, from the controller and the keyboard; every press is told once. */
  function hands(): Hands {
    const pad = connectedPad(), buttons = pad?.buttons, now = FAMILY_BUTTONS.map((_, i) => (buttons?.[i] ?? 0) > 0.5);
    const pressed = FAMILY_BUTTONS.filter((b, i) => (now[i] && !padDown[i]) || pressedKeys.has(FAMILY_KEYS[b]));
    const held = FAMILY_BUTTONS.filter((b, i) => now[i] || heldKeys.has(FAMILY_KEYS[b]));
    padDown = now;
    return { pressed, held, move: walk(pad?.axes, heldKeys) };
  }
  const canVisit = () => !visit && !paused && started && !session.sim.view.crashed && online.room?.mode !== 'race' &&
    atDoor(session.map.door, session.sim.view.position, session.telemetry?.speed ?? 0);
  const house = visitView({ choose: (role, parent) => visit?.choose(role, parent), again: () => visit?.again(), leave: () => leaveHouse() });
  menu.before(house.node);
  /** The game just won brought the baby for the bike. */
  let prize = false;
  function goIn(): void {
    if (carrying) letDown();
    visit = new FamilyVisit({ random: Math.random, hard: config.assist <= 0.25, me: online.active ? online.me : 0 });
    scene.visit(true);
    rumble.stop();
    house.node.hidden = false;
    drive.hidden = rep.node.hidden = true;
  }
  function leaveHouse(): void {
    visit = null;
    scene.visit(false);
    scene.sitWith(null);
    house.node.hidden = true;
    drive.hidden = false;
    rep.node.hidden = !repWanted;
    // Buttons pressed in there are not for the bike.
    while (input.takeRestart());
    for (let i = 0; i < 3; i++) input.read(0);
    while (input.takeMark());
    mixer.reset();
  }
  /** Takes the baby along, or lets it down. */
  function carry(id: number): void {
    carrying = id;
    carriedFor = 0;
    dress();
  }
  function letDown(): void {
    carry(0);
  }
  function visitFrame(dt: number): void {
    // One that lies there unused while the keyboard is ridden with does not count.
    const doing = hands(), pad = input.device === 'gamepad' ? connectedPad() : null, name = (i: number, key: string) => (pad ? input.buttonLabels[i]! : key);
    if (carrying) {
      carriedFor += dt;
      const baby = neighbors.find((n) => n.id === carrying);
      // The word takes a moment to get there and back.
      if (baby ? carriedFor > 5 && !(baby.home.phase === 'carried' && baby.home.with === online.me) : carriedFor > 2) letDown();
    }
    if (!visit) {
      if (!canVisit()) return;
      const pressed = (b: FamilyButton, key: string) => (pad ? doing.pressed.includes(b) : pressedKeys.has(key));
      const baby = neighbors.find((n) => n.home.role === 'baby' && n.home.phase !== 'choose' && n.home.phase !== 'carried');
      if (pressed('a', 'Enter')) return goIn();
      if (pressed('x', 'KeyX') && (carrying || baby)) return carry(carrying ? 0 : baby!.id);
      if (performance.now() > bannerUntil)
        flash([`Somebody is home! Press ${name(0, 'Enter')} to go in`,
          carrying ? `${name(2, 'X')}: let the baby down` : baby ? `${name(2, 'X')}: take ${baby.name}, the baby, along for a ride` : ''].filter(Boolean).join('\n'), 'good', 0.2);
      return;
    }
    if (session.map.door === undefined || online.racing || online.room?.mode === 'race') return leaveHouse();
    const was = visit.phase, carrier = audible.find((r) => !r.state.home && online.me > 0 && carriedBy(r.look) === online.me);
    visit.meet(neighbors, carrier ?? null);
    const over = visit.step(dt, doing);
    if (over === 'leave') return leaveHouse();
    if (over) {
      prize = over === 'won' && career.give(FAMILY_LOOK);
      // It climbs on by itself; Customize lets it stay at home.
      if (prize) career.choose({ ...career.career.garage, looks: { ...career.career.garage.looks, passenger: FAMILY_LOOK } });
      if (prize) dress();
    }
    if ((was === 'carried') !== (visit.phase === 'carried')) scene.visit(visit.phase !== 'carried');
    scene.sitWith(visit.phase === 'carried' ? visit.with : null, pad?.axes[2] ?? 0);
    scene.family(visit.state ?? atHome, visit.role, visit.time, dt);
    const labels = Object.fromEntries(FAMILY_BUTTONS.map((b, i) => [b, pad ? input.buttonLabels[i]! : b.toUpperCase()])) as Record<FamilyButton, string>;
    house.update(visit, prize, labels, pad ? input.buttonLabels[9] ?? 'Options' : 'Esc');
  }

  // ---- Events --------------------------------------------------------------
  let bannerUntil = 0;
  /** What was just unlocked: it stays under whatever else is said meanwhile. */
  let news = '', newsUntil = 0;
  const flash = (text: string, tone: string, seconds: number) => {
    const now = performance.now();
    banner.textContent = [text, now < newsUntil ? news : ''].filter(Boolean).join('\n');
    banner.className = `banner ${tone}`;
    banner.hidden = false;
    bannerUntil = Math.max(now + seconds * 1000, newsUntil);
  };
  /** A challenge done with a bike of the career brings the next stage of the track's path. */
  function achieved(feat: Feat): void {
    const won = rides === 'career' ? career.achieve(config.bike, session.map.id, feat) : null;
    if (won) tell(wonText(won));
  }
  function toured(feat: TourFeat, assist = config.assist): void {
    const won = rides === 'career' ? career.tour(session.map.id, assist, feat) : null;
    if (won) tell(tourWonText(won));
  }
  /** Good news, for five seconds. */
  function tell(text: string): void {
    const now = performance.now(), said = now < bannerUntil ? banner.textContent! : '';
    news = [now < newsUntil ? news : '', text].filter(Boolean).join('\n');
    bannerUntil = newsUntil = now + 5000;
    banner.textContent = [said, text].filter(Boolean).join('\n');
    if (!said) banner.className = 'banner good';
    banner.hidden = false;
  }
  const log: RideEvent[] = [];
  let swatted: Swing['kind'] = 'tongue';
  function report(e: RideEvent): void {
    log.push(e);
    if (log.length > 500) log.shift();
    if (e.type === 'swat') swatted = e.by;
    if (e.type === 'crash' && e.reason === 'swatted') flash(SWATTED[swatted], 'bad', 2);
    else if (e.type === 'swat' && e.by === 'tongue') flash('SLURP! Licked.', 'good', 1.5);
    else if (e.type === 'crash') flash(`CRASHED: ${CRASHES[e.reason ?? ''] ?? e.reason ?? 'down'}`, 'bad', 2);
    tricks.on(e, performance.now());
    if (e.type === 'banked') rep.earn(e.rep, performance.now());
    if (e.type === 'kept') {
      achieved({ tricks: e.tricks });
      toured({ tricks: e.tricks });
    }
    if (e.type === 'lap' && e.full) {
      lastLap = e.time;
      const before = best;
      rival.lap(session, e.time);
      const record = noteLap(session.map.id, lapClass(config), e.time);
      if (record) showBests();
      const bonus = record && before !== null ? roundRep(SCORING.bestLapRep * modePays(config.assist)) : 0;
      if (bonus) rep.earn(bonus, performance.now());
      flash(`${session.map.route.closed ? 'Lap' : 'Finished in'} ${lapText(e.time)}${record ? `: your best ${lapClass(config) === config.bike ? 'on this bike' : 'with upgrades'}` : ''}${before === null ? '' : ` (${gapText(e.time - before)} s)`} · +${number(e.rep + bonus)} rep`, 'good', 4);
      achieved({ time: e.time });
      toured({ lap: { time: e.time, falls: e.falls, rep: e.rep } }, e.assist);
    }
  }

  // ---- Frame ---------------------------------------------------------------
  const size = () => scene.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  window.addEventListener('resize', size);
  size();

  let hadPad = false;
  let last = performance.now();
  /** Milliseconds per frame, newest last. */
  const meter = new Meter();
  // The scene's own context: asking for it again gives the same one.
  const gpu = gpuTimer(canvas.getContext('webgl2'));
  const times = { sim: [] as number[], render: [] as number[], record: [] as number[], sound: [] as number[] };
  const note = (list: number[], v: number) => {
    list.push(v);
    if (list.length > 600) list.shift();
  };

  function updateHud(from: Readable, now: number): void {
    const t = from.telemetry;
    const p = from.sim.view.powertrain;
    setText(speed, String(Math.round((t?.speed ?? 0) * 3.6)));
    const spec = from.spec.powertrain;
    gear.hidden = engine.hidden = p.kind !== 'gas';
    if (p.kind === 'gas' && spec.kind === 'gas') {
      setText(gear, `Gear ${p.gear} · ${p.stalled ? 'stalled: clutch + throttle' : `${Math.round(p.rpm / 100) * 100} rpm`}`);
      (engine.firstElementChild as HTMLElement).style.width = `${Math.round(Math.min(1, p.rpm / spec.limitRpm) * 100)}%`;
    }
    rep.frame(session.scorer, now);
    setText(laps, `Lap ${lapText(session.lapTime)} · last ${lastLap === null ? '–' : lapText(lastLap)} · best ${best === null ? '–' : lapText(best)}`);
    menuStarts.update(session.progress.pinned);
    sideStarts.update(session.progress.pinned);
    readout.update(from, now);
  }

  // ---- Graphics check -------------------------------------------------------
  let check: GraphicsCheck | null = null;
  function startCheck(): void {
    if (check || replay.active || !paused) return;
    if (online.active) return graphicsBlock.say('Leave the room first: the check needs the computer to itself.');
    check = new GraphicsCheck({ scene, timer: gpu, canvas }, () => {
      const over = el('canvas', { role: 'img' });
      canvas.after(over);
      const second = new RideScene(over, getMap('pine-ridge'), true);
      second.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
      return { scene: second, timer: gpuTimer(over.getContext('webgl2')), canvas: over };
    });
    show(getMap('pine-ridge'));
    scene.setGhost(null);
    rumble.stop();
    menu.hidden = side.hidden = drive.hidden = true;
  }
  function endCheck(): void {
    check?.stop();
    check = null;
    banner.hidden = true;
    menu.hidden = drive.hidden = false;
    side.hidden = !loadTools();
    applyGraphics();
    show(session.map);
    front.focus();
  }

  /** What the graphics chip took for frames it has finished since the last one, ms. */
  const NONE: readonly number[] = [];
  let drew = NONE;
  function frame(now: number): void {
    if (check) {
      last = now;
      banner.hidden = false;
      banner.className = 'banner';
      setText(banner, check.progress);
      const found = check.frame(now);
      input.poll();
      const stopped = input.takePause();
      if (found) {
        const text = checkText(found, capture.build, capture.browser, gpu.exact);
        graphicsBlock.say(text);
        void capture.extra('graphics', text).then((kept) => say(kept ? 'Graphics check saved with your rides.' : 'Graphics check downloaded.'));
      }
      if (found || stopped) endCheck();
      requestAnimationFrame(frame);
      return;
    }
    const began = performance.now();
    const interval = now - last;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    if (!paused || replay.active) scene.paced(now - last, drew);
    // During a replay nothing is timed.
    drew = NONE;
    last = now;
    const device = input.device;
    input.poll();
    const pad = connectedPad();
    if (hadPad && !pad && device === 'gamepad') pause('Controller disconnected.');
    hadPad = pad !== null;

    const playback = replay.active ? replay.frame(dt) : null;
    if (playback) {
      // Options or Esc leaves the replay. Nothing is recorded meanwhile.
      if (input.takePause()) replay.close();
      while (input.takeRestart());
      while (input.takeMark());
      updateHud(playback, playback.time * 1000);
      banner.hidden = !playback.sim.view.crashed;
      if (playback.sim.view.crashed) {
        banner.textContent = `CRASHED: ${CRASHES[playback.reason ?? ''] ?? playback.reason ?? 'down'}`;
        banner.className = 'banner bad';
      }
      onlineFrame(dt, true);
      rivalFrame(1);
      scene.render(playback, playback.blend, playback.dt);
      soundFrame(playback.dt > 0 ? playback : null, playback.respawns, playback.dt);
      requestAnimationFrame(frame);
      return;
    }
    if (input.takePause()) {
      if (visit) leaveHouse();
      else if (paused && customize.shown) customize.close();
      else if (paused && garage.open) garage.close();
      else if (paused) front.back();
      else pause('');
    }
    // A stage earned on the way goes on where a new lap begins anyway.
    if (late && session.onLine && !inRace()) takeGarage(true);
    visitFrame(dt);
    pressedKeys.clear();
    let blend = 1;
    if (visit) {
      while (input.takeRestart());
      while (input.takeMark());
      // Outside, the others ride on, and the bike stands where it was left.
      if (online.active) {
        recorder.frame(dt * 1000, null);
        blend = session.advance(dt, () => online.controls(HANDS_OFF, session.spec), report);
      }
    } else if (!paused) {
      // Instant, and before this frame's ticks.
      if (input.takeRestart() && !online.holding) session.respawn();
      const marked = input.takeMark();
      if (marked && recorder.mark(marked) && loadTools()) say(`Marked: felt ${marked === 'bad' ? 'wrong' : 'good'}`);
      const before = performance.now();
      recorder.frame(dt * 1000, connectedPad());
      note(times.record, performance.now() - before);
      const from = performance.now();
      let ticks = 0;
      blend = session.advance(dt, (step) => {
        ticks++;
        rival.tick(session);
        const { frontGrounded, rearGrounded } = session.current;
        return online.controls(input.read(step, !frontGrounded && !rearGrounded), session.spec);
      }, report);
      note(times.sim, performance.now() - from);
      vibrate(ticks * DT);
    } else {
      setup.update(pad?.id ?? null, input.buttonLabels);
      tricksGuide.update(input.buttonLabels, input.preset);
      feel.update();
      modes.update();
      front.frame(pad !== null);
      if (capture.dialog.hidden) navigate(pad);
      while (input.takeMark());
      if (online.active) {
        // There is no pausing a shared world: the bike is simulated, hands off.
        recorder.frame(dt * 1000, null);
        blend = session.advance(dt, () => {
          rival.tick(session);
          return online.controls(HANDS_OFF, session.spec);
        }, report);
      }
    }
    // The lap clock starts at GO, not on the line.
    if (online.holding) session.lapTime = 0;
    onlineFrame(dt, paused);
    if (session.progress.cut && now > bannerUntil) flash('Shortcut: go back to where you left the track, or restart', 'bad', 0.5);
    updateHud(session, now);
    rivalFrame(blend);
    if (now > bannerUntil) banner.hidden = true;
    tricks.frame(session.scorer, now, repWanted && !paused && !visit);
    if (now > toastUntil) toast.hidden = true;
    const from = performance.now();
    gpu.begin();
    if (customize.shown) scene.stage(session.spec, customize.frame(dt, [pad?.axes[2] ?? 0, pad?.axes[3] ?? 0]), customize.covers());
    else scene.render(session, blend, paused && !online.active ? 0 : dt);
    gpu.end();
    note(times.render, performance.now() - from);
    const heard = performance.now();
    soundFrame(paused || visit ? null : session, session.respawns, dt);
    note(times.sound, performance.now() - heard);
    const { calls, triangles, step } = scene.info;
    if (paused) graphicsBlock.show({ width: canvas.width, height: canvas.height, step });
    const drawn = { width: canvas.width, height: canvas.height, graphics: `${graphics.quality}${graphics.quality === 'auto' ? ` step ${step}` : ''}`, calls, triangles };
    drew = gpu.results();
    const cpu = performance.now() - began;
    if (!paused) recorder.worked(interval, cpu, drew, drawn);
    meter.frame(now, interval, cpu, drew, drawn);
    if (!fps.hidden) setText(fps, meter.text);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // For checks from the browser console and automated tests.
  Object.assign(window, {
    replay: {
      load: replay.load, select: replay.select, seek: replay.seek, play: replay.play,
      attempts: replay.attempts, state: replay.state, close: replay.close,
    },
    moto: {
      session, rival, career, ground, log, times, recorder, chooseMap: switchMap, scene,
      get map() { return shown; },
      sound,
      get paused() { return paused; },
      online,
      get info() { return scene.info; },
      get camera() { return scene.chase; },
      get roost() { return scene.roost.state; },
      gaps: () => (scene.bike ? wheelGaps(scene.bike, ground) : null),
    },
  });
}
