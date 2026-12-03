// cars.js — eight harbour racers with authored GT silhouettes.
// Bodies are extruded side profiles (low nose, teardrop glass canopy,
// sloped rear deck) with bevelled edges, prominent wheel-arch fenders,
// side intakes, front splitter, rear diffuser and a two-element rear
// wing — readable as race cars at thumbnail size, not boxes on wheels.
// Each team has a distinct silhouette (wing height/width, nose length,
// fender style, cabin height, fin) and a two-tone livery with number
// roundels. Wheels steer (front), spin with speed, brake discs glow
// under braking, exhaust flames on full throttle, and the body pitches
// and rolls with acceleration — all visual, physics untouched.

import { glowSpriteTexture, roundelTexture } from './textures.js';

const VARIANTS = [
  { wingH: 1.18, wingW: 2.05, nose: 1.0,  cabin: 0.62, fender: 'round', fin: true,  deck: 0.80 }, // YOU — tall wing, fin
  { wingH: 0.82, wingW: 1.85, nose: 1.18, cabin: 0.54, fender: 'round', fin: false, deck: 0.74 }, // VOLKOV — long low nose
  { wingH: 1.02, wingW: 1.95, nose: 0.92, cabin: 0.72, fender: 'box',   fin: true,  deck: 0.84 }, // MARLOWE — boxy fenders
  { wingH: 0.68, wingW: 1.8,  nose: 1.06, cabin: 0.5,  fender: 'round', fin: false, deck: 0.7 },  // LINDQVIST — low sleek
  { wingH: 1.3,  wingW: 2.15, nose: 0.95, cabin: 0.66, fender: 'box',   fin: true,  deck: 0.86 }, // OKAFOR — tallest wing
  { wingH: 0.9,  wingW: 1.9,  nose: 1.0,  cabin: 0.58, fender: 'round', fin: false, deck: 0.78 }, // TANAKA — balanced
  { wingH: 1.08, wingW: 2.0,  nose: 1.1,  cabin: 0.64, fender: 'box',   fin: true,  deck: 0.82 }, // DUARTE — long + fin
  { wingH: 0.76, wingW: 1.75, nose: 0.88, cabin: 0.52, fender: 'box',   fin: false, deck: 0.72 }, // HADDAD — stubby
];

const WHEEL_R = 0.34;

// Extrude a side profile (x = longitudinal, front +; y = height) across
// the car width, bevelled, then orient: profile X -> world +Z (front),
// extrusion depth -> world X (width), centred on X.
function profileMesh(points, width, bevel, mat) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true,
    bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 2,
    steps: 1,
  });
  geo.rotateY(-Math.PI / 2); // shape X -> +Z, depth -> -X
  geo.translate(width / 2 - bevel, 0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

function fenderMesh(style, mat) {
  // Side panel with a wheel-arch cutout, extruded across 0.3 m.
  const shape = new THREE.Shape();
  const L = 0.72, H = 0.62;
  if (style === 'box') {
    shape.moveTo(-L, 0); shape.lineTo(L, 0); shape.lineTo(L, H); shape.lineTo(-L, H);
  } else {
    shape.moveTo(-L, 0);
    shape.lineTo(L, 0);
    shape.quadraticCurveTo(L, H, L * 0.55, H);
    shape.lineTo(-L * 0.55, H);
    shape.quadraticCurveTo(-L, H, -L, 0);
  }
  shape.closePath();
  const arch = new THREE.Path();
  arch.absarc(0, 0, 0.44, 0, Math.PI, false);
  arch.lineTo(-0.44, 0);
  shape.holes.push(arch);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.26, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1, steps: 1,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.16, 0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

function buildWheel(rimMat, discMat) {
  const steerPivot = new THREE.Group();
  const spin = new THREE.Group();
  steerPivot.add(spin);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0b0d11, roughness: 0.94 });
  const sidewallMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.9 });
  const tyre = new THREE.Mesh(
    new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.3, 24),
    [tyreMat, sidewallMat, sidewallMat]
  );
  tyre.rotation.z = Math.PI / 2;
  tyre.castShadow = true;
  spin.add(tyre);
  // Rim: barrel + five spokes + hub, both faces.
  for (const sideSign of [1, -1]) {
    const rimGrp = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 18), rimMat);
    barrel.rotation.z = Math.PI / 2;
    rimGrp.add(barrel);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.3, 0.055), rimMat);
      const a = (i / 5) * Math.PI * 2;
      spoke.position.set(0, Math.cos(a) * 0.09, Math.sin(a) * 0.09);
      spoke.rotation.x = -a;
      rimGrp.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 10), rimMat);
    hub.rotation.z = Math.PI / 2;
    rimGrp.add(hub);
    rimGrp.position.x = sideSign * 0.135;
    spin.add(rimGrp);
  }
  // Brake disc behind the spokes; emissive driven by braking heat.
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 18), discMat);
  disc.rotation.z = Math.PI / 2;
  spin.add(disc);
  return { steerPivot, spin };
}

