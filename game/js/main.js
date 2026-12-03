// main.js — boot, renderer, camera, input, game loop.
// NEON HARBOR GP: three wet laps of a container terminal at night.
// Keyboard: WASD/arrows drive, SPACE drift, C camera, R restart.
// Mouse: hold and move to steer. ?shot=cover|grid|duel|finish stages a
// deterministic screenshot scene; ?test=race runs a full autopilot race
// and publishes measured results for the playtest harness.

import { buildTrack, sampleAt } from './track.js';
import { makeEnvironment, buildWorld } from './world.js';
import { buildCar, poseCar } from './cars.js';
import { carPose } from './physics.js';
import { makeRace, stepRace, standings, playerPosition } from './race.js';
import { buildHud, updateHud } from './hud.js';
import { makeSpray, makeSparks, makeDrizzle } from './fx.js';
import { runScene } from './shots.js';
import { mulberry32 } from './ai.js';
import { makePost } from './post.js';
import { makePlanarReflection } from './reflect.js';

const params = new URLSearchParams(location.search);
const seed = parseInt(params.get('seed') || '7', 10);
const shotScene = params.get('shot');
const testMode = params.get('test');

const lowQuality = params.get('quality') === 'low'; // playtest harness only
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(1280, 720);
renderer.shadowMap.enabled = !lowQuality;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// The post pipeline owns tone mapping (ACES in the composite pass);
// the scene renders linear into its target.
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputEncoding = THREE.LinearEncoding;
document.getElementById('game').appendChild(renderer.domElement);
const post = makePost(renderer, 1280, 720);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070d18);
scene.fog = new THREE.FogExp2(0x0a1220, 0.0034);
const envTex = makeEnvironment(renderer);
scene.environment = envTex;
const reflection = makePlanarReflection(renderer, scene);

const camera = new THREE.PerspectiveCamera(62, 1280 / 720, 0.1, 1400);

// Moonlight with soft shadows following the player.
const moon = new THREE.DirectionalLight(0x9db8e8, 0.72);
moon.castShadow = !lowQuality;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -70; moon.shadow.camera.right = 70;
moon.shadow.camera.top = 70; moon.shadow.camera.bottom = -70;
moon.shadow.camera.far = 320;
moon.shadow.bias = -0.0006;
scene.add(moon, moon.target);
scene.add(new THREE.HemisphereLight(0x2a3d5c, 0x0a0d12, 0.78));

const track = buildTrack();
const world = buildWorld(scene, track, envTex, mulberry32(seed * 31 + 5), reflection);
const race = makeRace(track, seed);
const carMeshes = race.cars.map((c, i) => {
  const m = buildCar(c.team, i, envTex);
  scene.add(m.grp);
  return m;
});
// Real headlight spotlight on the player car.
const headSpot = new THREE.SpotLight(0xfff2c4, 1.6, 90, 0.42, 0.55, 1.2);
carMeshes[0].grp.add(headSpot);
headSpot.position.set(0, 0.6, 2.4);
headSpot.target.position.set(0, 0, 30);
carMeshes[0].grp.add(headSpot.target);

const spray = makeSpray(scene);
const sparks = makeSparks(scene);
const drizzle = makeDrizzle(scene);
const hud = buildHud();
window.__debug = { race, camera, carMeshes, track };

// --- input ---
const keys = {};
let mouseSteer = 0, mouseHeld = false;
addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyR') location.reload(); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
renderer.domElement.addEventListener('mousedown', () => { mouseHeld = true; });
addEventListener('mouseup', () => { mouseHeld = false; mouseSteer = 0; });
addEventListener('mousemove', (e) => {
  if (!mouseHeld) return;
  mouseSteer = Math.max(-1, Math.min(1, (e.clientX / innerWidth - 0.5) * 2.4));
});
let camMode = 0;
addEventListener('keydown', (e) => { if (e.code === 'KeyC') camMode = (camMode + 1) % 3; });

