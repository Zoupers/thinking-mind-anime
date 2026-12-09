import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SeededRandom, clamp } from './math/random';
import {
  buildLifecycleSnapshot,
  evaluateLifecycleState,
  REBIRTH_IGNITE_START,
  REBIRTH_RESEED_POINT,
  rollGenerationPeakActivity,
} from './mind/lifecycle';
import { NeuralMind } from './mind/neuralMind';
import { SmoothBloomPass } from './postprocessing/SmoothBloomPass';
import {
  ColorTheme,
  DEFAULT_MIND_PARAMS,
  LifecycleSnapshot,
  MindDeathStyle,
  MindFormMode,
  MindLifecycleMode,
  MindParams,
  ThinkingMindOptions,
} from './types';

const REBUILD_KEYS: ReadonlySet<keyof MindParams> = new Set([
  'seed',
  'formMode',
  'brainSculpt',
  'hemisphereGap',
  'corticalFolds',
  'scaleX',
  'scaleY',
  'scaleZ',
  'sphereRadius',
  'innerNodeRatio',
  'nodeCount',
  'dustCount',
  'colorTheme',
]);

const RECOLOR_KEYS: ReadonlySet<keyof MindParams> = new Set([
  'colorTheme',
  'goldAccentRatio',
]);

/**
 * Turnkey Three.js scene controller for `thinking-mind-anime`.
 * Mounts into any DOM container, manages responsive resizing (via ResizeObserver),
 * post-processing bloom, smooth 3D/2D camera transitions, OrbitControls, and
 * pointer raycasting for elastic mouse gravity interaction.
 */
export class ThinkingMindScene {
  public readonly container: HTMLElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  public readonly params: MindParams;

  private composer: EffectComposer;
  private bloomPass: SmoothBloomPass;
  private outputPass: OutputPass;
  private clock = new THREE.Clock();
  private lastElapsed = 0;
  private rafId = 0;
  private paused = false;
  private disposed = false;
  private pixelRatioCap: number;
  private enableControls: boolean;
  private enableDoubleClickBurst: boolean;
  private onModeChange?: (mode: MindFormMode) => void;
  private onLifecycleUpdate?: (state: LifecycleSnapshot) => void;
  private generation = 1;
  private reseededThisCycle = false;
  private lastLifecycleKey = '';

  private _mind: NeuralMind | null = null;
  private lastFormMode: MindFormMode;

  private skyGeo: THREE.SphereGeometry | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;
  private starGeo: THREE.BufferGeometry | null = null;
  private starMat: THREE.ShaderMaterial | null = null;
  private resizeObserver: ResizeObserver | null = null;

  // Smooth camera transition when switching between 3D and 2D modes
  private camLerpActive = false;
  private camLerpTargetPos = new THREE.Vector3();
  private camLerpTargetLook = new THREE.Vector3();

  // 3D pointer gravity raycasting state
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerInside = false;
  private isOrbitDragging = false;
  private camNormal = new THREE.Vector3();
  private interactionPlane = new THREE.Plane();
  private mouseWorldPos = new THREE.Vector3();