export function buildCar(team, index, envTex) {
  const v = VARIANTS[index % VARIANTS.length];
  const grp = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color: team.color, roughness: 0.32, metalness: 0.35,
    clearcoat: 0.7, clearcoatRoughness: 0.22, envMapIntensity: 1.5,
  });
  const accent = new THREE.MeshPhysicalMaterial({
    color: team.accent, roughness: 0.38, metalness: 0.3,
    clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 1.25,
  });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.5, metalness: 0.55, envMapIntensity: 0.9 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0a1424, roughness: 0.06, metalness: 0.4,
    clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 2.4,
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc9d4e2, roughness: 0.25, metalness: 0.9, envMapIntensity: 1.6 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.45, metalness: 0.8, emissive: 0xff5a1e, emissiveIntensity: 0 });

  const L = v.nose; // nose length factor
  // --- main body: extruded GT profile ---
  const bodyPts = [
    [-2.3, 0.16], [-2.32, 0.62], [-2.28, v.deck], [-1.35, v.deck + 0.03],
    [-0.6, v.deck - 0.02], [0.5, 0.7], [1.3 * L, 0.6], [2.05 * L, 0.42],
    [2.5 * L, 0.3], [2.52 * L, 0.13], [1.2, 0.1], [-1.4, 0.1],
  ];
  grp.add(profileMesh(bodyPts, 1.78, 0.07, paint));
  // Lower accent band along both flanks (two-tone livery).
  for (const sx of [1, -1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.17, 3.5), accent);
    band.position.set(sx * 0.9, 0.3, -0.25);
    grp.add(band);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 2.6), carbon);
    skirt.position.set(sx * 0.9, 0.14, -0.1);
    grp.add(skirt);
  }
  // --- glass canopy: teardrop profile ---
  const cabTop = 0.78 + v.cabin * 0.55;
  const canopyPts = [
    [-1.25, 0.76], [-1.05, cabTop - 0.06], [-0.35, cabTop + 0.05],
    [0.25, cabTop - 0.02], [0.8, 0.74], [0.9, 0.68], [-1.1, 0.66],
  ];
  grp.add(profileMesh(canopyPts, 1.14, 0.09, glass));
  // Roof accent panel + centre stripe over the deck.
  const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 3.1), accent);
  roofStripe.position.set(0, v.deck + 0.045, -0.75);
  roofStripe.rotation.x = 0.015;
  grp.add(roofStripe);
  // Hood vents.
  for (const sx of [1, -1]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.7), carbon);
    vent.position.set(sx * 0.42, 0.685, 0.95 * L);
    vent.rotation.x = 0.1;
    grp.add(vent);
  }
  // --- side intakes behind the cabin ---
  for (const sx of [1, -1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.85), carbon);
    intake.position.set(sx * 0.88, 0.52, -0.95);
    intake.rotation.x = -0.06;
    grp.add(intake);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.1), accent);
    lip.position.set(sx * 0.93, 0.52, -0.56);
    grp.add(lip);
  }
  // --- front splitter + dive planes ---
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.06, 0.72), carbon);
  splitter.position.set(0, 0.09, 2.62 * L);
  grp.add(splitter);
  for (const sx of [1, -1]) {
    const dive = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.4), accent);
    dive.position.set(sx * 0.95, 0.2, 2.5 * L);
    dive.rotation.x = 0.35;
    grp.add(dive);
  }
  // --- rear diffuser with fins ---
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.05, 0.55), carbon);
  diffuser.position.set(0, 0.2, -2.32);
  diffuser.rotation.x = 0.32;
  grp.add(diffuser);
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.2, 0.5), carbon);
    fin.position.set(i * 0.36, 0.22, -2.34);
    fin.rotation.x = 0.32;
    grp.add(fin);
  }
  // --- fenders over every wheel ---
  const wheelZ = [1.55, -1.55];
  for (const wz of wheelZ) {
    for (const sx of [1, -1]) {
      const f = fenderMesh(v.fender, paint);
      f.position.set(sx * 0.86, 0.06, wz);
      if (sx < 0) f.scale.x = -1;
      grp.add(f);
      const flare = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 1.3), accent);
      flare.position.set(sx * 1.04, 0.62, wz);
      grp.add(flare);
    }
  }
  // --- rear wing: two elements, swan-neck pylons, endplates ---
  const wingY = 0.62 + v.wingH * 0.5;
  const wingMain = new THREE.Mesh(new THREE.BoxGeometry(v.wingW, 0.05, 0.42), carbon);
  wingMain.position.set(0, wingY, -2.12);
  wingMain.rotation.x = -0.14;
  wingMain.castShadow = true;
  grp.add(wingMain);
  const wingFlap = new THREE.Mesh(new THREE.BoxGeometry(v.wingW * 0.96, 0.04, 0.22), accent);
  wingFlap.position.set(0, wingY + 0.1, -2.3);
  wingFlap.rotation.x = -0.42;
  grp.add(wingFlap);
  for (const sx of [1, -1]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.42, 0.62), accent);
    plate.position.set(sx * (v.wingW / 2), wingY + 0.02, -2.18);
    grp.add(plate);
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.07, v.wingH * 0.5, 0.12), carbon);
    pylon.position.set(sx * 0.42, 0.62 + v.wingH * 0.25, -2.02);
    pylon.rotation.x = 0.3;
    grp.add(pylon);
  }
  if (v.fin) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 1.6), accent);
    fin.position.set(0, v.deck + 0.18, -1.45);
    fin.rotation.x = 0.04;
    grp.add(fin);
  }
  // --- mirrors ---
  for (const sx of [1, -1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), carbon);
    stalk.position.set(sx * 0.66, 0.86, 0.55);
    grp.add(stalk);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.2), accent);
    housing.position.set(sx * 0.76, 0.88, 0.55);
    grp.add(housing);
  }
  // --- number roundels on both doors + roof ---
  const roundel = roundelTexture(index + 1, '#' + team.accent.toString(16).padStart(6, '0'));
  const roundelMat = new THREE.MeshStandardMaterial({
    map: roundel, transparent: true, roughness: 0.4, metalness: 0.1,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  for (const sx of [1, -1]) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52), roundelMat);
    r.position.set(sx * 0.925, 0.52, 0.05);
    r.rotation.y = sx * Math.PI / 2;
    grp.add(r);
  }
  // --- wheels (front pair steers) ---
  const wheels = [];
  const frontPivots = [];
  for (const [wx, wz, front] of [[-0.98, 1.55, true], [0.98, 1.55, true], [-0.98, -1.55, false], [0.98, -1.55, false]]) {
    const w = buildWheel(rimMat, discMat);
    w.steerPivot.position.set(wx, WHEEL_R, wz);
    grp.add(w.steerPivot);
    wheels.push(w.spin);
    if (front) frontPivots.push(w.steerPivot);
  }
  // --- lights ---
  const glowTex = glowSpriteTexture();
  const headMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff6d8, emissiveIntensity: 3.6 });
  for (const sx of [1, -1]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.09, 0.06), headMat);
    lamp.position.set(sx * 0.55, 0.42, 2.5 * L);
    lamp.rotation.x = 0.12;
    grp.add(lamp);
    const hs = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xfff2c4, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    hs.scale.set(0.9, 0.5, 1);
    hs.position.set(sx * 0.55, 0.42, 2.58 * L);
    grp.add(hs);
  }
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff2038, emissiveIntensity: 2.8 });
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.08, 0.05), tailMat);
  tail.position.set(0, 0.56, -2.33);
  grp.add(tail);
  const tailGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xff2038, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  tailGlow.scale.set(2.7, 0.75, 1);
  tailGlow.position.set(0, 0.56, -2.45);
  grp.add(tailGlow);
  // --- exhausts + flame ---
  const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.35, metalness: 0.9 });
  for (const sx of [1, -1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.22, 10), exhaustMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(sx * 0.32, 0.34, -2.42);
    grp.add(pipe);
  }
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffa03c, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  flame.scale.set(0.7, 0.45, 1);
  flame.position.set(0, 0.34, -2.6);
  grp.add(flame);
  // --- underglow (soft radial sheet) ---
  const under = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 5.6),
    new THREE.MeshBasicMaterial({
      map: glowTex, color: team.color, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
  under.rotation.x = -Math.PI / 2;
  under.position.y = 0.03;
  grp.add(under);
  // --- headlight beams (soft cones; real SpotLight rides the player) ---
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff2c4, transparent: true, opacity: 0.016,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.2, 17, 14, 1, true), beamMat);
  beam.rotation.x = Math.PI / 2 + 0.05;
  beam.position.set(0, 0.45, 11);
  grp.add(beam);

  return {
    grp, wheels, frontPivots, tailMat, tailGlow, headMat, beam, flame, discMat,
    state: { steerVis: 0, pitchVis: 0, rollVis: 0, prevSpeed: 0, discHeat: 0, flickerSeed: index * 7.3 },
  };
}

