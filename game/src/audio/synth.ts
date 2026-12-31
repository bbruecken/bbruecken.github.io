/**
 * Plays `SoundParams` with oscillators and filtered noise. Works on a live or an
 * offline context. Every level and pitch is eased towards its target, so
 * nothing steps.
 */
import type { Stuff } from '../sim/stuff.ts';
import type { OtherMix, OtherVoice } from './others.ts';
import { PITCH_EASE, silent, type Hit, type Layer, type SoundParams, type Voice } from './mapping.ts';

/** Time constants, s. */
const EASE = 0.02;
const FAST = 0.008;
/** How loud another's engine is beside the player, to stay under the player's own. */
const OTHER_GAS = 0.2;
const OTHER_ELECTRIC = 0.16;
/** Nothing comes out louder than this. */
const CEILING = 0.95;

/** Single ticks scattered at random, `TICKS` a second, for stones under a tyre. */
const TICKS = 40;
function tickBuffer(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 54321;
  const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 0xffffffff;
  for (let i = 0; i < 2 * TICKS; i++) {
    const at = Math.floor(rand() * (data.length - 64));
    const loud = 0.3 + 0.7 * rand();
    for (let j = 0; j < 64; j++) data[at + j] = loud * (rand() * 2 - 1) * Math.exp(-j / 12);
  }
  return buffer;
}

/** Seeded, so renders can be repeated. */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

/** One firing pulse per cycle, as harmonics that fall off at `slope`. */
function pulseWave(ctx: BaseAudioContext, slope: number): PeriodicWave {
  const n = 64;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    const a = i ** -slope;
    const phase = i * i * 0.13;
    real[i] = a * Math.cos(phase);
    imag[i] = a * Math.sin(phase);
  }
  return ctx.createPeriodicWave(real, imag);
}