  constructor(container: HTMLElement, options: ThinkingMindOptions = {}) {
    this.container = container;
    this.params = { ...DEFAULT_MIND_PARAMS, ...options };
    this.lastFormMode = this.params.formMode;
    this.pixelRatioCap = options.pixelRatioCap ?? 2;
    this.enableControls = options.enableControls ?? true;
    this.enableDoubleClickBurst = options.enableDoubleClickBurst ?? true;
    this.onModeChange = options.onModeChange;
    this.onLifecycleUpdate = options.onLifecycleUpdate;

    const isTransparent = options.background === null;
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: isTransparent,
      powerPreference: 'high-performance',
    });
    const pixelRatio = Math.min(window.devicePixelRatio || 1, this.pixelRatioCap);
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.params.exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (isTransparent) {
      this.renderer.setClearColor(0x000000, 0);
    }
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    if (!isTransparent) {
      this.scene.background = new THREE.Color(options.background ?? '#02040a');
    }

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
    this.applyInitialCameraPose(this.params.formMode);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enabled = this.enableControls;
    this.controls.minDistance = 5.0;
    this.controls.maxDistance = 42.0;
    this.controls.enableRotate = this.params.formMode !== 'plane2d';
    this.controls.autoRotate = this.params.formMode !== 'plane2d' && this.params.autoRotate;
    this.controls.autoRotateSpeed = this.params.autoRotateSpeed;
    this.controls.addEventListener('start', this.onOrbitStart);
    this.controls.addEventListener('end', this.onOrbitEnd);
    this.controls.update();

    const showBackdrop = !isTransparent && (options.showBackdrop ?? true);
    const showStarfield = options.showStarfield ?? true;
    if (showBackdrop) {
      this.addCosmicSkyDome();
    }
    if (showStarfield) {
      this.addCosmicStarfield();
    }

    // WebGL2 4x MSAA half-float HDR target prevents sub-pixel ribbon aliasing before bloom
    const composerTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: this.renderer.capabilities.isWebGL2 ? 4 : 0,
    });
    this.composer = new EffectComposer(this.renderer, composerTarget);
    this.composer.setSize(width, height);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new SmoothBloomPass(
      new THREE.Vector2(width * pixelRatio, height * pixelRatio),
      this.params.bloomStrength,
      this.params.bloomRadius,
      this.params.bloomThreshold
    );
    this.composer.addPass(this.bloomPass);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.rebuildMind();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.onResize);
    if (this.enableDoubleClickBurst) {
      this.renderer.domElement.addEventListener('dblclick', this.onDoubleClick);
    }
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.onPointerLeave);

    this.onModeChange?.(this.params.formMode);
    this.emitLifecycleUpdate(true);
    this.animate();
  }

  public get mind(): NeuralMind | null {
    return this._mind;
  }

  private getResponsiveDistanceScale(): number {
    const aspect = this.camera.aspect || 1;
    // Automatically pull camera slightly back on square/portrait containers so the full mind stays framed
    return aspect < 1.25 ? Math.min(1.85, 1.25 / Math.max(0.55, aspect)) : 1.0;
  }

  private getTargetPoseForMode(mode: MindFormMode): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const s = this.getResponsiveDistanceScale();
    if (mode === 'plane2d') {
      return {
        pos: new THREE.Vector3(0, 0, 19.2 * s),
        look: new THREE.Vector3(0, 0, 0),
      };
    }
    if (mode === 'sphere') {
      return {
        pos: new THREE.Vector3(13.8 * s, 4.8 * s, 17.6 * s),
        look: new THREE.Vector3(0, 0, 0),
      };
    }
    return {
      pos: new THREE.Vector3(13.2 * s, 4.4 * s, 14.8 * s),
      look: new THREE.Vector3(0, 0.15, 0),
    };
  }

  private applyInitialCameraPose(mode: MindFormMode): void {
    const { pos } = this.getTargetPoseForMode(mode);
    this.camera.position.copy(pos);
  }

  private addCosmicSkyDome(): void {
    this.skyGeo = new THREE.SphereGeometry(95, 32, 24);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y * 0.5 + 0.5, 0.0, 1.0);
          float centerGlow = exp(-pow((h - 0.5) / 0.30, 2.0));
          vec3 deepVoid = vec3(0.004, 0.007, 0.017);
          vec3 subtleNebula = vec3(0.013, 0.025, 0.052);
          vec3 col = deepVoid + subtleNebula * centerGlow * 0.65;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(this.skyGeo, this.skyMat));
  }

  private addCosmicStarfield(): void {
    const rng = new SeededRandom(2026);
    const starCount = 1100;
    const pos = new Float32Array(starCount * 3);
    const col = new Float32Array(starCount * 3);
    const size = new Float32Array(starCount);

    for (let i = 0; i < starCount; i++) {
      const r = rng.range(36, 86);
      const theta = rng.range(0, Math.PI * 2);
      const phi = Math.acos(rng.range(-1, 1));
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = rng.next();
      const c = new THREE.Color().setHSL(
        tint < 0.38 ? 0.57 : tint < 0.76 ? 0.69 : 0.13,
        0.55,
        rng.range(0.55, 0.85)
      );
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      size[i] = rng.range(1.0, 2.6);
    }

    this.starGeo = new THREE.BufferGeometry();
    this.starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    this.starGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

    this.starMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, this.pixelRatioCap) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uPixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float g = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vColor, g * g * 0.42);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.scene.add(new THREE.Points(this.starGeo, this.starMat));
  }

  /** Switch between `'brain'`, `'sphere'`, and `'plane2d'` with smooth camera glide. */
  public setFormMode(mode: MindFormMode): void {
    const modeChanged = mode !== this.lastFormMode;
    this.params.formMode = mode;
    this.lastFormMode = mode;

    this.rebuildMind();

    if (modeChanged) {
      this.applyFormModeCamera(mode);
    }
    this.onModeChange?.(mode);
  }

  /** Switch between `'emeraldCosmic'`, `'auroraCyber'`, and `'quantumCyan'`. */
  public setColorTheme(theme: ColorTheme): void {
    this.params.colorTheme = theme;
    this.syncRenderParams(true);
    this.rebuildMind();
  }

  /** Switch lifecycle mode: `'off'` (constant prime), `'timeline'` (birth->death->rebirth), or `'manual'` (decoupled sliders). */
  public setLifecycleMode(mode: MindLifecycleMode): void {
    this.params.lifecycleMode = mode;
    if (mode !== 'timeline') {
      this.params.lifeAutoPlay = false;
    }
    this.syncRenderParams(false);
    this.emitLifecycleUpdate(true);
  }

  /** Jump directly to a normalized lifecycle progress `0..1` (automatically switches to `'timeline'` if currently `'off'`). */
  public setLifeProgress(progress: number): void {
    const p = clamp(progress, 0, 1);
    if (this.params.lifecycleMode === 'off') {
      this.params.lifecycleMode = 'timeline';
    }
    const jumpedFar = Math.abs(p - this.params.lifeProgress) > 0.14;
    this.params.lifeProgress = p;
    if (p < REBIRTH_RESEED_POINT) {
      this.reseededThisCycle = false;
    }
    if (jumpedFar) {
      this._mind?.clearPulses();
    }
    this.syncRenderParams(false);
    this.emitLifecycleUpdate(true);
  }

  /** Start or resume timeline playback through birth, growth, prime, twilight, death, and optional rebirth. */
  public playLifecycle(): void {
    this.params.lifecycleMode = 'timeline';
    if (this.params.lifeProgress >= 0.992 && !this.params.enableRebirth) {
      this.params.lifeProgress = 0;
      this.reseededThisCycle = false;
      this._mind?.clearPulses();
    }
    this.params.lifeAutoPlay = true;
    this.emitLifecycleUpdate(true);
  }

  /** Pause timeline playback while keeping the scene alive and interactive at the current stage. */
  public pauseLifecycle(): void {
    this.params.lifeAutoPlay = false;
    this.emitLifecycleUpdate(true);
  }

  /** Choose the visual metaphor for twilight & death (`'dissolve'` | `'fade'` | `'collapse'`). */
  public setDeathStyle(style: MindDeathStyle): void {
    this.params.deathStyle = style;
    this.syncRenderParams(false);
    this.emitLifecycleUpdate(true);
  }

  /**
   * Trigger a fresh rebirth into a new generation (`generation + 1`), optionally with a new neural topology seed
   * and a fresh lifetime peak-activity temperament (when `randomizePeakPerLife` is enabled).
   */
  public rebirth(randomizeSeed = true): void {
    this.generation += 1;
    if (randomizeSeed) {
      this.params.seed = (((this.params.seed * 1664525 + 1013904223) >>> 0) % 99999) + 1;
    }
    if (this.params.randomizePeakPerLife) {
      this.params.lifePeakActivity = rollGenerationPeakActivity(
        this.params.seed,
        this.generation,
        this.params.lifePeakActivity
      );
    }
    this.params.lifecycleMode = 'timeline';
    if (this.params.enableRebirth) {
      this.params.lifeProgress = REBIRTH_IGNITE_START;
      this.reseededThisCycle = true;
    } else {
      this.params.lifeProgress = 0;
      this.reseededThisCycle = false;
    }
    this.params.lifeAutoPlay = true;
    this.rebuildMind();
    this.emitLifecycleUpdate(true);
  }

  /** Return a snapshot of the current lifecycle stage, curves, active node count, and generation counter. */
  public getLifecycleState(): LifecycleSnapshot {
    const lc = this._mind
      ? this._mind.getLifecycleEval()
      : evaluateLifecycleState(this.params);
    const totalNodes = this._mind ? this._mind.getTotalNodeCount() : this.params.nodeCount;
    const activeNodes = this._mind ? this._mind.getActiveNodeCount() : totalNodes;
    return buildLifecycleSnapshot(this.params, lc, this.generation, activeNodes, totalNodes);
  }

  private emitLifecycleUpdate(force = false): void {
    if (!this.onLifecycleUpdate) return;
    const snap = this.getLifecycleState();
    const key = [
      snap.mode,
      snap.stage,
      Math.round(snap.progress * 1000),
      Math.round(snap.growth * 200),
      Math.round(snap.activity * 200),
      Math.round(snap.peakActivity * 100),
      Math.round(snap.aging * 200),
      snap.activeNodes,
      snap.totalNodes,
      snap.deathStyle,
      snap.autoPlay ? 1 : 0,
      snap.enableRebirth ? 1 : 0,
      snap.generation,
    ].join('|');
    if (force || key !== this.lastLifecycleKey) {
      this.lastLifecycleKey = key;
      this.onLifecycleUpdate(snap);
    }
  }

  /**
   * High-level ergonomic parameter update: automatically decides whether a geometry
   * rebuild, recolor, or instant uniform sync is needed.
   */
  public updateParams(patch: Partial<MindParams>): void {
    const prevMode = this.params.formMode;
    Object.assign(this.params, patch);

    if (patch.formMode && patch.formMode !== prevMode) {
      this.setFormMode(patch.formMode);
      return;
    }

    let needsRebuild = false;
    let needsRecolor = false;
    for (const key of Object.keys(patch) as Array<keyof MindParams>) {
      if (REBUILD_KEYS.has(key)) needsRebuild = true;
      if (RECOLOR_KEYS.has(key)) needsRecolor = true;
    }

    if (needsRebuild) {
      this.rebuildMind();
    }
    this.syncRenderParams(needsRecolor);
    this.emitLifecycleUpdate(false);
  }

  private applyFormModeCamera(mode: MindFormMode): void {
    const { pos, look } = this.getTargetPoseForMode(mode);
    this.controls.enableRotate = mode !== 'plane2d';
    // Pause autoRotate during glide so OrbitControls never fights the camera lerp
    this.controls.autoRotate = false;
    this.camLerpTargetPos.copy(pos);
    this.camLerpTargetLook.copy(look);
    this.camLerpActive = true;
  }

  public rebuildMind(): void {
    if (this._mind) {
      this.scene.remove(this._mind.group);
      this._mind.dispose();
      this._mind = null;
    }
    this._mind = new NeuralMind(this.params);
    this.scene.add(this._mind.group);
  }

  public syncRenderParams(recolor = false): void {
    this.renderer.toneMappingExposure = this.params.exposure;
    this.bloomPass.strength = this.params.bloomStrength;
    this.bloomPass.radius = this.params.bloomRadius;
    this.bloomPass.threshold = this.params.bloomThreshold;

    const is2D = this.params.formMode === 'plane2d';
    this.controls.enableRotate = !is2D;
    this.controls.autoRotate = !is2D && this.params.autoRotate;
    this.controls.autoRotateSpeed = this.params.autoRotateSpeed;

    this._mind?.syncParams(this.params, recolor);
  }

  /** Ignite a dramatic cascading burst of synaptic comet pulses. */
  public triggerThoughtBurst(sparkCount = 14): void {
    this._mind?.triggerThoughtBurst(sparkCount);
  }

  /** Pause the requestAnimationFrame render loop (e.g. when off-screen). */
  public pause(): void {
    if (this.paused) return;
    this.paused = true;
    cancelAnimationFrame(this.rafId);
  }

  /** Resume the requestAnimationFrame render loop after `pause()`. */
  public resume(): void {
    if (!this.paused || this.disposed) return;
    this.paused = false;
    this.lastElapsed = this.clock.getElapsedTime();
    this.animate();
  }

  /** Manually synchronize renderer, camera, and bloom sizes to container dimensions. */
  public resize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, this.pixelRatioCap);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  private onDoubleClick = (): void => {
    this.triggerThoughtBurst();
  };

  private onOrbitStart = (): void => {
    this.isOrbitDragging = true;
    this.camLerpActive = false;
  };

  private onOrbitEnd = (): void => {
    this.isOrbitDragging = false;
  };

  private onPointerMove = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.pointerInside = true;
  };

  private onPointerLeave = (): void => {
    this.pointerInside = false;
  };

  private computeMouseWorldTarget(): THREE.Vector3 | null {
    if (!this.params.enableMouseGravity || !this.pointerInside || this.isOrbitDragging) {
      return null;
    }
    if (this.params.formMode === 'plane2d') {
      this.interactionPlane.set(new THREE.Vector3(0, 0, 1), 0);
    } else {
      this.camera.getWorldDirection(this.camNormal);
      this.interactionPlane.setFromNormalAndCoplanarPoint(this.camNormal, this.controls.target);
    }
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.interactionPlane, this.mouseWorldPos);
    return hit ? this.mouseWorldPos : null;
  }

  private animate = (): void => {
    if (this.paused || this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const elapsed = this.clock.getElapsedTime();
    const dt = elapsed - this.lastElapsed;
    this.lastElapsed = elapsed;

    if (this.camLerpActive) {
      const k = 1.0 - Math.exp(-Math.min(0.05, Math.max(0.001, dt)) * 7.5);
      this.camera.position.lerp(this.camLerpTargetPos, k);
      this.controls.target.lerp(this.camLerpTargetLook, k);
      if (
        this.camera.position.distanceToSquared(this.camLerpTargetPos) < 0.004 &&
        this.controls.target.distanceToSquared(this.camLerpTargetLook) < 0.004
      ) {
        this.camera.position.copy(this.camLerpTargetPos);
        this.controls.target.copy(this.camLerpTargetLook);
        this.camLerpActive = false;
        this.controls.autoRotate = this.params.formMode !== 'plane2d' && this.params.autoRotate;
      }
    }

    this.controls.update();

    // Advance automated lifecycle evolution & seamless void rebirth re-seeding
    if (this.params.lifecycleMode === 'timeline' && this.params.lifeAutoPlay) {
      const safeDt = Math.min(0.05, Math.max(0, dt));
      const duration = Math.max(5, this.params.lifeDuration);
      const prevProgress = this.params.lifeProgress;
      let nextProgress = prevProgress + safeDt / duration;

      if (this.params.enableRebirth) {
        if (
          !this.reseededThisCycle &&
          prevProgress < REBIRTH_RESEED_POINT &&
          nextProgress >= REBIRTH_RESEED_POINT
        ) {
          this.reseededThisCycle = true;
          this.generation += 1;
          this.params.seed = (((this.params.seed * 1664525 + 1013904223) >>> 0) % 99999) + 1;
          if (this.params.randomizePeakPerLife) {
            this.params.lifePeakActivity = rollGenerationPeakActivity(
              this.params.seed,
              this.generation,
              this.params.lifePeakActivity
            );
          }
          this.params.lifeProgress = nextProgress;
          this.rebuildMind();
        }
        if (nextProgress >= 1.0) {
          nextProgress = nextProgress % 1.0;
          this.reseededThisCycle = false;
        }
        this.params.lifeProgress = nextProgress;
      } else {
        if (nextProgress >= 1.0) {
          this.params.lifeProgress = 1.0;
          this.params.lifeAutoPlay = false;
        } else {
          this.params.lifeProgress = nextProgress;
        }
      }
    }

    const mouseTarget = this.computeMouseWorldTarget();
    this._mind?.update(elapsed, dt, this.camera, mouseTarget);

    if (this._mind) {
      const lc = this._mind.getLifecycleEval();
      this.bloomPass.strength = this.params.bloomStrength * lc.bloomScale;
      this.controls.autoRotateSpeed = this.params.autoRotateSpeed * lc.autoRotateScale;
    }

    this.emitLifecycleUpdate(false);
    this.composer.render();
  };

  private onResize = (): void => {
    this.resize();
  };

  /** Cleanly release all WebGL buffers, shaders, listeners, and remove the canvas element. */
  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('dblclick', this.onDoubleClick);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.onPointerLeave);
    this.controls.removeEventListener('start', this.onOrbitStart);
    this.controls.removeEventListener('end', this.onOrbitEnd);

    if (this._mind) {
      this.scene.remove(this._mind.group);
      this._mind.dispose();
      this._mind = null;
    }
    this.skyGeo?.dispose();
    this.skyMat?.dispose();
    this.starGeo?.dispose();
    this.starMat?.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/**
 * Factory helper to mount an interactive Thinking Mind visualization into any DOM element.
 *
 * @example
 * ```ts
 * import { createThinkingMind } from 'thinking-mind-anime';
 *
 * const mind = createThinkingMind(document.getElementById('app')!, {
 *   formMode: 'brain',
 *   colorTheme: 'emeraldCosmic',
 * });
 * ```
 */
export function createThinkingMind(
  container: HTMLElement,
  options?: ThinkingMindOptions
): ThinkingMindScene {
  return new ThinkingMindScene(container, options);
}

/** Backwards-compatible alias for `ThinkingMindScene`. */
export const NeuralMindScene = ThinkingMindScene;
