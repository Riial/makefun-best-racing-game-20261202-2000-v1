// textures.js — procedural PBR textures drawn on canvas at load.
// Wet asphalt (albedo + roughness + bump) with cracks, tar patches and
// worn paint; concrete apron; corrugated container sides with rust,
// dents, painted codes and door ends; road paint decals (gate names,
// arrows, grid slots); prop textures (tyres, cones, pallets, fencing).

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  return t;
}

// Deterministic PRNG so textures are identical on every load.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noise(ctx, w, h, base, flecks, n, alpha, rnd) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = flecks[(rnd() * flecks.length) | 0];
    ctx.globalAlpha = alpha * (0.4 + rnd() * 0.6);
    const s = 0.8 + rnd() * 1.8;
    ctx.fillRect(rnd() * w, rnd() * h, s, s);
  }
  ctx.globalAlpha = 1;
}

function crack(ctx, w, h, rnd, style, width) {
  // Random-walk crack polyline with a branch or two.
  let x = rnd() * w, y = rnd() * h;
  let ang = rnd() * Math.PI * 2;
  ctx.strokeStyle = style; ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x, y);
  const steps = 14 + (rnd() * 22) | 0;
  for (let i = 0; i < steps; i++) {
    ang += (rnd() - 0.5) * 0.9;
    x += Math.cos(ang) * (6 + rnd() * 14);
    y += Math.sin(ang) * (6 + rnd() * 14);
    ctx.lineTo(x, y);
    if (rnd() < 0.16) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 40, y + (rnd() - 0.5) * 40);
      ctx.moveTo(x, y);
    }
  }
  ctx.stroke();
}

function wornPaint(ctx, x, y, w, h, color, rnd, wear = 0.35) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  // Chip the paint away with asphalt-coloured speckles.
  ctx.fillStyle = '#202329';
  const n = (w * h) / 90 * wear;
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = 0.3 + rnd() * 0.6;
    ctx.fillRect(x + rnd() * w, y + rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  ctx.globalAlpha = 1;
}

export function asphaltTextures() {
  const rnd = rng(1234);
  // Shared layout features so albedo/roughness/bump agree.
  const patches = [];
  for (let i = 0; i < 7; i++) patches.push({ x: rnd() * 1024, y: rnd() * 1024, w: 90 + rnd() * 220, h: 50 + rnd() * 130, r: (rnd() - 0.5) * 0.4 });
  const slicks = [];
  for (let i = 0; i < 22; i++) slicks.push({ x: rnd() * 1024, y: rnd() * 1024, r: 40 + rnd() * 150, a: rnd() * Math.PI });
  const crackSeeds = [];
  for (let i = 0; i < 9; i++) crackSeeds.push(500 + i * 37);

  const map = canvasTex(1024, 1024, (ctx, w, h) => {
    noise(ctx, w, h, '#1f2228', ['#262a31', '#1a1d22', '#2b2f36', '#17191e', '#23262d'], 26000, 0.34, rnd);
    // tar patches: darker, smoother-looking rectangles
    for (const p of patches) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = 'rgba(13,14,18,0.85)';
      ctx.beginPath(); ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 14); ctx.fill();
      ctx.strokeStyle = 'rgba(5,6,8,0.9)'; ctx.lineWidth = 4; ctx.stroke();
      ctx.restore();
    }
    // damp patches
    for (const s of slicks) {
      const g = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, s.r);
      g.addColorStop(0, 'rgba(8,10,16,0.4)');
      g.addColorStop(1, 'rgba(8,10,16,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * 0.55, s.a, 0, 7); ctx.fill();
    }
    // oil stains near the racing line
    for (let i = 0; i < 10; i++) {
      const x = w * (0.3 + rnd() * 0.4), y = rnd() * h;
      const g = ctx.createRadialGradient(x, y, 2, x, y, 16 + rnd() * 40);
      g.addColorStop(0, 'rgba(5,6,10,0.55)');
      g.addColorStop(1, 'rgba(5,6,10,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 60, y - 60, 120, 120);
    }
    // cracks
    for (const sd of crackSeeds) crack(ctx, w, h, rng(sd), 'rgba(8,9,12,0.85)', 2.2);
    // painted markings (u across road): worn centre dashes + edge lines
    wornPaint(ctx, w * 0.482, 0, w * 0.036, h * 0.42, 'rgba(226,232,240,0.9)', rnd, 0.5);
    wornPaint(ctx, w * 0.03, 0, w * 0.024, h, 'rgba(203,213,225,0.82)', rnd, 0.45);
    wornPaint(ctx, w * 0.946, 0, w * 0.024, h, 'rgba(203,213,225,0.82)', rnd, 0.45);
    // faint double-yellow near one edge (harbour service lane remnant)
    wornPaint(ctx, w * 0.885, 0, w * 0.012, h, 'rgba(250,204,21,0.5)', rnd, 0.7);
    wornPaint(ctx, w * 0.905, 0, w * 0.012, h, 'rgba(250,204,21,0.5)', rnd, 0.7);
  });
  map.encoding = THREE.sRGBEncoding;
  const rough = canvasTex(1024, 1024, (ctx, w, h) => {
    noise(ctx, w, h, '#8f8f8f', ['#757575', '#9d9d9d', '#828282', '#6c6c6c'], 24000, 0.5, rnd);
    // tar patches are smoother (darker = glossier)
    for (const p of patches) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = 'rgba(70,70,70,0.85)';
      ctx.beginPath(); ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 14); ctx.fill();
      ctx.restore();
    }
    // puddle slicks: near-black = mirror-smooth wet patches
    for (const s of slicks) {
      const g = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, s.r);
      g.addColorStop(0, 'rgba(8,8,8,0.97)');
      g.addColorStop(0.7, 'rgba(26,26,26,0.75)');
      g.addColorStop(1, 'rgba(26,26,26,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * 0.55, s.a, 0, 7); ctx.fill();
    }
    // cracks read rougher (brighter)
    for (const sd of crackSeeds) crack(ctx, w, h, rng(sd), 'rgba(190,190,190,0.8)', 2.6);
    // paint is smoother than bare asphalt
    ctx.fillStyle = 'rgba(90,90,90,0.6)';
    ctx.fillRect(w * 0.482, 0, w * 0.036, h * 0.42);
    ctx.fillRect(w * 0.03, 0, w * 0.024, h);
    ctx.fillRect(w * 0.946, 0, w * 0.024, h);
  });
  const bump = canvasTex(512, 512, (ctx, w, h) => {
    noise(ctx, w, h, '#808080', ['#6a6a6a', '#969696', '#5c5c5c', '#a8a8a8'], 30000, 0.55, rnd);
    for (const sd of crackSeeds) crack(ctx, w, h, rng(sd), 'rgba(40,40,40,0.9)', 1.6);
  });
  return { map, rough, bump };
}