export function poseCar(carMesh, pose, car, dt) {
  const st = carMesh.state;
  carMesh.grp.position.set(pose.x, 0, pose.z);
  const driftYaw = -car.latVel * 0.03 - car.drifting * Math.sign(car.latVel || 0.001) * 0.12;
  // Body pitch: dive under braking, squat under acceleration.
  const accel = dt > 0 ? (car.speed - st.prevSpeed) / dt : 0;
  st.prevSpeed = car.speed;
  const pitchTarget = THREE.MathUtils.clamp(-accel * 0.0045, -0.045, 0.04);
  st.pitchVis += (pitchTarget - st.pitchVis) * Math.min(1, dt * 7);
  const rollTarget = THREE.MathUtils.clamp(car.latVel * 0.006 + car.drifting * 0.02 * Math.sign(car.latVel || 1), -0.05, 0.05);
  st.rollVis += (rollTarget - st.rollVis) * Math.min(1, dt * 6);
  carMesh.grp.rotation.set(st.pitchVis, pose.heading + driftYaw, st.rollVis);
  // Wheels: spin with speed; front pair follows the steering input.
  const spin = (car.speed * dt) / WHEEL_R;
  for (const w of carMesh.wheels) w.rotation.x += spin;
  const steerTarget = THREE.MathUtils.clamp((car.input.steer || 0) * 0.42 + car.latVel * 0.012, -0.5, 0.5);
  st.steerVis += (steerTarget - st.steerVis) * Math.min(1, dt * 9);
  for (const p of carMesh.frontPivots) p.rotation.y = st.steerVis;
  // Brake lights + disc heat.
  const braking = (car.input.brake || 0) > 0.1;
  carMesh.tailMat.emissiveIntensity = braking ? 5.6 : 2.8;
  carMesh.tailGlow.material.opacity = braking ? 0.85 : 0.5;
  carMesh.tailGlow.scale.set(braking ? 3.1 : 2.7, braking ? 0.95 : 0.75, 1);
  st.discHeat = THREE.MathUtils.clamp(st.discHeat + (braking && car.speed > 8 ? dt * 1.6 : -dt * 0.5), 0, 1);
  carMesh.discMat.emissiveIntensity = st.discHeat * 2.2;
  // Exhaust flame on hard throttle.
  const thr = car.input.throttle || 0;
  const flick = 0.75 + 0.25 * Math.sin(performance.now() * 0.05 + st.flickerSeed);
  carMesh.flame.material.opacity = thr > 0.6 && car.speed > 4 ? 0.55 * flick : 0;
  carMesh.flame.scale.set(0.55 + thr * 0.5 * flick, 0.35 + thr * 0.3, 1);
}
