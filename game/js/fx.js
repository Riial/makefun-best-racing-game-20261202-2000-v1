// fx.js — wet-weather effects: tyre spray (custom shader points with
// per-particle size/alpha so the rooster tail grows and fades), scrape
// sparks, denser drizzle streaks and expanding splash rings where the
// rain hits the asphalt.

import { glowSpriteTexture, ringTexture } from './textures.js';

const SPRAY_VERT = `
attribute float aSize;
attribute float aAlpha;
varying float vAlpha;
void main() {
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (82.0 / -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const SPRAY_FRAG = `
uniform sampler2D uMap;
uniform vec3 uColor;
varying float vAlpha;
void main() {
  vec4 tex = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(uColor, tex.a * vAlpha);
}`;

export function makeSpray(scene, count = 1700) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const life = new Float32Array(count);
  const maxLife = new Float32Array(count);
  const size = new Float32Array(count);
  const alpha = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos[i * 3 + 1] = -50; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: SPRAY_VERT, fragmentShader: SPRAY_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uMap: { value: glowSpriteTexture() },
      uColor: { value: new THREE.Color(0xbfd9ee) },
    },
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  let cursor = 0;
  return {
    emit(x, y, z, vx, vy, vz, n, spread = 0.7) {
      for (let k = 0; k < n; k++) {
        const i = cursor; cursor = (cursor + 1) % count;
        pos[i * 3] = x + (Math.random() - 0.5) * spread;
        pos[i * 3 + 1] = y + Math.random() * 0.3;
        pos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
        vel[i * 3] = vx + (Math.random() - 0.5) * 2.6;
        vel[i * 3 + 1] = vy + Math.random() * 2.6;
        vel[i * 3 + 2] = vz + (Math.random() - 0.5) * 2.6;
        maxLife[i] = life[i] = 0.45 + Math.random() * 0.6;
      }
    },
    update(dt) {
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) { alpha[i] = 0; continue; }
        life[i] -= dt;
        if (life[i] <= 0) { pos[i * 3 + 1] = -50; alpha[i] = 0; continue; }
        vel[i * 3 + 1] -= 7.5 * dt;
        vel[i * 3] *= (1 - 1.4 * dt);
        vel[i * 3 + 2] *= (1 - 1.4 * dt);
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 0.05) pos[i * 3 + 1] = 0.05;
        const f = life[i] / maxLife[i]; // 1 -> 0
        size[i] = 1.1 + (1 - f) * 2.6;   // droplets bloom into mist
        alpha[i] = 0.3 * Math.min(1, f * 3) * (0.3 + 0.7 * f);
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    },
  };
}

export function makeSparks(scene, count = 260) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const life = new Float32Array(count);
  for (let i = 0; i < count; i++) pos[i * 3 + 1] = -50;
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    map: glowSpriteTexture(), color: 0xffc46b, size: 0.34, transparent: true,
    opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  points.frustumCulled = false;
  scene.add(points);
  // Brief hot glow at the scrape point.
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowSpriteTexture(), color: 0xffa03c, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.scale.set(2.2, 1.1, 1);
  scene.add(glow);
  let cursor = 0, glowLife = 0;
  return {
    burst(x, y, z, n) {
      for (let k = 0; k < n; k++) {
        const i = cursor; cursor = (cursor + 1) % count;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 6.5;
        vel[i * 3] = Math.cos(a) * sp;
        vel[i * 3 + 1] = 1 + Math.random() * 3.6;
        vel[i * 3 + 2] = Math.sin(a) * sp;
        life[i] = 0.25 + Math.random() * 0.4;
      }
      glow.position.set(x, y, z);
      glowLife = 0.14;
    },
    update(dt) {
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { pos[i * 3 + 1] = -50; continue; }
        vel[i * 3 + 1] -= 12 * dt;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < 0.03) { pos[i * 3 + 1] = 0.03; vel[i * 3 + 1] *= -0.4; }
      }
      geo.attributes.position.needsUpdate = true;
      glowLife = Math.max(0, glowLife - dt);
      glow.material.opacity = glowLife > 0 ? 0.65 : 0;
    },
  };
}

export function makeDrizzle(scene, count = 1300) {
  // Rain streaks: short vertical line segments falling around the camera.
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 6);
  const drops = [];
  for (let i = 0; i < count; i++) {
    drops.push({
      x: (Math.random() - 0.5) * 100, y: Math.random() * 28, z: (Math.random() - 0.5) * 100,
      v: 19 + Math.random() * 7,
    });
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0x7d9cc0, transparent: true, opacity: 0.2, depthWrite: false,
  }));
  lines.frustumCulled = false;
  scene.add(lines);

  // Splash rings: expanding rings where drops land near the camera.
  const RINGS = 90;
  const ringGeo = new THREE.PlaneGeometry(1, 1);
  const ringMat = new THREE.MeshBasicMaterial({
    map: ringTexture(), transparent: true, opacity: 0.5, depthWrite: false,
  });
  const rings = new THREE.InstancedMesh(ringGeo, ringMat, RINGS);
  rings.frustumCulled = false;
  rings.renderOrder = 2;
  scene.add(rings);
  const ringState = [];
  for (let i = 0; i < RINGS; i++) ringState.push({ x: 0, z: 0, age: Math.random() });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const v3 = new THREE.Vector3(), s3 = new THREE.Vector3();

  return {
    update(dt, cx, cz) {
      for (let i = 0; i < count; i++) {
        const d = drops[i];
        d.y -= d.v * dt;
        d.x += 2.4 * dt;
        if (d.y < 0) {
          d.x = cx + (Math.random() - 0.5) * 100;
          d.y = 24 + Math.random() * 6;
          d.z = cz + (Math.random() - 0.5) * 100;
        }
        const o = i * 6;
        pos[o] = d.x; pos[o + 1] = d.y; pos[o + 2] = d.z;
        pos[o + 3] = d.x - 0.06; pos[o + 4] = d.y + 0.55; pos[o + 5] = d.z;
      }
      geo.attributes.position.needsUpdate = true;
      for (let i = 0; i < RINGS; i++) {
        const r = ringState[i];
        r.age += dt * 1.7;
        if (r.age > 1) {
          r.age = 0;
          r.x = cx + (Math.random() - 0.5) * 46;
          r.z = cz + (Math.random() - 0.5) * 46;
        }
        const scale = 0.25 + r.age * 1.15;
        v3.set(r.x, 0.03, r.z);
        s3.set(scale, scale, scale);
        m4.compose(v3, q, s3);
        rings.setMatrixAt(i, m4);
      }
      rings.instanceMatrix.needsUpdate = true;
    },
  };
}
