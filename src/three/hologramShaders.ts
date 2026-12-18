import * as THREE from 'three';

export interface HoloUniforms {
  uTime: { value: number };
  uGlitch: { value: number };
  uStyleA: { value: number }; // 0 = scanlines, 1 = rustic pixels, 2 = data matrix, 3 = lidar contours
  uStyleB: { value: number };
  uStyleBlend: { value: number };
  uColor: { value: THREE.Color };
  uConeRgb: { value: THREE.Vector3 };
  uGlyphMap: { value: THREE.Texture };
}

const MATRIX_GLYPHS =
  '日漢光影電脳夢幻龍魂氣星零門道心剣空ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123789ΞΩ∆◈⚡';

function createMatrixGlyphAtlas(): THREE.CanvasTexture {
  const size = 512;
  const cols = 8;
  const cellSize = size / cols;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font =
      'bold 44px "Noto Sans JP", "Noto Sans CJK JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", "PingFang SC", "Microsoft YaHei", sans-serif, monospace';

    const chars = Array.from(MATRIX_GLYPHS);
    for (let i = 0; i < cols * cols; i++) {
      const ch = chars[i % chars.length];
      const gx = i % cols;
      const gy = Math.floor(i / cols);
      const cx = gx * cellSize + cellSize * 0.5;
      const cy = gy * cellSize + cellSize * 0.52;

      ctx.save();
      ctx.translate(cx, cy);
      // Mirror half of the glyphs horizontally for authentic Matrix rain look
      if (i % 3 === 1) {
        ctx.scale(-1, 1);
      }
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function ensureBarycentricGeometry(mesh: THREE.Mesh): void {
  const srcGeo = mesh.geometry;
  if (!srcGeo) return;
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo;
  if (geo !== srcGeo) {
    srcGeo.dispose();
    mesh.geometry = geo;
  }
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const count = pos.count;
  const bary = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 3) {
    bary[i * 3 + 0] = 1;
    bary[i * 3 + 1] = 0;
    bary[i * 3 + 2] = 0;
    if (i + 1 < count) {
      bary[(i + 1) * 3 + 0] = 0;
      bary[(i + 1) * 3 + 1] = 1;
      bary[(i + 1) * 3 + 2] = 0;
    }
    if (i + 2 < count) {
      bary[(i + 2) * 3 + 0] = 0;
      bary[(i + 2) * 3 + 1] = 0;
      bary[(i + 2) * 3 + 2] = 1;
    }
  }
  geo.setAttribute('aBarycentric', new THREE.BufferAttribute(bary, 3));
}

export function createHoloUniforms(): HoloUniforms {
  return {
    uTime: { value: 0 },
    uGlitch: { value: 0 },
    uStyleA: { value: 0 },
    uStyleB: { value: 0 },
    uStyleBlend: { value: 0 },
    uColor: { value: new THREE.Color(0x39c6ff) },
    uConeRgb: { value: new THREE.Vector3(0.22, 0.78, 1.0) },
    uGlyphMap: { value: createMatrixGlyphAtlas() },
  };
}

export function createHologramMaterial(
  map: THREE.Texture | null | undefined,
  sharedUniforms: HoloUniforms,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uGlitch: sharedUniforms.uGlitch,
      uStyleA: sharedUniforms.uStyleA,
      uStyleB: sharedUniforms.uStyleB,
      uStyleBlend: sharedUniforms.uStyleBlend,
      uColor: sharedUniforms.uColor,
      uGlyphMap: sharedUniforms.uGlyphMap,
      map: { value: map || null },
      uHasMap: { value: map ? 1 : 0 },
    },
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 aBarycentric;
      uniform float uTime;
      uniform float uGlitch;
      uniform float uStyleA;
      uniform float uStyleB;
      uniform float uStyleBlend;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vWorld;
      varying vec3 vView;
      varying vec3 vBary;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }

      float styleWeight(float target) {
        float wA = max(0.0, 1.0 - abs(uStyleA - target));
        float wB = max(0.0, 1.0 - abs(uStyleB - target));
        return mix(wA, wB, uStyleBlend);
      }

      void main() {
        vUv = uv;
        vBary = aBarycentric;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>

        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vec3 worldN = normalize(mat3(modelMatrix) * objectNormal);

        float pixelW = styleWeight(2.0);
        if (pixelW > 0.001) {
          float grid = mix(145.0, 52.0, uGlitch);
          vec3 snapped = floor(wp.xyz * grid + 0.5) / grid;
          wp.xyz = mix(wp.xyz, snapped, (0.16 + 0.55 * uGlitch) * pixelW);

          float cellId = floor(wp.y * 36.0) + floor(wp.x * 36.0) * 13.0;
          float kick = step(0.86, hash11(cellId + floor(uTime * 10.0)));
          wp.y += kick * uGlitch * 0.045 * pixelW;
        }

        float wireW = styleWeight(3.0);
        if (wireW > 0.001) {
          // Subtle settling-in wave as wireframe calibrates onto the 3D surface
          float settleIn = uStyleB > 2.5 ? (1.0 - uStyleBlend) * 0.022 : 0.0;
          float pulseExpand = smoothstep(0.16, 0.0, abs(fract(wp.y * 0.42 - uTime * 0.32) - 0.5)) * 0.009;
          wp.xyz += worldN * (settleIn + pulseExpand) * wireW;
        }

        float franja = floor(wp.y * 14.0 + floor(uTime * 24.0) * 3.0);
        float elegida = step(0.78, hash11(franja));
        wp.x += uGlitch * elegida * (hash11(franja + 7.0) - 0.5) * 0.22;

        vWorld = wp.xyz;
        vN = worldN;
        vView = cameraPosition - wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform sampler2D uGlyphMap;
      uniform float uHasMap;
      uniform float uTime;
      uniform float uGlitch;
      uniform float uStyleA;
      uniform float uStyleB;
      uniform float uStyleBlend;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vWorld;
      varying vec3 vView;
      varying vec3 vBary;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      // 0: Classic horizontal scanlines
      vec4 evalScanlines(float lum, float fres, float luz) {
        float lineas = 0.62 + 0.38 * sin(vWorld.y * 320.0 - uTime * 5.0);
        float barrido = smoothstep(0.08, 0.0, abs(fract(vWorld.y * 0.35 - uTime * 0.22) - 0.5));
        float parpadeo = 0.94 + 0.06 * sin(uTime * 53.0) * sin(uTime * 7.3);

        float detalle = pow(lum, 1.35);
        float brillo = (detalle * 0.55 + luz * 0.55 + fres * 1.05) * lineas * parpadeo + barrido * 0.52;

        vec3 col = uColor * brillo;
        col.r += uGlitch * 0.35 * lineas;
        col.b += uGlitch * 0.20;

        float alpha = clamp(0.26 + lum * 0.55 + fres * 0.88 + barrido * 0.38, 0.0, 1.0) * (0.94 - uGlitch * 0.25);
        return vec4(col, alpha);
      }

      // 1: Fine rustic pixels disintegrating upward
      vec4 evalRusticPixels(float lum, float fres, float luz) {
        float density = 104.0;
        vec3 cell = floor(vWorld * density);
        vec3 cellFrac = fract(vWorld * density);

        float cellRand = hash31(cell);
        float flickRand = hash31(cell + floor(uTime * 9.0) * 0.37);

        float wavePos = fract(vWorld.y * 0.42 - uTime * 0.28);
        float waveBand = smoothstep(0.20, 0.0, abs(wavePos - 0.5));
        float edgeErosion = pow(fres, 1.65) * 0.36;
        float glitchCut = uGlitch * 0.38;
        float threshold = waveBand * 0.44 + edgeErosion * 0.38 + glitchCut;

        float alive = step(threshold, cellRand) * step(0.035 + uGlitch * 0.15, flickRand);

        float border = step(0.09, cellFrac.x) * step(0.09, cellFrac.y) * step(0.09, cellFrac.z);
        float pixelTone = mix(0.68, 1.0, border);

        float qLum = floor(pow(lum, 1.2) * 8.0) / 8.0;
        float edgeSpark = smoothstep(threshold, threshold + 0.12, cellRand);
        float sparkBoost = (1.0 - edgeSpark) * 0.36;

        float brightness = (qLum * 0.46 + luz * 0.34 + fres * 0.60) * pixelTone + sparkBoost;
        vec3 col = uColor * brightness;
        col.r += (uGlitch * 0.34 + sparkBoost * 0.16) * step(0.5, flickRand);
        col.b += uGlitch * 0.22;

        float alpha = clamp(0.26 + qLum * 0.48 + fres * 0.68 + sparkBoost * 0.55, 0.0, 0.94) * (0.94 - uGlitch * 0.2);
        return vec4(col, alpha * alive);
      }

      // 2: Digital vertical matrix rain with Katakana, Chinese & Matrix glyphs
      vec4 evalMatrixRain(float lum, float fres, float luz, vec3 N) {
        // Choose side-unwrapped horizontal axis so glyphs stay upright 360° around the body
        float horiz = abs(N.x) > 0.707 ? (N.x > 0.0 ? -vWorld.z : vWorld.z) : (N.z < 0.0 ? -vWorld.x : vWorld.x);
        float cellScale = 34.0;
        float colX = floor(horiz * cellScale);

        // Per-column staggered speed & phase so columns fall out of sync ("a destiempo")
        float colSeed = hash11(colX * 13.37 + 1.9);
        float colSpeed = 0.55 + colSeed * 1.15;
        float colOffset = hash11(colX * 29.11) * 37.0;

        // Scroll glyph cells downward (+uTime shifts floor(gridPos.y) toward lower vWorld.y)
        float scrollRows = uTime * colSpeed * 6.5 + colOffset;
        vec2 gridPos = vec2(horiz * cellScale, vWorld.y * cellScale + scrollRows);
        vec2 cellId = floor(gridPos);
        vec2 cellUv = fract(gridPos);

        // Sweeping glowing stream trails falling slightly faster than the characters
        float streamPhase = fract(vWorld.y * 0.78 + uTime * (0.34 + colSeed * 0.52) + colSeed * 5.7);
        float tail = smoothstep(0.06, 0.94, streamPhase);
        float head = smoothstep(0.91, 1.0, streamPhase);

        // Pick & periodically mutate a glyph from the 8x8 atlas, plus occasional bright twinkle
        float cellRand = hash11(cellId.x * 17.3 + cellId.y * 43.1);
        float mutateTick = floor(uTime * (2.2 + colSeed * 3.8) + cellRand * 14.0);
        float glyphIndex = floor(hash11(cellId.x * 19.7 + cellId.y * 41.3 + mutateTick * 0.23) * 64.0);
        float gx = mod(glyphIndex, 8.0);
        float gy = floor(glyphIndex / 8.0);

        vec2 padUv = clamp((cellUv - 0.08) / 0.84, 0.0, 1.0);
        vec2 atlasUv = vec2((gx + padUv.x) / 8.0, 1.0 - (gy + (1.0 - padUv.y)) / 8.0);
        float glyphShape = texture2D(uGlyphMap, atlasUv).a;

        float inside = step(0.06, cellUv.x) * step(cellUv.x, 0.94) * step(0.06, cellUv.y) * step(cellUv.y, 0.94);
        float sparseMask = step(0.10, cellRand);
        glyphShape *= inside * sparseMask;

        // Random character twinkle/flash as they descend
        float twinkle = step(0.90, hash11(cellId.x * 7.7 + cellId.y * 11.3 + floor(uTime * 5.0)));

        float bodyTone = pow(lum, 1.15) * 0.42 + luz * 0.32 + fres * 0.62;
        float streamGlow = 0.18 + tail * 0.98;
        float charPower = glyphShape * (0.42 + streamGlow * 0.88 + head * 0.95 + twinkle * 0.65);

        vec3 col = uColor * (bodyTone * 0.34 + charPower * (0.45 + bodyTone * 0.65));
        col += vec3(0.84, 1.0, 0.96) * glyphShape * max(head * 0.78, twinkle * 0.55);
        col.r += uGlitch * 0.32 * glyphShape;

        float alpha = clamp(0.14 + bodyTone * 0.34 + glyphShape * (0.40 + tail * 0.48 + head * 0.45 + twinkle * 0.25), 0.0, 0.98) * (0.95 - uGlitch * 0.2);
        return vec4(col, alpha);
      }

      // 3: True 3D polygon wireframe with traveling brightness wave & subtle mesh calibration motion
      vec4 evalWireframe(float lum, float fres, float luz) {
        vec3 d = fwidth(vBary);
        vec3 a3 = smoothstep(vec3(0.0), d * 1.25, vBary);
        float edge = 1.0 - min(min(a3.x, a3.y), a3.z);

        float pulseBand = smoothstep(0.22, 0.0, abs(fract(vWorld.y * 0.42 - uTime * 0.32) - 0.5));
        float lineShimmer = 0.72 + 0.28 * sin(vWorld.y * 18.0 - uTime * 3.5 + vWorld.x * 12.0);

        float bodyShade = pow(lum, 1.2) * 0.22 + luz * 0.16 + fres * 0.38;
        float wireGlow = edge * (0.62 * lineShimmer + fres * 0.48 + pulseBand * 0.95);

        vec3 col = uColor * (bodyShade * 0.35 + wireGlow);
        col += vec3(0.75, 0.96, 1.0) * edge * pulseBand * 0.52;
        col.r += uGlitch * 0.30 * edge;

        float alpha = clamp(0.06 + bodyShade * 0.22 + edge * (0.64 + pulseBand * 0.32 + fres * 0.25), 0.0, 0.96) * (0.95 - uGlitch * 0.2);
        return vec4(col, alpha);
      }

      vec4 evalStyle(float idx, float lum, float fres, float luz, vec3 N) {
        if (idx < 0.5) return evalScanlines(lum, fres, luz);
        if (idx < 1.5) return evalMatrixRain(lum, fres, luz, N);
        if (idx < 2.5) return evalRusticPixels(lum, fres, luz);
        return evalWireframe(lum, fres, luz);
      }

      void main() {
        vec3 tex = uHasMap > 0.5 ? texture2D(map, vUv).rgb : vec3(0.6);
        float lum = dot(tex, vec3(0.299, 0.587, 0.114));
        vec3 N = normalize(vN);
        vec3 V = normalize(vView);
        float fres = pow(1.0 - abs(dot(N, V)), 2.2);
        float luz = max(dot(N, normalize(vec3(0.35, 0.6, 0.75))), 0.0);

        vec4 a = evalStyle(uStyleA, lum, fres, luz, N);
        vec4 result = a;
        if (uStyleBlend > 0.005) {
          vec4 b = evalStyle(uStyleB, lum, fres, luz, N);
          result = mix(a, b, uStyleBlend);
        }

        if (result.a < 0.025) {
          discard;
        }
        gl_FragColor = result;
      }
    `,
  });
}

export interface ProjectorBaseHandle {
  group: THREE.Group;
  update: (dt: number) => void;
  setColor: (colorInt: number) => void;
  dispose: () => void;
}

export function createProjectorBase(sharedUniforms: HoloUniforms): ProjectorBaseHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const housingGeo = new THREE.CylinderGeometry(0.58, 0.64, 0.06, 64);
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x0b1526,
    metalness: 0.82,
    roughness: 0.28,
  });
  const housing = new THREE.Mesh(housingGeo, housingMat);
  housing.position.y = -0.04;
  housing.receiveShadow = true;
  group.add(housing);
  disposables.push(housingGeo, housingMat);

  const emitterGeo = new THREE.CylinderGeometry(0.45, 0.48, 0.025, 64);
  const emitterMat = new THREE.MeshBasicMaterial({ color: 0x39c6ff });
  const emitter = new THREE.Mesh(emitterGeo, emitterMat);
  emitter.position.y = -0.006;
  group.add(emitter);
  disposables.push(emitterGeo, emitterMat);

  const ringOuterGeo = new THREE.RingGeometry(0.54, 0.58, 64);
  const ringOuterMat = new THREE.MeshBasicMaterial({
    color: 0x39c6ff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });
  const ringOuter = new THREE.Mesh(ringOuterGeo, ringOuterMat);
  ringOuter.rotation.x = -Math.PI / 2;
  ringOuter.position.y = 0.004;
  group.add(ringOuter);
  disposables.push(ringOuterGeo, ringOuterMat);

  const ringInnerGeo = new THREE.RingGeometry(0.66, 0.675, 64);
  const ringInnerMat = new THREE.MeshBasicMaterial({
    color: 0x8fd8f2,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  const ringInner = new THREE.Mesh(ringInnerGeo, ringInnerMat);
  ringInner.rotation.x = -Math.PI / 2;
  ringInner.position.y = -0.01;
  group.add(ringInner);
  disposables.push(ringInnerGeo, ringInnerMat);

  const coneGeo = new THREE.CylinderGeometry(0.56, 0.46, 2.05, 48, 1, true);
  const coneMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uConeRgb: sharedUniforms.uConeRgb,
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uConeRgb;
      varying vec2 vUv;
      void main() {
        float a = pow(1.0 - vUv.y, 3.0) * 0.095 * (0.85 + 0.15 * sin(uTime * 3.0 + vUv.x * 40.0));
        gl_FragColor = vec4(uConeRgb, a);
      }
    `,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.y = 1.02;
  group.add(cone);
  disposables.push(coneGeo, coneMat);

  const particleCount = 140;
  const positions = new Float32Array(particleCount * 3);
  const velocities = new Float32Array(particleCount);
  for (let i = 0; i < particleCount; i++) {
    const r = Math.sqrt(Math.random()) * 0.52;
    const angle = Math.random() * Math.PI * 2;
    positions[i * 3] = Math.cos(angle) * r;
    positions[i * 3 + 1] = Math.random() * 2.0;
    positions[i * 3 + 2] = Math.sin(angle) * r;
    velocities[i] = 0.08 + Math.random() * 0.18;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particleMat = new THREE.PointsMaterial({
    color: 0x9fe8ff,
    size: 0.015,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(particleGeo, particleMat);
  group.add(particles);
  disposables.push(particleGeo, particleMat);

  return {
    group,
    update(dt: number) {
      for (let i = 0; i < particleCount; i++) {
        positions[i * 3 + 1] += velocities[i] * dt;
        if (positions[i * 3 + 1] > 2.0) {
          positions[i * 3 + 1] = 0;
        }
      }
      particleGeo.attributes.position.needsUpdate = true;
      ringOuter.rotation.z += dt * 0.35;
      ringInner.rotation.z -= dt * 0.18;
    },
    setColor(colorInt: number) {
      emitterMat.color.setHex(colorInt);
      ringOuterMat.color.setHex(colorInt);
      ringInnerMat.color.setHex(colorInt).lerp(new THREE.Color(0xffffff), 0.35);
      particleMat.color.setHex(colorInt).lerp(new THREE.Color(0xffffff), 0.45);
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
