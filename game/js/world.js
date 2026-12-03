// world.js — the night harbour: wet asphalt circuit with planar-
// reflection puddles, container walls with door ends and rust, crane
// gates with painted shortcut bands, sodium lamps with volumetric
// cones and wet light streaks, road paint (gate names, arrows, grid
// slots), trackside props (cones, tyre stacks, drums, pallets,
// chain-link fencing), quay water with ships and a lighthouse, and a
// layered sky (gradient dome, moon, drifting clouds, crane skyline).
// Composition: tall framing stacks near the finish straight and Gate 4
// put big foreground containers at the frame edges; the road, its
// neon edges and the gate gantry carry the eye to the vanishing point.

import { TRACK, GATES, gateStateAt, sampleAt } from './track.js';
import {
  asphaltTextures, concreteTexture, containerTexture, containerDoorTexture,
  containerTopTexture, chequerTexture, boardTexture, glowSpriteTexture,
  roadTextTexture, roadArrowTexture, gridSlotTexture, tyreStackTexture,
  woodTexture, chainlinkTexture, cloudTexture, streakTexture,
} from './textures.js';

const CONTAINER_COLORS = [
  [0xb91c3f, 'NEON LINE'], [0x0e7490, 'HARBOR & CO'], [0xd97706, 'QUAY FREIGHT'],
  [0x15803d, 'VERDANT LOG'], [0x6d28d9, 'NIGHT CARGO'], [0xbe185d, 'PORT ROYAL'],
  [0x0369a1, 'TIDEWORKS'], [0xa16207, 'GATEWAY INT'], [0x9a3412, 'EMBER BOX'],
  [0x155e75, 'DEEP CURRENT'], [0x3f6212, 'MOSS TRANSIT'], [0x7c2d12, 'RUSTBELT CO'],
];

export function makeEnvironment(renderer) {
  // A tiny neon harbour captured into a PMREM env map: dark sky, sodium
  // wash, cyan/magenta strips, lamp dots and a moon — this is what the
  // wet road and car paint reflect, so reflections match the scene.
  const env = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x0a1020, side: THREE.BackSide })
  );
  env.add(sky);
  const strip = (color, x, y, z, w, h, ry, bright = 1) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(bright), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = ry; env.add(m);
  };
  strip(0x22d3ee, -30, 6, 0, 40, 3, Math.PI / 2, 1.5);
  strip(0xff2e88, 30, 6, 0, 40, 3, -Math.PI / 2, 1.5);
  strip(0xff9a3c, 0, 10, -30, 46, 4, 0, 1.6);
  strip(0xfff3d6, 0, 22, 10, 18, 3, 0.4, 1.2);
  strip(0x9db8e8, -18, 26, -14, 7, 7, 0.6, 1.8); // moon
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    strip(0xffb45e, Math.cos(a) * 34, 5 + (i % 3), Math.sin(a) * 34, 2.2, 1.4, -a + Math.PI / 2, 1.9);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
  return tex;
}

function ribbonGeometry(track, inner, outer, y, vScale = 9) {
  const N = track.N;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const s = track.samples[i % N];
    pos.push(s.x + s.nx * inner, y, s.z + s.nz * inner);
    pos.push(s.x + s.nx * outer, y, s.z + s.nz * outer);
    const v = s.s / vScale + (i === N ? track.length / vScale - track.samples[0].s / vScale : 0);
    uv.push(0, v, 1, v);
    if (i < N) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Ribbon segment between two arc lengths (for gate shortcut bands).
function ribbonSegment(track, s0, s1, inner, outer, y) {
  const pos = [], uv = [], idx = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const s = sampleAt(track, s0 + (s1 - s0) * (i / steps));
    pos.push(s.x + s.nx * inner, y, s.z + s.nz * inner);
    pos.push(s.x + s.nx * outer, y, s.z + s.nz * outer);
    uv.push(0, i / steps, 1, i / steps);
    if (i < steps) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function flatDecal(scene, tex, w, h, s, lat, y = 0.02, opacity = 0.92) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      map: tex, transparent: true, opacity, roughness: 0.5,
      envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -2,
      depthWrite: false,
    }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = -Math.atan2(s.tx, s.tz);
  m.position.set(s.x + s.nx * lat, y, s.z + s.nz * lat);
  m.renderOrder = 2;
  scene.add(m);
  return m;
}

