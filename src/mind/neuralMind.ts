import * as THREE from 'three';
import { buildStableDelaunayEdges } from '../math/delaunay2d';
import { clamp, NoiseField, SeededRandom, smoothstep } from '../math/random';
import { ColorTheme, MindParams } from '../types';
import { createLifecycleEval, evaluateLifecycleState, LifecycleEval } from './lifecycle';

interface MindNode {
  embryoPos: THREE.Vector3;
  basePos: THREE.Vector3;
  livePos: THREE.Vector3;
  gravityOffset: THREE.Vector3;
  driftDir: THREE.Vector3;
  normPos: THREE.Vector3;
  radialDepth: number;
  seed: number;
  birthOrder: number;
  deathOrder: number;
  vitality: number;
  phaseX: number;
  phaseY: number;
  phaseZ: number;
  speedScale: number;
  ampScale: number;
  baseColor: THREE.Color;
  size: number;
  excitation: number;
  refractory: number;
}

interface ActivePulse {
  fromIdx: number;
  toIdx: number;
  progress: number;
  speed: number;
  hopsLeft: number;
  splitBudget: number;
  isLongPath: boolean;
  tailMaxLen: number;
  history: number[];
  color: THREE.Color;
  draining: boolean;
  drainDist: number;
}

const MAX_EDGES = 6500;
const MAX_PULSES = 220;
const MAX_HISTORY_NODES = 7;

// Pre-allocated capacity for silky camera-facing tapered comet ribbons
const MAX_RIBBON_VERTS = 16000;
const MAX_RIBBON_INDICES = 42000;
const TRAIL_POOL_CAP = 128;

function getSafePixelRatio(): number {
  return typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
}

function evaluateNodeColor(
  normPos: THREE.Vector3,
  radialDepth: number,
  seed: number,
  theme: ColorTheme,
  goldRatio: number,
  out: THREE.Color
): THREE.Color {
  if (theme === 'auroraCyber') {
    const xT = clamp(normPos.x * 0.5 + 0.5, 0, 1);
    const coral = new THREE.Color('#ff8c58');
    const amber = new THREE.Color('#ffc06e');
    const violet = new THREE.Color('#b566ff');
    const cyan = new THREE.Color('#36dcff');
    const ice = new THREE.Color('#66a6ff');

    if (xT < 0.48) {
      out.copy(coral).lerp(amber, seed * 0.45).lerp(violet, smoothstep(0.18, 0.48, xT));
    } else {
      out.copy(violet).lerp(cyan, smoothstep(0.48, 0.82, xT)).lerp(ice, seed * 0.35);
    }
    if (radialDepth < 0.45) {
      out.lerp(new THREE.Color('#ffe8c4'), (0.45 - radialDepth) * 0.55);
    }
    return out;
  }

  if (theme === 'quantumCyan') {
    const core = new THREE.Color('#7cfaff');
    const cyan = new THREE.Color('#22c7ff');
    const cobalt = new THREE.Color('#3b78ff');
    const indigo = new THREE.Color('#8a6bff');
    const gold = new THREE.Color('#ffe088');

    if (seed < goldRatio * 0.35) {
      out.copy(gold).lerp(core, 0.3);
      return out;
    }
    out.copy(core).lerp(cyan, clamp(radialDepth * 1.1, 0, 1));
    out.lerp(cobalt, smoothstep(0.45, 0.95, radialDepth));
    out.lerp(indigo, clamp((normPos.y * 0.5 + 0.5) * 0.55 + (seed - 0.5) * 0.4, 0, 1) * 0.65);
    return out;
  }

  const emerald = new THREE.Color('#14e69b');
  const gold = new THREE.Color('#ffd361');
  const cyan = new THREE.Color('#28cffc');
  const blue = new THREE.Color('#4a7cff');
  const violet = new THREE.Color('#a454fc');
  const lavender = new THREE.Color('#d69cff');

  const isGoldSpark = seed > 1.0 - goldRatio * (radialDepth < 0.55 ? 0.95 : 0.42);
  if (isGoldSpark) {
    out.copy(gold).lerp(radialDepth < 0.5 ? emerald : lavender, 0.22);
    return out;
  }

  if (radialDepth < 0.58) {
    out.copy(emerald).lerp(cyan, smoothstep(0.15, 0.58, radialDepth));
  } else {
    out.copy(cyan).lerp(blue, smoothstep(0.55, 0.88, radialDepth));
  }

  const cortexViolet = clamp(
    (normPos.y * 0.5 + 0.5) * 0.52 + Math.abs(normPos.z) * 0.28 + (seed - 0.4) * 0.45,
    0,
    1
  );
  out.lerp(violet, smoothstep(0.42, 0.96, radialDepth) * cortexViolet * 0.78);
  if (normPos.y > 0.35 && seed > 0.66) {
    out.lerp(lavender, 0.38);
  }
  return out;
}

function getLongPulseTint(theme: ColorTheme, baseColor: THREE.Color): THREE.Color {
  if (theme === 'auroraCyber') {
    return baseColor.clone().lerp(new THREE.Color('#ffe29a'), 0.48);
  }
  if (theme === 'quantumCyan') {
    return baseColor.clone().lerp(new THREE.Color('#96f8ff'), 0.52);
  }
  return baseColor.clone().lerp(new THREE.Color('#ffe48a'), 0.46);
}

function sculptBrainPoint(
  ux: number,
  uy: number,
  uz: number,
  rFrac: number,
  params: MindParams,
  noise: NoiseField
): { pos: THREE.Vector3; normPos: THREE.Vector3 } {
  const s = clamp(params.brainSculpt, 0, 1);

  let dx = ux;
  let dy = uy >= 0 ? uy : uy * THREE.MathUtils.lerp(0.52, 0.68, s);
  let dz = uz;

  if (s > 0.001) {
    const frontalTaper = 1.0 - 0.18 * Math.pow(Math.max(0, uz), 1.5) * s;
    const temporalFullness =
      1.0 +
      0.14 *
        Math.exp(-Math.pow((uz + 0.08) / 0.42, 2)) *
        Math.exp(-Math.pow((uy + 0.12) / 0.55, 2)) *
        s;
    const occipitalTaper = 1.0 - 0.12 * Math.pow(Math.max(0, -uz - 0.35), 1.4) * s;
    dx *= frontalTaper * temporalFullness * occipitalTaper;

    const crownLift = 0.1 * Math.exp(-Math.pow((uz + 0.15) / 0.55, 2)) * Math.max(0, uy) * s;
    const orbitalLift = 0.24 * Math.max(0, uz - 0.15) * Math.max(0, -uy) * s;
    const cerebellumLobe =
      -0.16 *
      Math.exp(-Math.pow((uz + 0.55) / 0.32, 2)) *
      Math.exp(-Math.pow((uy + 0.52) / 0.35, 2)) *
      Math.exp(-Math.pow(ux / 0.62, 2)) *
      s;
    dy += crownLift + orbitalLift + cerebellumLobe;

    const absX = Math.abs(ux);
    const fissureMask =
      Math.exp(-Math.pow(absX / 0.19, 2)) *
      smoothstep(-0.32, 0.22, uy) *
      smoothstep(0.25, 0.85, rFrac);
    const fissureDepth = params.hemisphereGap * s * fissureMask;
    dy -= fissureDepth * 0.42;
    const hemiPush =
      Math.sign(ux || 1) * 0.065 * params.hemisphereGap * s * smoothstep(0.02, 0.35, absX);
    dx += hemiPush;
  }

  let foldMod = 1.0;
  if (params.corticalFolds > 0.001 && rFrac > 0.45) {
    const n1 = noise.noise3D(ux * 3.1 + 1.4, uy * 3.1 - 0.8, uz * 3.1 + 2.2);
    const n2 = noise.noise3D(ux * 5.8 - 2.1, uy * 5.8 + 1.9, uz * 5.8 - 1.3);
    const ridge = 1.0 - Math.abs(n1 * 0.72 + n2 * 0.28);
    const shellWeight = smoothstep(0.45, 0.92, rFrac);
    foldMod = 1.0 + (ridge - 0.58) * params.corticalFolds * shellWeight * 0.85;
  }

  const sx = dx * rFrac * foldMod * params.scaleX;
  const sy = dy * rFrac * foldMod * params.scaleY;
  const sz = dz * rFrac * foldMod * params.scaleZ;

  return {
    pos: new THREE.Vector3(sx, sy, sz),
    normPos: new THREE.Vector3(
      clamp(sx / Math.max(1, params.scaleX), -1, 1),
      clamp(sy / Math.max(1, params.scaleY), -1, 1),
      clamp(sz / Math.max(1, params.scaleZ), -1, 1)
    ),
  };
}

/**
 * Multi-Mode Neural Thought Constellation (`'brain'` | `'sphere'` | `'plane2d'`):
 * - Stable, zero-crossing, acute-free 2D Delaunay triangulation in 2D mode
 * - Acute-guarded 3D `particles.js` spatial-hashed web in Brain & Sphere modes
 * - Silky camera-facing tapered comet-ribbon pulse tails with corner rounding,
 *   branching splits, biological refractory period, and fast long-path steering
 */
export class NeuralMind {
  public readonly group = new THREE.Group();

  private nodes: MindNode[] = [];
  private stable2DEdges: Array<[number, number]> = [];
  private stable2DRestLens: Float32Array = new Float32Array(0);
  private params: MindParams;
  private rng: SeededRandom;

  private nodePositions: Float32Array;
  private nodeColors: Float32Array;
  private nodeExcite: Float32Array;
  private nodeVitality: Float32Array;
  private nodeGeo: THREE.BufferGeometry;
  private nodeMat: THREE.ShaderMaterial;

  private lifecycleEval: LifecycleEval = createLifecycleEval();
  private aliveIndices: Int32Array;
  private aliveCount = 0;
  private visibleNodeCount = 0;
  private prevBirthThresh = -1;
  private surgeAccum = 0;
  private baseAuraScale = 1;
  private wavePhase = 0;
  private breathPhase = 0;
  private twinklePhase = 0;
  private dustPhase = 0;

  private linePositions: Float32Array;
  private lineColors: Float32Array;
  private lineAlphas: Float32Array;
  private lineGeo: THREE.BufferGeometry;
  private lineMat: THREE.ShaderMaterial;

  // Silky camera-facing tapered comet ribbons + crisp leading photon sparks
  private pulses: ActivePulse[] = [];
  private pulseSpawnAccum = 0;

  private ribbonPositions: Float32Array;
  private ribbonColors: Float32Array;
  private ribbonAlong: Float32Array;
  private ribbonAcross: Float32Array;
  private ribbonStrength: Float32Array;
  private ribbonIndices: Uint32Array;
  private ribbonGeo: THREE.BufferGeometry;
  private ribbonMat: THREE.ShaderMaterial;

  private headPositions: Float32Array;
  private headColors: Float32Array;
  private headSizes: Float32Array;
  private headGeo: THREE.BufferGeometry;
  private headMat: THREE.ShaderMaterial;

  private dustGeo: THREE.BufferGeometry;
  private dustMat: THREE.ShaderMaterial;

  private auraGeo: THREE.PlaneGeometry;
  private auraMat: THREE.ShaderMaterial;
  private auraMesh: THREE.Mesh;

  private smoothCursorPos = new THREE.Vector3();
  private cursorWeight = 0;
  private mouseSparkCooldown = 0;
  private tmpDesiredOffset = new THREE.Vector3();
  private tmpDelta = new THREE.Vector3();
  private tmpDirIn = new THREE.Vector3();
  private tmpDirOut = new THREE.Vector3();
  private tmpHeadPos = new THREE.Vector3();
  private tmpTangent = new THREE.Vector3();
  private tmpView = new THREE.Vector3();
  private tmpSide = new THREE.Vector3();
  private tmpWhite = new THREE.Color('#fffdf4');