/** Straight up to `knee`, then bending over to never pass `CEILING`. */
function limitCurve(): Float32Array<ArrayBuffer> {
  const knee = 0.6;
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 1024 - 1;
    const a = Math.abs(x);
    const y = a < knee ? a : knee + (CEILING - knee) * Math.tanh((a - knee) / (CEILING - knee));
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

export function createSynth(ctx: BaseAudioContext, destination: AudioNode = ctx.destination) {
  const gain = (value: number, to?: AudioNode | AudioParam) => {
    const g = ctx.createGain();
    g.gain.value = value;
    if (to) g.connect(to as AudioNode);
    return g;
  };
  const filter = (type: BiquadFilterType, hz: number, q: number, to: AudioNode) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(to);
    return f;
  };

  // ---- Output: mix, limiter, then the rider's volume ----
  const master = gain(0, destination);
  const limiter = ctx.createWaveShaper();
  limiter.curve = limitCurve();
  limiter.connect(master);
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -12;
  squash.ratio.value = 6;
  squash.attack.value = 0.004;
  squash.release.value = 0.2;
  squash.connect(limiter);
  /** Falls to nothing while there is nothing to hear. */
  const gate = gain(0, squash);
  const mix = gain(0.7, gate);

  const noise = noiseBuffer(ctx);
  const loop = (rate = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.playbackRate.value = rate;
    src.start();
    return src;
  };
  const osc = (type: OscillatorType, hz: number) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.start();
    return o;
  };

  // ---- Engine ----
  const engineOut = gain(0, mix);
  // The limiter's stutter, a soft-edged chop so it cannot click.
  const chop = gain(1, engineOut);
  const chopDepth = gain(0, chop.gain);
  osc('triangle', 27).connect(chopDepth);
  // Less buzz on top.
  const soft = filter('highshelf', 2500, 0.7, chop);
  soft.gain.value = -2.5;
  const chest = filter('peaking', 300, 0.9, soft);
  chest.gain.value = 4;
  const tone = filter('lowpass', 800, 0.7, chest);
  const body = filter('peaking', 800, 1.4, tone);
  body.gain.value = 9;
  const engineIn = gain(1, body);
  // Unevenness: slow noise pushing the level about.
  const lumpy = gain(1, engineIn);
  const lumpDepth = gain(0, lumpy.gain);
  const slow = filter('lowpass', 18, 0.7, lumpDepth);
  const slowGain = gain(8, slow);
  loop(0.5).connect(slowGain);
  const pulse = osc('sine', 30);
  pulse.connect(gain(0.45, lumpy));
  // Hiss that comes in bursts with each firing.
  const burst = gain(0, lumpy);
  const grit = gain(0, burst);
  loop().connect(filter('highpass', 600, 0.7, grit));
  pulse.connect(gain(0.8, burst.gain));

  // ---- Electric ----
  const motorOut = gain(0, mix);
  const motor = osc('triangle', 100);
  motor.connect(motorOut);
  const motorTwo = osc('sine', 200);
  motorTwo.connect(gain(0.35, motorOut));
  const whineOut = gain(0, mix);
  const whine = osc('sine', 400);
  whine.connect(whineOut);

  // ---- Noises ----
  /** Wind and ground, which make way for a moment when something is hit. */
  const bed = gain(1, mix);
  const band = (q: number, rate: number, type: BiquadFilterType = 'bandpass', to: AudioNode = mix) => {
    const level = gain(0, to);
    const f = filter(type, 500, q, level);
    loop(rate).connect(f);
    return { level, f };
  };
  const chain = band(4, 0.9);
  const tyre = band(0.8, 1.1, 'bandpass', bed);
  const skid = band(2.5, 1.3);
  // Stones: the same ticks, run faster the faster the wheel turns.
  const pebblesOut = gain(0, bed);
  const pebbles = ctx.createBufferSource();
  pebbles.buffer = tickBuffer(ctx);
  pebbles.loop = true;
  pebbles.connect(filter('bandpass', 2600, 0.6, pebblesOut));
  pebbles.start();
  const humOut = gain(0, bed);
  const hum = osc('triangle', 100);
  hum.connect(humOut);
  // Wind goes to one side or the other, and buffets a little.
  const windSide = ctx.createStereoPanner();
  windSide.connect(bed);
  const windLevel = gain(0, windSide);
  const windTone = filter('lowpass', 500, 0.8, windLevel);
  loop(0.7).connect(windTone);
  const buffet = gain(0, windLevel.gain);
  loop(0.31).connect(filter('lowpass', 7, 0.7, gain(30, buffet)));
  /** How much the bike's own chest rings, before the throttle adds to it. */
  let chestBase = 4;

  let wave = '';
  const to = (p: AudioParam, v: number, when: number, tau = EASE) => p.setTargetAtTime(v, when, tau);
  const layer = (n: { level: GainNode; f: BiquadFilterNode }, l: Layer, scale: number, when: number) => {
    to(n.level.gain, l.gain * scale, when);
    to(n.f.frequency, l.hz, when);
  };

  /** Cracks of noise, one after another, and whatever rings. */
  function breaking(n: Noise, strength: number, when: number): void {
    const out = gain(1, mix);
    let end = when;
    for (let i = 0; i < n.cracks; i++) {
      const at = when + n.apart * i * (0.7 + 0.6 * Math.random()), level = gain(0, out);
      const f = filter(n.type, n.hz * (0.85 + 0.3 * Math.random()), n.q, level);
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.connect(f);
      const loud = strength * n.gain * (i === 0 ? 1 : 0.35 + 0.4 * Math.random());
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(loud, at + n.attack);
      level.gain.setTargetAtTime(0, at + n.attack, n.time / 3);
      src.start(at, Math.random());
      src.stop(at + n.time * 2.5);
      end = Math.max(end, at + n.time * 2.5);
    }
    for (const [hz, loud] of n.rings) {
      const o = ctx.createOscillator(), level = gain(0, out);
      o.frequency.setValueAtTime(hz * (1.04 - 0.08 * strength), when);
      o.frequency.exponentialRampToValueAtTime(hz * n.sinks, when + n.ringTime);
      o.connect(level);
      level.gain.setValueAtTime(0, when);
      level.gain.linearRampToValueAtTime(loud * strength, when + 0.003);
      level.gain.setTargetAtTime(0, when + 0.003, n.ringTime / 4);
      o.start(when);
      o.stop(when + n.ringTime * 1.5);
      end = Math.max(end, when + n.ringTime * 1.5);
    }
    if (n.rustle) {
      const level = gain(0, out), src = ctx.createBufferSource();
      src.buffer = noise;
      src.connect(filter('bandpass', 3400, 0.5, level));
      level.gain.setValueAtTime(0, when);
      // Three brushes, each softer than the last.
      for (let i = 0; i < 3; i++) {
        const at = when + 0.03 + i * 0.12;
        level.gain.setTargetAtTime(strength * n.rustle * 0.6 ** i, at, 0.025);
        level.gain.setTargetAtTime(strength * n.rustle * 0.1, at + 0.06, 0.03);
      }
      level.gain.setTargetAtTime(0, when + 0.42, 0.06);
      src.start(when, Math.random());
      src.stop(when + 0.7);
      end = Math.max(end, when + 0.7);
    }
    // Everything hangs on this; it goes when the last has ended.
    const last = ctx.createConstantSource();
    last.onended = () => out.disconnect();
    last.start(when);
    last.stop(end + 0.05);
  }

  /** Air shoved aside by something going by. */
  function whoosh(strength: number, pan: number, when: number): void {
    const side = ctx.createStereoPanner(), level = gain(0, side);
    side.pan.value = pan;
    side.connect(mix);
    const f = filter('bandpass', 500, 1.2, level);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.connect(f);
    f.frequency.setValueAtTime(500, when);
    f.frequency.linearRampToValueAtTime(1500, when + 0.07);
    f.frequency.linearRampToValueAtTime(350, when + 0.22);
    level.gain.setValueAtTime(0, when);
    level.gain.linearRampToValueAtTime(strength * 1.5, when + 0.07);
    level.gain.linearRampToValueAtTime(0, when + 0.22);
    src.start(when, Math.random());
    src.stop(when + 0.25);
    src.onended = () => side.disconnect();
  }

  /**
   * Another rider's engine, far plainer than the player's own: one buzz or two
   * tones, a filter and a side. It goes through the same gate and volume.
   */
  function other(voice: Voice): OtherVoice {
    const side = ctx.createStereoPanner(), level = gain(0, side);
    side.connect(mix);
    const note = ctx.createOscillator();
    const parts: AudioNode[] = [side, level, note];
    const sources = [note];
    let whine: OscillatorNode | null = null;
    if (voice.kind === 'gas') {
      note.setPeriodicWave(pulseWave(ctx, voice.strokes === 2 ? 0.74 : 0.6));
      const tone = filter('lowpass', voice.bodyHz * 2, 0.7, level);
      const ring = filter('peaking', voice.bodyHz, 1.2, tone);
      ring.gain.value = 7;
      note.connect(ring);
      parts.push(tone, ring);
    } else {
      note.type = 'triangle';
      note.connect(level);
      whine = ctx.createOscillator();
      const soft = gain(0.3, level);
      whine.connect(soft);
      parts.push(whine, soft);
      sources.push(whine);
    }
    let started = false;
    return {
      set(m: OtherMix, when = ctx.currentTime): void {
        if (!started) {
          // Born on its note and its side, then faded in.
          note.frequency.value = m.hz;
          if (whine) whine.frequency.value = m.whine;
          side.pan.value = m.pan;
          for (const s of sources) s.start(when);
          started = true;
        }
        to(level.gain, m.gain * (voice.kind === 'gas' ? OTHER_GAS : OTHER_ELECTRIC), when, 0.12);
        to(note.frequency, m.hz, when, 0.05);
        if (whine) to(whine.frequency, m.whine, when, 0.05);
        to(side.pan, m.pan, when, 0.08);
      },
      end(when = ctx.currentTime): void {
        to(level.gain, 0, when, 0.1);
        note.onended = () => {
          for (const p of parts) p.disconnect();
        };
        for (const s of sources) s.stop(when + 0.6);
      },
    };
  }

  return {
    other,
    /** Choose the sound of a bike. */
    setVoice(voice: Voice): void {
      if (voice.kind !== 'gas') return;
      const key = `${voice.strokes}/${voice.bodyHz}`;
      if (key === wave) return;
      wave = key;
      pulse.setPeriodicWave(pulseWave(ctx, voice.strokes === 2 ? 0.74 : 0.6));
      chest.frequency.setTargetAtTime(voice.chestHz, ctx.currentTime, EASE);
      chestBase = voice.strokes === 2 ? 2.5 : 4;
      body.frequency.setTargetAtTime(voice.bodyHz, ctx.currentTime, EASE);
      body.Q.setTargetAtTime(voice.strokes === 2 ? 2.5 : 1.1, ctx.currentTime, EASE);
    },
    apply(p: SoundParams, when = ctx.currentTime): void {
      const e = p.engine;
      to(pulse.frequency, e.hz, when, PITCH_EASE.gas);
      to(engineOut.gain, e.gain, when, FAST);
      to(tone.frequency, Math.min(e.cutoff, ctx.sampleRate / 3), when);
      to(grit.gain, e.grit * 0.5, when);
      to(lumpDepth.gain, e.uneven, when);
      to(chop.gain, 1 - 0.08 * e.limiter, when);
      to(chopDepth.gain, 0.08 * e.limiter, when);
      // Under load the low end swells.
      to(chest.gain, chestBase + 3.5 * e.full, when, 0.05);
      to(motor.frequency, p.motor.hz, when, PITCH_EASE.electric);
      // An exact octave: detuned, it beats.
      to(motorTwo.frequency, p.motor.hz * 2, when, PITCH_EASE.electric);
      to(motorOut.gain, p.motor.gain, when);
      to(whine.frequency, p.whine.hz, when, PITCH_EASE.electric);
      to(whineOut.gain, p.whine.gain, when);
      layer(chain, p.chain, 2, when);
      layer(tyre, p.tyre, 1.7, when);
      layer(skid, p.skid, 1.5, when);
      to(pebblesOut.gain, p.pebbles.gain * 1.5, when);
      to(pebbles.playbackRate, p.pebbles.hz / TICKS, when, 0.05);
      to(humOut.gain, p.hum.gain, when);
      to(hum.frequency, p.hum.hz, when, 0.05);
      // The panner gives each ear 0.7 of it in the middle.
      to(windLevel.gain, p.wind.gain * 2.2, when, 0.08);
      to(buffet.gain, p.wind.gain * 0.35, when, 0.08);
      to(windTone.frequency, p.wind.hz, when, 0.08);
      to(windSide.pan, p.wind.pan, when, 0.15);
    },
    /** A small dog that means it: a rough low note, rising a little. */
    growl(strength: number): void {
      const when = ctx.currentTime, level = gain(0, mix), f = filter('lowpass', 520, 2.5, level), voice = ctx.createOscillator(), rough = ctx.createOscillator(), depth = gain(0.5, level.gain);
      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(82, when);
      voice.frequency.linearRampToValueAtTime(104, when + 0.8);
      rough.frequency.value = 27;
      rough.connect(depth);
      depth.gain.setValueAtTime(0, when);
      depth.gain.linearRampToValueAtTime(strength * 0.16, when + 0.1);
      depth.gain.setTargetAtTime(0, when + 0.75, 0.08);
      voice.connect(f);
      level.gain.setValueAtTime(0, when);
      level.gain.linearRampToValueAtTime(strength * 0.32, when + 0.12);
      level.gain.setTargetAtTime(0, when + 0.75, 0.08);
      for (const o of [voice, rough]) {
        o.start(when);
        o.stop(when + 1.2);
      }
      voice.onended = () => level.disconnect();
    },
    /** A volcano going off: a crack, then a rumble that dies away over `length` s. */
    erupt(strength: number, length: number): void {
      const when = ctx.currentTime, level = gain(0, mix), f = filter('lowpass', 900, 0.7, level), src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.playbackRate.value = 0.5;
      src.connect(f);
      level.gain.setValueAtTime(0, when);
      level.gain.linearRampToValueAtTime(strength * 1.8, when + 0.04);
      level.gain.setTargetAtTime(strength * 0.9, when + 0.1, 0.3);
      level.gain.setTargetAtTime(0, when + length * 0.7, length * 0.15);
      f.frequency.setTargetAtTime(220, when + 0.05, 0.35);
      src.start(when);
      src.stop(when + length * 1.5);
      src.onended = () => level.disconnect();
    },
    /** A landing, a crash or something breaking: a short burst of its own. */
    hit(h: Hit, when = ctx.currentTime): void {
      if (h.kind === 'whoosh') return whoosh(h.strength, h.pan ?? 0, when);
      if (h.strength > 0.2) {
        to(bed.gain, 0.45, when, 0.01);
        to(bed.gain, 1, when + 0.3, 0.15);
      }
      if (h.kind !== 'landing' && h.kind !== 'crash') return breaking(NOISES[h.kind], h.strength, when);
      const crash = h.kind === 'crash';
      const level = gain(0, mix);
      const f = filter('lowpass', crash ? 2500 : 220, 0.8, level);
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.connect(f);
      const length = crash ? 0.7 : 0.22;
      level.gain.setValueAtTime(0, when);
      level.gain.linearRampToValueAtTime(h.strength * (crash ? 0.9 : 1.4), when + 0.008);
      level.gain.setTargetAtTime(0, when + 0.008, length / 4);
      f.frequency.setTargetAtTime(crash ? 300 : 70, when, length / 3);
      src.start(when, crash ? 0.5 : 0.1);
      src.stop(when + length * 1.6);
      src.onended = () => level.disconnect();
      // Weight: a low thud under a landing, falling as the suspension takes it.
      if (crash) return;
      const thud = ctx.createOscillator(), weight = gain(0, mix);
      thud.frequency.setValueAtTime(95, when);
      thud.frequency.exponentialRampToValueAtTime(38, when + 0.25);
      thud.connect(weight);
      weight.gain.setValueAtTime(0, when);
      weight.gain.linearRampToValueAtTime(h.strength * 0.6, when + 0.008);
      weight.gain.setTargetAtTime(0, when + 0.008, 0.08);
      thud.start(when);
      thud.stop(when + 0.45);
      thud.onended = () => weight.disconnect();
    },
    /** Fade everything that carries on; `open` lets it back. */
    gate(open: boolean, when = ctx.currentTime): void {
      to(gate.gain, open ? 1 : 0, when, open ? EASE : FAST);
    },
    /** 0 to 1. */
    volume(v: number, when = ctx.currentTime): void {
      to(master.gain, Math.min(1, Math.max(0, v)) ** 2, when);
    },
    quiet(when = ctx.currentTime): void {
      this.apply(silent(), when);
    },
  };
}

