export type ColorTheme = 'emeraldCosmic' | 'auroraCyber' | 'quantumCyan';
export type MouseGravityMode = 'attract' | 'repel';
export type MindFormMode = 'brain' | 'sphere' | 'plane2d';
export type MindLifecycleMode = 'off' | 'timeline' | 'manual';
export type MindDeathStyle = 'dissolve' | 'fade' | 'collapse';
export type MindLifeStage = 'birth' | 'growth' | 'prime' | 'twilight' | 'death' | 'rebirth';

export interface LifecycleSnapshot {
  mode: MindLifecycleMode;
  stage: MindLifeStage;
  progress: number;
  ageYears: number;
  growth: number;
  activity: number;
  peakActivity: number;
  aging: number;
  deathProgress: number;
  activeNodes: number;
  totalNodes: number;
  deathStyle: MindDeathStyle;
  autoPlay: boolean;
  enableRebirth: boolean;
  generation: number;
}

export interface MindParams {
  seed: number;
  formMode: MindFormMode;

  // Brain / Sphere / 2D Sculptural Form
  brainSculpt: number;
  hemisphereGap: number;
  corticalFolds: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  sphereRadius: number;
  innerNodeRatio: number;

  // particles.js Fluctuating Topological Web
  nodeCount: number;
  connectDist: number;
  maxConnections: number;
  stable2DMesh: boolean;
  waveAmp: number;
  waveSpeed: number;
  lineOpacity: number;
  nodeSize: number;

  // Living Synaptic Thought Pulses (Tapered Comet Ribbons + Branching Splits + Fast Long-Path)
  enablePulses: boolean;
  pulseRate: number;
  pulseSpeed: number;
  longPulseRatio: number;
  longPulseSpeedMult: number;
  pulseSplitChance: number;
  pulseTailLength: number;
  pulseTailWidth: number;
  pulseIntensity: number;

  // Optional Mouse Gravity Interaction
  enableMouseGravity: boolean;
  mouseGravityMode: MouseGravityMode;
  mouseGravityStrength: number;
  mouseGravityRadius: number;

  // Ambient Stardust & Inner Thought Core Glow
  dustCount: number;
  innerCoreGlow: number;

  // Palette, Bloom & Camera
  colorTheme: ColorTheme;
  goldAccentRatio: number;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  exposure: number;
  autoRotate: boolean;
  autoRotateSpeed: number;

  // Lifecycle Evolution (Birth -> Growth -> Prime -> Twilight -> Death -> Rebirth)
  lifecycleMode: MindLifecycleMode;
  lifeProgress: number;
  lifeAutoPlay: boolean;
  lifeDuration: number;
  enableRebirth: boolean;
  deathStyle: MindDeathStyle;
  lifePeakActivity: number;
  lifeTwilightFloor: number;
  randomizePeakPerLife: boolean;
  manualGrowth: number;
  manualActivity: number;
  manualAging: number;
}

export interface ThinkingMindOptions extends Partial<MindParams> {
  /**
   * Canvas background color (CSS string or hex number), or `null` for a transparent canvas.
   * Defaults to `'#02040a'`.
   */
  background?: string | number | null;
  /** Render the subtle cosmic midnight backdrop dome. Defaults to `true` (forced `false` when `background === null`). */
  showBackdrop?: boolean;
  /** Render the distant parallax cosmic starfield. Defaults to `true`. */
  showStarfield?: boolean;
  /** Enable interactive OrbitControls (drag to rotate in 3D, zoom/pan). Defaults to `true`. */
  enableControls?: boolean;
  /** Trigger a cascading thought pulse burst on canvas double-click. Defaults to `true`. */
  enableDoubleClickBurst?: boolean;
  /** Maximum devicePixelRatio cap for crisp high-DPI rendering without GPU overload. Defaults to `2`. */
  pixelRatioCap?: number;
  /** Optional callback invoked whenever the active form mode changes. */
  onModeChange?: (mode: MindFormMode) => void;
  /** Optional callback invoked as lifecycle evolution state updates. */
  onLifecycleUpdate?: (state: LifecycleSnapshot) => void;
}

export const DEFAULT_MIND_PARAMS: MindParams = {
  seed: 42,
  formMode: 'brain',

  brainSculpt: 0.78,
  hemisphereGap: 0.28,
  corticalFolds: 0.16,
  scaleX: 6.4,
  scaleY: 4.8,
  scaleZ: 7.4,
  sphereRadius: 5.9,
  innerNodeRatio: 0.24,

  nodeCount: 620,
  connectDist: 1.95,
  maxConnections: 6,
  stable2DMesh: true,
  waveAmp: 0.17,
  waveSpeed: 0.72,
  lineOpacity: 0.56,
  nodeSize: 1.0,

  enablePulses: true,
  pulseRate: 2.6,
  pulseSpeed: 3.1,
  longPulseRatio: 0.38,
  longPulseSpeedMult: 2.15,
  pulseSplitChance: 0.44,
  pulseTailLength: 3.4,
  pulseTailWidth: 0.068,
  pulseIntensity: 1.25,

  enableMouseGravity: true,
  mouseGravityMode: 'attract',
  mouseGravityStrength: 0.65,
  mouseGravityRadius: 4.4,

  dustCount: 3200,
  innerCoreGlow: 0.42,

  colorTheme: 'emeraldCosmic',
  goldAccentRatio: 0.22,
  bloomStrength: 0.58,
  bloomRadius: 0.52,
  bloomThreshold: 0.38,
  exposure: 1.06,
  autoRotate: true,
  autoRotateSpeed: 0.34,

  lifecycleMode: 'off',
  lifeProgress: 0.384,
  lifeAutoPlay: false,
  lifeDuration: 50,
  enableRebirth: true,
  deathStyle: 'dissolve',
  lifePeakActivity: 1.35,
  lifeTwilightFloor: 0.22,
  randomizePeakPerLife: true,
  manualGrowth: 1.0,
  manualActivity: 1.0,
  manualAging: 0.0,
};