  // Pre-allocated Vector3 pools for zero-GC Chaikin corner rounding on the 60fps hot path
  private rawTrail: THREE.Vector3[] = Array.from({ length: TRAIL_POOL_CAP }, () => new THREE.Vector3());
  private smoothTrailA: THREE.Vector3[] = Array.from({ length: TRAIL_POOL_CAP }, () => new THREE.Vector3());
  private smoothTrailB: THREE.Vector3[] = Array.from({ length: TRAIL_POOL_CAP }, () => new THREE.Vector3());

  private cellMap = new Map<number, number[]>();
  private adjacency: number[][] = [];
  private connCounts: Uint8Array;

  constructor(params: MindParams) {
    this.params = params;
    this.rng = new SeededRandom(params.seed + 173);
    const noise = new NoiseField(params.seed + 8831);

    this.populateNodes(params, noise);
    this.normalizeNodeOrders();

    const nCount = this.nodes.length;
    this.connCounts = new Uint8Array(nCount);
    this.adjacency = Array.from({ length: nCount }, () => []);
    this.aliveIndices = new Int32Array(nCount);

    // Build stable, zero-crossing, acute-free 2D Delaunay mesh for plane2d mode
    if (params.formMode === 'plane2d') {
      const pts2D = this.nodes.map((n) => ({ x: n.basePos.x, y: n.basePos.y }));
      // Generous max edge length keeps inner cells complete while pruning long outer convex-hull chords
      const maxDelaunayEdge = Math.max(2.3, params.connectDist * 1.48);
      this.stable2DEdges = buildStableDelaunayEdges(pts2D, maxDelaunayEdge, 19);
      this.stable2DRestLens = new Float32Array(this.stable2DEdges.length);
      for (let e = 0; e < this.stable2DEdges.length; e++) {
        const [a, b] = this.stable2DEdges[e];
        this.stable2DRestLens[e] = this.nodes[a].basePos.distanceTo(this.nodes[b].basePos);
      }
    }

    // 1. Synaptic Nodes
    this.nodePositions = new Float32Array(nCount * 3);
    this.nodeColors = new Float32Array(nCount * 3);
    this.nodeExcite = new Float32Array(nCount);
    this.nodeVitality = new Float32Array(nCount);
    const nodeSizes = new Float32Array(nCount);
    const nodeSeeds = new Float32Array(nCount);

    for (let i = 0; i < nCount; i++) {
      const n = this.nodes[i];
      this.nodePositions[i * 3] = n.basePos.x;
      this.nodePositions[i * 3 + 1] = n.basePos.y;
      this.nodePositions[i * 3 + 2] = n.basePos.z;
      this.nodeColors[i * 3] = n.baseColor.r;
      this.nodeColors[i * 3 + 1] = n.baseColor.g;
      this.nodeColors[i * 3 + 2] = n.baseColor.b;
      this.nodeVitality[i] = 1.0;
      nodeSizes[i] = n.size;
      nodeSeeds[i] = n.seed;
    }

    this.nodeGeo = new THREE.BufferGeometry();
    this.nodeGeo.setAttribute('position', new THREE.BufferAttribute(this.nodePositions, 3));
    this.nodeGeo.setAttribute('aColor', new THREE.BufferAttribute(this.nodeColors, 3));
    this.nodeGeo.setAttribute('aSize', new THREE.BufferAttribute(nodeSizes, 1));
    this.nodeGeo.setAttribute('aSeed', new THREE.BufferAttribute(nodeSeeds, 1));
    this.nodeGeo.setAttribute('aExcite', new THREE.BufferAttribute(this.nodeExcite, 1));
    this.nodeGeo.setAttribute('aVitality', new THREE.BufferAttribute(this.nodeVitality, 1));

    this.nodeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: getSafePixelRatio() },
        uSizeScale: { value: params.nodeSize },
        uBrightness: { value: 1.0 },
        uDesaturate: { value: 0.0 },
        uYouthTint: { value: 0.0 },
        uTwilightTint: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aSeed;
        attribute float aExcite;
        attribute float aVitality;

        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uSizeScale;

        varying vec3 vColor;
        varying float vTwinkle;
        varying float vExcite;
        varying float vVitality;

