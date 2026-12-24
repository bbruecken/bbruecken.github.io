import type { BikeSpec, GasSpec, PowertrainModel, PowertrainState, RiderInput } from '../src/contracts/bike.ts';

/** Close to a real 250 cc four-stroke motocross bike. */
export const MX250: BikeSpec = {
  id: 'test-250', name: 'Test 250', mass: 105, riderMass: 75, wheelbase: 1.48,
  comHeight: 0.92, comForward: 0.47, stability: 1,
  front: {
    suspension: { travel: 0.3, springRate: 6800, compression: 900, rebound: 1100, bottomOutRate: 5 },
    wheel: {
      radius: 0.345, inertia: 0.55, brakeTorque: 620,
      grip: { hardpack: 1.05, loam: 1.1, sand: 0.8, mud: 0.6, grass: 0.8, concrete: 1.1 },
    },
  },
  rear: {
    suspension: { travel: 0.3, springRate: 9200, compression: 1050, rebound: 1300, bottomOutRate: 5 },
    wheel: {
      radius: 0.335, inertia: 0.75, brakeTorque: 420,
      grip: { hardpack: 1.05, loam: 1.15, sand: 0.85, mud: 0.65, grass: 0.8, concrete: 1.1 },
    },
  },
  powertrain: {
    kind: 'gas',
    torqueCurve: [[1500, 12], [4000, 21], [7000, 26], [9000, 28], [11000, 26], [13000, 21], [13800, 14]],
    idleRpm: 1900, limitRpm: 13600, stallRpm: 1100, inertia: 0.006, engineBraking: 7,
    clutchCapacity: 60, gears: [27, 20.5, 16.2, 13.4, 11.2], throttleResponse: 14,
  },
};

/**
 * Stand-in engine that shifts itself and never stalls, so these tests do not
 * depend on the real powertrain. Crank speed follows the wheel directly.
 */
export function testPowertrain(spec: GasSpec): PowertrainModel {
  const state: PowertrainState = { kind: 'gas', rpm: spec.idleRpm, gear: 1, stalled: false, charge: 1, heat: 0 };
  const curve = (rpm: number) => {
    const c = spec.torqueCurve;
    if (rpm <= c[0]![0]) return c[0]![1];
    for (let i = 1; i < c.length; i++) {
      const [x0, y0] = c[i - 1]!;
      const [x1, y1] = c[i]!;
      if (rpm <= x1) return y0 + ((y1 - y0) * (rpm - x0)) / (x1 - x0);
    }
    return 0;
  };
  let sinceShift = 1;
  return {
    state,
    reset() {
      Object.assign(state, { rpm: spec.idleRpm, gear: 1 });
      sinceShift = 1;
    },
    step({ dt, throttle, clutch, wheelSpeed }) {
      sinceShift += dt;
      const inGear = () => (wheelSpeed * spec.gears[state.gear - 1]! * 30) / Math.PI;
      if (sinceShift > 0.4) {
        if (inGear() > 12500 && state.gear < spec.gears.length) [state.gear, sinceShift] = [state.gear + 1, 0];
        else if (inGear() < 6000 && state.gear > 1) [state.gear, sinceShift] = [state.gear - 1, 0];
      }
      const rpm = inGear();
      // A slipping clutch keeps the engine in its power at launch.
      state.rpm = Math.max(spec.idleRpm + throttle * 4500, rpm);
      const drag = rpm > spec.idleRpm ? (spec.engineBraking * rpm) / spec.limitRpm : 0;
      const engine = throttle * curve(state.rpm) - (1 - throttle) * drag;
      return engine * (1 - clutch) * spec.gears[state.gear - 1]!;
    },
  };
}

export const IDLE: RiderInput = {
  throttle: 0, frontBrake: 0, rearBrake: 0, clutch: 0, steer: 0, leanForward: 0, leanSide: 0,
  shiftUp: false, shiftDown: false, pose: 'seated',
};
