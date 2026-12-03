// race.js — race state: countdown, laps, standings, gate log, goals.
// Three laps of the harbour loop; positions come from total progress.
// The incident log records gate uses, blocked gates, scrapes and lap
// times — the same log the HUD prints, so the frame proves the systems.

import { TRACK, GATES, gateStateAt, nextGateEvent, SHORTCUT_SAVES } from './track.js';
import { makeCarState, stepCar } from './physics.js';
import { TEAMS, driveAI, mulberry32 } from './ai.js';

export const GOALS = [
  { id: 'lead', text: 'Lead a lap' },
  { id: 'gate', text: 'Take a gate shortcut' },
  { id: 'clean', text: 'Clean sector' },
  { id: 'win', text: 'Win the race' },
];

export function makeRace(track, seed = 7) {
  const rng = mulberry32(seed);
  const cars = TEAMS.map((team, i) => {
    const c = makeCarState(team.name, team, i);
    c.vmax = 55 + team.skill * 4;
    c.isPlayer = i === 0;
    return c;
  });
  return {
    track, cars, rng,
    time: 0,
    phase: 'countdown',       // countdown | racing | finished
    countdown: 3.2,
    log: [],                  // newest first, {t, text}
    goalsDone: new Set(),
    events: [],
    player: cars[0],
    sectorClean: true,
    lastSector: 0,
  };
}

function pushLog(race, text) {
  race.log.unshift({ t: race.time, text });
  if (race.log.length > 5) race.log.pop();
}

export function stepRace(race, dt, playerInput, aiOpts = {}) {
  const { track, cars } = race;
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      pushLog(race, 'Green light — 3 laps of the harbour');
    }
    return;
  }
  race.time += dt;
  const events = [];

  for (const car of cars) {
    if (car.finished) { car.input.throttle = 0.2; car.input.brake = 0; car.input.steer = 0; }
    else if (car.isPlayer && !aiOpts.autopilot) {
      car.input = playerInput;
    } else {
      const opts = { rubberBand: true, ...(car.isPlayer ? aiOpts : {}) };
      driveAI(car, track, cars, race.time, opts);
    }
    const prevLapDist = car.d;
    stepCar(car, track, dt, race.time, events);
    // Lap crossing: d wraps past the start line.
    if (prevLapDist < track.length && car.d >= track.length) {
      car.d -= track.length;
      const lapTime = race.time - car.lapStart;
      car.lapStart = race.time;
      if (car.lap >= 1 && lapTime > 5) {
        car.lapTimes.push(lapTime);
        car.bestLap = Math.min(car.bestLap, lapTime);
      }
      car.lap++;
      if (car.isPlayer) {
        if (car.lap === TRACK.laps) pushLog(race, `Final lap — best ${fmtTime(car.bestLap)}`);
        else if (car.lap > TRACK.laps) pushLog(race, `Finished — ${fmtTime(race.time)}`);
        else pushLog(race, `Lap ${car.lap} done in ${fmtTime(lapTime)}`);
        race.sectorClean = true;
      }
      if (car.lap > TRACK.laps && !car.finished) {
        car.finished = true;
        car.finishTime = race.time;
      }
    }
    // Sector cleanliness for the player goal.
    if (car.isPlayer) {
      const sector = Math.floor(((car.d / track.length) % 1) * 3);
      if (car.scraping) race.sectorClean = false;
      if (sector !== race.lastSector) {
        if (race.sectorClean && race.time > 4) race.goalsDone.add('clean');
        race.lastSector = sector;
        race.sectorClean = true;
      }
      if (car.scraping && race.time - (race.lastScrapeLog || -9) > 6) {
        race.lastScrapeLog = race.time;
        pushLog(race, 'Scraped the container wall');
      }
    }
  }

  for (const ev of events) {
    const car = cars.find((c) => c.name === ev.car);
    if (ev.type === 'gate-use') {
      if (car && car.isPlayer) {
        race.goalsDone.add('gate');
        pushLog(race, `Gate ${ev.gate} shortcut — saved ~${SHORTCUT_SAVES.toFixed(1)}s`);
      } else if (car) {
        pushLog(race, `${ev.car} took Gate ${ev.gate}`);
      }
    } else if (ev.type === 'gate-blocked') {
      pushLog(race, `Gate ${ev.gate} shut mid-pass — ${ev.car} scraped −0.6s`);
    } else if (ev.type === 'tyre-upgrade' && car && car.isPlayer) {
      pushLog(race, `Tyre upgrade: ${ev.compound} fitted`);
    }
  }

  // Standings + goals.
  const order = standings(race);
  if (order[0] === race.player && race.player.lap >= 1 && race.time > 3) race.goalsDone.add('lead');
  if (race.player.finished && order[0] === race.player) race.goalsDone.add('win');
  if (cars.every((c) => c.finished)) race.phase = 'finished';
  race.order = order;
}