export function concreteTexture() {
  const rnd = rng(777);
  const t = canvasTex(512, 512, (ctx, w, h) => {
    noise(ctx, w, h, '#2a2d33', ['#32363e', '#22252b', '#3a3f47'], 14000, 0.45, rnd);
    ctx.strokeStyle = 'rgba(12,13,16,0.8)'; ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo((w / 4) * i, 0); ctx.lineTo((w / 4) * i, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (h / 4) * i); ctx.lineTo(w, (h / 4) * i); ctx.stroke();
    }
    for (let i = 0; i < 5; i++) crack(ctx, w, h, rng(900 + i * 13), 'rgba(14,15,18,0.7)', 1.6);
    // faded painted yard lines + numbers
    ctx.fillStyle = 'rgba(250,204,21,0.28)';
    ctx.fillRect(0, h * 0.48, w, 5);
    ctx.fillStyle = 'rgba(226,232,240,0.16)';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillText('BAY 07', 30, 80);
  }, [60, 60]);
  t.encoding = THREE.sRGBEncoding;
  return t;
}

function containerBase(ctx, w, h, hex, rnd, rust) {
  const col = '#' + hex.toString(16).padStart(6, '0');
  ctx.fillStyle = col; ctx.fillRect(0, 0, w, h);
  // sun-faded vertical gradient
  const fade = ctx.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, 'rgba(255,255,255,0.10)');
  fade.addColorStop(0.5, 'rgba(255,255,255,0)');
  fade.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = fade; ctx.fillRect(0, 0, w, h);
  // corrugation ribs
  for (let x = 0; x < w; x += 18) {
    const g = ctx.createLinearGradient(x, 0, x + 18, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.42)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.13)');
    g.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, 18, h);
  }
  // dents: soft paired light/shadow blobs
  for (let i = 0; i < 5; i++) {
    const x = rnd() * w, y = rnd() * h, r = 14 + rnd() * 36;
    let g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,0.30)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    g = ctx.createRadialGradient(x + r * 0.4, y + r * 0.3, 2, x + r * 0.4, y + r * 0.3, r * 0.7);
    g.addColorStop(0, 'rgba(255,255,255,0.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x + r * 0.4, y + r * 0.3, r * 0.7, 0, 7); ctx.fill();
  }
  // rust: blotches + streaks running down from the top rail
  const rustN = Math.round(rust * 26);
  for (let i = 0; i < rustN; i++) {
    const x = rnd() * w, y = rnd() * h * 0.85, r = 4 + rnd() * 18;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, `rgba(122,58,24,${0.35 + rnd() * 0.4})`);
    g.addColorStop(0.6, 'rgba(90,44,20,0.25)');
    g.addColorStop(1, 'rgba(90,44,20,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(100,50,22,${0.12 + rnd() * 0.2})`;
    ctx.fillRect(x - 1.5, y, 3, 30 + rnd() * 130);
  }
  // grime streaks
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(30,20,12,${0.05 + rnd() * 0.14})`;
    ctx.fillRect(rnd() * w, rnd() * h * 0.4, 2 + rnd() * 4, 30 + rnd() * 120);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, h - 14, w, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(0, 0, w, 8);
}

export function containerTexture(hex, code, seed = 1, rust = 0.5) {
  const rnd = rng(seed * 131 + 7);
  const serial = 'NHGU ' + String(100000 + ((rnd() * 899999) | 0)) + ' ' + ((rnd() * 9) | 0);
  const t = canvasTex(512, 256, (ctx, w, h) => {
    containerBase(ctx, w, h, hex, rnd, rust);
    // painted owner code + data block
    ctx.fillStyle = 'rgba(248,250,252,0.92)';
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText(code, 26, 62);
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillText(serial, 26, 98);
    ctx.font = 'bold 19px Arial, sans-serif';
    ctx.fillText('MAX GROSS 30480 KG', 26, 128);
    ctx.fillText('TARE 2180 KG', 26, 152);
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText('45G1', w - 110, 62);
    // hazard diamond + inspection sticker
    ctx.save(); ctx.translate(w - 62, 120); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#facc15'; ctx.fillRect(-17, -17, 34, 34);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.strokeRect(-17, -17, 34, 34);
    ctx.restore();
    ctx.fillStyle = 'rgba(248,250,252,0.85)'; ctx.fillRect(w - 120, 160, 84, 44);
    ctx.fillStyle = '#1e293b'; ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText('CSC OK', w - 108, 180);
    ctx.fillText('2026-11', w - 108, 198);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  });
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function containerDoorTexture(hex, seed = 2, rust = 0.5) {
  const rnd = rng(seed * 271 + 3);
  const t = canvasTex(256, 256, (ctx, w, h) => {
    containerBase(ctx, w, h, hex, rnd, rust);
    // two door leaves with vertical locking rods + handles
    ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.beginPath(); ctx.moveTo(w / 2, 6); ctx.lineTo(w / 2, h - 6); ctx.stroke();
    for (const x of [w * 0.22, w * 0.42, w * 0.58, w * 0.78]) {
      ctx.fillStyle = 'rgba(20,22,26,0.85)';
      ctx.fillRect(x - 4, 10, 8, h - 20);
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.fillRect(x - 4, 10, 2, h - 20);
      // handle
      ctx.fillStyle = '#d7dde6';
      ctx.fillRect(x - 14, h * 0.52, 28, 7);
    }
    // hinges
    ctx.fillStyle = 'rgba(15,17,20,0.9)';
    for (const y of [h * 0.16, h * 0.5, h * 0.84]) {
      ctx.fillRect(2, y - 9, 16, 18);
      ctx.fillRect(w - 18, y - 9, 16, 18);
    }
    ctx.fillStyle = 'rgba(248,250,252,0.8)';
    ctx.font = 'bold 17px Arial, sans-serif';
    ctx.fillText('NHGU', 16, 34);
  });
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function containerTopTexture(hex, seed = 3) {
  const rnd = rng(seed * 97 + 11);
  const t = canvasTex(256, 128, (ctx, w, h) => {
    containerBase(ctx, w, h, hex, rnd, 0.7);
    // standing-water sheen patches on the roof
    for (let i = 0; i < 8; i++) {
      const x = rnd() * w, y = rnd() * h, r = 12 + rnd() * 40;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, 'rgba(180,210,240,0.20)');
      g.addColorStop(1, 'rgba(180,210,240,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  });
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function chequerTexture() {
  const t = canvasTex(256, 64, (ctx, w, h) => {
    const s = 16;
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#0b0e14' : '#f8fafc';
      ctx.fillRect(x * s, y * s, s, s);
    }
  });
  t.encoding = THREE.sRGBEncoding;
  return t;
}

export function boardTexture(text, fg, bg) {
  const t = canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg; ctx.lineWidth = 7; ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = 64;
    ctx.font = `bold ${size}px Arial, sans-serif`;
    while (ctx.measureText(text).width > w - 28 && size > 18) {
      size -= 4;
      ctx.font = `bold ${size}px Arial, sans-serif`;
    }
    ctx.fillText(text, w / 2, h / 2 + 3);
  });
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Worn road paint: transparent canvas, text drawn to be read by
// approaching drivers (painted tall, as real road lettering is).
export function roadTextTexture(text, color = 'rgba(240,244,248,0.92)') {
  const rnd = rng(text.length * 57 + 5);
  const t = canvasTex(256, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 92px Arial, sans-serif';
    const words = text.split(' ');
    words.forEach((word, i) => {
      ctx.save();
      ctx.translate(w / 2, h * (0.28 + i * 0.44));
      ctx.scale(1, 1.7);
      ctx.fillText(word, 0, 0);
      ctx.restore();
    });
    // chip the paint
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 2600; i++) {
      ctx.globalAlpha = 0.25 + rnd() * 0.6;
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3.5, 1 + rnd() * 3.5);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  });
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function roadArrowTexture() {
  const rnd = rng(4242);
  const t = canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(240,244,248,0.9)';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.06);
    ctx.lineTo(w * 0.82, h * 0.42);
    ctx.lineTo(w * 0.63, h * 0.42);
    ctx.lineTo(w * 0.63, h * 0.94);
    ctx.lineTo(w * 0.37, h * 0.94);
    ctx.lineTo(w * 0.37, h * 0.42);
    ctx.lineTo(w * 0.18, h * 0.42);
    ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 1600; i++) {
      ctx.globalAlpha = 0.25 + rnd() * 0.6;
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  });
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function gridSlotTexture(num) {
  const rnd = rng(num * 31 + 9);
  const t = canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(240,244,248,0.85)';
    ctx.lineWidth = 9;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = 'rgba(240,244,248,0.85)';
    ctx.font = 'bold 120px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(num), w / 2, h / 2 + 4);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 1400; i++) {
      ctx.globalAlpha = 0.25 + rnd() * 0.6;
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  });
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function tyreStackTexture() {
  const rnd = rng(808);
  const t = canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#101216'; ctx.fillRect(0, 0, w, h);
    // tread blocks
    for (let x = 0; x < w; x += 16) {
      ctx.fillStyle = (x / 16) % 2 ? '#171a20' : '#0c0e12';
      ctx.fillRect(x, 0, 16, h);
    }
    // painted white band (trackside tyre walls are painted)
    ctx.fillStyle = 'rgba(226,232,240,0.75)';
    ctx.fillRect(0, h * 0.38, w, h * 0.24);
    ctx.fillStyle = 'rgba(185,28,63,0.7)';
    ctx.fillRect(0, h * 0.38, w * 0.5, h * 0.24);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(10,11,14,${0.2 + rnd() * 0.5})`;
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
    }
  });
  t.encoding = THREE.sRGBEncoding;
  return t;
}

