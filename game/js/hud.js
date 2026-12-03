// hud.js — DOM HUD: the nine proof blocks.
// 1 progression (LAP 3/3 + clock) · 2 WIN/LOSE printed · 3 position + speed
// big · 4 goals checklist · 5 rival panel (name/gap/intent/counter) ·
// 6 scale strip · 7 controls legend · 8 focal moment (FINAL LAP banner +
// floating gap) · 9 forecast panel. Plus gate-call decision panel, incident
// log, standings and a live minimap with gate states.

import { TRACK, GATES, gateStateAt } from './track.js';
import { GOALS, playerPosition, gapToAhead, rivalPanel, forecastPanel, gateCall, fmtTime, fmtClock, standings } from './race.js';

const $ = (id) => document.getElementById(id);

export function buildHud() {
  return {
    lap: $('hud-lap'), clock: $('hud-clock'), banner: $('hud-banner'),
    pos: $('hud-pos'), gap: $('hud-gap'), speed: $('hud-speed'),
    lastbest: $('hud-lastbest'), goals: $('hud-goals'),
    fcHead: $('fc-head'), fcDetail: $('fc-detail'),
    rivalName: $('rv-name'), rivalIntent: $('rv-intent'), rivalCounter: $('rv-counter'),
    gateCall: $('gc-lines'), log: $('hud-log'), standings: $('hud-standings'),
    floatGap: $('hud-floatgap'), minimap: $('minimap').getContext('2d'),
    countdown: $('hud-countdown'), results: $('hud-results'),
    tyre: $('hud-tyre'), tyreLabel: $('hud-tyre-label'),
  };
}

let lastMapDraw = 0;

export function updateHud(h, race, track, now) {
  const p = race.player;
  const pos = playerPosition(race);
  const lapShown = Math.min(TRACK.laps, p.lap);
  h.lap.textContent = `LAP ${lapShown}/${TRACK.laps}`;
  h.clock.textContent = fmtClock(race.time);
  h.pos.innerHTML = `P${pos}<span class="of">/${race.cars.length}</span>`;
  const gap = gapToAhead(race);
  if (pos === 1) {
    const order = standings(race);
    const behind = order[1];
    const m = behind ? p.total - behind.total : 0;
    const s = p.speed > 4 ? m / p.speed : 0;
    h.gap.textContent = `LEAD +${s.toFixed(1)}s`;
    h.floatGap.textContent = behind ? `+${s.toFixed(1)}s` : '';
  } else {
    h.gap.textContent = `GAP +${gap.seconds.toFixed(1)}s TO P${pos - 1}`;
    h.floatGap.textContent = `+${gap.seconds.toFixed(1)}s`;
  }
  h.speed.innerHTML = `${Math.round(p.speed * 3.6)}<span class="unit"> km/h</span>`;
  const last = p.lapTimes.length ? p.lapTimes[p.lapTimes.length - 1] : NaN;
  h.lastbest.textContent = `LAST ${fmtTime(last)} · BEST ${fmtTime(p.bestLap)}`;
  const compoundName = ['SOFT', 'MEDIUM', 'HARD'][p.tyre.compound];
  h.tyreLabel.textContent = `TYRES ${compoundName} ${Math.round((1 - p.tyre.wear) * 100)}%`;
  h.tyre.style.width = `${Math.max(6, (1 - p.tyre.wear) * 100)}%`;

  // Focal moment: final-lap banner / finish.
  if (p.finished) {
    h.banner.textContent = pos === 1 ? 'YOU WIN!' : `FINISH P${pos}`;
    h.banner.style.display = 'block';
  } else if (p.lap === TRACK.laps && race.phase === 'racing') {
    h.banner.textContent = 'FINAL LAP!';
    h.banner.style.display = 'block';
  } else if (race.phase === 'countdown') {
    h.banner.textContent = '';
    h.banner.style.display = 'none';
  } else {
    h.banner.style.display = 'none';
  }
  h.countdown.textContent = race.phase === 'countdown'
    ? (race.countdown > 0.4 ? String(Math.ceil(race.countdown - 0.2)) : 'GO!')
    : '';

  // Goals checklist.
  h.goals.innerHTML = GOALS.map((g) => {
    const done = race.goalsDone.has(g.id);
    return `<div class="goal ${done ? 'done' : ''}">${done ? '✓' : '○'} ${g.text}</div>`;
  }).join('') + `<div class="goals-count">RACE GOALS ${race.goalsDone.size}/${GOALS.length}</div>`;

  // Forecast (block 9) + gate call (decision panel).
  const fc = forecastPanel(race);
  h.fcHead.textContent = fc.headline;
  h.fcDetail.textContent = fc.detail;
  const gc = gateCall(race);
  h.gateCall.innerHTML =
    `<div class="gc-a">${gc.shortcut}</div><div class="gc-b">${gc.main}</div>`;

  // Rival panel: name + gap + intent + counter.
  const rv = rivalPanel(race);
  if (rv) {
    h.rivalName.textContent = `${rv.rival.name} · ${rv.ahead ? '+' : '−'}${rv.gapS.toFixed(1)}s · P${rv.pos}`;
    h.rivalIntent.textContent = `INTENDS: ${rv.intent}`;
    h.rivalCounter.textContent = `COUNTER: ${rv.counter}`;
  }

  // Incident log, newest first.
  h.log.innerHTML = race.log.map((l) => `<div class="log-line">${l.text}</div>`).join('');

  // Standings.
  const order = standings(race);
  h.standings.innerHTML = order.map((c, i) => {
    const g = i === 0 ? '' : ` +${((order[0].total - c.total) / Math.max(8, c.speed)).toFixed(1)}`;
    return `<div class="st-line ${c.isPlayer ? 'me' : ''}">P${i + 1} ${c.name}${c.finished ? ' ✓' : g}</div>`;
  }).join('');

  // Results overlay.
  if (race.phase === 'finished' || p.finished) {
    h.results.style.display = 'block';
    h.results.innerHTML = `<div class="res-title">${pos === 1 ? '🏆 HARBOUR CHAMPION' : `FINISHED P${pos} OF 8`}</div>` +
      order.map((c, i) => `<div class="res-line ${c.isPlayer ? 'me' : ''}">P${i + 1} ${c.name} — ${c.finished ? fmtTime(c.finishTime) : 'DNF'} · best ${fmtTime(c.bestLap)}</div>`).join('') +
      `<div class="res-note">R — race again</div>`;
  } else {
    h.results.style.display = 'none';
  }

  if (now - lastMapDraw > 0.12) {
    lastMapDraw = now;
    drawMinimap(h.minimap, race, track);
  }
}