export function buildWorld(scene, track, envTex, rng, reflection = null) {
  const world = { gates: [], lamps: [], flickerLamps: [], update: null };
  const hw = TRACK.halfWidth;
  const glowTex = glowSpriteTexture();
  const streakTex = streakTexture();

  buildSky(scene, rng, world);

  // --- ground: concrete apron + quay water ---
  const concrete = new THREE.Mesh(
    new THREE.PlaneGeometry(760, 760),
    new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.92, metalness: 0.02, envMapIntensity: 0.35 })
  );
  concrete.rotation.x = -Math.PI / 2;
  concrete.position.y = -0.06;
  concrete.receiveShadow = true;
  scene.add(concrete);

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 260),
    new THREE.MeshStandardMaterial({ color: 0x06121f, roughness: 0.05, metalness: 0.12, envMapIntensity: 1.9 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.4, -330);
  scene.add(water);
  buildQuay(scene, rng, world, glowTex, streakTex);

  // --- road: wet asphalt ribbon with puddle-slick roughness ---
  const at = asphaltTextures();
  const roadMat = new THREE.MeshStandardMaterial({
    map: at.map, roughnessMap: at.rough, bumpMap: at.bump, bumpScale: 0.1,
    roughness: 1.0, metalness: 0.05, envMapIntensity: 1.2, side: THREE.DoubleSide,
  });
  const road = new THREE.Mesh(ribbonGeometry(track, -hw, hw, 0), roadMat);
  road.receiveShadow = true;
  scene.add(road);
  // Apron shoulders: darker wet concrete ribbons flanking the road so
  // the track edge reads crisply against the yard.
  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.8, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(ribbonGeometry(track, hw, hw + 2.6, -0.015, 14), shoulderMat));
  scene.add(new THREE.Mesh(ribbonGeometry(track, -hw - 2.6, -hw, -0.015, 14), shoulderMat));

  // --- puddles: planar-reflection discs (env-map fallback) ---
  const puddleGroup = new THREE.Group();
  scene.add(puddleGroup);
  const puddleMat = reflection ? reflection.material : new THREE.MeshStandardMaterial({
    color: 0x0a1424, roughness: 0.03, metalness: 0.15, envMapIntensity: 2.4,
    transparent: true, opacity: 0.92,
  });
  for (let i = 0; i < 52; i++) {
    const d = rng() * track.length;
    const s = sampleAt(track, d);
    const lat = (rng() * 2 - 1) * (hw - 1.6);
    const p = new THREE.Mesh(new THREE.CircleGeometry(1.3 + rng() * 3.4, 20), puddleMat);
    p.rotation.x = -Math.PI / 2;
    p.rotation.z = rng() * Math.PI;
    p.scale.y = 0.5 + rng() * 0.45;
    p.position.set(s.x + s.nx * lat, 0.012, s.z + s.nz * lat);
    p.renderOrder = 1;
    puddleGroup.add(p);
  }
  if (reflection) reflection.hideFromMirror(puddleGroup);

  // --- neon edge strips (the track outline, high contrast) ---
  const neonL = new THREE.Mesh(ribbonGeometry(track, hw - 0.5, hw, 0.05, 6),
    new THREE.MeshStandardMaterial({ color: 0x062a33, emissive: 0x22d3ee, emissiveIntensity: 3.6, roughness: 0.4, side: THREE.DoubleSide }));
  const neonR = new THREE.Mesh(ribbonGeometry(track, -hw, -hw + 0.5, 0.05, 6),
    new THREE.MeshStandardMaterial({ color: 0x33061c, emissive: 0xff2e88, emissiveIntensity: 3.6, roughness: 0.4, side: THREE.DoubleSide }));
  scene.add(neonL, neonR);
  // One short flickering segment on the finish straight.
  const flickerMat = new THREE.MeshStandardMaterial({ color: 0x062a33, emissive: 0x22d3ee, emissiveIntensity: 3.6, roughness: 0.4, side: THREE.DoubleSide });
  const flickerSeg = new THREE.Mesh(ribbonSegment(track, track.length - 46, track.length - 30, hw - 0.5, hw, 0.055), flickerMat);
  scene.add(flickerSeg);
  world.flickerNeon = flickerMat;

  // --- kerbs at corners ---
  const kerbMatA = new THREE.MeshStandardMaterial({ color: 0xd6dde6, roughness: 0.7 });
  const kerbMatB = new THREE.MeshStandardMaterial({ color: 0xb91c3f, roughness: 0.7 });
  const kerbGeo = new THREE.BoxGeometry(2.6, 0.09, 0.55);
  const kerbs = [];
  for (let i = 0; i < track.N; i += 2) {
    const s = track.samples[i];
    if (Math.abs(s.kappa) < 0.013) continue;
    kerbs.push(i);
  }
  const kerbMeshA = new THREE.InstancedMesh(kerbGeo, kerbMatA, kerbs.length);
  const kerbMeshB = new THREE.InstancedMesh(kerbGeo, kerbMatB, kerbs.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  let ka = 0, kb = 0;
  kerbs.forEach((i, n) => {
    const s = track.samples[i];
    const side = s.kappa > 0 ? 1 : -1;
    e.set(0, Math.atan2(s.tx, s.tz), 0); q.setFromEuler(e);
    v.set(s.x + s.nx * side * (hw + 0.3), 0.045, s.z + s.nz * side * (hw + 0.3));
    m4.compose(v, q, sc);
    if (n % 2) kerbMeshA.setMatrixAt(ka++, m4); else kerbMeshB.setMatrixAt(kb++, m4);
  });
  kerbMeshA.count = ka; kerbMeshB.count = kb;
  scene.add(kerbMeshA, kerbMeshB);

  // --- start/finish: chequer strip, grid slots, start lights, gantry ---
  const s0 = sampleAt(track, 0);
  const cheq = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 2.4),
    new THREE.MeshStandardMaterial({ map: chequerTexture(), roughness: 0.55, envMapIntensity: 0.7 }));
  cheq.rotation.x = -Math.PI / 2;
  cheq.rotation.z = -Math.atan2(s0.tx, s0.tz);
  cheq.position.set(s0.x, 0.02, s0.z);
  scene.add(cheq);
  for (let slot = 0; slot < 8; slot++) {
    const gs = sampleAt(track, -slot * 9 - 6);
    flatDecal(scene, gridSlotTexture(slot + 1), 3.4, 3.4, gs, slot % 2 === 0 ? -2.6 : 2.6, 0.018, 0.8);
  }
  world.finish = buildGantry(scene, s0, hw, 'FINISH', envTex);
  world.startLights = buildStartLights(scene, sampleAt(track, 6), hw);

  // --- road paint: gate names + corner arrows ---
  for (const g of GATES) {
    const gs = sampleAt(track, g.s - 52);
    flatDecal(scene, roadTextTexture('GATE ' + g.id), 3.6, 7.2, gs, g.side * 4.4, 0.02, 0.95);
    const as = sampleAt(track, g.s - 74);
    flatDecal(scene, roadArrowTexture(), 2.6, 2.6, as, g.side * 4.4, 0.02, 0.9);
  }
  for (const c of track.corners) {
    if (Math.abs(c.kappa) < 0.018) continue;
    const as = sampleAt(track, c.s - 60);
    flatDecal(scene, roadArrowTexture(), 2.4, 2.4, as, 0, 0.02, 0.85);
  }

  // --- container walls: stacked, door-ended, rust-varied ---
  buildContainers(scene, track, rng, hw);

  // --- crane gates with painted shortcut bands ---
  for (const g of GATES) {
    const s = sampleAt(track, g.s + 30);
    const grp = buildGateCrane(scene, s, hw, g, envTex);
    const bandInner = g.side * 2.4, bandOuter = g.side * (hw - 0.4);
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x0a1f14, emissive: 0x22c55e, emissiveIntensity: 0.35,
      transparent: true, opacity: 0.5, roughness: 0.35, side: THREE.DoubleSide,
      depthWrite: false,
    });
    const band = new THREE.Mesh(
      ribbonSegment(track, g.s, g.s + 64, Math.min(bandInner, bandOuter), Math.max(bandInner, bandOuter), 0.03),
      bandMat
    );
    band.renderOrder = 1;
    scene.add(band);
    world.gates.push({ gate: g, bandMat, ...grp });
  }

  // --- sodium lamps: poles, volumetric cones, wet streaks, flicker ---
  buildLamps(scene, track, rng, hw, world, glowTex, streakTex);

  // --- brake boards + chevron boards at heavy corners ---
  buildBoards(scene, track, hw);

  // --- trackside props: cones, tyre stacks, drums, pallets, fencing ---
  buildProps(scene, track, rng, hw);

  // --- skyline cranes with blinking aircraft lights ---
  buildSkyline(scene, rng, world, glowTex);

  world.update = (t) => {
    for (const gw of world.gates) {
      const st = gateStateAt(gw.gate, t);
      const target = st.open ? 1 : 0;
      gw.lift += (target - gw.lift) * 0.045;
      const hangY = 1.35 + gw.lift * 4.5;
      gw.hanging.position.y = hangY;
      gw.hanging.rotation.z = Math.sin(t * 0.7 + gw.gate.id) * 0.012;
      gw.hanging.rotation.x = Math.sin(t * 0.53 + gw.gate.id * 2) * 0.008;
      // Cables stretch between trolley and container top.
      for (const cable of gw.cables) {
        const topY = 9.9, botY = hangY + 1.3;
        cable.scale.y = Math.max(0.1, (topY - botY) / 6.4);
        cable.position.y = (topY + botY) / 2;
      }
      gw.trolley.position.x = gw.bandX + Math.sin(t * 0.21 + gw.gate.id * 1.7) * 0.5;
      const warn = !st.open && st.opensIn < 3;
      gw.lampMat.emissiveIntensity = st.open ? 2.8 : (warn ? (Math.sin(t * 9) > 0 ? 3.4 : 0.4) : 0.5);
      gw.lampMat.emissive.setHex(st.open ? 0x22c55e : 0xef4444);
      gw.lampGlow.material.color.setHex(st.open ? 0x22c55e : 0xef4444);
      gw.lampGlow.material.opacity = st.open ? 0.55 : (warn ? 0.7 : 0.3);
      // Shortcut band paint: green when open, red when shut.
      gw.bandMat.emissive.setHex(st.open ? 0x22c55e : 0xef4444);
      gw.bandMat.emissiveIntensity = st.open ? 0.55 : 0.3;
      gw.bandMat.opacity = st.open ? 0.55 : 0.4;
    }
    // Lamp flicker (two faulty sodium heads).
    for (const fl of world.flickerLamps) {
      const n = Math.sin(t * 37 + fl.phase) * Math.sin(t * 13.7 + fl.phase * 2);
      const on = n > -0.55 ? 1 : 0.25;
      fl.headMat.emissiveIntensity = 3.2 * on;
      fl.sprite.material.opacity = 0.32 * on;
      fl.cone.material.opacity = 0.05 * on;
      if (fl.light) fl.light.intensity = 0.85 * on;
    }
    // Neon segment flicker.
    if (world.flickerNeon) {
      const n = Math.sin(t * 23.3) * Math.sin(t * 7.1);
      world.flickerNeon.emissiveIntensity = n > 0.72 ? 0.8 : 3.6;
    }
    // Start lights: red through the countdown (t=0), green after.
    if (world.startLights) {
      const green = t > 0.05;
      world.startLights.red.emissiveIntensity = green ? 0.25 : 3.2;
      world.startLights.green.emissiveIntensity = green ? 3.4 : 0.2;
    }
    // Sky life: lighthouse sweep, cloud drift, fog drift, ship bob, blinks.
    if (world.lighthouse) world.lighthouse.rotation.y = t * 0.35;
    if (world.clouds) world.clouds.material.map.offset.x = (t * 0.004) % 1;
    if (world.fogBanks) world.fogBanks.forEach((f, i) => { f.position.x = f.userData.x0 + Math.sin(t * 0.05 + i * 2.1) * 18; });
    if (world.ships) world.ships.forEach((s, i) => { s.position.y = -0.2 + Math.sin(t * 0.4 + i * 1.8) * 0.12; });
    if (world.blinkers) world.blinkers.forEach((b, i) => { b.material.opacity = (Math.sin(t * 1.6 + i * 1.3) > 0.55) ? 0.9 : 0.06; });
    if (reflection) reflection.material.uniforms.uTime.value = t;
  };
  return world;
}

