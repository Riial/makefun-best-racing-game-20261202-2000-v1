// shots.js — deterministic screenshot staging.
// Scenes run the real race under a seeded autopilot (the same AI input path
// a player uses) until the requested legal state holds, then freeze
// mid-action and flag readiness for the headless capture. No scene is
// posed: if the autopilot cannot reach the state, the scene fails loudly
// in window.__shotResult instead of faking a frame.
//
// Scenes:
//  cover  — final lap, player P2 holding +0.6s behind the leader,
//           approaching Gate 3 as it opens, spray up, all HUD blocks live.
//  grid   — the start: eight cars on the grid, countdown at GO.
//  duel   — mid-race, player alongside a rival at an open gate mouth.
//  finish — player crossing the line, results panel up.

import { stepRace, standings, playerPosition } from './race.js';
import { GATES, gateStateAt } from './track.js';

const DT = 1 / 60;

export function runScene(race, scene) {
  const track = race.track;
  const result = { scene, ok: false, steps: 0, note: '' };
  const maxSteps = 60 * 60 * 9; // 9 simulated minutes hard cap

  if (scene === 'grid') {
    // Advance to the instant the lights go green.
    while (race.phase === 'countdown' && result.steps < maxSteps) {
      stepRace(race, DT, null, { autopilot: true });
      result.steps++;
    }
    for (let i = 0; i < 26; i++) { stepRace(race, DT, null, { autopilot: true }); result.steps++; }
    result.ok = race.phase === 'racing';
    result.note = 'grid at green light';
    return finish(race, result);
  }

  if (scene === 'cover') {
    // Phase 1: race at a slightly softened pace until mid lap 2, so the
    // player reaches the final lap in the fight, not clear of it.
    while (result.steps < maxSteps) {
      // Aim at the next gate ahead so the cover shows a taken shortcut.
      const p0 = race.player;
      let nextGate = 1, bestRel = Infinity;
      for (const g of GATES) {
        const r = ((g.s - p0.d) % track.length + track.length) % track.length;
        if (r < bestRel) { bestRel = r; nextGate = g.id; }
      }
      stepRace(race, DT, null, { autopilot: true, pace: 0.97, forceGate: nextGate });
      result.steps++;
      const p = race.player;
      if (p.lap >= 2) break;
    }
    // Phase 2: hold P2 at +0.6s behind the leader from lap 2 on, and
    // stay out of the target gate's band on the final lap so the
    // shortcut gain cannot break the hold before the cover frame (the
    // frame is the chase INTO the opening gate, not the pass through
    // it). Target gate: Gate 4 — measured trace (seed 7) shows Gate 3
    // is shut on final-lap arrival (opens 13 s after the player passes,
    // unreachable at legal pace), while Gate 4 opens ~5 s before the
    // P2 chase arrives. Same frame substance, honest staging.
    const target = GATES[3];
    let held = 0;
    while (result.steps < maxSteps) {
      const order = standings(race);
      const leader = order[0] === race.player ? order[1] : order[0];
      stepRace(race, DT, null, {
        autopilot: true,
        holdGapTo: leader,
        holdGapSeconds: 0.6,
        avoidGate: race.player.lap === 3 ? target.id : undefined,
      });
      result.steps++;
      const pos = playerPosition(race);
      const p = race.player;
      const gapS = leader && p.speed > 5 ? (leader.total - p.total) / p.speed : 99;
      let rel = ((target.s - p.d) % track.length + track.length) % track.length;
      const st = gateStateAt(target, race.time);
      const eta = p.speed > 5 ? rel / p.speed : 99;
      // Gate open on arrival, or opening just before it, and close
      // enough that its gantry is in frame: rel 90..270 m.
      const gateSoon = (st.open && st.closesIn > eta) || (!st.open && st.opensIn < eta + 2 && st.opensIn > 0.5);
      if (pos === 2 && p.lap === 3 && gapS > 0.15 && gapS < 1.6 && rel > 90 && rel < 270 && gateSoon && p.speed > 20) {
        held++;
        if (held >= 4) { result.ok = true; result.note = `P2 gap ${gapS.toFixed(2)}s, Gate ${target.id} in ${rel.toFixed(0)}m`; break; }
      } else held = 0;
      if (p.finished) { result.note = 'player finished before cover state held'; break; }
    }
    return finish(race, result);
  }

  if (scene === 'duel') {
    // Mid-race: player alongside a rival at an open gate mouth. The
    // autopilot dives for Gate 2; rivals with gate intent contest it.
    while (result.steps < maxSteps) {
      stepRace(race, DT, null, { autopilot: true, forceGate: 2 });
      result.steps++;
      const p = race.player;
      if (race.time < 16) continue;
      const near = race.cars.some((c) => c !== p && Math.abs(c.total - p.total) < 15);
      const alongside = race.cars.some((c) => c !== p && Math.abs(c.total - p.total) < 10 && Math.abs(c.lat - p.lat) < 3.4);
      const inGate = p.inGate > 0 && gateStateAt(GATES[p.inGate - 1], race.time).open;
      const gateMouth = GATES.some((g) => {
        const rel = ((g.s - p.d) % track.length + track.length) % track.length;
        return rel < 46 && gateStateAt(g, race.time).open;
      });
      if (((near && inGate) || (alongside && gateMouth)) && p.speed > 18) {
        result.ok = true;
        result.note = `duel at gate mouth, t=${race.time.toFixed(1)}s P${playerPosition(race)}`;
        break;
      }
      if (p.finished) { result.note = 'race ended before duel state'; break; }
    }
    return finish(race, result);
  }

  if (scene === 'finish') {
    while (result.steps < maxSteps) {
      stepRace(race, DT, null, { autopilot: true });
      result.steps++;
      if (race.player.finished) {
        for (let i = 0; i < 40; i++) { stepRace(race, DT, null, { autopilot: true }); result.steps++; }
        result.ok = true;
        result.note = `player P${playerPosition(race)} at ${race.time.toFixed(1)}s`;
        break;
      }
    }
    return finish(race, result);
  }

  result.note = 'unknown scene';
  return finish(race, result);
}

function finish(race, result) {
  const p = race.player;
  result.position = playerPosition(race);
  result.lap = p.lap;
  result.time = +race.time.toFixed(2);
  result.speedKmh = Math.round(p.speed * 3.6);
  result.gateUses = p.gateUses;
  result.lapTimes = p.lapTimes.map((t) => +t.toFixed(2));
  result.standings = standings(race).map((c) => c.name);
  window.__shotResult = result;
  window.__shotReady = true;
  return result;
}
