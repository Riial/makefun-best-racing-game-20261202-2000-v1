// ai.js — rival drivers and the staging autopilot.
// Rivals read the same road the player does: they brake for the curvature
// ahead at the wet grip limit, take a racing line, avoid the car in front,
// and dive for crane-gate shortcuts when the schedule says the gate will
// be open on arrival. The autopilot is the same driver with a pace target,
// used by the screenshot staging so every staged frame is a legal state.

import { TRACK, GATES, gateStateAt, kappaAhead, kappaSignedAhead, sampleAt } from './track.js';
import { cornerSpeed, WET_GRIP } from './physics.js';

export const TEAMS = [
  { name: 'YOU',     color: 0xff2e88, accent: 0x22d3ee, skill: 1.00, aggression: 0.8 },
  { name: 'VOLKOV',  color: 0x22d3ee, accent: 0xff2e88, skill: 0.995, aggression: 0.9 },
  { name: 'MARLOWE', color: 0xffb020, accent: 0x111827, skill: 0.985, aggression: 0.6 },
  { name: 'LINDQVIST', color: 0x34d399, accent: 0x0f172a, skill: 0.978, aggression: 0.5 },
  { name: 'OKAFOR',  color: 0xa78bfa, accent: 0xf8fafc, skill: 0.972, aggression: 0.7 },
  { name: 'TANAKA',  color: 0xf43f5e, accent: 0xfde68a, skill: 0.966, aggression: 0.4 },
  { name: 'DUARTE',  color: 0x38bdf8, accent: 0x1e3a8a, skill: 0.958, aggression: 0.55 },
  { name: 'HADDAD',  color: 0xfacc15, accent: 0x7c2d12, skill: 0.95, aggression: 0.35 },
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Drive one car for this tick: writes car.input.
export function driveAI(car, track, cars, raceTime, opts = {}) {
  const skill = (car.team.skill || 0.97) * (opts.pace || 1);
  const look = Math.max(26, car.speed * 1.15);
  const vCorner = cornerSpeed(track, car.d + 6, look, WET_GRIP * (0.94 + skill * 0.1));
  let vTarget = Math.min(58 * skill, vCorner);

  // Gap control (staging autopilot): hold a target time gap to the leader.
  // Strong proportional control: if this car leads, it lifts hard until
  // the target car comes back past, so P2 can be held for a full sector.
  if (opts.holdGapTo && opts.holdGapTo !== car) {
    const gapM = opts.holdGapTo.total - car.total;
    const gapS = car.speed > 5 ? gapM / car.speed : 0;
    const err = gapS - (opts.holdGapSeconds || 0.6);
    vTarget += err * 16;
    if (gapM < -2) vTarget = Math.min(vTarget, 23); // leading: lift hard until passed
    else if (gapM < 0) vTarget = Math.min(vTarget, Math.max(12, opts.holdGapTo.speed - 4));
    vTarget = Math.max(10, Math.min(62, vTarget));
  }
  // Mild rubber-banding keeps the field close for a whole race.
  if (opts.rubberBand && cars.length) {
    const leader = Math.max(...cars.map((c) => c.total));
    const behind = leader - car.total;
    if (behind > 60) vTarget *= 1.03;
    if (behind > 140) vTarget *= 1.05;
  }

  const inp = car.input;
  if (car.speed < vTarget - 0.6) { inp.throttle = 1; inp.brake = 0; }
  else if (car.speed > vTarget + 1.2) { inp.throttle = 0; inp.brake = Math.min(1, (car.speed - vTarget) / 7); }
  else { inp.throttle = 0.35; inp.brake = 0; }

  // Racing line: lean to the inside of the corner ahead.
  // kappa > 0 is a right turn and lat > 0 is the right side, so the
  // inside of the corner is at +sign(kappa).
  const kSign = kappaSignedAhead(track, car.d, Math.max(18, car.speed * 0.8));
  let latTarget = Math.max(-4.6, Math.min(4.6, kSign * 260));

  // Crane gate: dive for the shortcut band if the gate will be open on arrival.
  car.gateIntent = null;
  for (const g of GATES) {
    let rel = ((g.s - car.d) % track.length + track.length) % track.length;
    if (rel > 170) continue;
    const eta = rel / Math.max(8, car.speed);
    const st = gateStateAt(g, raceTime + eta);
    if (opts.avoidGate === g.id && rel < 230) {
      // Staging: stay out of this gate's band so the shortcut gain
      // cannot break a held position before the cover frame.
      latTarget = -g.side * 3.2;
      continue;
    }
    const wants = opts.forceGate === g.id || (car.team.aggression || 0.5) > 0.3;
    if (st.open && wants) {
      latTarget = g.side * 4.4;
      car.gateIntent = { gate: g.id, eta, closesIn: st.closesIn };
      if (opts.forceGate === g.id) { inp.throttle = 1; inp.brake = 0; }
    } else if (!st.open && rel < 60 && Math.sign(car.lat) === g.side) {
      latTarget = -g.side * 2.5; // bail out of a shut gate's band
    }
  }

  // Avoid the car ahead.
  for (const other of cars) {
    if (other === car) continue;
    const gap = other.total - car.total;
    if (gap > 0 && gap < 13 && Math.abs(other.lat - car.lat) < 2.2) {
      latTarget = other.lat > 0 ? other.lat - 3.4 : other.lat + 3.4;
      if (gap < 6 && car.speed > other.speed + 3) { inp.brake = 0.5; inp.throttle = 0; }
    }
  }

  const latErr = latTarget - car.lat;
  inp.steer = Math.max(-1, Math.min(1, latErr * 0.55 - car.latVel * 0.12));
  inp.drift = Math.abs(kSign) > 0.02 && car.speed > vCorner * 0.92;
  // Tyre upgrade: rivals bolt on SOFT for the final lap.
  inp.tyre = (car.lap >= 3 && car.tyre.compound !== 0) ? 0 : -1;
  car.vTarget = vTarget;
  car.latTarget = latTarget;
  return inp;
}