interface Noise {
  cracks: number;
  /** Between cracks, up to full, and until it has died away, s. */
  apart: number;
  attack: number;
  time: number;
  type: BiquadFilterType;
  hz: number;
  q: number;
  gain: number;
  rings: readonly (readonly [hz: number, gain: number])[];
  ringTime: number;
  /** Pitch at the end, as a share of that at the start. */
  sinks: number;
  /** Stalks sliding over each other afterwards: soft, high and slow. */
  rustle?: number;
}
const NOISES: Record<Stuff, Noise> = {
  wood: { cracks: 4, apart: 0.035, attack: 0.001, time: 0.06, type: 'bandpass', hz: 1500, q: 1.2, gain: 2.4, rings: [[210, 0.5], [470, 0.25]], ringTime: 0.12, sinks: 0.7 },
  plastic: { cracks: 2, apart: 0.07, attack: 0.002, time: 0.07, type: 'bandpass', hz: 700, q: 1.6, gain: 2, rings: [[165, 0.5], [390, 0.3]], ringTime: 0.16, sinks: 0.75 },
  metal: { cracks: 3, apart: 0.06, attack: 0.001, time: 0.08, type: 'highpass', hz: 2200, q: 0.7, gain: 0.7, rings: [[430, 0.22], [1130, 0.16], [1870, 0.1], [2960, 0.05]], ringTime: 0.7, sinks: 0.985 },
  // A dull thump, and the rustle after it.
  straw: { cracks: 1, apart: 0, attack: 0.018, time: 0.2, type: 'lowpass', hz: 380, q: 0.4, gain: 2, rings: [[72, 0.8]], ringTime: 0.13, sinks: 0.55, rustle: 0.5 },
  rubber: { cracks: 2, apart: 0.09, attack: 0.004, time: 0.12, type: 'lowpass', hz: 420, q: 0.9, gain: 1.6, rings: [[105, 0.8], [150, 0.4]], ringTime: 0.2, sinks: 0.7 },
  leaves: { cracks: 3, apart: 0.07, attack: 0.03, time: 0.25, type: 'highpass', hz: 2800, q: 0.5, gain: 0.55, rings: [], ringTime: 0, sinks: 1 },
  clay: { cracks: 6, apart: 0.03, attack: 0.001, time: 0.045, type: 'bandpass', hz: 3000, q: 1.8, gain: 1.8, rings: [[820, 0.15], [1500, 0.1]], ringTime: 0.09, sinks: 0.9 },
  // A bright burst, and splinters ringing on the ground after it.
  glass: { cracks: 9, apart: 0.045, attack: 0.001, time: 0.07, type: 'highpass', hz: 4200, q: 0.8, gain: 1.3, rings: [[2640, 0.12], [3710, 0.1], [5230, 0.08], [6870, 0.05]], ringTime: 0.42, sinks: 0.99 },
  paper: { cracks: 3, apart: 0.04, attack: 0.006, time: 0.09, type: 'bandpass', hz: 1000, q: 0.7, gain: 1.1, rings: [[130, 0.4]], ringTime: 0.1, sinks: 0.7 },
};
export type Synth = ReturnType<typeof createSynth>;