function drawMinimap(ctx, race, track) {
  const W = 296, H = 110;
  ctx.clearRect(0, 0, W, H);
  // Track outline from samples, scaled to fit the map area and centred
  // in it: equal left/right margins, equal top/bottom margins. The map
  // area leaves a strip at the bottom for the gate legend.
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z);
  }
  const areaX = 6, areaY = 5, areaW = W - 12, areaH = H - 24;
  const k = Math.min(areaW / (maxX - minX), areaH / (maxZ - minZ));
  const drawW = (maxX - minX) * k, drawH = (maxZ - minZ) * k;
  const ox = areaX + (areaW - drawW) / 2;
  const oy = areaY + (areaH - drawH) / 2;
  const px = (x) => ox + (x - minX) * k;
  const pz = (z) => oy + (z - minZ) * k;
  ctx.strokeStyle = 'rgba(226,232,240,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    if (i === 0) ctx.moveTo(px(s.x), pz(s.z)); else ctx.lineTo(px(s.x), pz(s.z));
  });
  ctx.closePath();
  ctx.stroke();
  // Gates: green open, red shut.
  for (const g of GATES) {
    const s = track.samples[Math.floor(g.frac * track.N) % track.N];
    const st = gateStateAt(g, race.time);
    ctx.fillStyle = st.open ? '#22c55e' : '#ef4444';
    ctx.beginPath();
    ctx.arc(px(s.x), pz(s.z), 4.4, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 9px Arial';
    ctx.fillText(String(g.id), px(s.x) + 6, pz(s.z) + 3);
  }
  // Cars.
  for (const c of race.cars) {
    if (!c.sample) continue;
    const x = c.sample.x + c.sample.nx * c.lat;
    const z = c.sample.z + c.sample.nz * c.lat;
    ctx.fillStyle = c.isPlayer ? '#ff2e88' : '#facc15';
    ctx.beginPath();
    ctx.arc(px(x), pz(z), c.isPlayer ? 4.6 : 3.2, 0, 7);
    ctx.fill();
  }
  // Gate legend, centred under the map with a hairline separator.
  ctx.strokeStyle = 'rgba(148,163,184,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(areaX, H - 16.5);
  ctx.lineTo(W - areaX, H - 16.5);
  ctx.stroke();
  ctx.font = 'bold 10px Arial';
  const legend = '● GATE OPEN  ● SHUT';
  const lw = ctx.measureText(legend).width;
  ctx.fillStyle = '#22c55e';
  ctx.fillText('●', (W - lw) / 2, H - 5);
  ctx.fillStyle = 'rgba(226,232,240,0.85)';
  ctx.fillText(' GATE OPEN  ', (W - lw) / 2 + ctx.measureText('●').width, H - 5);
  const midW = ctx.measureText('● GATE OPEN  ').width;
  ctx.fillStyle = '#ef4444';
  ctx.fillText('●', (W - lw) / 2 + midW, H - 5);
  ctx.fillStyle = 'rgba(226,232,240,0.85)';
  ctx.fillText(' SHUT', (W - lw) / 2 + midW + ctx.measureText('●').width, H - 5);
}