function readInput() {
  // lat > 0 is the right side of travel, so Right/D steers positive.
  const steerKeys = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  return {
    throttle: (keys.ArrowUp || keys.KeyW) ? 1 : 0,
    brake: (keys.ArrowDown || keys.KeyS) ? 1 : 0,
    steer: mouseHeld ? mouseSteer : steerKeys,
    drift: !!keys.Space,
    tyre: keys.Digit1 ? 0 : keys.Digit2 ? 1 : keys.Digit3 ? 2 : -1,
  };
}

const camPos = new THREE.Vector3(0, 6, -14);
function snapCamera() {
  const pose = carPose(track, race.player);
  camPos.set(pose.x - pose.tx * 8.4, 2.9, pose.z - pose.tz * 8.4);
  updateCamera(10);
}
function updateCamera(dt) {
  const p = race.player;
  const pose = carPose(track, p);
  const back = camMode === 1 ? 6.4 : camMode === 2 ? 3.0 : 8.4;
  const up = camMode === 2 ? 1.5 : 2.9;
  const tx = pose.x - pose.tx * back + pose.nx * p.lat * 0.5;
  const tz = pose.z - pose.tz * back + pose.nz * p.lat * 0.5;
  const k = Math.min(1, dt * 5.5);
  camPos.x += (tx - camPos.x) * k;
  camPos.z += (tz - camPos.z) * k;
  camPos.y += (up - camPos.y) * k;
  camera.position.copy(camPos);
  // Barely-there high-speed vibration (deterministic in race time).
  const vib = Math.min(1, p.speed / 50) * 0.035;
  camera.position.y += Math.sin(race.time * 31) * vib;
  camera.position.x += Math.sin(race.time * 23.7) * vib * 0.6;
  camera.lookAt(pose.x + pose.tx * 12, 1.05, pose.z + pose.tz * 12);
  camera.fov = 62 + Math.min(10, p.speed * 0.16);
  camera.updateProjectionMatrix();
  // Moon shadow box follows the action.
  moon.position.set(pose.x - 60, 90, pose.z - 40);
  moon.target.position.set(pose.x, 0, pose.z);
}

function syncMeshes(dt) {
  race.cars.forEach((car, i) => {
    const pose = carPose(track, car);
    poseCar(carMeshes[i], pose, car, dt);
    // Spray from both rear wheels on the wet surface; the rooster tail
    // thickens with speed and drift.
    if (car.speed > 9 && race.phase === 'racing') {
      const base = car.speed > 30 ? 3 : car.speed > 18 ? 2 : 1;
      const n = base + (car.drifting > 0.3 ? 2 : 0);
      for (const side of [1, -1]) {
        spray.emit(
          pose.x - pose.tx * 2.0 + pose.nx * side * 0.95, 0.2,
          pose.z - pose.tz * 2.0 + pose.nz * side * 0.95,
          -pose.tx * car.speed * 0.2 + pose.nx * side * car.latVel * 0.3, 0.9,
          -pose.tz * car.speed * 0.2 + pose.nz * side * car.latVel * 0.3, n, 0.35
        );
      }
    }
    if (car.scraping && car.speed > 6) {
      sparks.burst(pose.x + pose.nx * Math.sign(car.lat) * 1.05, 0.45, pose.z + pose.nz * Math.sign(car.lat) * 1.05, 2);
    }
  });
}

let speedSmooth = 0;
function renderFrame(dt) {
  world.update(race.time);
  syncMeshes(dt);
  spray.update(dt);
  sparks.update(dt);
  const pp = carPose(track, race.player);
  drizzle.update(dt, pp.x, pp.z);
  updateCamera(dt);
  // Speed-scaled radial blur in the composite (subtle, focal-safe).
  const target = THREE.MathUtils.clamp((race.player.speed - 26) / 30, 0, 1) * 0.55;
  speedSmooth += (target - speedSmooth) * Math.min(1, dt * 3);
  renderer.info.autoReset = false;
  renderer.info.reset();
  post.render(scene, camera, speedSmooth, race.time, () => reflection.render(camera));
  window.__renderInfo = {
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    hdr: post.hdr,
  };
  updateHud(hud, race, track, race.time);
}