function buildSky(scene, rng, world) {
  // Gradient dome: deep blue zenith to sodium-lit horizon.
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(640, 24, 14),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {},
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vP;
        void main(){
          float h = clamp(normalize(vP).y, -0.05, 1.0);
          vec3 zen = vec3(0.003, 0.008, 0.02);
          vec3 mid = vec3(0.007, 0.018, 0.04);
          vec3 hor = vec3(0.045, 0.03, 0.016);
          vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, h));
          c = mix(c, zen, smoothstep(0.2, 0.75, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
  );
  scene.add(dome);
  // Moon disc + halo.
  const glowTex = glowSpriteTexture();
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(16, 24),
    new THREE.MeshBasicMaterial({ color: 0xe8f0fc, fog: false }));
  moonDisc.position.set(-260, 210, -330);
  moonDisc.lookAt(0, 40, 0);
  scene.add(moonDisc);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xbdd4f5, transparent: true, opacity: 0.5, depthWrite: false, fog: false,
  }));
  halo.scale.set(130, 130, 1);
  halo.position.copy(moonDisc.position);
  scene.add(halo);
  // Drifting cloud layer.
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100),
    new THREE.MeshBasicMaterial({ map: cloudTexture(), transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
  clouds.material.map.repeat.set(3, 3);
  clouds.rotation.x = -Math.PI / 2;
  clouds.position.y = 190;
  scene.add(clouds);
  world.clouds = clouds;
  // Stars.
  const starGeo = new THREE.BufferGeometry();
  const sp = [];
  for (let i = 0; i < 800; i++) {
    const a = rng() * Math.PI * 2, el = 0.1 + rng() * 1.25, r = 600;
    sp.push(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(a) * Math.cos(el) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xaac4e8, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false })));
  // Low fog banks over the water and yard edges.
  world.fogBanks = [];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0x8fa8c8, transparent: true, opacity: 0.1, depthWrite: false,
    }));
    f.scale.set(320, 42, 1);
    f.position.set(-160 + i * 110, 7, -260 + (i % 2) * 60);
    f.userData.x0 = f.position.x;
    scene.add(f);
    world.fogBanks.push(f);
  }
}

