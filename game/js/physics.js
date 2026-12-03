// physics.js — arcade car model on the harbour spline.
// A car is (distance along track, lateral offset, speed). Corners demand
// lateral acceleration = speed^2 * curvature; wet asphalt caps what the
// tyres can give, so braking early is how corners are won. Exceed the cap
// and the car runs wide, scrubbing speed; hit the container wall and it
// scrapes. Inside an open crane gate's shortcut band, progress runs faster
// (the chord is shorter than the road) — a closing gate blocks the band.

import { TRACK, GATES, gateStateAt, gateZoneAt, SHORTCUT_GAIN, sampleAt, kappaAhead } from './track.js';

export const WET_GRIP = 15.5;      // max lateral accel on wet asphalt, m/s^2
export const DRY_GRIP = 19.0;      // (for reference; the harbour is always wet)
export const ENGINE = 15.5;        // m/s^2 at standstill, tapering to vmax
export const BRAKE = 24;           // m/s^2
export const STEER_ACCEL = 17;     // lateral m/s^2 from full lock

// Tyre compounds: a real upgrade choice. SOFT is the grip upgrade (more
// cornering bite, wears fast); HARD lasts the whole race at less grip.
// Swapping compounds costs a 1 s pit-lane slowdown.
export const TYRE_COMPOUNDS = [
  { name: 'SOFT', grip: 1.13, wearRate: 2.1 },
  { name: 'MEDIUM', grip: 1.0, wearRate: 1.0 },
  { name: 'HARD', grip: 0.93, wearRate: 0.45 },
];

export function applyTyreUpgrade(car, compoundIdx, events, raceTime) {
  const next = TYRE_COMPOUNDS[compoundIdx];
  if (!next || car.tyre.compound === compoundIdx) return;
  car.tyre.compound = compoundIdx;
  car.tyre.wear = 0;
  car.tyre.swapTimer = 1.0;
  if (events) events.push({ type: 'tyre-upgrade', car: car.name, compound: next.name, t: raceTime });
}

export function makeCarState(name, team, gridSlot) {
  return {
    name, team,
    d: -gridSlot * 9 - 6,          // metres behind the start line on the grid
    lat: (gridSlot % 2 === 0 ? -2.6 : 2.6),
    latVel: 0,
    speed: 0,
    lap: 1,
    total: 0,                      // total progress metres (ranking)
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: Infinity,
    drifting: 0,                   // 0..1 visual drift amount
    scraping: false,
    inGate: -1,                    // gate id whose zone the car is in
    gateUses: 0,
    gateBlocked: 0,
    offLine: 0,
    tyre: { compound: 1, wear: 0, swapTimer: 0 },
    input: { throttle: 0, brake: 0, steer: 0, drift: false, tyre: -1 },
  };
}

