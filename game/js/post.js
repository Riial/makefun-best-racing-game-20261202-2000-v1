// post.js — HDR-ish post pipeline: selective bloom, ACES filmic,
// vignette, speed-scaled radial blur, fine film grain.
// Scene renders into a HalfFloat target (UnsignedByte fallback), a
// bright-pass + two-level separable blur builds the bloom, and the
// composite pass tone-maps. Renderer tone mapping is disabled while
// the pipeline is active so the composite owns the filmic curve.

const VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const BRIGHT_FRAG = `
uniform sampler2D tSrc;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = smoothstep(uThreshold, uThreshold + 0.55, l);
  gl_FragColor = vec4(c * soft, 1.0);
}`;

const BLUR_FRAG = `
uniform sampler2D tSrc;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(tSrc, vUv).rgb * 0.227027;
  vec2 o1 = uDir * 1.3846153;
  vec2 o2 = uDir * 3.2307692;
  sum += texture2D(tSrc, vUv + o1).rgb * 0.3162162;
  sum += texture2D(tSrc, vUv - o1).rgb * 0.3162162;
  sum += texture2D(tSrc, vUv + o2).rgb * 0.0702703;
  sum += texture2D(tSrc, vUv - o2).rgb * 0.0702703;
  gl_FragColor = vec4(sum, 1.0);
}`;

const COMPOSITE_FRAG = `
uniform sampler2D tScene;
uniform sampler2D tBloomA;
uniform sampler2D tBloomB;
uniform float uBloomStrength;
uniform float uExposure;
uniform float uSpeed;      // 0..1 radial blur amount
uniform float uTime;
uniform float uVignette;
varying vec2 vUv;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
void main() {
  vec2 uv = vUv;
  vec2 fromCenter = uv - 0.5;
  // Speed radial blur: a few taps smeared toward the frame centre.
  vec3 col = texture2D(tScene, uv).rgb;
  if (uSpeed > 0.003) {
    vec3 acc = col;
    float wsum = 1.0;
    for (int i = 1; i <= 4; i++) {
      float f = float(i) / 4.0;
      vec2 off = fromCenter * uSpeed * 0.055 * f;
      float w = 1.0 - f * 0.55;
      acc += texture2D(tScene, uv - off).rgb * w;
      wsum += w;
    }
    col = acc / wsum;
  }
  vec3 bloom = texture2D(tBloomA, uv).rgb * 0.65 + texture2D(tBloomB, uv).rgb * 0.55;
  col += bloom * uBloomStrength;
  col *= uExposure;
  col = aces(col);
  // Vignette.
  float d = length(fromCenter) * 1.42;
  col *= 1.0 - uVignette * smoothstep(0.55, 1.25, d);
  // Fine grain, barely-there.
  col += (hash(uv * vec2(1920.0, 1080.0) + fract(uTime) * 7.0) - 0.5) * 0.014;
  // Linear -> sRGB.
  col = pow(col, vec3(0.4545));
  gl_FragColor = vec4(col, 1.0);
}`;

function makeRT(w, h, type) {
  return new THREE.WebGLRenderTarget(w, h, {
    type,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });
}

export function makePost(renderer, width, height) {
  const canFloat = renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  const type = canFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

  const rtScene = makeRT(width, height, type);
  const rtA1 = makeRT(width >> 1, height >> 1, type);
  const rtA2 = makeRT(width >> 1, height >> 1, type);
  const rtB1 = makeRT(width >> 2, height >> 2, type);
  const rtB2 = makeRT(width >> 2, height >> 2, type);
  for (const rt of [rtA1, rtA2, rtB1, rtB2]) rt.depthBuffer = false;

  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const brightMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false,
    uniforms: { tSrc: { value: null }, uThreshold: { value: 0.72 } },
  });
  const blurMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false,
    uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
  });
  const compMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: COMPOSITE_FRAG, depthTest: false, depthWrite: false,
    uniforms: {
      tScene: { value: rtScene.texture },
      tBloomA: { value: rtA1.texture },
      tBloomB: { value: rtB1.texture },
      uBloomStrength: { value: 0.62 },
      uExposure: { value: 1.02 },
      uSpeed: { value: 0 },
      uTime: { value: 0 },
      uVignette: { value: 0.34 },
    },
  });
  const quad = new THREE.Mesh(quadGeo, brightMat);
  quad.frustumCulled = false;
  quadScene.add(quad);

  function pass(mat, target) {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  }
  // One H+V blur round from src into dst via tmp (src !== dst !== tmp).
  function blurRound(src, tmp, dst) {
    blurMat.uniforms.tSrc.value = src.texture;
    blurMat.uniforms.uDir.value.set(1 / tmp.width, 0);
    pass(blurMat, tmp);
    blurMat.uniforms.tSrc.value = tmp.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / dst.height);
    pass(blurMat, dst);
  }

  return {
    enabled: true,
    hdr: canFloat,
    // Render scene through bloom + composite. reflectionFn (optional)
    // runs first so planar reflections sample a fresh mirror image.
    render(scene, camera, speedFactor, time, reflectionFn) {
      if (reflectionFn) reflectionFn();
      renderer.setRenderTarget(rtScene);
      renderer.render(scene, camera);
      brightMat.uniforms.tSrc.value = rtScene.texture;
      pass(brightMat, rtA1);
      blurRound(rtA1, rtA2, rtA1);
      blurRound(rtA1, rtA2, rtA1); // second round for a wider halo; result in A1
      brightMat.uniforms.tSrc.value = rtA1.texture;
      pass(brightMat, rtB1);
      blurRound(rtB1, rtB2, rtB1);
      blurRound(rtB1, rtB2, rtB1); // result in B1
      compMat.uniforms.uSpeed.value = speedFactor;
      compMat.uniforms.uTime.value = time;
      pass(compMat, null);
    },
  };
}