function buildQuay(scene, rng, world, glowTex, streakTex) {
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x11161f, roughness: 0.8, metalness: 0.3 });
  world.ships = [];
  for (let i = 0; i < 3; i++) {
    const ship = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(90, 7, 13), hullMat);
    hull.position.y = 2;
    ship.add(hull);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(10, 11, 11), hullMat);
    bridge.position.set(-34, 9, 0);
    ship.add(bridge);
    // Deck container silhouettes + lit windows.
    for (let cxi = 0; cxi < 6; cxi++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(11, 3.2, 10),
        new THREE.MeshStandardMaterial({ color: CONTAINER_COLORS[(i + cxi) % CONTAINER_COLORS.length][0], roughness: 0.8 }));
      box.position.set(-22 + cxi * 12, 7, 0);
      ship.add(box);
    }
    for (let li = 0; li < 7; li++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: li % 2 ? 0xffd9a0 : 0xbfe3ff, transparent: true, opacity: 0.8, depthWrite: false,
      }));
      s.scale.set(3.2, 3.2, 1);
      s.position.set(-36 + li * 11, 6 + (li % 2) * 3, 7);
      ship.add(s);
      // Light streak on the water below.
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 26),
        new THREE.MeshBasicMaterial({ map: streakTex, color: 0xffc98a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
      streak.rotation.x = -Math.PI / 2;
      streak.position.set(-36 + li * 11, -0.32, 22);
      ship.add(streak);
    }
    ship.position.set(-170 + i * 175, -0.2, -300 - i * 22);
    ship.rotation.y = (rng() - 0.5) * 0.14;
    scene.add(ship);
    world.ships.push(ship);
  }
  // Lighthouse on the breakwater with a rotating beam.
  const lh = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3, 22, 10),
    new THREE.MeshStandardMaterial({ color: 0xd8dee8, roughness: 0.7 }));
  tower.position.y = 11;
  lh.add(tower);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.7, 4, 10),
    new THREE.MeshStandardMaterial({ color: 0xb91c3f, roughness: 0.7 }));
  band.position.y = 15;
  lh.add(band);
  const lampRoom = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff3c4, emissiveIntensity: 3.4 }));
  lampRoom.position.y = 23;
  lh.add(lampRoom);
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 23;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(9, 130, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 65;
  beamPivot.add(beam);
  lh.add(beamPivot);
  lh.position.set(-285, 0, -295);
  scene.add(lh);
  world.lighthouse = beamPivot;
}