        void main() {
          vColor = aColor;
          vExcite = aExcite;
          vVitality = aVitality;
          if (aVitality <= 0.002) {
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          vTwinkle = 0.72 + 0.28 * sin(uTime * (1.3 + aSeed * 1.9) + aSeed * 23.7);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float lifeScale = 0.36 + 0.64 * smoothstep(0.0, 0.45, aVitality);
          float pulseGrow = 1.0 + aExcite * 0.92;
          gl_PointSize = aSize * uSizeScale * lifeScale * pulseGrow * uPixelRatio * (18.5 / max(1.0, -mvPos.z));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uBrightness;
        uniform float uDesaturate;
        uniform float uYouthTint;
        uniform float uTwilightTint;

        varying vec3 vColor;
        varying float vTwinkle;
        varying float vExcite;
        varying float vVitality;

        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;

          float core = exp(-d * d * 28.0);
          float halo = smoothstep(0.5, 0.0, d);
          float alpha = (core * 0.96 + halo * halo * 0.50) * (vTwinkle + vExcite * 0.65) * vVitality * uBrightness;
          vec3 baseCol = vColor;
          baseCol = mix(baseCol, vec3(0.68, 0.98, 0.94), uYouthTint * 0.48);
          float lum = dot(baseCol, vec3(0.299, 0.587, 0.114));
          baseCol = mix(baseCol, vec3(lum), uDesaturate);
          baseCol = mix(baseCol, vec3(0.42, 0.54, 0.74) * (0.45 + 0.55 * lum), uTwilightTint * 0.58);

          vec3 col = mix(baseCol, vec3(1.0, 0.98, 0.92), clamp(core * 0.62 + vExcite * 0.48, 0.0, 1.0));
          col *= (1.0 + vExcite * 0.9) * mix(0.62, 1.0, vVitality) * max(0.35, uBrightness);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const nodePoints = new THREE.Points(this.nodeGeo, this.nodeMat);
    nodePoints.frustumCulled = false;
    this.group.add(nodePoints);

    // 2. Topological Web LineSegments (Delaunay stable mesh in 2D; spatial-hashed acute-guarded in 3D)
    this.linePositions = new Float32Array(MAX_EDGES * 2 * 3);
    this.lineColors = new Float32Array(MAX_EDGES * 2 * 3);
    this.lineAlphas = new Float32Array(MAX_EDGES * 2);

    this.lineGeo = new THREE.BufferGeometry();
    this.lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3));
    this.lineGeo.setAttribute('aColor', new THREE.BufferAttribute(this.lineColors, 3));
    this.lineGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.lineAlphas, 1));
    this.lineGeo.setDrawRange(0, 0);

    this.lineMat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: params.lineOpacity },
        uDesaturate: { value: 0.0 },
        uYouthTint: { value: 0.0 },
        uTwilightTint: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform float uDesaturate;
        uniform float uYouthTint;
        uniform float uTwilightTint;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec3 col = mix(vColor, vec3(0.66, 0.96, 0.92), uYouthTint * 0.42);
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col, vec3(lum), uDesaturate);
          col = mix(col, vec3(0.38, 0.50, 0.72) * (0.42 + 0.58 * lum), uTwilightTint * 0.60);
          gl_FragColor = vec4(col, clamp(vAlpha * uOpacity, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const topoLines = new THREE.LineSegments(this.lineGeo, this.lineMat);
    topoLines.frustumCulled = false;
    this.group.add(topoLines);

    // 3. Silky Camera-Facing Tapered Comet Ribbon Mesh (true comet tail: plump luminous head -> feathery vanishing wisp!)
    this.ribbonPositions = new Float32Array(MAX_RIBBON_VERTS * 3);
    this.ribbonColors = new Float32Array(MAX_RIBBON_VERTS * 3);
    this.ribbonAlong = new Float32Array(MAX_RIBBON_VERTS);
    this.ribbonAcross = new Float32Array(MAX_RIBBON_VERTS);
    this.ribbonStrength = new Float32Array(MAX_RIBBON_VERTS);
    this.ribbonIndices = new Uint32Array(MAX_RIBBON_INDICES);

    this.ribbonGeo = new THREE.BufferGeometry();
    this.ribbonGeo.setAttribute('position', new THREE.BufferAttribute(this.ribbonPositions, 3));
    this.ribbonGeo.setAttribute('aColor', new THREE.BufferAttribute(this.ribbonColors, 3));
    this.ribbonGeo.setAttribute('aAlong', new THREE.BufferAttribute(this.ribbonAlong, 1));
    this.ribbonGeo.setAttribute('aAcross', new THREE.BufferAttribute(this.ribbonAcross, 1));
    this.ribbonGeo.setAttribute('aStrength', new THREE.BufferAttribute(this.ribbonStrength, 1));
    this.ribbonGeo.setIndex(new THREE.BufferAttribute(this.ribbonIndices, 1));
    this.ribbonGeo.setDrawRange(0, 0);

    this.ribbonMat = new THREE.ShaderMaterial({
      uniforms: {
        uIntensity: { value: params.pulseIntensity },
        uDesaturate: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aAlong;
        attribute float aAcross;
        attribute float aStrength;

        varying vec3 vColor;
        varying float vAlong;
        varying float vAcross;
        varying float vStrength;

        void main() {
          vColor = aColor;
          vAlong = aAlong;
          vAcross = aAcross;
          vStrength = aStrength;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity;
        uniform float uDesaturate;

        varying vec3 vColor;
        varying float vAlong;
        varying float vAcross;
        varying float vStrength;

        void main() {
          float across = abs(vAcross);
          if (across >= 1.0) discard;

          // Sleek aerodynamic comet plasma profile: crisp pinpoint spine + airy ethereal mist!
          float coreTightness = mix(17.5, 6.5, vAlong);
          float coreSpine = exp(-across * across * coreTightness);
          float featherHalo = pow(max(0.0, 1.0 - across), 2.55);

          // Long silky exponential comet tail falloff from blazing nose (0) to wispy stardust fade (1)
          float tailFade = pow(max(0.0, 1.0 - vAlong), 2.35);
          float noseRound = smoothstep(0.0, 0.022, vAlong + (1.0 - across) * 0.028);

          float alpha =
            (coreSpine * 0.88 + featherHalo * 0.28) *
            tailFade *
            noseRound *
            vStrength;

          // Blazing white-hot head -> rich pulse hue -> wispy vanishing tail
          vec3 whiteHot = vec3(1.0, 0.99, 0.94);
          float hotMix = pow(max(0.0, 1.0 - vAlong), 4.0) * (0.38 + 0.62 * coreSpine);
          vec3 baseCol = vColor;
          float lum = dot(baseCol, vec3(0.299, 0.587, 0.114));
          baseCol = mix(baseCol, mix(vec3(lum), vec3(0.76, 0.84, 0.96) * lum, 0.45), uDesaturate * 0.72);
          vec3 col = mix(baseCol, whiteHot, clamp(hotMix, 0.0, 0.90));

          gl_FragColor = vec4(col * uIntensity, clamp(alpha * uIntensity, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const cometRibbonMesh = new THREE.Mesh(this.ribbonGeo, this.ribbonMat);
    cometRibbonMesh.frustumCulled = false;
    this.group.add(cometRibbonMesh);

    // 4. Blazing Comet Head Core Sparks
    this.headPositions = new Float32Array(MAX_PULSES * 3);
    this.headColors = new Float32Array(MAX_PULSES * 3);
    this.headSizes = new Float32Array(MAX_PULSES);

    this.headGeo = new THREE.BufferGeometry();
    this.headGeo.setAttribute('position', new THREE.BufferAttribute(this.headPositions, 3));
    this.headGeo.setAttribute('aColor', new THREE.BufferAttribute(this.headColors, 3));
    this.headGeo.setAttribute('aSize', new THREE.BufferAttribute(this.headSizes, 1));
    this.headGeo.setDrawRange(0, 0);

    this.headMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: getSafePixelRatio() },
        uIntensity: { value: params.pulseIntensity },
        uDesaturate: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uPixelRatio;
        varying vec3 vColor;

        void main() {
          vColor = aColor;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (18.5 / max(1.0, -mvPos.z));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity;
        uniform float uDesaturate;
        varying vec3 vColor;

        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float core = exp(-d * d * 26.0);
          float halo = smoothstep(0.5, 0.0, d);
          float lum = dot(vColor, vec3(0.299, 0.587, 0.114));
          vec3 baseCol = mix(vColor, vec3(0.78, 0.86, 0.98) * lum, uDesaturate * 0.65);
          vec3 col = mix(baseCol, vec3(1.0, 0.99, 0.95), core * 0.88) * uIntensity;
          float alpha = (core * 0.98 + halo * halo * 0.48) * min(1.0, uIntensity * 1.15);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const headPoints = new THREE.Points(this.headGeo, this.headMat);
    headPoints.frustumCulled = false;
    this.group.add(headPoints);

    // 5. Mode-Matched Ethereal Stardust Mist
    const { geo: dustGeo, mat: dustMat } = this.buildDustMist(params, noise);
    this.dustGeo = dustGeo;
    this.dustMat = dustMat;
    this.group.add(new THREE.Points(this.dustGeo, this.dustMat));

    // 6. Soft Internal Deep-Thought Ambient Aura
    this.auraGeo = new THREE.PlaneGeometry(1, 1);
    this.auraMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: params.innerCoreGlow },
        uColorInner: { value: new THREE.Color('#18d99a') },
        uColorOuter: { value: new THREE.Color('#5a48cc') },
        uDesaturate: { value: 0.0 },
        uRebirthGlow: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        uniform float uDesaturate;
        uniform float uRebirthGlow;
        varying vec2 vUv;

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;

          float breath = 0.90 + 0.10 * sin(uTime * 0.95);
          float inner = exp(-r * r * 6.5);
          float outer = pow(max(0.0, 1.0 - r), 2.5);
          vec3 col = mix(uColorOuter, uColorInner, clamp(inner * 1.4, 0.0, 1.0));
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col, vec3(0.45, 0.56, 0.76) * lum, uDesaturate * 0.75);
          col = mix(col, vec3(0.62, 0.99, 0.92), uRebirthGlow * 0.75);
          float alpha = (inner * 0.28 + outer * 0.14) * breath * uIntensity;
          gl_FragColor = vec4(col * alpha, clamp(alpha, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.auraMesh = new THREE.Mesh(this.auraGeo, this.auraMat);
    this.baseAuraScale =
      params.formMode === 'plane2d'
        ? 16.5
        : params.formMode === 'sphere'
          ? params.sphereRadius * 1.95
          : Math.max(params.scaleX, params.scaleZ) * 1.55;
    this.auraMesh.scale.setScalar(this.baseAuraScale);
    if (params.formMode === 'plane2d') {
      this.auraMesh.position.z = -0.3;
    }
    this.group.add(this.auraMesh);

    this.updateAuraThemeColors();
    this.update(0, 0.016, new THREE.PerspectiveCamera(), null);
    if (this.lifecycleEval.pulseRateScale > 0.15) {
      this.triggerThoughtBurst(6);
    }
  }

  private populateNodes(params: MindParams, noise: NoiseField): void {
    const totalNodes = Math.max(60, Math.round(params.nodeCount));
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    if (params.formMode === 'plane2d') {
      // Poisson-spaced + Lloyd-relaxed 2D distribution -> clean, balanced, near-equilateral Delaunay triangles!
      const halfW = 11.8;
      const halfH = 6.7;
      const area = Math.PI * halfW * halfH;
      const idealSpacing = Math.sqrt(area / totalNodes);
      const minDist = idealSpacing * 0.72;
      const minDistSq = minDist * minDist;

      const raw2D: Array<{ x: number; y: number }> = [];
      let attempts = 0;
      const maxAttempts = totalNodes * 18;

      while (raw2D.length < totalNodes && attempts < maxAttempts) {
        attempts++;
        const idx = raw2D.length;
        // Blend quasi-Vogel fill with organic Poisson dart throwing for natural non-grid beauty
        let x: number;
        let y: number;
        if (attempts < totalNodes * 2) {
          const u = (idx + 0.5) / totalNodes;
          const rNorm = Math.pow(u, 0.51) * (0.94 + 0.1 * this.rng.next());
          const theta = idx * goldenAngle + this.rng.range(-0.28, 0.28);
          const rimWave = 1.0 + 0.1 * noise.noise2D(Math.cos(theta) * 1.9, Math.sin(theta) * 1.9);
          x = Math.cos(theta) * rNorm * halfW * rimWave;
          y = Math.sin(theta) * rNorm * halfH * rimWave;
        } else {
          const theta = this.rng.range(0, Math.PI * 2);
          const rNorm = Math.sqrt(this.rng.next());
          const rimWave = 1.0 + 0.1 * noise.noise2D(Math.cos(theta) * 1.9, Math.sin(theta) * 1.9);
          x = Math.cos(theta) * rNorm * halfW * rimWave;
          y = Math.sin(theta) * rNorm * halfH * rimWave;
        }

        let tooClose = false;
        for (let j = 0; j < raw2D.length; j++) {
          const dx = raw2D[j].x - x;
          const dy = raw2D[j].y - y;
          if (dx * dx + dy * dy < minDistSq) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose) {
          raw2D.push({ x, y });
        }
      }

      // 3 fast repulsion relaxation sweeps to equalize cell spacing & guarantee clean triangle angles!
      const repulseR = idealSpacing * 0.96;
      const repulseRSq = repulseR * repulseR;
      const dispX = new Float32Array(raw2D.length);
      const dispY = new Float32Array(raw2D.length);

      for (let iter = 0; iter < 3; iter++) {
        dispX.fill(0);
        dispY.fill(0);
        for (let i = 0; i < raw2D.length; i++) {
          for (let j = i + 1; j < raw2D.length; j++) {
            const dx = raw2D[i].x - raw2D[j].x;
            const dy = raw2D[i].y - raw2D[j].y;
            const dSq = dx * dx + dy * dy;
            if (dSq < repulseRSq && dSq > 1e-5) {
              const d = Math.sqrt(dSq);
              const push = ((repulseR - d) / d) * 0.24;
              dispX[i] += dx * push;
              dispY[i] += dy * push;
              dispX[j] -= dx * push;
              dispY[j] -= dy * push;
            }
          }
        }
        for (let i = 0; i < raw2D.length; i++) {
          raw2D[i].x = clamp(raw2D[i].x + dispX[i], -halfW * 1.08, halfW * 1.08);
          raw2D[i].y = clamp(raw2D[i].y + dispY[i], -halfH * 1.08, halfH * 1.08);
        }
      }

      for (let i = 0; i < raw2D.length; i++) {
        const { x, y } = raw2D[i];
        const pos = new THREE.Vector3(x, y, 0);
        const embryoPos = new THREE.Vector3(x * 0.86, y * 0.86, 0);
        const normPos = new THREE.Vector3(clamp(x / halfW, -1, 1), clamp(y / halfH, -1, 1), 0);
        const radialDepth = clamp(Math.hypot(normPos.x, normPos.y), 0, 1);
        const seed = this.rng.next();
        const baseColor = evaluateNodeColor(
          normPos,
          radialDepth,
          seed,
          params.colorTheme,
          params.goldAccentRatio,
          new THREE.Color()
        );

        const len2 = Math.hypot(x, y);
        const rx = len2 > 1e-4 ? x / len2 : Math.cos(seed * Math.PI * 2);
        const ry = len2 > 1e-4 ? y / len2 : Math.sin(seed * Math.PI * 2);
        const driftDir = new THREE.Vector3(
          rx + this.rng.range(-0.28, 0.28),
          ry + this.rng.range(-0.28, 0.28),
          0
        ).normalize();
        const birthOrder = clamp(radialDepth * 0.78 + this.rng.next() * 0.26 - 0.06, 0, 1);
        const deathOrder = clamp((1.0 - radialDepth) * 0.72 + this.rng.next() * 0.3, 0, 1);

        this.nodes.push({
          embryoPos,
          basePos: pos.clone(),
          livePos: pos,
          gravityOffset: new THREE.Vector3(),
          driftDir,
          normPos,
          radialDepth,
          seed,
          birthOrder,
          deathOrder,
          vitality: 1,
          phaseX: this.rng.range(0, Math.PI * 2),
          phaseY: this.rng.range(0, Math.PI * 2),
          phaseZ: 0,
          speedScale: this.rng.range(0.7, 1.3),
          ampScale: this.rng.range(0.7, 1.2),
          baseColor,
          size: this.rng.range(3.6, 8.2),
          excitation: 0,
          refractory: 0,
        });
      }
      return;
    }

    const innerCount = Math.round(totalNodes * clamp(params.innerNodeRatio, 0, 0.7));
    const outerCount = totalNodes - innerCount;

    if (params.formMode === 'sphere') {
      const R = params.sphereRadius;

      for (let i = 0; i < outerCount; i++) {
        const u = (i + 0.5) / Math.max(1, outerCount);
        const uy = 1.0 - 2.0 * u;
        const radXY = Math.sqrt(Math.max(0, 1.0 - uy * uy));
        const az = i * goldenAngle + this.rng.range(-0.14, 0.14);
        const ux = Math.cos(az) * radXY;
        const uz = Math.sin(az) * radXY;

        const rFrac = 0.91 + 0.11 * Math.pow(this.rng.next(), 0.6);
        const pos = new THREE.Vector3(ux * R * rFrac, uy * R * rFrac, uz * R * rFrac);
        const embryoPos = pos.clone().multiplyScalar(0.86 + this.rng.range(-0.06, 0.06));
        const normPos = new THREE.Vector3(ux * rFrac, uy * rFrac, uz * rFrac);

        const seed = this.rng.next();
        const baseColor = evaluateNodeColor(
          normPos,
          rFrac,
          seed,
          params.colorTheme,
          params.goldAccentRatio,
          new THREE.Color()
        );

        const driftDir = new THREE.Vector3(
          ux + this.rng.range(-0.28, 0.28),
          uy + 0.36 + this.rng.range(-0.22, 0.25),
          uz + this.rng.range(-0.28, 0.28)
        ).normalize();
        const birthOrder = clamp(0.26 + (uy * 0.5 + 0.5) * 0.18 + this.rng.next() * 0.56, 0.22, 1);
        const deathOrder = clamp((1.0 - (uy * 0.5 + 0.5)) * 0.18 + this.rng.next() * 0.54, 0, 0.72);

        this.nodes.push({
          embryoPos,
          basePos: pos.clone(),
          livePos: pos,
          gravityOffset: new THREE.Vector3(),
          driftDir,
          normPos,
          radialDepth: rFrac,
          seed,
          birthOrder,
          deathOrder,
          vitality: 1,
          phaseX: this.rng.range(0, Math.PI * 2),
          phaseY: this.rng.range(0, Math.PI * 2),
          phaseZ: this.rng.range(0, Math.PI * 2),
          speedScale: this.rng.range(0.7, 1.35),
          ampScale: this.rng.range(0.65, 1.25),
          baseColor,
          size: this.rng.range(3.4, 8.0),
          excitation: 0,
          refractory: 0,
        });
      }

      for (let i = 0; i < innerCount; i++) {
        const u = this.rng.next();
        const v = this.rng.next();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const ux = Math.sin(phi) * Math.cos(theta);
        const uy = Math.cos(phi);
        const uz = Math.sin(phi) * Math.sin(theta);

        const rFrac = 0.14 + 0.68 * Math.pow(this.rng.next(), 0.55);
        const pos = new THREE.Vector3(ux * R * rFrac, uy * R * rFrac, uz * R * rFrac);
        const embryoPos = pos.clone().multiplyScalar(0.88);
        const normPos = new THREE.Vector3(ux * rFrac, uy * rFrac, uz * rFrac);

        const seed = this.rng.next();
        const baseColor = evaluateNodeColor(
          normPos,
          rFrac,
          seed,
          params.colorTheme,
          params.goldAccentRatio,
          new THREE.Color()
        );

        const driftDir = new THREE.Vector3(
          ux + this.rng.range(-0.32, 0.32),
          uy + 0.42 + this.rng.range(-0.22, 0.25),
          uz + this.rng.range(-0.32, 0.32)
        ).normalize();
        const birthOrder = clamp((rFrac - 0.14) * 0.52 + this.rng.next() * 0.16, 0, 0.62);
        const deathOrder = clamp(0.48 + (1.0 - rFrac) * 0.34 + this.rng.next() * 0.24, 0.45, 1);

        this.nodes.push({
          embryoPos,
          basePos: pos.clone(),
          livePos: pos,
          gravityOffset: new THREE.Vector3(),
          driftDir,
          normPos,
          radialDepth: rFrac,
          seed,
          birthOrder,
          deathOrder,
          vitality: 1,
          phaseX: this.rng.range(0, Math.PI * 2),
          phaseY: this.rng.range(0, Math.PI * 2),
          phaseZ: this.rng.range(0, Math.PI * 2),
          speedScale: this.rng.range(0.65, 1.25),
          ampScale: this.rng.range(0.55, 1.15),
          baseColor,
          size: this.rng.range(4.2, 9.4),
          excitation: 0,
          refractory: 0,
        });
      }
      return;
    }

    // Brain mode: embryonic smooth neural vesicle morphs into sculpted双半球 cortex with gyri folds
    const avgBrainR = (params.scaleX + params.scaleY + params.scaleZ) / 3;
    for (let i = 0; i < outerCount; i++) {
      const u = (i + 0.5) / Math.max(1, outerCount);
      const uy = 1.0 - 2.0 * u;
      const radXY = Math.sqrt(Math.max(0, 1.0 - uy * uy));
      const az = i * goldenAngle + this.rng.range(-0.14, 0.14);
      const ux = Math.cos(az) * radXY;
      const uz = Math.sin(az) * radXY;

      const rFrac = 0.87 + 0.15 * Math.pow(this.rng.next(), 0.55);
      const { pos, normPos } = sculptBrainPoint(ux, uy, uz, rFrac, params, noise);
      const embryoPos = new THREE.Vector3(
        ux * rFrac * avgBrainR * 0.92,
        uy * rFrac * avgBrainR * 0.84,
        uz * rFrac * avgBrainR * 1.0
      );

      const seed = this.rng.next();
      const baseColor = evaluateNodeColor(
        normPos,
        rFrac,
        seed,
        params.colorTheme,
        params.goldAccentRatio,
        new THREE.Color()
      );

      const driftDir = new THREE.Vector3(
        ux + this.rng.range(-0.28, 0.28),
        uy + 0.42 + this.rng.range(-0.2, 0.26),
        uz + this.rng.range(-0.28, 0.28)
      ).normalize();
      const birthOrder = clamp(0.28 + (normPos.y * 0.5 + 0.5) * 0.22 + this.rng.next() * 0.5, 0.22, 1);
      const deathOrder = clamp(
        (1.0 - (normPos.y * 0.5 + 0.5)) * 0.18 + this.rng.next() * 0.54,
        0,
        0.72
      );

      this.nodes.push({
        embryoPos,
        basePos: pos.clone(),
        livePos: pos,
        gravityOffset: new THREE.Vector3(),
        driftDir,
        normPos,
        radialDepth: rFrac,
        seed,
        birthOrder,
        deathOrder,
        vitality: 1,
        phaseX: this.rng.range(0, Math.PI * 2),
        phaseY: this.rng.range(0, Math.PI * 2),
        phaseZ: this.rng.range(0, Math.PI * 2),
        speedScale: this.rng.range(0.7, 1.35),
        ampScale: this.rng.range(0.7, 1.3),
        baseColor,
        size: this.rng.range(3.4, 8.2),
        excitation: 0,
        refractory: 0,
      });
    }

    for (let i = 0; i < innerCount; i++) {
      const u = this.rng.next();
      const v = this.rng.next();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const ux = Math.sin(phi) * Math.cos(theta);
      const uy = Math.cos(phi);
      const uz = Math.sin(phi) * Math.sin(theta);

      const rFrac = 0.14 + 0.64 * Math.pow(this.rng.next(), 0.55);
      const { pos, normPos } = sculptBrainPoint(ux, uy, uz, rFrac, params, noise);
      const embryoPos = new THREE.Vector3(
        ux * rFrac * avgBrainR * 0.92,
        uy * rFrac * avgBrainR * 0.84,
        uz * rFrac * avgBrainR * 1.0
      );

      const seed = this.rng.next();
      const baseColor = evaluateNodeColor(
        normPos,
        rFrac,
        seed,
        params.colorTheme,
        params.goldAccentRatio,
        new THREE.Color()
      );

      const driftDir = new THREE.Vector3(
        ux + this.rng.range(-0.34, 0.34),
        uy + 0.45 + this.rng.range(-0.22, 0.26),
        uz + this.rng.range(-0.34, 0.34)
      ).normalize();
      const birthOrder = clamp((rFrac - 0.14) * 0.52 + this.rng.next() * 0.16, 0, 0.62);
      const deathOrder = clamp(0.48 + (1.0 - rFrac) * 0.34 + this.rng.next() * 0.24, 0.45, 1);

      this.nodes.push({
        embryoPos,
        basePos: pos.clone(),
        livePos: pos,
        gravityOffset: new THREE.Vector3(),
        driftDir,
        normPos,
        radialDepth: rFrac,
        seed,
        birthOrder,
        deathOrder,
        vitality: 1,
        phaseX: this.rng.range(0, Math.PI * 2),
        phaseY: this.rng.range(0, Math.PI * 2),
        phaseZ: this.rng.range(0, Math.PI * 2),
        speedScale: this.rng.range(0.65, 1.25),
        ampScale: this.rng.range(0.55, 1.15),
        baseColor,
        size: this.rng.range(4.2, 9.6),
        excitation: 0,
        refractory: 0,
      });
    }
  }

  private normalizeNodeOrders(): void {
    const nCount = this.nodes.length;
    if (nCount <= 1) return;
    const invMax = 1.0 / (nCount - 1);

    const birthIdx = Array.from({ length: nCount }, (_, i) => i);
    birthIdx.sort((a, b) => this.nodes[a].birthOrder - this.nodes[b].birthOrder);
    for (let rank = 0; rank < nCount; rank++) {
      this.nodes[birthIdx[rank]].birthOrder = rank * invMax;
    }

    const deathIdx = Array.from({ length: nCount }, (_, i) => i);
    deathIdx.sort((a, b) => this.nodes[a].deathOrder - this.nodes[b].deathOrder);
    for (let rank = 0; rank < nCount; rank++) {
      this.nodes[deathIdx[rank]].deathOrder = rank * invMax;
    }
  }

  private buildDustMist(
    params: MindParams,
    noise: NoiseField
  ): { geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial } {
    const dustCount = Math.max(0, Math.round(params.dustCount));
    const dustPos = new Float32Array(dustCount * 3);
    const dustCol = new Float32Array(dustCount * 3);
    const dustSize = new Float32Array(dustCount);
    const dustSeed = new Float32Array(dustCount);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < dustCount; i++) {
      const seed = this.rng.next();
      let px = 0;
      let py = 0;
      let pz = 0;
      let normPos = new THREE.Vector3();
      let rFrac = 0.5;

      if (params.formMode === 'plane2d') {
        const angle = this.rng.range(0, Math.PI * 2);
        const rad = Math.pow(this.rng.next(), 0.52);
        px = Math.cos(angle) * rad * 13.5 + this.rng.gaussian() * 0.6;
        py = Math.sin(angle) * rad * 7.8 + this.rng.gaussian() * 0.45;
        pz = this.rng.range(-0.45, 0.12);
        normPos.set(clamp(px / 11.8, -1, 1), clamp(py / 6.7, -1, 1), 0);
        rFrac = clamp(Math.hypot(normPos.x, normPos.y), 0, 1);
      } else if (params.formMode === 'sphere') {
        const u = this.rng.next();
        const v = this.rng.next();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const ux = Math.sin(phi) * Math.cos(theta);
        const uy = Math.cos(phi);
        const uz = Math.sin(phi) * Math.sin(theta);
        rFrac =
          i < dustCount * 0.74
            ? 0.76 + 0.34 * Math.pow(this.rng.next(), 0.48)
            : 0.12 + 0.68 * this.rng.next();
        const R = params.sphereRadius;
        px = ux * R * rFrac + this.rng.gaussian() * 0.22;
        py = uy * R * rFrac + this.rng.gaussian() * 0.22;
        pz = uz * R * rFrac + this.rng.gaussian() * 0.22;
        normPos.set(ux * rFrac, uy * rFrac, uz * rFrac);
      } else {
        const u = this.rng.next();
        const v = this.rng.next();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const ux = Math.sin(phi) * Math.cos(theta);
        const uy = Math.cos(phi);
        const uz = Math.sin(phi) * Math.sin(theta);
        rFrac =
          i < dustCount * 0.75
            ? 0.72 + 0.36 * Math.pow(this.rng.next(), 0.48)
            : 0.15 + 0.65 * this.rng.next();
        const sculpted = sculptBrainPoint(ux, uy, uz, rFrac, params, noise);
        px = sculpted.pos.x + this.rng.gaussian() * 0.25;
        py = sculpted.pos.y + this.rng.gaussian() * 0.22;
        pz = sculpted.pos.z + this.rng.gaussian() * 0.25;
        normPos = sculpted.normPos;
      }

      evaluateNodeColor(normPos, rFrac, seed, params.colorTheme, params.goldAccentRatio, tmpCol);
      dustPos[i * 3] = px;
      dustPos[i * 3 + 1] = py;
      dustPos[i * 3 + 2] = pz;
      dustCol[i * 3] = tmpCol.r;
      dustCol[i * 3 + 1] = tmpCol.g;
      dustCol[i * 3 + 2] = tmpCol.b;
      dustSize[i] = this.rng.range(1.0, 3.3);
      dustSeed[i] = seed;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(dustCol, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(dustSize, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: getSafePixelRatio() },
        uFlat2D: { value: params.formMode === 'plane2d' ? 1.0 : 0.0 },
        uScale: { value: 1.0 },
        uAlphaScale: { value: 1.0 },
        uDissolveOutward: { value: 0.0 },
        uCollapsePull: { value: 0.0 },
        uDesaturate: { value: 0.0 },
        uYouthTint: { value: 0.0 },
        uTwilightTint: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uFlat2D;
        uniform float uScale;
        uniform float uAlphaScale;
        uniform float uDissolveOutward;
        uniform float uCollapsePull;

        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vec3 p = position * uScale;
          if (uFlat2D > 0.5) {
            p.z = position.z;
          }

          if (uDissolveOutward > 0.001) {
            vec3 radial = vec3(p.x, p.y, p.z * (1.0 - uFlat2D));
            float rLen = max(0.001, length(radial));
            vec3 outDir = radial / rLen;
            outDir.y += 0.35 * (1.0 - uFlat2D);
            p += normalize(outDir) * uDissolveOutward * (0.45 + aSeed * 0.9);
            if (uFlat2D > 0.5) p.z = position.z;
          }

          if (uCollapsePull > 0.001) {
            float pull = 1.0 - uCollapsePull * (0.52 + aSeed * 0.44);
            p.x *= pull;
            p.y *= pull;
            if (uFlat2D < 0.5) p.z *= pull;
          }

          float drift = uTime * (0.28 + aSeed * 0.42) + aSeed * 37.0;
          p.x += sin(drift) * 0.10 * (0.35 + 0.65 * uScale);
          p.y += cos(drift * 0.85) * 0.08 * (0.35 + 0.65 * uScale);
          p.z += sin(drift * 1.15) * 0.10 * (1.0 - uFlat2D) * (0.35 + 0.65 * uScale);

          vColor = aColor;
          vAlpha = (0.20 + 0.44 * (0.5 + 0.5 * sin(uTime * (1.0 + aSeed * 2.1) + aSeed * 41.3))) * uAlphaScale;
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * (0.55 + 0.45 * uScale) * uPixelRatio * (15.0 / max(1.0, -mvPos.z));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uDesaturate;
        uniform float uYouthTint;
        uniform float uTwilightTint;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.002) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float g = smoothstep(0.5, 0.0, d);
          vec3 col = mix(vColor, vec3(0.68, 0.98, 0.94), uYouthTint * 0.45);
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(col, vec3(lum), uDesaturate);
          col = mix(col, vec3(0.42, 0.54, 0.74) * (0.45 + 0.55 * lum), uTwilightTint * 0.58);
          gl_FragColor = vec4(col, g * g * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { geo, mat };
  }

  private updateAuraThemeColors(): void {
    const inner = this.auraMat.uniforms.uColorInner.value as THREE.Color;
    const outer = this.auraMat.uniforms.uColorOuter.value as THREE.Color;
    if (this.params.colorTheme === 'auroraCyber') {
      inner.set('#c468ff');
      outer.set('#2872c8');
    } else if (this.params.colorTheme === 'quantumCyan') {
      inner.set('#30e4ff');
      outer.set('#3856d6');
    } else {
      inner.set('#1cd898');
      outer.set('#5a46d6');
    }
  }

  private hashCell(cx: number, cy: number, cz: number): number {
    return ((cx + 512) << 20) ^ ((cy + 512) << 10) ^ (cz + 512);
  }

  /**
   * Zero-allocation Chaikin corner-rounding pass on pre-allocated Vector3 pools
   * (pinning endpoints) so comet tails glide around corners with zero GC pressure.
   */
  private smoothTrailCorners(
    src: THREE.Vector3[],
    srcLen: number,
    dst: THREE.Vector3[]
  ): number {
    if (srcLen <= 2) {
      for (let i = 0; i < srcLen; i++) dst[i].copy(src[i]);
      return srcLen;
    }
    let outLen = 0;
    dst[outLen++].copy(src[0]);
    for (let i = 0; i < srcLen - 1 && outLen < TRAIL_POOL_CAP - 2; i++) {
      const a = src[i];
      const b = src[i + 1];
      if (i > 0) {
        dst[outLen++].set(
          a.x * 0.75 + b.x * 0.25,
          a.y * 0.75 + b.y * 0.25,
          a.z * 0.75 + b.z * 0.25
        );
      }
      if (i < srcLen - 2 && outLen < TRAIL_POOL_CAP - 1) {
        dst[outLen++].set(
          a.x * 0.25 + b.x * 0.75,
          a.y * 0.25 + b.y * 0.75,
          a.z * 0.25 + b.z * 0.75
        );
      }
    }
    dst[outLen++].copy(src[srcLen - 1]);
    return outLen;
  }

  public getLifecycleEval(): Readonly<LifecycleEval> {
    return this.lifecycleEval;
  }

  public getActiveNodeCount(): number {
    return this.lifecycleEval.active ? this.visibleNodeCount : this.nodes.length;
  }

  public getTotalNodeCount(): number {
    return this.nodes.length;
  }

  public clearPulses(): void {
    this.pulses.length = 0;
    this.pulseSpawnAccum = 0;
    this.surgeAccum = 0;
  }

  public syncParams(params: MindParams, recolor = false): void {
    this.params = params;
    this.lineMat.uniforms.uOpacity.value = params.lineOpacity;
    this.nodeMat.uniforms.uSizeScale.value = params.nodeSize;
    this.ribbonMat.uniforms.uIntensity.value = params.pulseIntensity;
    this.headMat.uniforms.uIntensity.value = params.pulseIntensity;
    this.auraMat.uniforms.uIntensity.value = params.innerCoreGlow;
    this.updateAuraThemeColors();

    if (recolor) {
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i];
        evaluateNodeColor(
          n.normPos,
          n.radialDepth,
          n.seed,
          params.colorTheme,
          params.goldAccentRatio,
          n.baseColor
        );
        this.nodeColors[i * 3] = n.baseColor.r;
        this.nodeColors[i * 3 + 1] = n.baseColor.g;
        this.nodeColors[i * 3 + 2] = n.baseColor.b;
      }
      (this.nodeGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public triggerThoughtBurst(sparkCount = 8): void {
    const nCount = this.nodes.length;
    if (nCount === 0) return;
    if (this.lifecycleEval.active && this.aliveCount === 0) return;

    const poolCount = this.lifecycleEval.active ? this.aliveCount : nCount;
    const effectiveCount = this.lifecycleEval.active
      ? Math.max(1, Math.min(sparkCount, Math.ceil(sparkCount * (0.3 + 0.7 * this.lifecycleEval.growth))))
      : sparkCount;

    for (let k = 0; k < effectiveCount; k++) {
      const idx = this.lifecycleEval.active
        ? this.aliveIndices[Math.floor(this.rng.next() * poolCount)]
        : Math.floor(this.rng.next() * nCount);
      const isLong =
        k < Math.ceil(effectiveCount * 0.5) &&
        (!this.lifecycleEval.active || this.lifecycleEval.activity > 0.25);
      const splitBudget = this.lifecycleEval.active
        ? this.lifecycleEval.pulseSplitScale > 0.2
          ? 3
          : 1
        : 3;
      this.sparkNode(idx, isLong, splitBudget);
    }
  }

  private sparkNode(nodeIdx: number, isLongPath: boolean, splitBudget: number): void {
    const node = this.nodes[nodeIdx];
    if (!node) return;
    if (this.lifecycleEval.active && node.vitality < 0.2) return;
    const lc = this.lifecycleEval;
    const overdrive = Math.max(0, lc.activity - 0.85);
    node.excitation = 1.0;
    node.refractory = 0.42 / (1.0 + overdrive * 0.65);

    const neighbors = this.adjacency[nodeIdx];
    if (!neighbors || neighbors.length === 0) return;

    const maxFanout = isLongPath ? 1 : overdrive > 0.35 ? 3 : lc.active && lc.activity < 0.35 ? 1 : 2;
    const fanout = Math.min(maxFanout, neighbors.length);
    const chosen = new Set<number>();

    for (let f = 0; f < fanout; f++) {
      if (this.pulses.length >= MAX_PULSES) break;
      const targetIdx = neighbors[Math.floor(this.rng.next() * neighbors.length)];
      if (chosen.has(targetIdx)) continue;
      const targetNode = this.nodes[targetIdx];
      if (!targetNode || (lc.active && targetNode.vitality < 0.16)) continue;
      chosen.add(targetIdx);

      const speedMult = isLongPath ? this.params.longPulseSpeedMult : 1.0;
      const speed =
        this.params.pulseSpeed * speedMult * lc.pulseSpeedScale * this.rng.range(0.86, 1.18);
      const hopsScale = lc.active ? 0.42 + 0.58 * lc.activity : 1.0;
      const hopsLeft = isLongPath
        ? Math.max(2, Math.floor(this.rng.range(9, 16) * hopsScale))
        : Math.max(1, Math.floor(this.rng.range(3, 6) * hopsScale));
      const tailScale = (isLongPath ? 1.5 : 0.92) * lc.pulseTailScale;
      const col = isLongPath
        ? getLongPulseTint(this.params.colorTheme, node.baseColor)
        : node.baseColor.clone().lerp(this.tmpWhite, 0.32);

      this.pulses.push({
        fromIdx: nodeIdx,
        toIdx: targetIdx,
        progress: 0,
        speed,
        hopsLeft,
        splitBudget,
        isLongPath,
        tailMaxLen: Math.max(0.25, this.params.pulseTailLength * tailScale),
        history: [nodeIdx],
        color: col,
        draining: false,
        drainDist: 0,
      });
    }
  }

  private handlePulseArrival(pulse: ActivePulse): void {
    const arrived = pulse.toIdx;
    const arrivedNode = this.nodes[arrived];
    const fromNode = this.nodes[pulse.fromIdx];
    const lc = this.lifecycleEval;
    if (!arrivedNode || !fromNode || (lc.active && arrivedNode.vitality < 0.16)) {
      pulse.draining = true;
      return;
    }

    const overdrive = Math.max(0, lc.activity - 0.85);
    arrivedNode.excitation = 1.0;
    arrivedNode.refractory = 0.42 / (1.0 + overdrive * 0.65);

    if (pulse.hopsLeft <= 0) {
      pulse.draining = true;
      return;
    }

    const adj = this.adjacency[arrived];
    if (!adj || adj.length === 0) {
      pulse.draining = true;
      return;
    }

    this.tmpDirIn.subVectors(arrivedNode.livePos, fromNode.livePos);
    if (this.tmpDirIn.lengthSq() > 1e-6) {
      this.tmpDirIn.normalize();
    } else {
      this.tmpDirIn.set(1, 0, 0);
    }

    const scoredFresh: Array<{ idx: number; score: number }> = [];
    const scoredFallback: Array<{ idx: number; score: number }> = [];

    for (let k = 0; k < adj.length; k++) {
      const candIdx = adj[k];
      if (candIdx === pulse.fromIdx) continue;
      if (pulse.history.length >= 2 && candIdx === pulse.history[pulse.history.length - 2]) {
        continue;
      }
      const candNode = this.nodes[candIdx];
      if (!candNode || (lc.active && candNode.vitality < 0.18)) continue;

      this.tmpDirOut.subVectors(candNode.livePos, arrivedNode.livePos);
      if (this.tmpDirOut.lengthSq() > 1e-6) {
        this.tmpDirOut.normalize();
      }
      const align = this.tmpDirIn.dot(this.tmpDirOut);

      const score = pulse.isLongPath
        ? align + this.rng.range(-0.18, 0.18)
        : align * 0.45 + this.rng.range(0, 0.95);

      if (candNode.refractory <= 0.02) {
        scoredFresh.push({ idx: candIdx, score });
      } else {
        scoredFallback.push({ idx: candIdx, score });
      }
    }

    const pool =
      scoredFresh.length > 0
        ? scoredFresh
        : pulse.isLongPath && scoredFallback.length > 0
          ? scoredFallback
          : [];

    if (pool.length === 0) {
      pulse.draining = true;
      return;
    }

    pool.sort((a, b) => b.score - a.score);
    const primaryNext = pool[0].idx;

    const effectiveSplitChance = clamp(this.params.pulseSplitChance * lc.pulseSplitScale, 0, 0.88);

    // Probabilistic synaptic branching split
    if (
      pulse.splitBudget > 0 &&
      scoredFresh.length >= 2 &&
      this.pulses.length < MAX_PULSES &&
      this.rng.next() < effectiveSplitChance
    ) {
      const forkPick =
        scoredFresh.length >= 3 && this.rng.next() < 0.45 ? scoredFresh[2].idx : scoredFresh[1].idx;

      this.pulses.push({
        fromIdx: arrived,
        toIdx: forkPick,
        progress: 0,
        speed: this.params.pulseSpeed * lc.pulseSpeedScale * this.rng.range(0.92, 1.22),
        hopsLeft: Math.max(2, Math.min(5, pulse.hopsLeft - 1)),
        splitBudget: pulse.splitBudget - 1,
        isLongPath: false,
        tailMaxLen: Math.max(0.25, this.params.pulseTailLength * 0.88 * lc.pulseTailScale),
        history: [pulse.fromIdx, arrived],
        color: arrivedNode.baseColor.clone().lerp(pulse.color, 0.55),
        draining: false,
        drainDist: 0,
      });

      if (
        pulse.splitBudget >= 2 &&
        scoredFresh.length >= 3 &&
        this.pulses.length < MAX_PULSES &&
        this.rng.next() < effectiveSplitChance * 0.38
      ) {
        const forkPick2 = forkPick === scoredFresh[1].idx ? scoredFresh[2].idx : scoredFresh[1].idx;
        this.pulses.push({
          fromIdx: arrived,
          toIdx: forkPick2,
          progress: 0,
          speed: this.params.pulseSpeed * lc.pulseSpeedScale * this.rng.range(0.88, 1.15),
          hopsLeft: Math.max(2, Math.min(4, pulse.hopsLeft - 2)),
          splitBudget: pulse.splitBudget - 2,
          isLongPath: false,
          tailMaxLen: Math.max(0.25, this.params.pulseTailLength * 0.82 * lc.pulseTailScale),
          history: [pulse.fromIdx, arrived],
          color: arrivedNode.baseColor.clone().lerp(this.tmpWhite, 0.35),
          draining: false,
          drainDist: 0,
        });
      }
    }

    pulse.history.push(arrived);
    if (pulse.history.length > MAX_HISTORY_NODES) {
      pulse.history.shift();
    }
    pulse.fromIdx = arrived;
    pulse.toIdx = primaryNext;
    pulse.progress = 0;
    pulse.hopsLeft--;
    if (!pulse.isLongPath) {
      pulse.color.lerp(arrivedNode.baseColor, 0.25);
    }
  }

  public update(
    _elapsedTime: number,
    dt: number,
    camera: THREE.Camera,
    mouseWorldTarget: THREE.Vector3 | null
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const lc = evaluateLifecycleState(this.params, this.lifecycleEval);
    const isFlat2D = this.params.formMode === 'plane2d';
    const useStable2D = isFlat2D && this.params.stable2DMesh && this.stable2DEdges.length > 0;

    // Smooth phase integration prevents phase jumping when breathing & motion slow into twilight/death
    const speed = this.params.waveSpeed * lc.waveSpeedScale;
    this.wavePhase += safeDt * speed;
    this.breathPhase += safeDt * 0.55 * (0.1 + 0.9 * lc.waveSpeedScale);
    this.twinklePhase += safeDt * (0.18 + 0.82 * lc.waveSpeedScale);
    this.dustPhase += safeDt * (0.12 + 0.88 * lc.waveSpeedScale);

    const breathAmp = 0.014 * (0.15 + 0.85 * lc.waveAmpScale);
    const breathScale = isFlat2D ? 1.0 : 1.0 + Math.sin(this.breathPhase) * breathAmp;

    // Sync lifecycle-modulated shader uniforms (zero CPU buffer recolor)
    this.nodeMat.uniforms.uTime.value = this.twinklePhase;
    this.nodeMat.uniforms.uBrightness.value = lc.nodeBrightness;
    this.nodeMat.uniforms.uDesaturate.value = lc.desaturate;
    this.nodeMat.uniforms.uYouthTint.value = lc.youthTint;
    this.nodeMat.uniforms.uTwilightTint.value = lc.twilightTint;

    this.lineMat.uniforms.uOpacity.value = this.params.lineOpacity;
    this.lineMat.uniforms.uDesaturate.value = lc.desaturate;
    this.lineMat.uniforms.uYouthTint.value = lc.youthTint;
    this.lineMat.uniforms.uTwilightTint.value = lc.twilightTint;

    this.ribbonMat.uniforms.uIntensity.value = this.params.pulseIntensity * lc.pulseIntensityScale;
    this.ribbonMat.uniforms.uDesaturate.value = lc.desaturate;
    this.headMat.uniforms.uIntensity.value = this.params.pulseIntensity * lc.pulseIntensityScale;
    this.headMat.uniforms.uDesaturate.value = lc.desaturate;

    this.dustMat.uniforms.uTime.value = this.dustPhase;
    this.dustMat.uniforms.uScale.value = lc.volumeScale;
    this.dustMat.uniforms.uAlphaScale.value = lc.dustAlphaScale;
    this.dustMat.uniforms.uDissolveOutward.value = lc.dustDissolveOutward;
    this.dustMat.uniforms.uCollapsePull.value = lc.dustCollapsePull;
    this.dustMat.uniforms.uDesaturate.value = lc.desaturate;
    this.dustMat.uniforms.uYouthTint.value = lc.youthTint;
    this.dustMat.uniforms.uTwilightTint.value = lc.twilightTint;

    this.auraMat.uniforms.uTime.value = this.twinklePhase;
    this.auraMat.uniforms.uIntensity.value = this.params.innerCoreGlow * lc.auraIntensityScale;
    this.auraMat.uniforms.uDesaturate.value = lc.desaturate;
    this.auraMat.uniforms.uRebirthGlow.value = lc.rebirthGlow;
    this.auraMesh.scale.setScalar(this.baseAuraScale * lc.auraSizeScale);
    if (!isFlat2D) {
      this.auraMesh.quaternion.copy(camera.quaternion);
    } else {
      this.auraMesh.quaternion.identity();
    }

    const gravityActive =
      this.params.enableMouseGravity &&
      mouseWorldTarget !== null &&
      this.params.mouseGravityStrength > 0.001;
    const cursorLerp = 1.0 - Math.exp(-safeDt * 8.0);
    const weightLerp = 1.0 - Math.exp(-safeDt * 5.5);

    if (gravityActive && mouseWorldTarget) {
      if (this.cursorWeight < 0.02) {
        this.smoothCursorPos.copy(mouseWorldTarget);
      } else {
        this.smoothCursorPos.lerp(mouseWorldTarget, cursorLerp);
      }
      if (isFlat2D) this.smoothCursorPos.z = 0;
      this.cursorWeight += (1.0 - this.cursorWeight) * weightLerp;
    } else {
      this.cursorWeight *= Math.exp(-safeDt * 4.5);
    }

    this.mouseSparkCooldown = Math.max(0, this.mouseSparkCooldown - safeDt);

    const nodes = this.nodes;
    const nCount = nodes.length;
    // Keep 2D wave amplitude slightly disciplined so stable Delaunay triangles never fold over
    const baseAmp = useStable2D ? Math.min(this.params.waveAmp, 0.24) : this.params.waveAmp;
    const amp = baseAmp * lc.waveAmpScale * (0.35 + 0.65 * lc.volumeScale);
    const baseConnectDist = Math.max(0.4, this.params.connectDist * (isFlat2D ? 0.96 : 1.0));
    const connectDist = Math.max(0.16, baseConnectDist * lc.connectDistScale);
    const connectDistSq = connectDist * connectDist;
    const invCell = 1.0 / connectDist;
    const maxConn = lc.active
      ? Math.max(0, Math.round(this.params.maxConnections * lc.maxConnScale))
      : Math.max(1, Math.round(this.params.maxConnections));

    const gravRadius = Math.max(1.2, this.params.mouseGravityRadius * (0.45 + 0.55 * lc.volumeScale));
    const gravRadiusSq = gravRadius * gravRadius;
    const gravSigmaSq = gravRadiusSq * 0.42;
    const gravSign = this.params.mouseGravityMode === 'repel' ? -1.0 : 1.0;
    const gravStr = this.params.mouseGravityStrength * this.cursorWeight * (1.0 - lc.deathProgress * 0.85);
    const springLerp = 1.0 - Math.exp(-safeDt * 6.2);

    this.cellMap.clear();
    this.connCounts.fill(0);
    this.aliveCount = 0;
    this.visibleNodeCount = 0;

    let closestCursorNode = -1;
    let closestCursorDistSq = gravRadiusSq * 0.65;
    const decay = Math.exp(-safeDt * 2.4);

    const lcActive = lc.active;
    const isRebirthStage = lc.stage === 'rebirth';
    const morphFactor = lc.morphFactor;
    const volScale = lc.volumeScale;
    const birthThresh = lc.nodeBirthThreshold;
    const isGrowingForward =
      lcActive && this.prevBirthThresh >= 0 && birthThresh > this.prevBirthThresh + 1e-4;
    this.prevBirthThresh = birthThresh;
    const decayDrive = lc.aging * 0.56 + lc.deathProgress * 0.64;
    const isDissolveDeath = lcActive && lc.deathStyle === 'dissolve' && decayDrive > 0.001;
    const isCollapseDeath = lcActive && lc.deathStyle === 'collapse' && decayDrive > 0.001;

    // 1. Update node live positions, lifecycle morphogenesis, death kinematics, gravity & vitality
    for (let i = 0; i < nCount; i++) {
      const n = nodes[i];
      this.adjacency[i].length = 0;
      n.excitation *= decay;
      if (n.excitation < 0.004) n.excitation = 0;
      if (n.refractory > 0) {
        n.refractory = Math.max(0, n.refractory - safeDt);
      }

      const prevVitality = n.vitality;
      let born = 1.0;
      let nodeDeath = 0;
      if (lcActive) {
        if (isRebirthStage) {
          born = smoothstep(n.birthOrder - 0.008, n.birthOrder + 0.022, birthThresh);
          n.vitality = born;
        } else {
          born = smoothstep(n.birthOrder - 0.015, n.birthOrder + 0.035, birthThresh);
          nodeDeath =
            decayDrive > 0.001
              ? smoothstep(n.deathOrder * 0.78, n.deathOrder * 0.78 + 0.24, decayDrive)
              : 0;
          n.vitality = clamp(born * (1.0 - nodeDeath), 0, 1);
          // Neurogenesis budding twinkle as each newly born neuron sprouts into the growing network
          if (isGrowingForward && prevVitality <= 0.05 && n.vitality > 0.05) {
            n.excitation = Math.max(n.excitation, 0.58);
          }
        }
      } else {
        n.vitality = 1.0;
      }

      this.nodeVitality[i] = n.vitality;
      if (n.vitality > 0.12) {
        this.visibleNodeCount++;
      }
      if (n.vitality > 0.22) {
        this.aliveIndices[this.aliveCount++] = i;
      }

      // Continuous embryonic vesicle -> sculpted mature brain coordinate interpolation
      let bx: number;
      let by: number;
      let bz: number;
      if (lcActive) {
        const sproutPop = 0.84 + 0.16 * born;
        const effScale = volScale * sproutPop;
        bx = (n.embryoPos.x + (n.basePos.x - n.embryoPos.x) * morphFactor) * effScale;
        by = (n.embryoPos.y + (n.basePos.y - n.embryoPos.y) * morphFactor) * effScale;
        bz = isFlat2D
          ? 0
          : (n.embryoPos.z + (n.basePos.z - n.embryoPos.z) * morphFactor) * effScale;

        if (isDissolveDeath && nodeDeath > 0.005) {
          const driftAmt = Math.pow(nodeDeath, 1.45) * (isFlat2D ? 2.6 : 3.2);
          bx += n.driftDir.x * driftAmt;
          by += n.driftDir.y * driftAmt;
          if (!isFlat2D) bz += n.driftDir.z * driftAmt;
        } else if (isCollapseDeath && nodeDeath > 0.005) {
          const pull = Math.pow(nodeDeath, 1.35) * 0.78;
          const swirl = nodeDeath * 0.9;
          const cosS = Math.cos(swirl);
          const sinS = Math.sin(swirl);
          const keep = 1.0 - pull;
          if (isFlat2D) {
            const nx = bx * cosS - by * sinS;
            const ny = bx * sinS + by * cosS;
            bx = nx * keep;
            by = ny * keep;
          } else {
            const nx = bx * cosS - bz * sinS;
            const nz = bx * sinS + bz * cosS;
            bx = nx * keep;
            by *= keep;
            bz = nz * keep;
          }
        }
      } else {
        bx = n.basePos.x;
        by = n.basePos.y;
        bz = isFlat2D ? 0 : n.basePos.z;
      }

      const t = this.wavePhase * n.speedScale;
      const a = amp * n.ampScale * (lcActive ? 0.35 + 0.65 * n.vitality : 1.0);
      const rx = bx * breathScale + Math.sin(t + n.phaseX) * a;
      const ry = by * breathScale + Math.cos(t * 0.87 + n.phaseY) * a * 0.85;
      const rz = isFlat2D ? 0 : bz * breathScale + Math.sin(t * 1.13 + n.phaseZ) * a;

      this.tmpDesiredOffset.set(0, 0, 0);
      if (gravStr > 0.005 && n.vitality > 0.08) {
        this.tmpDelta.set(
          this.smoothCursorPos.x - rx,
          this.smoothCursorPos.y - ry,
          isFlat2D ? 0 : this.smoothCursorPos.z - rz
        );
        const dSq = this.tmpDelta.lengthSq();
        if (dSq < gravRadiusSq * 2.2 && dSq > 1e-4) {
          const d = Math.sqrt(dSq);
          const falloff = Math.exp(-dSq / gravSigmaSq);
          // Cap elastic pull subtly in stable 2D Delaunay mode so triangles flex without inverting
          const maxCap = (useStable2D ? 0.68 : 1.35) * (0.35 + 0.65 * volScale);
          const maxDisplacement = Math.min(d * 0.36, maxCap) * gravStr * falloff * n.vitality;
          this.tmpDesiredOffset.copy(this.tmpDelta).multiplyScalar((gravSign * maxDisplacement) / d);

          if (falloff > 0.25) {
            n.excitation = Math.max(n.excitation, falloff * 0.52 * this.cursorWeight * n.vitality);
          }
          if (dSq < closestCursorDistSq && n.vitality > 0.25) {
            closestCursorDistSq = dSq;
            closestCursorNode = i;
          }
        }
      }

      n.gravityOffset.lerp(this.tmpDesiredOffset, springLerp);

      const lx = rx + n.gravityOffset.x;
      const ly = ry + n.gravityOffset.y;
      const lz = isFlat2D ? 0 : rz + n.gravityOffset.z;

      n.livePos.set(lx, ly, lz);
      this.nodePositions[i * 3] = lx;
      this.nodePositions[i * 3 + 1] = ly;
      this.nodePositions[i * 3 + 2] = lz;
      this.nodeExcite[i] = n.excitation;

      if (!useStable2D && n.vitality > 0.08 && maxConn > 0) {
        const cx = Math.floor(lx * invCell);
        const cy = Math.floor(ly * invCell);
        const cz = Math.floor(lz * invCell);
        const key = this.hashCell(cx, cy, cz);
        let bucket = this.cellMap.get(key);
        if (!bucket) {
          bucket = [];
          this.cellMap.set(key, bucket);
        }
        bucket.push(i);
      }
    }

    (this.nodeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.nodeGeo.attributes.aExcite as THREE.BufferAttribute).needsUpdate = true;
    (this.nodeGeo.attributes.aVitality as THREE.BufferAttribute).needsUpdate = true;

    // 2. Build topological connections:
    //    - In 2D Stable Mode: crisp zero-crossing Delaunay triangulation (no acute scratches!)
    //    - In 3D Modes (or dynamic 2D): spatial-hashed proximity with collinear acute-angle guard
    let segCount = 0;
    const edgeLifeFactor = lc.synapseStrength * lc.lineAlphaScale;

    if (useStable2D) {
      if (edgeLifeFactor > 0.008) {
        const eCount = Math.min(this.stable2DEdges.length, MAX_EDGES);
        for (let e = 0; e < eCount; e++) {
          const [i, j] = this.stable2DEdges[e];
          const ni = nodes[i];
          const nj = nodes[j];
          const pairVit = Math.min(ni.vitality, nj.vitality);
          if (pairVit < 0.06) continue;

          const pi = ni.livePos;
          const pj = nj.livePos;

          const liveDist = pi.distanceTo(pj);
          const restDist = Math.max(0.08, this.stable2DRestLens[e] * volScale);
          // Subtle elastic breathing: compressed edges glow slightly warmer, stretched edges soften gracefully
          const stretchFactor = clamp(1.18 - (liveDist / restDist) * 0.42, 0.32, 1.0);
          // Gentle radial feathering near outer 2D rim
          const rimSoft =
            1.0 - smoothstep(0.75, 1.12, Math.max(ni.radialDepth, nj.radialDepth)) * 0.55;
          const exciteBoost = (ni.excitation + nj.excitation) * 0.55;
          const alpha = Math.min(
            1.0,
            stretchFactor * rimSoft * (0.72 + exciteBoost * 1.15) * pairVit * edgeLifeFactor
          );
          if (alpha < 0.012) continue;

          const vIdx = segCount * 2;
          const pOff = vIdx * 3;
          this.linePositions[pOff] = pi.x;
          this.linePositions[pOff + 1] = pi.y;
          this.linePositions[pOff + 2] = pi.z;
          this.linePositions[pOff + 3] = pj.x;
          this.linePositions[pOff + 4] = pj.y;
          this.linePositions[pOff + 5] = pj.z;

          const whiteBoostI = ni.excitation * 0.48;
          const whiteBoostJ = nj.excitation * 0.48;
          this.lineColors[pOff] = Math.min(1.4, ni.baseColor.r + whiteBoostI);
          this.lineColors[pOff + 1] = Math.min(1.4, ni.baseColor.g + whiteBoostI);
          this.lineColors[pOff + 2] = Math.min(1.4, ni.baseColor.b + whiteBoostI);
          this.lineColors[pOff + 3] = Math.min(1.4, nj.baseColor.r + whiteBoostJ);
          this.lineColors[pOff + 4] = Math.min(1.4, nj.baseColor.g + whiteBoostJ);
          this.lineColors[pOff + 5] = Math.min(1.4, nj.baseColor.b + whiteBoostJ);

          this.lineAlphas[vIdx] = alpha;
          this.lineAlphas[vIdx + 1] = alpha;

          this.adjacency[i].push(j);
          this.adjacency[j].push(i);
          segCount++;
        }
      }
    } else if (maxConn > 0 && edgeLifeFactor > 0.008) {
      const dzRange = isFlat2D ? 0 : 1;

      for (let i = 0; i < nCount && segCount < MAX_EDGES; i++) {
        if (this.connCounts[i] >= maxConn) continue;
        const ni = nodes[i];
        if (ni.vitality < 0.08) continue;
        const pi = ni.livePos;
        const cx = Math.floor(pi.x * invCell);
        const cy = Math.floor(pi.y * invCell);
        const cz = Math.floor(pi.z * invCell);

        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            for (let dz = -dzRange; dz <= dzRange; dz++) {
              const bucket = this.cellMap.get(this.hashCell(cx + dx, cy + dy, cz + dz));
              if (!bucket) continue;

              for (let b = 0; b < bucket.length; b++) {
                const j = bucket[b];
                if (j <= i) continue;
                if (this.connCounts[i] >= maxConn) break;
                if (this.connCounts[j] >= maxConn) continue;

                const nj = nodes[j];
                const pairVit = Math.min(ni.vitality, nj.vitality);
                if (pairVit < 0.08) continue;

                const pj = nj.livePos;
                const distSq = pi.distanceToSquared(pj);
                if (distSq < connectDistSq && distSq > 1e-4) {
                  // Collinear acute-angle guard: skip creating razor-thin overlapping scratch edges (< 20°)
                  const dist = Math.sqrt(distSq);
                  const dirX = (pj.x - pi.x) / dist;
                  const dirY = (pj.y - pi.y) / dist;
                  const dirZ = (pj.z - pi.z) / dist;

                  let isAcuteScratch = false;
                  const adjI = this.adjacency[i];
                  for (let aIdx = 0; aIdx < adjI.length; aIdx++) {
                    const pk = nodes[adjI[aIdx]].livePos;
                    const kx = pk.x - pi.x;
                    const ky = pk.y - pi.y;
                    const kz = pk.z - pi.z;
                    const kLenSq = kx * kx + ky * ky + kz * kz;
                    if (kLenSq > 1e-5 && kLenSq < distSq) {
                      const dot = (kx * dirX + ky * dirY + kz * dirZ) / Math.sqrt(kLenSq);
                      if (dot > 0.94) {
                        isAcuteScratch = true;
                        break;
                      }
                    }
                  }
                  if (isAcuteScratch) continue;

                  const tFade = 1.0 - dist / connectDist;
                  const exciteBoost = (ni.excitation + nj.excitation) * 0.55;
                  const alpha = Math.min(
                    1.0,
                    tFade * tFade * (1.0 + exciteBoost * 1.4) * pairVit * edgeLifeFactor
                  );
                  if (alpha < 0.01) continue;

                  const vIdx = segCount * 2;
                  const pOff = vIdx * 3;
                  this.linePositions[pOff] = pi.x;
                  this.linePositions[pOff + 1] = pi.y;
                  this.linePositions[pOff + 2] = pi.z;
                  this.linePositions[pOff + 3] = pj.x;
                  this.linePositions[pOff + 4] = pj.y;
                  this.linePositions[pOff + 5] = pj.z;

                  const whiteBoostI = ni.excitation * 0.5;
                  const whiteBoostJ = nj.excitation * 0.5;
                  this.lineColors[pOff] = Math.min(1.4, ni.baseColor.r + whiteBoostI);
                  this.lineColors[pOff + 1] = Math.min(1.4, ni.baseColor.g + whiteBoostI);
                  this.lineColors[pOff + 2] = Math.min(1.4, ni.baseColor.b + whiteBoostI);
                  this.lineColors[pOff + 3] = Math.min(1.4, nj.baseColor.r + whiteBoostJ);
                  this.lineColors[pOff + 4] = Math.min(1.4, nj.baseColor.g + whiteBoostJ);
                  this.lineColors[pOff + 5] = Math.min(1.4, nj.baseColor.b + whiteBoostJ);

                  this.lineAlphas[vIdx] = alpha;
                  this.lineAlphas[vIdx + 1] = alpha;

                  this.adjacency[i].push(j);
                  this.adjacency[j].push(i);
                  this.connCounts[i]++;
                  this.connCounts[j]++;
                  segCount++;

                  if (segCount >= MAX_EDGES) break;
                }
              }
              if (segCount >= MAX_EDGES) break;
            }
            if (segCount >= MAX_EDGES) break;
          }
          if (segCount >= MAX_EDGES) break;
        }
      }
    }

    this.lineGeo.setDrawRange(0, segCount * 2);
    (this.lineGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.lineGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.lineGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

    // Cursor-awakened branching spark
    if (
      this.params.enablePulses &&
      gravityActive &&
      closestCursorNode >= 0 &&
      this.mouseSparkCooldown <= 0 &&
      (!lcActive || lc.pulseRateScale > 0.02)
    ) {
      const effectiveLongRatio = clamp(this.params.longPulseRatio * lc.longPulseRatioScale, 0, 0.85);
      const makeLong = this.rng.next() < effectiveLongRatio;
      const splitBudget = lcActive ? (lc.pulseSplitScale > 1.25 ? 3 : lc.pulseSplitScale < 0.2 ? 1 : 2) : 2;
      this.sparkNode(closestCursorNode, makeLong, splitBudget);
      this.mouseSparkCooldown = 0.34;
    }

    // 3. Advance & spawn living synaptic pulses + peak thought surges + tapered comet ribbons!
    if (this.params.enablePulses) {
      const effectivePulseRate = this.params.pulseRate * lc.pulseRateScale;
      const effectiveLongRatio = clamp(this.params.longPulseRatio * lc.longPulseRatioScale, 0, 0.85);
      const spawnSplitBudget = lcActive
        ? lc.pulseSplitScale > 1.25
          ? 3
          : lc.pulseSplitScale < 0.2
            ? 1
            : 2
        : 2;

      if (effectivePulseRate > 0.005 && (!lcActive || this.aliveCount > 0)) {
        this.pulseSpawnAccum += safeDt * effectivePulseRate;
        while (this.pulseSpawnAccum >= 1.0) {
          this.pulseSpawnAccum -= 1.0;
          const seedIdx = lcActive
            ? this.aliveIndices[Math.floor(this.rng.next() * this.aliveCount)]
            : Math.floor(this.rng.next() * nCount);
          const isLong = this.rng.next() < effectiveLongRatio;
          this.sparkNode(seedIdx, isLong, spawnSplitBudget);
        }

        // Periodic cascading "eureka" thought surges during high-energy prime peaks
        if (lc.surgeRate > 0.005 && this.aliveCount > 0) {
          this.surgeAccum += safeDt * lc.surgeRate;
          if (this.surgeAccum >= 1.0) {
            this.surgeAccum -= 1.0;
            const surgeSparks = Math.min(8, Math.max(3, Math.round(2.5 + lc.activity * 2.8)));
            for (let s = 0; s < surgeSparks; s++) {
              const seedIdx = this.aliveIndices[Math.floor(this.rng.next() * this.aliveCount)];
              this.sparkNode(seedIdx, s < Math.ceil(surgeSparks * 0.55), 3);
            }
          }
        } else {
          this.surgeAccum = 0;
        }
      } else {
        this.pulseSpawnAccum = 0;
        this.surgeAccum = 0;
      }
    } else {
      this.pulses.length = 0;
      this.surgeAccum = 0;
    }

    let ribbonVertCount = 0;
    let ribbonIndexCount = 0;
    let headCount = 0;
    const zLift = isFlat2D ? 0.04 : 0.0;
    const camPos = camera.position;
    const headScaleMod = lcActive ? 0.45 + 0.55 * volScale : 1.0;

    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pulse = this.pulses[i];
      const targetBaseSpeed =
        this.params.pulseSpeed *
        (pulse.isLongPath ? this.params.longPulseSpeedMult : 1.0) *
        lc.pulseSpeedScale;
      const effectiveSpeed = Math.max(0.24, (pulse.speed + targetBaseSpeed) * 0.5);
      const effectiveMaxTail = Math.max(
        0.24,
        this.params.pulseTailLength * (pulse.isLongPath ? 1.5 : 0.92) * lc.pulseTailScale
      );
      pulse.tailMaxLen = effectiveMaxTail;

      const nodeA = nodes[pulse.fromIdx];
      const nodeB = nodes[pulse.toIdx];
      if (!nodeA || !nodeB) {
        this.pulses.splice(i, 1);
        continue;
      }

      if (lcActive && (nodeA.vitality < 0.12 || nodeB.vitality < 0.12 || lc.deathProgress > 0.72)) {
        pulse.draining = true;
      }

      if (pulse.draining) {
        pulse.drainDist += Math.max(0.65, effectiveSpeed) * safeDt;
        if (pulse.drainDist >= effectiveMaxTail) {
          this.pulses.splice(i, 1);
          continue;
        }
      } else {
        const edgeLen = Math.max(0.12, nodeA.livePos.distanceTo(nodeB.livePos));
        pulse.progress += (effectiveSpeed * safeDt) / edgeLen;
        if (pulse.progress >= 1.0) {
          this.handlePulseArrival(pulse);
        }
      }

      const currA = nodes[pulse.fromIdx];
      const currB = nodes[pulse.toIdx];
      if (!currA || !currB) {
        this.pulses.splice(i, 1);
        continue;
      }

      if (pulse.draining) {
        this.tmpHeadPos.copy(currB.livePos);
      } else {
        this.tmpHeadPos.lerpVectors(currA.livePos, currB.livePos, clamp(pulse.progress, 0, 1));
      }

      if (!pulse.draining && headCount < MAX_PULSES) {
        const h3 = headCount * 3;
        this.headPositions[h3] = this.tmpHeadPos.x;
        this.headPositions[h3 + 1] = this.tmpHeadPos.y;
        this.headPositions[h3 + 2] = this.tmpHeadPos.z + zLift;
        this.headColors[h3] = pulse.color.r;
        this.headColors[h3 + 1] = pulse.color.g;
        this.headColors[h3 + 2] = pulse.color.b;
        this.headSizes[headCount] =
          (pulse.isLongPath ? 7.6 : 5.8) * this.params.nodeSize * headScaleMod;
        headCount++;
      }

      // Build backward polyline for this comet tail into pre-allocated pool (zero GC allocations)
      const visibleTailLen = effectiveMaxTail - pulse.drainDist;
      if (visibleTailLen <= 0.05) continue;

      let rawLen = 0;
      this.rawTrail[rawLen++].copy(this.tmpHeadPos);

      let walked = 0;
      let prevPt = this.tmpHeadPos;
      let histIdx = pulse.history.length - 1;

      while (walked < visibleTailLen && histIdx >= 0 && rawLen < TRAIL_POOL_CAP - 2) {
        const hNode = nodes[pulse.history[histIdx]];
        if (!hNode) break;
        const nextPt = hNode.livePos;
        const segLen = prevPt.distanceTo(nextPt);

        if (segLen > 1e-4) {
          if (walked + segLen >= visibleTailLen) {
            const frac = (visibleTailLen - walked) / segLen;
            this.rawTrail[rawLen++].lerpVectors(prevPt, nextPt, frac);
            walked = visibleTailLen;
            break;
          } else {
            if (segLen > 0.75) {
              this.rawTrail[rawLen++].lerpVectors(prevPt, nextPt, 0.5);
            }
            this.rawTrail[rawLen++].copy(nextPt);
            walked += segLen;
          }
        }
        prevPt = nextPt;
        histIdx--;
      }

      if (rawLen < 2) continue;

      // Apply 2 passes of zero-allocation Chaikin corner-rounding
      const lenA = this.smoothTrailCorners(this.rawTrail, rawLen, this.smoothTrailA);
      const m = this.smoothTrailCorners(this.smoothTrailA, lenA, this.smoothTrailB);
      const trail = this.smoothTrailB;
      if (m < 2) continue;

      // Check ribbon buffer budget before emitting this comet
      if (
        ribbonVertCount + m * 2 >= MAX_RIBBON_VERTS ||
        ribbonIndexCount + (m - 1) * 6 >= MAX_RIBBON_INDICES
      ) {
        continue;
      }

      // Precompute cumulative arc length along smoothed comet spine
      const baseHalfWidth =
        this.params.pulseTailWidth *
        (pulse.isLongPath ? 1.32 : 0.92) *
        (0.75 + 0.25 * this.params.nodeSize) *
        lc.pulseWidthScale;
      const strengthVal = pulse.isLongPath ? 1.05 : 0.88;
      let cumDist = 0;
      const firstVert = ribbonVertCount;

      for (let k = 0; k < m; k++) {
        const pk = trail[k];
        if (k > 0) {
          cumDist += pk.distanceTo(trail[k - 1]);
        }

        // Smooth tangent along the smoothed comet spine
        if (k === 0) {
          this.tmpTangent.subVectors(trail[1], trail[0]);
        } else if (k === m - 1) {
          this.tmpTangent.subVectors(trail[m - 1], trail[m - 2]);
        } else {
          this.tmpTangent.subVectors(trail[k + 1], trail[k - 1]);
        }
        if (this.tmpTangent.lengthSq() < 1e-8) {
          this.tmpTangent.set(1, 0, 0);
        } else {
          this.tmpTangent.normalize();
        }

        // Camera-facing billboard cross vector (in 2D flat mode, view is strictly +Z!)
        if (isFlat2D) {
          this.tmpSide.set(-this.tmpTangent.y, this.tmpTangent.x, 0);
        } else {
          this.tmpView.subVectors(camPos, pk);
          if (this.tmpView.lengthSq() < 1e-6) {
            this.tmpView.set(0, 0, 1);
          } else {
            this.tmpView.normalize();
          }
          this.tmpSide.crossVectors(this.tmpTangent, this.tmpView);
        }

        if (this.tmpSide.lengthSq() < 1e-8) {
          this.tmpSide.set(0, 1, 0);
        } else {
          this.tmpSide.normalize();
        }

        // Normalized position along comet [0 at blazing head -> 1 at far vanishing tail]
        const along = clamp((cumDist + pulse.drainDist) / effectiveMaxTail, 0, 1);

        // Sleek aerodynamic comet teardrop taper: refined glowing nose rapidly narrowing into a wispy plume
        const halfW = baseHalfWidth * Math.pow(1.0 - along, 1.85) + 0.003;

        const vLeft = ribbonVertCount;
        const vRight = ribbonVertCount + 1;
        const pL = vLeft * 3;
        const pR = vRight * 3;

        this.ribbonPositions[pL] = pk.x - this.tmpSide.x * halfW;
        this.ribbonPositions[pL + 1] = pk.y - this.tmpSide.y * halfW;
        this.ribbonPositions[pL + 2] = pk.z - this.tmpSide.z * halfW + zLift;

        this.ribbonPositions[pR] = pk.x + this.tmpSide.x * halfW;
        this.ribbonPositions[pR + 1] = pk.y + this.tmpSide.y * halfW;
        this.ribbonPositions[pR + 2] = pk.z + this.tmpSide.z * halfW + zLift;

        this.ribbonColors[pL] = pulse.color.r;
        this.ribbonColors[pL + 1] = pulse.color.g;
        this.ribbonColors[pL + 2] = pulse.color.b;
        this.ribbonColors[pR] = pulse.color.r;
        this.ribbonColors[pR + 1] = pulse.color.g;
        this.ribbonColors[pR + 2] = pulse.color.b;

        this.ribbonAlong[vLeft] = along;
        this.ribbonAlong[vRight] = along;
        this.ribbonAcross[vLeft] = -1.0;
        this.ribbonAcross[vRight] = 1.0;
        this.ribbonStrength[vLeft] = strengthVal;
        this.ribbonStrength[vRight] = strengthVal;

        ribbonVertCount += 2;
      }

      // Stitch quad strip into triangles
      for (let k = 0; k < m - 1; k++) {
        const a = firstVert + k * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;

        this.ribbonIndices[ribbonIndexCount++] = a;
        this.ribbonIndices[ribbonIndexCount++] = b;
        this.ribbonIndices[ribbonIndexCount++] = c;

        this.ribbonIndices[ribbonIndexCount++] = b;
        this.ribbonIndices[ribbonIndexCount++] = d;
        this.ribbonIndices[ribbonIndexCount++] = c;
      }
    }

    this.ribbonGeo.setDrawRange(0, ribbonIndexCount);
    (this.ribbonGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.attributes.aAlong as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.attributes.aAcross as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.attributes.aStrength as THREE.BufferAttribute).needsUpdate = true;
    if (this.ribbonGeo.index) {
      this.ribbonGeo.index.needsUpdate = true;
    }

    this.headGeo.setDrawRange(0, headCount);
    (this.headGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.headGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.headGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.nodeGeo.dispose();
    this.nodeMat.dispose();
    this.lineGeo.dispose();
    this.lineMat.dispose();
    this.ribbonGeo.dispose();
    this.ribbonMat.dispose();
    this.headGeo.dispose();
    this.headMat.dispose();
    this.dustGeo.dispose();
    this.dustMat.dispose();
    this.auraGeo.dispose();
    this.auraMat.dispose();
  }
}