export function woodTexture() {
  const rnd = rng(606);
  const t = canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#6b4a2a'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 22) {
      ctx.fillStyle = `rgba(${40 + rnd() * 30},${24 + rnd() * 18},10,0.55)`;
      ctx.fillRect(0, y, w, 3);
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = `rgba(30,18,8,${0.1 + rnd() * 0.25})`;
        ctx.fillRect(rnd() * w, y + 3 + rnd() * 16, 8 + rnd() * 40, 1.4);
      }
    }
  });
  t.encoding = THREE.sRGBEncoding;
  return t;
}

export function chainlinkTexture() {
  const t = canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(170,182,198,0.9)';
    ctx.lineWidth = 2;
    const s = 16;
    for (let i = -h / s; i < w / s + h / s; i++) {
      ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s + h, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i * s + h, 0); ctx.lineTo(i * s, h); ctx.stroke();
    }
  }, [24, 2]);
  t.encoding = THREE.sRGBEncoding;
  return t;
}

export function cloudTexture() {
  const rnd = rng(2024);
  const t = canvasTex(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = rnd() * w, y = h * 0.25 + rnd() * h * 0.5, r = 20 + rnd() * 70;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, `rgba(140,160,195,${0.05 + rnd() * 0.1})`);
      g.addColorStop(1, 'rgba(140,160,195,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y, r * 1.8, r * 0.55, 0, 0, 7); ctx.fill();
    }
  });
  t.encoding = THREE.sRGBEncoding;
  return t;
}

export function streakTexture() {
  // Vertical light-streak gradient for wet-ground reflections.
  const t = canvasTex(64, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const side = ctx.createLinearGradient(0, 0, w, 0);
    side.addColorStop(0, 'rgba(0,0,0,1)');
    side.addColorStop(0.5, 'rgba(0,0,0,0)');
    side.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = side; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function ringTexture() {
  const t = canvasTex(64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(210,230,250,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(32, 32, 26, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(210,230,250,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(32, 32, 18, 0, 7); ctx.stroke();
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function roundelTexture(num, color) {
  const t = canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(248,250,252,0.95)';
    ctx.beginPath(); ctx.arc(64, 64, 56, 0, 7); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(64, 64, 52, 0, 7); ctx.stroke();
    ctx.fillStyle = '#0b0e14';
    ctx.font = 'bold 64px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(num), 64, 68);
  });
  t.encoding = THREE.sRGBEncoding;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function glowSpriteTexture() {
  const t = canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.4)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