function buildContainers(scene, track, rng, hw) {
  const boxGeo = new THREE.BoxGeometry(12.2, 2.6, 2.44);
  // placements[colorIdx][variant] — variant 0 clean, 1 rusted.
  const placements = CONTAINER_COLORS.map(() => [[], []]);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < track.N; i += 3) {
    const s = track.samples[i];
    for (const side of [1, -1]) {
      if (rng() < 0.16) continue;
      const dist = hw + 2.2 + rng() * 1.4;
      const stacks = 1 + ((rng() * 3) | 0);
      for (let hgt = 0; hgt < stacks; hgt++) {
        const ci = (rng() * CONTAINER_COLORS.length) | 0;
        const variant = rng() < 0.45 ? 1 : 0;
        placements[ci][variant].push({
          x: s.x + s.nx * side * dist, z: s.z + s.nz * side * dist,
          y: 1.3 + hgt * 2.62, ry: Math.atan2(s.tx, s.tz) + (rng() - 0.5) * 0.04,
          rz: rng() < 0.06 ? (rng() - 0.5) * 0.05 : 0,
        });
      }
    }
  }
  // Foreground framing stacks: tall piles hugging the finish straight
  // and the Gate 4 approach so cover frames get big near containers at
  // the edges (foreground), road + gantry midground, skyline behind.
  const frameAt = (sDist, side, stacks) => {
    const s = sampleAt(track, sDist);
    for (let hgt = 0; hgt < stacks; hgt++) {
      const ci = (rng() * CONTAINER_COLORS.length) | 0;
      placements[ci][hgt % 2].push({
        x: s.x + s.nx * side * (hw + 2.0), z: s.z + s.nz * side * (hw + 2.0),
        y: 1.3 + hgt * 2.62, ry: Math.atan2(s.tx, s.tz), rz: 0,
      });
    }
  };
  frameAt(track.length - 70, 1, 5); frameAt(track.length - 70, -1, 4);
  frameAt(track.length - 34, 1, 4); frameAt(18, -1, 5);
  const g4 = GATES[3];
  frameAt(g4.s - 66, 1, 5); frameAt(g4.s - 66, -1, 4);
  frameAt(g4.s - 30, -1, 5); frameAt(g4.s + 40, 1, 4);

  CONTAINER_COLORS.forEach(([hex, code], ci) => {
    for (let variant = 0; variant < 2; variant++) {
      const list = placements[ci][variant];
      if (!list.length) continue;
      const rust = variant === 1 ? 1.0 : 0.3;
      const sideMat = new THREE.MeshStandardMaterial({
        map: containerTexture(hex, code, ci * 2 + variant + 1, rust), roughness: 0.62, metalness: 0.35, envMapIntensity: 0.55,
      });
      const doorMat = new THREE.MeshStandardMaterial({
        map: containerDoorTexture(hex, ci * 2 + variant + 1, rust), roughness: 0.66, metalness: 0.35, envMapIntensity: 0.5,
      });
      const topMat = new THREE.MeshStandardMaterial({
        map: containerTopTexture(hex, ci + 1), roughness: 0.5, metalness: 0.3, envMapIntensity: 0.9,
      });
      const bottomMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.9 });
      // BoxGeometry groups: +x, -x (door ends), +y (top), -y, +z, -z (sides).
      const im = new THREE.InstancedMesh(boxGeo, [doorMat, doorMat, topMat, bottomMat, sideMat, sideMat], list.length);
      list.forEach((p, n) => {
        e.set(0, p.ry, p.rz || 0); q.setFromEuler(e);
        v.set(p.x, p.y, p.z);
        m4.compose(v, q, sc);
        im.setMatrixAt(n, m4);
      });
      im.castShadow = true; im.receiveShadow = true;
      scene.add(im);
    }
  });

  // Hero containers with open doors near the gates and finish.
  const crateMat = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.85 });
  const heroSpots = [
    { s: GATES[3].s - 18, side: 1 }, { s: GATES[0].s - 14, side: -1 },
    { s: 26, side: 1 }, { s: GATES[1].s + 46, side: 1 },
  ];
  for (const spot of heroSpots) {
    const s = sampleAt(track, spot.s);
    const ci = (rng() * CONTAINER_COLORS.length) | 0;
    const [hex, code] = CONTAINER_COLORS[ci];
    const grp = new THREE.Group();
    const sideMat = new THREE.MeshStandardMaterial({ map: containerTexture(hex, code, ci + 40, 0.6), roughness: 0.62, metalness: 0.35, envMapIntensity: 0.55 });
    const doorMat = new THREE.MeshStandardMaterial({ map: containerDoorTexture(hex, ci + 40, 0.6), roughness: 0.66, metalness: 0.35, envMapIntensity: 0.5 });
    const topMat = new THREE.MeshStandardMaterial({ map: containerTopTexture(hex, ci + 40), roughness: 0.5, metalness: 0.3, envMapIntensity: 0.9 });
    const bottomMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.9 });
    const box = new THREE.Mesh(boxGeo, [doorMat, doorMat, topMat, bottomMat, sideMat, sideMat]);
    box.castShadow = true; box.receiveShadow = true;
    grp.add(box);
    // Open door leaf swung wide + dark interior + crates spilling out.
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 1.18), doorMat);
    leaf.position.set(6.15, 0, -1.55);
    leaf.rotation.y = -1.9;
    grp.add(leaf);
    const interior = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 2.2),
      new THREE.MeshBasicMaterial({ color: 0x05070a }));
    interior.position.set(6.05, 0, 0);
    grp.add(interior);
    for (let ci2 = 0; ci2 < 3; ci2++) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), crateMat);
      crate.position.set(6.9 + ci2 * 0.7, -0.85 + (ci2 === 2 ? 0.9 : 0), -0.5 + ci2 * 0.55);
      crate.rotation.y = rng() * 0.6;
      crate.castShadow = true;
      grp.add(crate);
    }
    grp.position.set(s.x + s.nx * spot.side * (hw + 3.4), 1.3, s.z + s.nz * spot.side * (hw + 3.4));
    grp.rotation.y = Math.atan2(s.tx, s.tz) + (spot.side > 0 ? 0.5 : -0.5);
    scene.add(grp);
  }
}