export function stepCar(car, track, dt, raceTime, events) {
  const inp = car.input;
  const smp = sampleAt(track, car.d);
  const halfW = TRACK.halfWidth - 1.1;

  // --- tyre upgrade swap + wear ---
  if (inp.tyre >= 0) applyTyreUpgrade(car, inp.tyre, events, raceTime);
  const compound = TYRE_COMPOUNDS[car.tyre.compound];
  car.tyre.wear = Math.min(1, car.tyre.wear + dt * compound.wearRate * (0.0035 + car.drifting * 0.008 + (car.scraping ? 0.015 : 0)));
  if (car.tyre.swapTimer > 0) {
    car.tyre.swapTimer -= dt;
    if (car.speed > 14) car.speed -= 20 * dt;            // pit-lane slowdown
  }

  // --- longitudinal ---
  const vmax = car.vmax || 56;
  if (inp.throttle > 0) car.speed += ENGINE * (1 - car.speed / vmax) * inp.throttle * dt;
  if (inp.brake > 0) car.speed -= BRAKE * inp.brake * dt;
  car.speed -= car.speed * 0.12 * dt;                    // drag
  if (car.speed < 0) car.speed = 0;

  // --- cornering demand vs wet grip (compound + wear scale the cap) ---
  const kAhead = kappaAhead(track, car.d, Math.max(14, car.speed * 0.55));
  const demand = car.speed * car.speed * kAhead;
  const gripBase = WET_GRIP * compound.grip * (1 - car.tyre.wear * 0.22);
  const grip = inp.drift ? gripBase * 1.25 : gripBase;
  let runWide = 0;
  if (demand > grip) {
    runWide = (demand - grip) / grip;
    car.speed -= runWide * 9 * dt;                       // scrub
    if (car.speed < 4) car.speed = 4;
  }

  // --- lateral ---
  car.latVel += inp.steer * STEER_ACCEL * dt;
  car.latVel *= Math.pow(0.02, dt);                      // tyre damping
  const outward = -Math.sign(smp.kappa || 0.001);
  car.latVel += outward * runWide * 7.5 * dt;            // centrifugal push
  car.lat += car.latVel * dt;
  car.drifting = Math.min(1, Math.abs(car.latVel) / 9 + (inp.drift ? 0.45 : 0) + runWide * 0.4);

  // --- crane gates: shortcut band, open or blocked ---
  let gain = 1;
  car.inGate = -1;
  for (const g of GATES) {
    const rel = gateZoneAt(g, car.d, track.length);
    if (rel < 0) continue;
    car.inGate = g.id;
    const inBand = Math.sign(car.lat) === g.side && Math.abs(car.lat) > 2.4;
    const st = gateStateAt(g, raceTime);
    car.dbg = car.dbg || { zone: 0, bandOpen: 0, bandClosed: 0, zoneOpen: 0 };
    car.dbg.zone++;
    if (st.open) car.dbg.zoneOpen++;
    if (inBand && st.open) car.dbg.bandOpen++;
    if (inBand && !st.open) car.dbg.bandClosed++;
    if (inBand && st.open) {
      gain = SHORTCUT_GAIN;
      if (car.lastGateCounted !== g.id + ':' + car.lap) {
        car.lastGateCounted = g.id + ':' + car.lap;
        car.gateUses++;
        if (events) events.push({ type: 'gate-use', car: car.name, gate: g.id, t: raceTime });
      }
    } else if (inBand && !st.open) {
      // Gate shut: the lowered container blocks the band — scrape and slow.
      car.lat = g.side * 2.4;
      car.latVel = -g.side * 2;
      car.speed -= 14 * dt;
      car.scraping = true;
      if (car.lastGateBlock !== g.id + ':' + car.lap) {
        car.lastGateBlock = g.id + ':' + car.lap;
        car.gateBlocked++;
        if (events) events.push({ type: 'gate-blocked', car: car.name, gate: g.id, t: raceTime });
      }
    }
  }

  // --- walls (container stacks line the road) ---
  car.scraping = car.scraping && car.inGate >= 0;
  if (car.lat > halfW) { car.lat = halfW; car.latVel = Math.min(car.latVel, 0); car.speed -= 10 * dt; car.scraping = true; }
  if (car.lat < -halfW) { car.lat = -halfW; car.latVel = Math.max(car.latVel, 0); car.speed -= 10 * dt; car.scraping = true; }
  if (car.speed < 0) car.speed = 0;

  // --- progress ---
  const advance = car.speed * dt * gain;
  car.d += advance;
  car.total += advance;
  car.gain = gain;
  car.kappa = smp.kappa;
  car.sample = smp;
  return car;
}

// World position + heading for rendering a car state.
export function carPose(track, car) {
  const s = sampleAt(track, car.d);
  // Inside an open gate the car cuts the chord: pull the render position
  // toward the inside so the shortcut reads visually, not as a teleport.
  let lat = car.lat;
  if (car.gain > 1) lat = car.lat * 1.12;
  return {
    x: s.x + s.nx * lat,
    z: s.z + s.nz * lat,
    heading: Math.atan2(s.tx, s.tz),
    tx: s.tx, tz: s.tz, nx: s.nx, nz: s.nz,
  };
}

// Speed a car can carry through the road ahead at the wet grip limit.
export function cornerSpeed(track, d, ahead, grip = WET_GRIP) {
  const k = kappaAhead(track, d, ahead);
  if (k < 0.0008) return 60;
  return Math.sqrt(grip / k);
}
