// reflect.js — one shared planar reflection for every puddle on the
// road. The scene renders once per frame from a mirrored camera into a
// small target (classic Reflector math: virtual camera + oblique
// frustum so nothing below the water plane leaks in); puddle discs
// sample it projectively with a ripple wobble. One extra half-res
// render buys real mirror streaks of neon, lamps and cars in the wet
// asphalt — the env map alone cannot do that.

export function makePlanarReflection(renderer, scene, planeY = 0.012) {
  const W = 640, H = 360;
  const canFloat = renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  const rt = new THREE.WebGLRenderTarget(W, H, {
    type: canFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });

  const reflectorPlane = new THREE.Plane();
  const normal = new THREE.Vector3(0, 1, 0);
  const reflectorWorldPosition = new THREE.Vector3(0, planeY, 0);
  const cameraWorldPosition = new THREE.Vector3();
  const rotationMatrix = new THREE.Matrix4();
  const lookAtPosition = new THREE.Vector3();
  const clipPlane = new THREE.Vector4();
  const view = new THREE.Vector3();
  const target = new THREE.Vector3();
  const q = new THREE.Vector4();
  const textureMatrix = new THREE.Matrix4();
  const virtualCamera = new THREE.PerspectiveCamera();
  const hidden = [];

  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      tReflect: { value: rt.texture },
      uTextureMatrix: { value: textureMatrix },
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x0a1626) },
      uOpacity: { value: 0.94 },
    },
    vertexShader: `
      uniform mat4 uTextureMatrix;
      varying vec4 vUvP;
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vUvP = uTextureMatrix * wp;
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform sampler2D tReflect;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec4 vUvP;
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        // Rain ripple: two moving sine fields wobble the mirror sample.
        float w1 = sin(vWorld.x * 6.1 + uTime * 2.6) * cos(vWorld.z * 5.3 - uTime * 2.1);
        float w2 = sin((vWorld.x + vWorld.z) * 11.0 - uTime * 3.7);
        vec4 uvp = vUvP;
        uvp.xy += (w1 * 0.012 + w2 * 0.006) * uvp.w;
        vec3 refl = texture2DProj(tReflect, uvp).rgb;
        // Grazing angles mirror more; straight down shows dark water.
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - max(V.y, 0.0), 1.6);
        vec3 col = mix(uColor, refl * 1.25, 0.35 + 0.65 * fres);
        // Feather the disc edge so puddles melt into the asphalt.
        float r = length(vUv - 0.5) * 2.0;
        float edge = smoothstep(1.0, 0.72, r);
        gl_FragColor = vec4(col, uOpacity * edge);
      }`,
  });

  // Objects that must not appear in the mirror (the puddles themselves
  // and additive glows that would double up).
  function hideFromMirror(obj) { hidden.push(obj); }

  function render(camera) {
    cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
    reflectorPlane.applyMatrix4(new THREE.Matrix4()); // identity: plane is world-fixed
    view.subVectors(reflectorWorldPosition, cameraWorldPosition);
    if (view.dot(normal) > 0) return; // camera below plane: skip
    view.reflect(normal).negate();
    view.add(reflectorWorldPosition);

    rotationMatrix.extractRotation(camera.matrixWorld);
    lookAtPosition.set(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPosition);
    target.subVectors(reflectorWorldPosition, lookAtPosition);
    target.reflect(normal).negate();
    target.add(reflectorWorldPosition);

    virtualCamera.position.copy(view);
    virtualCamera.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
    virtualCamera.lookAt(target);
    virtualCamera.far = camera.far;
    virtualCamera.updateMatrixWorld();
    virtualCamera.projectionMatrix.copy(camera.projectionMatrix);

    // Texture matrix: bias * proj * viewInverse(reflector) * model.
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);
    // Puddles live in world space (model = identity-ish via wp), so no
    // extra model matrix: the vertex shader feeds world positions.

    // Oblique frustum: clip everything below the water plane.
    reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
    reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
    clipPlane.set(reflectorPlane.normal.x, reflectorPlane.normal.y, reflectorPlane.normal.z, reflectorPlane.constant);
    const projectionMatrix = virtualCamera.projectionMatrix;
    q.x = (Math.sign(clipPlane.x) + projectionMatrix.elements[8]) / projectionMatrix.elements[0];
    q.y = (Math.sign(clipPlane.y) + projectionMatrix.elements[9]) / projectionMatrix.elements[5];
    q.z = -1.0;
    q.w = (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];
    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
    projectionMatrix.elements[2] = clipPlane.x;
    projectionMatrix.elements[6] = clipPlane.y;
    projectionMatrix.elements[10] = clipPlane.z + 1.0 - 0.003;
    projectionMatrix.elements[14] = clipPlane.w;

    for (const o of hidden) o.visible = false;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, virtualCamera);
    renderer.setRenderTarget(prevTarget);
    for (const o of hidden) o.visible = true;
  }

  return { material, render, hideFromMirror, textureMatrix };
}