function buildLamps(scene, track, rng, hw, world, glowTex, streakTex) {
  const lampPole = new THREE.MeshStandardMaterial({ color: 0x1f2733, roughness: 0.6, metalness: 0.6 });
  const coneGeo = new THREE.ConeGeometry(4.6, 7.4, 14, 1, true);
  let lampIdx = 0;
  for (let i = 0; i < track.N; i += 34) {
    const s = track.samples[i];
    const side = (i / 34) % 2 ? 1 : -1;
    const x = s.x + s.nx * side * (hw + 1.4), z = s.z + s.nz * side * (hw + 1.4);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 7.5, 6), lampPole);
    pole.position.set(x, 3.75, z);
    pole.castShadow = true;
    scene.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.6), lampPole);
    arm.position.set(x - s.nx * side * 0.7, 7.45, z - s.nz * side * 0.7);
    arm.rotation.y = Math.atan2(s.nx * side, s.nz * side);
    scene.add(arm);
    const headMat = new THREE.MeshStandardMaterial({ color: 0x2a1c08, emissive: 0xff9a3c, emissiveIntensity: 3.2 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.4), headMat);
    head.position.set(x - s.nx * side * 1.3, 7.5, z - s.nz * side * 1.3);
    scene.add(head);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff9a3c, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    spr.scale.set(5.2, 5.2, 1);
    spr.position.copy(head.position);
    scene.add(spr);
    // Volumetric cone under the head.
    const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({
      color: 0xffb45e, transparent: true, opacity: 0.05,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    cone.position.set(head.position.x, 3.8, head.position.z);
    scene.add(cone);
    // Wet streak: the lamp's reflection smeared on the asphalt.
    const streak = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 15),
      new THREE.MeshBasicMaterial({
        map: streakTex, color: 0xffa64d, transparent: true, opacity: 0.34,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
    streak.rotation.x = -Math.PI / 2;
    streak.rotation.z = -Math.atan2(s.tx, s.tz);
    streak.position.set(head.position.x - s.nx * side * 1.2, 0.025, head.position.z - s.nz * side * 1.2);
    streak.renderOrder = 2;
    scene.add(streak);
    let light = null;
    if (world.lamps.length < 12 && i % 68 === 0) {
      light = new THREE.PointLight(0xff9a3c, 0.85, 46, 1.6);
      light.position.set(head.position.x, 7.2, head.position.z);
      scene.add(light);
      world.lamps.push(light);
    }
    if (lampIdx === 3 || lampIdx === 9) {
      world.flickerLamps.push({ headMat, sprite: spr, cone, light, phase: lampIdx * 2.7 });
    }
    lampIdx++;
  }
  // Neon edge streaks: long faint smears along both neon strips.
  for (const [side, color] of [[1, 0x22d3ee], [-1, 0xff2e88]]) {
    const smear = new THREE.Mesh(ribbonGeometry(track, side * (hw - 1.7), side * (hw - 0.4), 0.02, 6),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.07,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
    smear.renderOrder = 1;
    scene.add(smear);
  }
}

function buildBoards(scene, track, hw) {
  const b100 = boardTexture('100', '#f8fafc', '#b91c3f');
  const b50 = boardTexture('50', '#0b0e14', '#facc15');
  const chev = boardTexture('»»', '#f8fafc', '#b91c3f');
  const postMat = new THREE.MeshStandardMaterial({ color: 0x232b36, roughness: 0.6, metalness: 0.5 });
  for (const c of track.corners) {
    if (Math.abs(c.kappa) < 0.016) continue;
    for (const [back, tex] of [[100, b100], [50, b50]]) {
      const s = sampleAt(track, c.s - back);
      const side = c.kappa > 0 ? -1 : 1;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 5), postMat);
      post.position.set(s.x + s.nx * side * (hw + 1.1), 0.8, s.z + s.nz * side * (hw + 1.1));
      scene.add(post);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, side: THREE.DoubleSide }));
      board.position.set(s.x + s.nx * side * (hw + 1.1), 1.9, s.z + s.nz * side * (hw + 1.1));
      board.rotation.y = Math.atan2(s.tx, s.tz) + Math.PI;
      scene.add(board);
    }
    // Chevron board on the outside of the apex.
    const s = sampleAt(track, c.s);
    const side = c.kappa > 0 ? -1 : 1;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1),
      new THREE.MeshStandardMaterial({ map: chev, roughness: 0.5, emissive: 0xffffff, emissiveMap: chev, emissiveIntensity: 0.4, side: THREE.DoubleSide }));
    board.position.set(s.x + s.nx * side * (hw + 1.3), 1.1, s.z + s.nz * side * (hw + 1.3));
    board.rotation.y = Math.atan2(s.tx, s.tz) + Math.PI + (c.kappa > 0 ? -0.4 : 0.4);
    scene.add(board);
  }
}

