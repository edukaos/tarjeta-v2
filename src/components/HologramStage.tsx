import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RGBShiftShader } from 'three/addons/shaders/RGBShiftShader.js';
import {
  Maximize2,
  QrCode,
  RotateCcw,
  Share2,
  ZoomIn,
} from 'lucide-react';
import { HOLO_PRESETS, type HoloPreset } from '../data/quironData';
import {
  createHologramMaterial,
  createHoloUniforms,
  createProjectorBase,
  ensureBarycentricGeometry,
} from '../three/hologramShaders';

type BodyZone = 'head' | 'shoulders' | 'groin' | 'body';
export type RenderMode = 'hologram' | 'realistic';

const _targetCam = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
_raycaster.layers.set(1);
const _pointerNdc = new THREE.Vector2();
const _tempEuler = new THREE.Euler();
const _tempQuat = new THREE.Quaternion();
const _localTap = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface HologramStageProps {
  activePreset: HoloPreset;
  onPresetChange: (preset: HoloPreset) => void;
  onOpenQr: () => void;
  onShare: () => void;
}

export default function HologramStage({
  activePreset,
  onPresetChange,
  onOpenQr,
  onShare,
}: HologramStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [loadPct, setLoadPct] = useState<number>(0);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [useFallback, setUseFallback] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(true);
  const [zoomMode, setZoomMode] = useState<'full' | 'face'>('full');
  const [renderMode, setRenderMode] = useState<RenderMode>('hologram');

  const actionsRef = useRef<{
    setZoom: (target: number) => void;
    resetView: () => void;
    setSpectrum: (preset: HoloPreset) => void;
    setRenderMode: (mode: RenderMode) => void;
  } | null>(null);

  useEffect(() => {
    actionsRef.current?.setSpectrum(activePreset);
  }, [activePreset]);

  useEffect(() => {
    actionsRef.current?.setRenderMode(renderMode);
  }, [renderMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowHint(false), 7500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setUseFallback(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x030712, 0);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Portrait soft-studio rig: flattering frontal-elevated key + soft fill + rim (casts shadow onto pedestal, avoids jagged self-shadowing on face)
    const keyLight = new THREE.DirectionalLight(0xfff4e8, 1.85);
    keyLight.position.set(1.2, 2.6, 3.6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -1.3;
    keyLight.shadow.camera.right = 1.3;
    keyLight.shadow.camera.top = 2.1;
    keyLight.shadow.camera.bottom = -0.3;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8bd8ff, 1.25);
    rimLight.position.set(-2.2, 2.5, -2.5);
    scene.add(rimLight);

    const hemiLight = new THREE.HemisphereLight(0xfff7f0, 0x1e2b42, 0.95);
    scene.add(hemiLight);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    const camBase = new THREE.Vector3(0, 0.94, 4.35);
    camera.position.copy(camBase);

    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let rgbShiftPass: ShaderPass | null = null;

    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.42, 0.36);
      composer.addPass(bloomPass);
      rgbShiftPass = new ShaderPass(RGBShiftShader);
      rgbShiftPass.uniforms.amount.value = 0;
      composer.addPass(rgbShiftPass);
      composer.addPass(new OutputPass());
    }

    const holoUniforms = createHoloUniforms();
    holoUniforms.uColor.value.setHex(activePreset.colorInt);
    holoUniforms.uConeRgb.value.set(...activePreset.coneRgb);

    const pivot = new THREE.Group();
    scene.add(pivot);

    const baseHandle = createProjectorBase(holoUniforms);
    baseHandle.setColor(activePreset.colorInt);
    scene.add(baseHandle.group);

    let mixer: THREE.AnimationMixer | null = null;
    let idleAction: THREE.AnimationAction | null = null;
    let activeOneShotAction: THREE.AnimationAction | null = null;
    const clipActions: Partial<Record<BodyZone, THREE.AnimationAction>> = {};
    const hitProxies: THREE.Mesh[] = [];
    const meshMaterials: Array<{
      mesh: THREE.Mesh;
      holo: THREE.ShaderMaterial;
      realistic: THREE.Material;
    }> = [];
    const disposables: Array<{ dispose: () => void }> = [];

    let currentMode: RenderMode = 'hologram';
    let holoCycleStart = 0;

    const bones: {
      head?: THREE.Object3D;
      neck?: THREE.Object3D;
      spine?: THREE.Object3D;
      leftArm?: THREE.Object3D;
      rightArm?: THREE.Object3D;
      leftForeArm?: THREE.Object3D;
      rightForeArm?: THREE.Object3D;
    } = {};

    let headReactionUntil = 0;
    let headReactionDir = 1;
    let headReactionWeight = 0;

    let guardReactionUntil = 0;
    let guardReactionWeight = 0;

    const clock = new THREE.Clock();
    let glitchUntil = 0;
    let nextGlitchAt = 2.5;

    const triggerGlitch = (duration: number) => {
      if (reduceMotion || currentMode === 'realistic') return;
      glitchUntil = clock.elapsedTime + duration;
    };

    const playOneShotClip = (action: THREE.AnimationAction) => {
      if (!idleAction || activeOneShotAction === action) return;
      if (activeOneShotAction) {
        activeOneShotAction.stop();
      }
      activeOneShotAction = action;
      action.reset().play();
      idleAction.crossFadeTo(action, 0.25, false);
    };

    const triggerZoneReaction = (zone: BodyZone, tapXLocal = 0) => {
      const zoneAction = clipActions[zone];
      if (zoneAction) {
        playOneShotClip(zoneAction);
        triggerGlitch(0.18);
        return;
      }

      if (zone === 'head') {
        headReactionDir = tapXLocal >= 0 ? -1 : 1;
        headReactionUntil = clock.elapsedTime + 0.95;
        triggerGlitch(0.14);
        return;
      }

      if (zone === 'groin') {
        guardReactionUntil = clock.elapsedTime + 1.15;
        triggerGlitch(0.24);
        return;
      }

      if (clipActions.shoulders) {
        playOneShotClip(clipActions.shoulders);
        triggerGlitch(0.18);
      }
    };

    const attachHitProxy = (
      parent: THREE.Object3D | undefined,
      zone: BodyZone,
      geometry: THREE.BufferGeometry,
      offset: [number, number, number] = [0, 0, 0],
    ) => {
      if (!parent) return;
      const mat = new THREE.MeshBasicMaterial({ visible: false });
      const proxy = new THREE.Mesh(geometry, mat);
      proxy.position.set(...offset);
      proxy.layers.set(1);
      proxy.userData.zone = zone;
      parent.add(proxy);
      hitProxies.push(proxy);
      disposables.push(geometry, mat);
    };

    const applyModeToScene = (mode: RenderMode) => {
      currentMode = mode;
      const isHolo = mode === 'hologram';

      meshMaterials.forEach(({ mesh, holo, realistic }) => {
        mesh.material = isHolo ? holo : realistic;
      });

      // Toggle volumetric cone & hologram particles inside the projector base
      baseHandle.group.traverse((child) => {
        if ((child as THREE.Points).isPoints) {
          child.visible = isHolo;
        } else if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          if (m.material instanceof THREE.ShaderMaterial) {
            m.visible = isHolo;
          }
        }
      });

      if (bloomPass) {
        bloomPass.enabled = isHolo;
        bloomPass.strength = 0.38;
        bloomPass.radius = 0.36;
      }
      if (rgbShiftPass && !isHolo) {
        rgbShiftPass.uniforms.amount.value = 0;
      }
      renderer.toneMappingExposure = isHolo ? 1.05 : 1.06;
      keyLight.intensity = isHolo ? 1.8 : 1.85;
      hemiLight.intensity = isHolo ? 0.85 : 0.98;
      rimLight.intensity = isHolo ? 1.2 : 1.3;

      if (!isHolo) {
        holoUniforms.uGlitch.value = 0;
        zoomTarget = 0;
        setZoomMode('full');
      } else {
        holoCycleStart = clock.elapsedTime;
        holoUniforms.uStyleA.value = 0;
        holoUniforms.uStyleB.value = 0;
        holoUniforms.uStyleBlend.value = 0;
        triggerGlitch(0.25);
      }
    };

    const loader = new GLTFLoader();
    let disposed = false;

    loader.load(
      '/assets/models/edu.glb',
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        model.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            const realisticMat = mesh.material as THREE.MeshStandardMaterial;
            if (realisticMat) {
              if ('envMapIntensity' in realisticMat) {
                realisticMat.envMapIntensity = 0.65;
              }
              if (realisticMat.normalScale) {
                // Soften AI-generated normal map noise on skin while keeping gentle clothing folds
                realisticMat.normalScale.set(0.35, 0.35);
              }
              realisticMat.roughness = Math.max(realisticMat.roughness ?? 0.8, 0.78);
              realisticMat.needsUpdate = true;
            }
            ensureBarycentricGeometry(mesh);
            const holoMat = createHologramMaterial(realisticMat?.map, holoUniforms);
            mesh.material = currentMode !== 'realistic' ? holoMat : realisticMat;
            mesh.castShadow = true;
            mesh.receiveShadow = false;
            mesh.frustumCulled = false;
            mesh.layers.enable(1);
            mesh.userData.zone = 'body' satisfies BodyZone;
            meshMaterials.push({ mesh, holo: holoMat, realistic: realisticMat });
            disposables.push(holoMat, realisticMat, mesh.geometry);
          }
        });
        pivot.add(model);

        bones.head = model.getObjectByName('mixamorig:Head');
        bones.neck = model.getObjectByName('mixamorig:Neck');
        bones.spine =
          model.getObjectByName('mixamorig:Spine1') || model.getObjectByName('mixamorig:Spine');
        bones.leftArm = model.getObjectByName('mixamorig:LeftArm');
        bones.rightArm = model.getObjectByName('mixamorig:RightArm');
        bones.leftForeArm = model.getObjectByName('mixamorig:LeftForeArm');
        bones.rightForeArm = model.getObjectByName('mixamorig:RightForeArm');

        attachHitProxy(pivot, 'head', new THREE.SphereGeometry(0.18, 12, 10), [0, 1.58, 0.02]);
        attachHitProxy(pivot, 'shoulders', new THREE.BoxGeometry(0.54, 0.36, 0.28), [0, 1.26, 0.02]);
        attachHitProxy(pivot, 'groin', new THREE.SphereGeometry(0.17, 12, 10), [0, 0.86, 0.05]);

        mixer = new THREE.AnimationMixer(model);
        const findClip = (names: string[]) =>
          gltf.animations.find((clip) =>
            names.some((n) => clip.name.toLowerCase() === n.toLowerCase()),
          );

        const idleClip = findClip(['Idle_espera', 'Idle']) ?? gltf.animations[0];
        if (idleClip) {
          idleAction = mixer.clipAction(idleClip);
          idleAction.play();
        }

        const registerOneShot = (zone: BodyZone, candidateNames: string[]) => {
          const clip = findClip(candidateNames);
          if (!clip || !mixer) return;
          const action = mixer.clipAction(clip);
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          clipActions[zone] = action;
        };

        registerOneShot('shoulders', ['Saludo', 'Hombros', 'Wave']);
        registerOneShot('head', ['Cabeza', 'Reaccion_cabeza', 'Head']);
        registerOneShot('groin', ['Cubrirse', 'Ingle', 'Protegerse', 'Groin']);

        mixer.addEventListener('finished', (event) => {
          if (event.action === activeOneShotAction && idleAction) {
            idleAction.reset().play();
            event.action.crossFadeTo(idleAction, 0.38, false);
            activeOneShotAction = null;
          }
        });

        applyModeToScene(currentMode);
        setLoadPct(100);
        setIsLoaded(true);
        triggerGlitch(0.45);
      },
      (xhr) => {
        if (xhr.total > 0) {
          setLoadPct(Math.min(99, Math.round((xhr.loaded / xhr.total) * 100)));
        }
      },
      () => {
        if (!disposed) setUseFallback(true);
      },
    );

    let rotTarget = 0;
    let rotCurrent = 0;
    let dragging = false;
    let lastX = 0;
    let movedDist = 0;
    let downAt = 0;
    let releasedAt = -10;

    let zoomTarget = 0;
    let zoomCurrent = 0;
    let pinchDist = 0;
    let pinching = false;
    const pointers = new Map<number, { x: number; y: number }>();

    const getPinchDistance = () => {
      const [a, b] = Array.from(pointers.values());
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    actionsRef.current = {
      setZoom: (target: number) => {
        zoomTarget = THREE.MathUtils.clamp(target, 0, 1);
        setZoomMode(zoomTarget > 0.5 ? 'face' : 'full');
        setShowHint(false);
      },
      resetView: () => {
        rotTarget = Math.round(rotTarget / (Math.PI * 2)) * Math.PI * 2;
        zoomTarget = 0;
        setZoomMode('full');
        triggerGlitch(0.2);
      },
      setSpectrum: (preset: HoloPreset) => {
        holoUniforms.uColor.value.setHex(preset.colorInt);
        holoUniforms.uConeRgb.value.set(...preset.coneRgb);
        baseHandle.setColor(preset.colorInt);
      },
      setRenderMode: (mode: RenderMode) => {
        applyModeToScene(mode);
      },
    };

    const handleTapRaycast = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(hitProxies, false);
      if (hits.length > 0) {
        const hit = hits[0];
        const zone = (hit.object.userData.zone as BodyZone) || 'shoulders';
        _localTap.copy(hit.point);
        pivot.worldToLocal(_localTap);
        triggerZoneReaction(zone, _localTap.x);
        return;
      }

      const bodyHits = _raycaster.intersectObjects(pivot.children, true);
      if (bodyHits.length > 0) {
        _localTap.copy(bodyHits[0].point);
        pivot.worldToLocal(_localTap);
        if (_localTap.y > 1.42) {
          triggerZoneReaction('head', _localTap.x);
        } else if (_localTap.y > 1.04) {
          triggerZoneReaction('shoulders', _localTap.x);
        } else if (_localTap.y > 0.72) {
          triggerZoneReaction('groin', _localTap.x);
        } else {
          triggerZoneReaction('shoulders', _localTap.x);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (currentMode === 'realistic') return;
      e.preventDefault();
      zoomTarget = THREE.MathUtils.clamp(zoomTarget - e.deltaY * 0.0015, 0, 1);
      setZoomMode(zoomTarget > 0.5 ? 'face' : 'full');
      setShowHint(false);
    };

    const onPointerDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      stage.setPointerCapture(e.pointerId);
      if (pointers.size === 2) {
        pinching = true;
        dragging = false;
        movedDist = 999;
        pinchDist = getPinchDistance();
        return;
      }
      dragging = true;
      lastX = e.clientX;
      movedDist = 0;
      downAt = performance.now();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (pinching && pointers.size === 2) {
        if (currentMode === 'realistic') return;
        const d = getPinchDistance();
        zoomTarget = THREE.MathUtils.clamp(zoomTarget + (d - pinchDist) * 0.004, 0, 1);
        setZoomMode(zoomTarget > 0.5 ? 'face' : 'full');
        pinchDist = d;
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      movedDist += Math.abs(dx);
      rotTarget += dx * 0.012;
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pinching) {
        if (pointers.size === 0) {
          pinching = false;
          releasedAt = clock.elapsedTime;
        }
        setShowHint(false);
        return;
      }
      if (!dragging) return;
      dragging = false;
      releasedAt = clock.elapsedTime;
      if (movedDist < 8 && performance.now() - downAt < 400) {
        handleTapRaycast(e.clientX, e.clientY);
      }
      setShowHint(false);
    };

    let mouseX = 0;
    let mouseY = 0;
    const onGlobalPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onPointerUpOrCancel);
    stage.addEventListener('pointercancel', onPointerUpOrCancel);
    window.addEventListener('pointermove', onGlobalPointerMove);

    const resize = () => {
      const w = Math.max(1, stage.clientWidth);
      const h = Math.max(1, stage.clientHeight);
      renderer.setSize(w, h, false);
      composer?.setSize(w, h);
      bloomPass?.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(stage);
    resize();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setUseFallback(true);
    };
    const onContextRestored = () => {
      setUseFallback(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    let frameId = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function applyBoneOffset(bone: THREE.Object3D | undefined, rx: number, ry: number, rz: number) {
      if (!bone) return;
      _tempEuler.set(rx, ry, rz);
      _tempQuat.setFromEuler(_tempEuler);
      bone.quaternion.multiply(_tempQuat);
    }

    const HOLO_STYLE_HOLD = [6.8, 2.5, 2.4, 2.5];
    const HOLO_BLEND_SECS = 0.55;
    const HOLO_SLOT_TOTALS = HOLO_STYLE_HOLD.map((hold) => hold + HOLO_BLEND_SECS);
    const HOLO_CYCLE_TOTAL = HOLO_SLOT_TOTALS.reduce((sum, s) => sum + s, 0);
    const STYLE_BLOOM_STRENGTH = [0.38, 0.24, 0.16, 0.28];
    const STYLE_BLOOM_RADIUS = [0.36, 0.22, 0.18, 0.26];

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      holoUniforms.uTime.value = t;

      if (currentMode === 'hologram') {
        if (reduceMotion) {
          holoUniforms.uStyleA.value = 0;
          holoUniforms.uStyleB.value = 0;
          holoUniforms.uStyleBlend.value = 0;
        } else {
          const cyclePos = Math.max(0, t - holoCycleStart) % HOLO_CYCLE_TOTAL;
          let acc = 0;
          let stepIdx = 0;
          let phase = cyclePos;
          for (let i = 0; i < HOLO_SLOT_TOTALS.length; i++) {
            if (cyclePos < acc + HOLO_SLOT_TOTALS[i] || i === HOLO_SLOT_TOTALS.length - 1) {
              stepIdx = i;
              phase = cyclePos - acc;
              break;
            }
            acc += HOLO_SLOT_TOTALS[i];
          }
          const nextIdx = (stepIdx + 1) % HOLO_SLOT_TOTALS.length;
          const holdSecs = HOLO_STYLE_HOLD[stepIdx];
          const blend =
            phase > holdSecs
              ? THREE.MathUtils.smoothstep(phase, holdSecs, holdSecs + HOLO_BLEND_SECS)
              : 0;

          holoUniforms.uStyleA.value = stepIdx;
          holoUniforms.uStyleB.value = nextIdx;
          holoUniforms.uStyleBlend.value = blend;

          if (bloomPass) {
            bloomPass.strength = THREE.MathUtils.lerp(
              STYLE_BLOOM_STRENGTH[stepIdx],
              STYLE_BLOOM_STRENGTH[nextIdx],
              blend,
            );
            bloomPass.radius = THREE.MathUtils.lerp(
              STYLE_BLOOM_RADIUS[stepIdx],
              STYLE_BLOOM_RADIUS[nextIdx],
              blend,
            );
          }
        }
      }

      if (!reduceMotion && currentMode !== 'realistic' && t > nextGlitchAt) {
        triggerGlitch(0.08 + Math.random() * 0.13);
        nextGlitchAt = t + 2.4 + Math.random() * 3.2;
      }

      const gTarget = currentMode !== 'realistic' && t < glitchUntil ? 1 : 0;
      holoUniforms.uGlitch.value = THREE.MathUtils.damp(holoUniforms.uGlitch.value, gTarget, 16, dt);
      if (rgbShiftPass) {
        rgbShiftPass.uniforms.amount.value =
          currentMode !== 'realistic' ? holoUniforms.uGlitch.value * 0.0055 : 0;
        rgbShiftPass.uniforms.angle.value = t * 2;
      }

      if (!dragging && t - releasedAt > 1.8) {
        const nearestTurn = Math.round(rotTarget / (Math.PI * 2)) * Math.PI * 2;
        rotTarget = THREE.MathUtils.damp(rotTarget, nearestTurn, 1.8, dt);
      }

      rotCurrent = THREE.MathUtils.damp(rotCurrent, rotTarget, 9, dt);
      const idleSway = reduceMotion ? 0 : Math.sin(t * 0.45) * 0.06;
      pivot.rotation.y = rotCurrent + idleSway;

      zoomCurrent = THREE.MathUtils.damp(zoomCurrent, zoomTarget, 7, dt);
      const zDist = THREE.MathUtils.lerp(camBase.z, 1.55, zoomCurrent);
      const lookY = THREE.MathUtils.lerp(0.84, 1.52, zoomCurrent);
      const camY = THREE.MathUtils.lerp(camBase.y, 1.54, zoomCurrent) - mouseY * 0.12;
      _targetCam.set(mouseX * 0.22, camY, zDist);
      camera.position.lerp(_targetCam, 1 - Math.exp(-5 * dt));
      camera.lookAt(0, lookY, 0);

      mixer?.update(dt);

      const headGoal = t < headReactionUntil ? 1 : 0;
      headReactionWeight = THREE.MathUtils.damp(headReactionWeight, headGoal, 11, dt);
      if (headReactionWeight > 0.005) {
        applyBoneOffset(
          bones.head,
          -0.16 * headReactionWeight,
          0.42 * headReactionDir * headReactionWeight,
          0.22 * headReactionDir * headReactionWeight,
        );
        applyBoneOffset(
          bones.neck,
          -0.06 * headReactionWeight,
          0.16 * headReactionDir * headReactionWeight,
          0.08 * headReactionDir * headReactionWeight,
        );
      }

      const guardGoal = t < guardReactionUntil ? 1 : 0;
      guardReactionWeight = THREE.MathUtils.damp(guardReactionWeight, guardGoal, 12, dt);
      if (guardReactionWeight > 0.005) {
        applyBoneOffset(bones.spine, 0.28 * guardReactionWeight, 0, 0);
        applyBoneOffset(
          bones.leftArm,
          0.65 * guardReactionWeight,
          0.45 * guardReactionWeight,
          -0.35 * guardReactionWeight,
        );
        applyBoneOffset(
          bones.rightArm,
          0.65 * guardReactionWeight,
          -0.45 * guardReactionWeight,
          0.35 * guardReactionWeight,
        );
        applyBoneOffset(bones.leftForeArm, 0, 0.85 * guardReactionWeight, 0);
        applyBoneOffset(bones.rightForeArm, 0, -0.85 * guardReactionWeight, 0);
      }

      baseHandle.update(dt);

      if (isSoftwareGl || !composer) {
        renderer.render(scene, camera);
        afterDraw(tick);
      } else {
        composer.render();
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', onPointerUpOrCancel);
      stage.removeEventListener('pointercancel', onPointerUpOrCancel);
      window.removeEventListener('pointermove', onGlobalPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);

      disposables.forEach((d) => d.dispose());
      holoUniforms.uGlyphMap.value.dispose();
      baseHandle.dispose();
      envTarget.dispose();
      composer?.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative h-full w-full bg-[#030712] overflow-hidden select-none">
      {/* Ambient studio / projector radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
        background:
          renderMode !== 'realistic'
            ? `radial-gradient(60% 55% at 50% 48%, ${activePreset.hex}22 0%, rgba(3, 7, 18, 0) 76%)`
            : 'radial-gradient(60% 55% at 50% 45%, rgba(148, 197, 255, 0.14) 0%, rgba(3, 7, 18, 0) 76%)',
      }}
    />

      {/* Always-visible compact Top Bar */}
      <header className="relative z-30 mx-auto flex max-w-3xl items-center justify-between gap-1.5 px-3 pt-3 sm:px-5 sm:pt-4 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <img
            src="/assets/img/logo-quiron.svg"
            alt="Quirón 3D"
            referrerPolicy="no-referrer"
            className="h-5 sm:h-7 w-auto opacity-95 shrink-0"
          />
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-[#9FE8FF]/18 bg-[#081226]/92 px-1.5 py-1 shadow-lg">
          {/* Hologram / Realistic mode toggle */}
          <div
            className="flex items-center rounded-full border border-[#9FE8FF]/12 bg-[#040812] p-0.5"
            role="group"
            aria-label="Modo de visualización"
          >
            <button
              type="button"
              onClick={() => setRenderMode('hologram')}
              className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                renderMode === 'hologram'
                  ? 'bg-[#122B4F] text-[#39C6FF]'
                  : 'text-[#88A5BE] hover:text-white'
              }`}
            >
              Holo
            </button>
            <button
              type="button"
              onClick={() => setRenderMode('realistic')}
              className={`h-7 rounded-full px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                renderMode === 'realistic'
                  ? 'bg-[#122B4F] text-white'
                  : 'text-[#88A5BE] hover:text-white'
              }`}
            >
              Real
            </button>
          </div>

          {/* Spectrum swatches */}
          <div className="flex items-center gap-1 px-0.5" role="group" aria-label="Color del haz">
            {HOLO_PRESETS.map((preset) => {
              const isActive = renderMode !== 'realistic' && preset.id === activePreset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onPresetChange(preset);
                    if (renderMode === 'realistic') setRenderMode('hologram');
                  }}
                  title={preset.name}
                  aria-label={preset.name}
                  aria-pressed={isActive}
                  className={`h-3.5 w-3.5 sm:h-4 sm:w-4 rounded-full border transition-transform cursor-pointer shrink-0 ${
                    isActive
                      ? 'scale-115 border-white ring-2 ring-white/25'
                      : 'border-white/30 opacity-65 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: preset.hex }}
                />
              );
            })}
          </div>

          {/* Zoom toggle (only available in Pixel/Hologram modes) */}
          {renderMode !== 'realistic' && (
            <button
              type="button"
              onClick={() => actionsRef.current?.setZoom(zoomMode === 'full' ? 1 : 0)}
              aria-label={zoomMode === 'full' ? 'Acercar al rostro' : 'Ver cuerpo entero'}
              title={zoomMode === 'full' ? 'Acercar al rostro' : 'Ver cuerpo entero'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#9FE8FF]/14 bg-[#040812] text-[#9FE8FF] transition-colors hover:border-[#39C6FF] hover:text-white shrink-0 cursor-pointer"
            >
              {zoomMode === 'full' ? (
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          )}

          {/* Reset orientation */}
          <button
            type="button"
            onClick={() => actionsRef.current?.resetView()}
            aria-label="Centrar"
            title="Centrar"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#9FE8FF]/14 bg-[#040812] text-[#8FD8F2] transition-colors hover:text-white shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {/* QR + Share */}
          <button
            type="button"
            onClick={onOpenQr}
            aria-label="Código QR"
            title="Código QR"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#9FE8FF]/14 bg-[#040812] text-[#DCEEF9] transition-colors hover:border-[#39C6FF] hover:text-white shrink-0 cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onShare}
            aria-label="Compartir tarjeta"
            title="Compartir tarjeta"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#9FE8FF]/14 bg-[#040812] text-[#DCEEF9] transition-colors hover:border-[#39C6FF] hover:text-white shrink-0 cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Full-Screen WebGL Canvas Layer */}
      <div
        ref={stageRef}
        className="absolute inset-0 z-10 cursor-grab active:cursor-grabbing touch-none"
        aria-label="Figura 3D de Eduardo González. Arrastrá para girar o tocá distintas partes para descubrir sus reacciones."
      >
        {!useFallback ? (
          <canvas ref={canvasRef} className="holo-canvas-mask block h-full w-full" />
        ) : (
          <img
            src="/assets/img/holograma-preview.jpg"
            alt="Figura 3D de Eduardo González"
            referrerPolicy="no-referrer"
            className="h-full w-full object-contain p-8 pb-32"
          />
        )}

        {!isLoaded && !useFallback && (
          <div className="pointer-events-none absolute inset-0 z-20 grid place-content-center justify-items-center gap-2.5 bg-[#030712]/80">
            <div className="h-11 w-11 rounded-full border-2 border-[#39C6FF]/20 border-t-[#39C6FF] animate-spin" />
            <p className="font-mono text-xs text-[#8FD8F2] tabular-nums">
              Cargando 3D · {loadPct}%
            </p>
          </div>
        )}

        {showHint && isLoaded && !useFallback && (
          <p className="pointer-events-none absolute top-16 left-0 right-0 z-20 text-center text-[11px] tracking-wide text-[#8FD8F2]/80">
            Deslizá para girar · Tocá el personaje para interactuar
          </p>
        )}
      </div>
    </div>
  );
}