export function standings(race) {
  return [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.total - a.total;
  });
}

export function playerPosition(race) {
  return standings(race).indexOf(race.player) + 1;
}

export function gapToAhead(race) {
  const order = standings(race);
  const i = order.indexOf(race.player);
  if (i <= 0) return { car: null, seconds: 0, metres: 0 };
  const ahead = order[i - 1];
  const metres = ahead.total - race.player.total;
  const seconds = race.player.speed > 4 ? metres / race.player.speed : 0;
  return { car: ahead, seconds, metres };
}

export function rivalPanel(race) {
  // The car directly ahead (or behind if leading): name + gap + intent + counter.
  const order = standings(race);
  const i = order.indexOf(race.player);
  const ahead = i > 0 ? order[i - 1] : null;
  const behind = i < order.length - 1 ? order[i + 1] : null;
  const rival = ahead || behind;
  if (!rival) return null;
  const gapM = Math.abs(rival.total - race.player.total);
  const gapS = race.player.speed > 4 ? gapM / race.player.speed : 0;
  const intent = rival.gateIntent
    ? `dive for Gate ${rival.gateIntent.gate} shortcut`
    : (ahead ? 'defend the inside, brake late' : 'close under braking, force a mistake');
  const counter = rival.gateIntent
    ? `block the Gate ${rival.gateIntent.gate} mouth, force the long way`
    : (ahead ? 'feint outside, cut back on exit' : 'take the gate line, break the tow');
  return { rival, ahead: !!ahead, gapS, gapM, intent, counter, pos: order.indexOf(rival) + 1 };
}

export function forecastPanel(race) {
  // The forecast is about the next gate on the player's road: its state
  // now, when it changes, and the computed shortcut saving.
  const p = race.player;
  let g = null, rel = Infinity;
  for (const gate of GATES) {
    const r = ((gate.s - p.d) % race.track.length + race.track.length) % race.track.length;
    if (r < rel) { rel = r; g = gate; }
  }
  const st = gateStateAt(g, race.time);
  const eta = p.speed > 5 ? rel / p.speed : 0;
  if (st.open) {
    return {
      title: 'CRANE GATE FORECAST',
      headline: `GATE ${g.id} OPEN · CLOSES IN ${Math.ceil(st.closesIn)}s`,
      detail: `SHORTCUT −${SHORTCUT_SAVES.toFixed(1)}s · ${Math.round(rel)}m AHEAD`,
      gate: g, opening: false,
    };
  }
  return {
    title: 'CRANE GATE FORECAST',
    headline: `GATE ${g.id} OPENS IN ${Math.ceil(st.opensIn)}s`,
    detail: `SHORTCUT −${SHORTCUT_SAVES.toFixed(1)}s · ${Math.round(rel)}m AHEAD · ETA ${eta.toFixed(0)}s`,
    gate: g, opening: true,
  };
}

export function gateCall(race) {
  const ev = nextGateEvent(race.time);
  return {
    gate: ev.gate,
    shortcut: `SHORTCUT — −${SHORTCUT_SAVES.toFixed(1)}s, narrow, gate risk`,
    main: 'MAIN ROAD — safe line, +0.0s',
  };
}

export function fmtTime(sec) {
  if (!isFinite(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function fmtClock(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