function buildProps(scene, track, rng, hw) {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  // --- traffic cones (some tipped over) ---
  const coneTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ea580c'; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#f1f5f9'; ctx.fillRect(0, 26, 64, 13);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 52, 64, 12);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    return t;
  })();
  const coneGeo = new THREE.ConeGeometry(0.21, 0.62, 12);
  const coneMat = new THREE.MeshStandardMaterial({ map: coneTex, roughness: 0.7 });
  const coneBaseGeo = new THREE.BoxGeometry(0.42, 0.05, 0.42);
  const coneSpots = [];
  for (const g of GATES) {
    for (let k = 0; k < 5; k++) coneSpots.push({ s: g.s - 24 + k * 6, lat: -g.side * (hw - 0.9) });
    for (let k = 0; k < 4; k++) coneSpots.push({ s: g.s + 68 + k * 6, lat: g.side * (hw - 0.9) });
  }
  for (const c of track.corners) {
    if (Math.abs(c.kappa) < 0.02) continue;
    coneSpots.push({ s: c.s - 8, lat: (c.kappa > 0 ? 1 : -1) * (hw - 0.8) });
    coneSpots.push({ s: c.s + 10, lat: (c.kappa > 0 ? 1 : -1) * (hw - 0.8) });
  }
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, coneSpots.length);
  const bases = new THREE.InstancedMesh(coneBaseGeo, coneMat, coneSpots.length);
  coneSpots.forEach((spot, n) => {
    const s = sampleAt(track, spot.s);
    const x = s.x + s.nx * spot.lat, z = s.z + s.nz * spot.lat;
    const tipped = rng() < 0.18;
    e.set(tipped ? Math.PI / 2 - 0.12 : 0, rng() * Math.PI, 0); q.setFromEuler(e);
    v.set(x, tipped ? 0.16 : 0.33, z);
    m4.compose(v, q, sc);
    cones.setMatrixAt(n, m4);
    e.set(0, rng() * Math.PI, 0); q.setFromEuler(e);
    v.set(x, 0.025, z);
    m4.compose(v, q, sc);
    bases.setMatrixAt(n, m4);
  });
  cones.castShadow = true;
  scene.add(cones, bases);

  // --- tyre stacks at heavy-corner apexes ---
  const tyreGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.92, 16);
  const tyreMat = new THREE.MeshStandardMaterial({ map: tyreStackTexture(), roughness: 0.9 });
  const tyreTopMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.95 });
  const stacks = [];
  for (const c of track.corners) {
    if (Math.abs(c.kappa) < 0.016) continue;
    const side = c.kappa > 0 ? -1 : 1;
    for (let k = -1; k <= 1; k++) stacks.push({ s: c.s + k * 5, lat: side * (hw + 1.15) });
  }
  const tyreMesh = new THREE.InstancedMesh(tyreGeo, [tyreMat, tyreTopMat, tyreTopMat], stacks.length);
  stacks.forEach((spot, n) => {
    const s = sampleAt(track, spot.s);
    e.set(0, rng() * Math.PI, 0); q.setFromEuler(e);
    v.set(s.x + s.nx * spot.lat, 0.46, s.z + s.nz * spot.lat);
    m4.compose(v, q, sc);
    tyreMesh.setMatrixAt(n, m4);
  });
  tyreMesh.castShadow = true;
  scene.add(tyreMesh);

  // --- drums + pallets scattered in the yard gaps ---
  const drumGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12);
  const drumMats = [0x7c2d12, 0x155e75, 0x3f6212, 0x9a3412].map((c) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.5 }));
  const drums = new THREE.InstancedMesh(drumGeo, drumMats[0], 60);
  let dn = 0;
  for (let i = 0; i < track.N && dn < 60; i += 11) {
    const s = track.samples[i];
    const side = rng() < 0.5 ? 1 : -1;
    const dist = hw + 2.6 + rng() * 2.5;
    e.set(0, rng() * Math.PI, rng() < 0.12 ? Math.PI / 2 : 0); q.setFromEuler(e);
    v.set(s.x + s.nx * side * dist, 0.45, s.z + s.nz * side * dist);
    m4.compose(v, q, sc);
    drums.setMatrixAt(dn++, m4);
  }
  drums.count = dn;
  drums.castShadow = true;
  scene.add(drums);
  const palletMat = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.85 });
  const palletGeo = new THREE.BoxGeometry(1.4, 0.16, 1.4);
  const pallets = new THREE.InstancedMesh(palletGeo, palletMat, 40);
  let pn = 0;
  for (let i = 5; i < track.N && pn < 40; i += 17) {
    const s = track.samples[i];
    const side = rng() < 0.5 ? 1 : -1;
    const dist = hw + 2.4 + rng() * 2;
    const levels = 1 + ((rng() * 3) | 0);
    for (let lv = 0; lv < levels && pn < 40; lv++) {
      e.set(0, rng() * 0.4, 0); q.setFromEuler(e);
      v.set(s.x + s.nx * side * dist, 0.1 + lv * 0.18, s.z + s.nz * side * dist);
      m4.compose(v, q, sc);
      pallets.setMatrixAt(pn++, m4);
    }
  }
  pallets.count = pn;
  pallets.castShadow = true;
  scene.add(pallets);

  // --- chain-link fencing along two yard straights ---
  const fenceMat = new THREE.MeshStandardMaterial({
    map: chainlinkTexture(), transparent: true, alphaTest: 0.35,
    side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2a323e, roughness: 0.5, metalness: 0.7 });
  for (const [s0, s1, side] of [[track.length * 0.3, track.length * 0.42, 1], [track.length * 0.72, track.length * 0.82, -1]]) {
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const a = sampleAt(track, s0 + (s1 - s0) * (i / steps));
      const b = sampleAt(track, s0 + (s1 - s0) * ((i + 1) / steps));
      const ax = a.x + a.nx * side * (hw + 3.1), az = a.z + a.nz * side * (hw + 3.1);
      const bx = b.x + b.nx * side * (hw + 3.1), bz = b.z + b.nz * side * (hw + 3.1);
      const len = Math.hypot(bx - ax, bz - az);
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.1), fenceMat);
      seg.position.set((ax + bx) / 2, 1.15, (az + bz) / 2);
      seg.rotation.y = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
      scene.add(seg);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 5), postMat);
      post.position.set(ax, 1.15, az);
      scene.add(post);
    }
  }
}

function buildGantry(scene, s, hw, label, envTex) {
  const grp = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x27313f, roughness: 0.45, metalness: 0.7, envMapIntensity: 0.8 });
  const post = new THREE.BoxGeometry(0.5, 8.6, 0.5);
  for (const side of [1, -1]) {
    const p = new THREE.Mesh(post, steel);
    p.position.set(side * (hw + 0.9), 4.3, 0);
    p.castShadow = true;
    grp.add(p);
    // Diagonal brace.
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.4, 0.22), steel);
    brace.position.set(side * (hw + 0.9), 5.6, 0.9);
    brace.rotation.x = 0.5;
    grp.add(brace);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 2.4, 1.5, 0.5), steel);
  beam.position.set(0, 8.2, 0);
  beam.castShadow = true;
  grp.add(beam);
  // Lattice truss under the beam.
  for (let i = 0; i < 9; i++) {
    const x = -hw + i * (hw * 2 / 8);
    const diag = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), steel);
    diag.position.set(x, 7.4, 0);
    diag.rotation.z = (i % 2 ? 0.5 : -0.5);
    grp.add(diag);
  }
  const signTex = boardTexture(label, '#0b0e14', '#f8fafc');
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 1.25),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveIntensity: 0.3, emissiveMap: signTex }));
  sign.position.set(0, 8.2, -0.28);
  sign.rotation.y = Math.PI;
  grp.add(sign);
  grp.position.set(s.x, 0, s.z);
  grp.rotation.y = Math.atan2(s.tx, s.tz);
  scene.add(grp);
  return grp;
}

