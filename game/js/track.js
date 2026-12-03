// track.js — harbour circuit spline, samples, curvature, crane gates, brake boards.
// The circuit is a closed loop through a container terminal: 11 corners,
// 4 crane gates whose shortcuts open and close on a published schedule.

export const TRACK = {
  halfWidth: 7.2,
  laps: 3,
  corners: 11,
};

// Control points (x, z) of the harbour loop, metres. The loop runs past
// container stacks, under four crane gantries and along the quay wall.
const CONTROL = [
  [0, -170], [95, -160], [155, -100], [145, -25], [195, 35],
  [155, 105], [75, 140], [-5, 108], [-55, 150], [-135, 112],
  [-172, 32], [-128, -38], [-162, -108], [-82, -152],
];

// Crane gates: fraction of lap length where each gate zone starts,
// the side the shortcut runs on (+1 = left/normal side), and the
// schedule offset. Every gate cycles: OPEN 12 s, then CLOSED 28 s.
export const GATES = [
  { id: 1, frac: 0.16, side: +1, offset: 2 },
  { id: 2, frac: 0.40, side: -1, offset: 11 },
  { id: 3, frac: 0.63, side: +1, offset: 19 },
  { id: 4, frac: 0.85, side: -1, offset: 27 },
];
// 34 s cycle vs a ~39 s lap: the phase drifts ~5 s every lap, so a gate
// that is shut on lap 1 is open on lap 2 — the schedule never phase-locks
// to the lap time (a 40 s cycle did, and gates were shut every lap).
export const GATE_CYCLE = 34;      // seconds per full open/close cycle
export const GATE_OPEN_FOR = 12;   // seconds open each cycle
export const GATE_ZONE = 64;       // metres of shortcut zone
export const SHORTCUT_GAIN = 1.38; // progress multiplier inside an open gate
export const SHORTCUT_SAVES = 2.1; // printed saving, seconds (measured in playtest)

export function gateStateAt(gate, t) {
  const phase = ((t + gate.offset) % GATE_CYCLE + GATE_CYCLE) % GATE_CYCLE;
  const open = phase < GATE_OPEN_FOR;
  return {
    open,
    phase,
    opensIn: open ? 0 : GATE_CYCLE - phase,
    closesIn: open ? GATE_OPEN_FOR - phase : 0,
  };
}

// Next gate event (any gate) at time t: for the forecast panel.
export function nextGateEvent(t) {
  let best = null;
  for (const g of GATES) {
    const st = gateStateAt(g, t);
    const dt = st.open ? st.closesIn : st.opensIn;
    if (!best || dt < best.inSeconds) {
      best = { gate: g, opening: !st.open, inSeconds: dt, closesAfter: GATE_OPEN_FOR };
    }
  }
  return best;
}

export function buildTrack() {
  const pts = CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.6);
  const N = 900;
  const raw = curve.getSpacedPoints(N); // N+1 points, last == first
  const samples = [];
  let length = 0;
  for (let i = 0; i < N; i++) {
    const p = raw[i];
    const q = raw[i + 1];
    const dx = q.x - p.x, dz = q.z - p.z;
    const seg = Math.hypot(dx, dz);
    samples.push({ x: p.x, z: p.z, tx: dx / seg, tz: dz / seg, s: length, seg });
    length += seg;
  }
  // Curvature from heading change, smoothed over a window.
  const head = samples.map((s) => Math.atan2(s.tz, s.tx));
  for (let i = 0; i < N; i++) {
    let k = 0;
    for (let w = -3; w <= 3; w++) {
      const a = head[(i + w + N) % N];
      const b = head[(i + w + 1 + N) % N];
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      k += d;
    }
    samples[i].kappa = k / (7 * samples[i].seg); // rad per metre, signed
    samples[i].nx = -samples[i].tz;             // left normal
    samples[i].nz = samples[i].tx;
  }
  // Corner list: local maxima of |kappa|, merged — used for brake boards.
  const corners = [];
  for (let i = 0; i < N; i++) {
    const k = Math.abs(samples[i].kappa);
    if (k < 0.011) continue;
    const prev = Math.abs(samples[(i - 1 + N) % N].kappa);
    const next = Math.abs(samples[(i + 1) % N].kappa);
    if (k >= prev && k >= next) corners.push({ idx: i, s: samples[i].s, kappa: samples[i].kappa });
  }
  corners.sort((a, b) => a.s - b.s);
  const merged = [];
  for (const c of corners) {
    const last = merged[merged.length - 1];
    if (last && c.s - last.s < 45) {
      if (Math.abs(c.kappa) > Math.abs(last.kappa)) Object.assign(last, c);
    } else merged.push({ ...c });
  }
  for (const g of GATES) g.s = g.frac * length;
  return { curve, samples, length, corners: merged, N };
}

// Sample lookup by arc distance d (metres, wraps).
export function sampleAt(track, d) {
  const L = track.length;
  const dd = ((d % L) + L) % L;
  const f = (dd / L) * track.N;
  const i = Math.floor(f) % track.N;
  const j = (i + 1) % track.N;
  const t = f - Math.floor(f);
  const a = track.samples[i], b = track.samples[j];
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz,
    kappa: a.kappa + (b.kappa - a.kappa) * t,
    idx: i,
  };
}

// Mean |kappa| over the road ahead of distance d, metres `ahead` long.
export function kappaAhead(track, d, ahead) {
  let sum = 0, n = 0;
  const step = 6;
  for (let m = 0; m < ahead; m += step) {
    sum += Math.abs(sampleAt(track, d + m).kappa);
    n++;
  }
  return n ? sum / n : 0;
}

// Signed curvature a little ahead — the racing line leans on this.
export function kappaSignedAhead(track, d, ahead) {
  return sampleAt(track, d + ahead).kappa;
}

// Is distance d inside gate g's shortcut zone? Returns metres into the zone.
export function gateZoneAt(gate, d, trackLength) {
  let rel = ((d - gate.s) % trackLength + trackLength) % trackLength;
  return rel < GATE_ZONE ? rel : -1;
}
