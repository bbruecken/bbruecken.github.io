/**
 * Plays `SoundParams` with oscillators and filtered noise. Works on a live or an
 * offline context. Every level and pitch is eased towards its target, so
 * nothing steps.
 */
import { PITCH_EASE, silent, type Hit, type Layer, type SoundParams, type Voice } from './mapping.ts';

/** Time constants, s. */
const EASE = 0.02;
const FAST = 0.008;
/** Nothing comes out louder than this. */
const CEILING = 0.95;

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
  const band = (q: number, rate: number, type: BiquadFilterType = 'bandpass') => {
    const level = gain(0, mix);
    const f = filter(type, 500, q, level);
    loop(rate).connect(f);
    return { level, f };
  };
  const chain = band(4, 0.9);
  const tyre = band(0.8, 1.1);
  const skid = band(2.5, 1.3);
  const wind = band(0.5, 0.7, 'lowpass');

  let wave = '';
  const to = (p: AudioParam, v: number, when: number, tau = EASE) => p.setTargetAtTime(v, when, tau);
  const layer = (n: { level: GainNode; f: BiquadFilterNode }, l: Layer, scale: number, when: number) => {
    to(n.level.gain, l.gain * scale, when);
    to(n.f.frequency, l.hz, when);
  };

  return {
    /** Choose the sound of a bike. */
    setVoice(voice: Voice): void {
      if (voice.kind !== 'gas') return;
      const key = `${voice.strokes}/${voice.bodyHz}`;
      if (key === wave) return;
      wave = key;
      pulse.setPeriodicWave(pulseWave(ctx, voice.strokes === 2 ? 0.74 : 0.6));
      chest.frequency.setTargetAtTime(voice.chestHz, ctx.currentTime, EASE);
      chest.gain.setTargetAtTime(voice.strokes === 2 ? 2.5 : 4, ctx.currentTime, EASE);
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
      to(motor.frequency, p.motor.hz, when, PITCH_EASE.electric);
      // An exact octave: detuned, it beats.
      to(motorTwo.frequency, p.motor.hz * 2, when, PITCH_EASE.electric);
      to(motorOut.gain, p.motor.gain, when);
      to(whine.frequency, p.whine.hz, when, PITCH_EASE.electric);
      to(whineOut.gain, p.whine.gain, when);
      layer(chain, p.chain, 2, when);
      layer(tyre, p.tyre, 1.2, when);
      layer(skid, p.skid, 1.5, when);
      layer(wind, p.wind, 1.5, when);
    },
    /** A landing or a crash: a short burst of its own. */
    hit(h: Hit, when = ctx.currentTime): void {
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
export type Synth = ReturnType<typeof createSynth>;