function buildStartLights(scene, s, hw) {
  const grp = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.6, metalness: 0.4 });
  const housing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 0.3), dark);
  housing.position.set(0, 6.4, 0);
  grp.add(housing);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6.4, 6), dark);
  post.position.set(hw + 0.6, 3.2, 0);
  grp.add(post);
  const red = new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff2038, emissiveIntensity: 3.2 });
  const green = new THREE.MeshStandardMaterial({ color: 0x051a0a, emissive: 0x22c55e, emissiveIntensity: 0.2 });
  for (let i = 0; i < 3; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), red);
    lamp.position.set(-0.8 + i * 0.55, 6.4, -0.18);
    grp.add(lamp);
  }
  for (let i = 0; i < 2; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), green);
    lamp.position.set(0.55 + i * 0.55, 6.4, -0.18);
    grp.add(lamp);
  }
  grp.position.set(s.x, 0, s.z);
  grp.rotation.y = Math.atan2(s.tx, s.tz);
  scene.add(grp);
  return { red, green };
}

function buildGateCrane(scene, s, hw, gate, envTex) {
  const grp = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xd9a406, roughness: 0.5, metalness: 0.55, envMapIntensity: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x232b36, roughness: 0.55, metalness: 0.6 });
  const legGeo = new THREE.BoxGeometry(0.7, 11, 0.7);
  for (const side of [1, -1]) {
    for (const along of [-2.2, 2.2]) {
      const leg = new THREE.Mesh(legGeo, yellow);
      leg.position.set(side * (hw + 1.6), 5.5, along);
      leg.castShadow = true;
      grp.add(leg);
    }
    // Cross brace between the leg pair.
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.24, 6.4, 0.24), yellow);
    brace.position.set(side * (hw + 1.6), 5.4, 0);
    brace.rotation.x = 0.62;
    grp.add(brace);
    // Bogie wheels at the feet.
    for (const along of [-2.2, 2.2]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10), dark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * (hw + 1.6), 0.42, along);
      grp.add(wheel);
    }
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 4.4, 1.1, 1.6), yellow);
  beam.position.set(0, 11.2, 0);
  beam.castShadow = true;
  grp.add(beam);
  // Walkway + railing along the beam.
  const walk = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 4.4, 0.08, 0.7), dark);
  walk.position.set(0, 11.85, 0.9);
  grp.add(walk);
  const bandX = -gate.side * 4.4;
  const trolley = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 2.2), dark);
  trolley.position.set(bandX, 10.4, 0);
  grp.add(trolley);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 0.8), dark);
  hook.position.set(bandX, 9.6, 0);
  grp.add(hook);
  const [hex, code] = CONTAINER_COLORS[gate.id % CONTAINER_COLORS.length];
  const hanging = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.6, 2.44),
    new THREE.MeshStandardMaterial({ map: containerTexture(hex, code, gate.id + 20, 0.5), roughness: 0.6, metalness: 0.35, envMapIntensity: 0.6 }));
  hanging.castShadow = true;
  hanging.position.set(bandX, 1.35, 0);
  grp.add(hanging);
  const cables = [];
  for (const dx of [-2.6, 2.6]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 6.4, 4), dark);
    cable.position.set(bandX + dx, 7.4, 0);
    grp.add(cable);
    cables.push(cable);
  }
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xef4444, emissiveIntensity: 0.5 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), lampMat);
  lamp.position.set(0, 12.1, 0);
  grp.add(lamp);
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowSpriteTexture(), color: 0xef4444, transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  lampGlow.scale.set(3.4, 3.4, 1);
  lampGlow.position.set(0, 12.1, 0);
  grp.add(lampGlow);
  const signTex = boardTexture('GATE ' + gate.id, '#f8fafc', '#0b3b4d');
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.05),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.5 }));
  sign.position.set(0, 9.6, -0.85);
  sign.rotation.y = Math.PI;
  grp.add(sign);
  grp.position.set(s.x, 0, s.z);
  grp.rotation.y = Math.atan2(s.tx, s.tz);
  scene.add(grp);
  return { grp, hanging, lampMat, lampGlow, cables, trolley, bandX, lift: 0 };
}

function buildSkyline(scene, rng, world, glowTex) {
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d1420, roughness: 0.9 });
  world.blinkers = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rng() * 0.2;
    const r = 300 + rng() * 90;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 26 + rng() * 34;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(4, h, 4), dark);
    tower.position.set(x, h / 2, z);
    scene.add(tower);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(38, 2.2, 2.2), dark);
    arm.position.set(x, h, z);
    arm.rotation.y = rng() * Math.PI;
    scene.add(arm);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 3), dark);
    counter.position.set(x - Math.cos(arm.rotation.y) * 20, h - 1, z + Math.sin(arm.rotation.y) * 20);
    scene.add(counter);
    // Blinking red aircraft light on the tower top.
    const blink = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xff3040, transparent: true, opacity: 0.1, depthWrite: false,
    }));
    blink.scale.set(5, 5, 1);
    blink.position.set(x, h + 2.5, z);
    scene.add(blink);
    world.blinkers.push(blink);
    // Yard floodlight dots at the crane bases.
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffb45e, transparent: true, opacity: 0.55, depthWrite: false,
    }));
    dot.scale.set(7, 7, 1);
    dot.position.set(x, 5, z);
    scene.add(dot);
  }
  // Distant city glow strip on the horizon.
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const r = 430 + rng() * 60;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: i % 3 ? 0xffc98a : 0x9fd8ff, transparent: true, opacity: 0.3 + rng() * 0.3, depthWrite: false,
    }));
    s.scale.set(9 + rng() * 16, 5 + rng() * 7, 1);
    s.position.set(Math.cos(a) * r, 4 + rng() * 9, Math.sin(a) * r);
    scene.add(s);
  }
}