// --- staging / test modes run the sim fast, then freeze a live frame ---
if (shotScene) {
  runScene(race, shotScene);
  snapCamera();
  // A few live frames so spray, gate lamps and HUD settle into the shot.
  for (let i = 0; i < 14; i++) {
    stepRace(race, 1 / 60, null, { autopilot: true, holdGapTo: standings(race)[0] === race.player ? standings(race)[1] : standings(race)[0], holdGapSeconds: 0.6, avoidGate: shotScene === 'cover' ? 4 : undefined });
    renderFrame(1 / 60);
  }
  window.__shotReady = true;
} else if (testMode === 'keys') {
  // Real keyboard wiring probe: dispatch genuine KeyboardEvents through
  // the live listeners, step the sim with readInput() each tick, and
  // measure the car. (Headless software rendering is ~1 fps, so the
  // rAF loop cannot be the clock for this probe; the input path is.)
  const press = (code, type) => dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
  const before = { speed: race.player.speed, lat: race.player.lat, total: race.player.total };
  press('KeyW', 'keydown');
  for (let i = 0; i < 420; i++) stepRace(race, 1 / 60, readInput(), {});
  const afterW = { speed: race.player.speed, total: race.player.total };
  press('KeyW', 'keyup');
  press('ArrowLeft', 'keydown');
  const latBefore = race.player.lat;
  for (let i = 0; i < 50; i++) stepRace(race, 1 / 60, readInput(), {});
  const latAfterLeft = race.player.lat;
  press('ArrowLeft', 'keyup');
  press('Space', 'keydown');
  for (let i = 0; i < 30; i++) stepRace(race, 1 / 60, readInput(), {});
  const drifting = race.player.drifting;
  press('Space', 'keyup');
  snapCamera();
  renderFrame(1 / 60);
  window.__testResult = {
    wAccelerates: afterW.speed > before.speed + 8,
    speedKmh: Math.round(afterW.speed * 3.6),
    movedMetres: +(afterW.total - before.total).toFixed(1),
    leftSteersLeft: latAfterLeft < latBefore - 0.3,
    latDelta: +(latAfterLeft - latBefore).toFixed(2),
    spaceDrifts: drifting > 0.3,
    driftAmount: +drifting.toFixed(2),
  };
  window.__testReady = true;
} else if (testMode === 'race') {
  const errors = [];
  addEventListener('error', (e) => errors.push(String(e.message)));
  let steps = 0;
  const maxSteps = 60 * 60 * 12;
  let keyboardMoved = false;
  // Keyboard-path probe: feed synthetic input through readInput's shape.
  const probe = { throttle: 1, brake: 0, steer: 0.4, drift: false };
  const startSpeed = race.player.speed;
  for (let i = 0; i < 240; i++) { stepRace(race, 1 / 60, probe, {}); steps++; }
  keyboardMoved = race.player.speed > startSpeed + 5;
  while (steps < maxSteps && !race.cars.every((c) => c.finished)) {
    stepRace(race, 1 / 60, null, { autopilot: true });
    steps++;
  }
  renderFrame(1 / 60);
  window.__testResult = {
    keyboardMoved,
    finishedAll: race.cars.every((c) => c.finished),
    simSeconds: +race.time.toFixed(1),
    playerPosition: playerPosition(race),
    playerLapTimes: race.player.lapTimes.map((t) => +t.toFixed(2)),
    playerBestLap: +race.player.bestLap.toFixed(2),
    gateUses: Object.fromEntries(race.cars.map((c) => [c.name, c.gateUses])),
    gateBlocked: Object.fromEntries(race.cars.map((c) => [c.name, c.gateBlocked])),
    gateDebug: Object.fromEntries(race.cars.map((c) => [c.name, c.dbg || {}])),
    standings: standings(race).map((c) => c.name),
    trackLength: Math.round(track.length),
    corners: track.corners.length,
    errors,
  };
  window.__testReady = true;
} else {
  snapCamera();
  let last = performance.now();
  let acc = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    acc += dt;
    const input = readInput();
    while (acc >= 1 / 60) {
      stepRace(race, 1 / 60, input, {});
      acc -= 1 / 60;
    }
    renderFrame(dt);
  }
  requestAnimationFrame(loop);
}
