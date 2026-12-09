import { clamp, smoothstep } from '../math/random';
import {
  LifecycleSnapshot,
  MindDeathStyle,
  MindLifeStage,
  MindParams,
} from '../types';

/**
 * Human 100-year lifespan proportions mapped linearly onto `[0.00, 0.96]`
 * (`0.96` = 100 years, ~`0.0096` per year), leaving `[0.96, 1.00]` for post-death
 * stillness and seamless rebirth dawn ignition:
 * - Birth / Infancy (`0–6 yrs`):      0.000 – 0.0576 (~6%)
 * - Growth / Youth (`6–22 yrs`):      0.0576 – 0.2112 (~15.4%)
 * - Prime / Adulthood (`22–65 yrs`):  0.2112 – 0.6240 (~41.3%)
 * - Twilight / Old Age (`65–94 yrs`): 0.6240 – 0.9024 (~27.8%)
 * - Death / Passing (`94–100 yrs`):   0.9024 – 0.9600 (~5.8%)
 * - Void + Rebirth Dawn:              0.9600 – 1.0000 (~4.0%)
 */
export const CENTURY_END_PROGRESS = 0.96;
export const STAGE_BIRTH_END = 0.0576;
export const STAGE_GROWTH_END = 0.2112;
export const STAGE_PRIME_END = 0.624;
export const STAGE_TWILIGHT_END = 0.9024;
export const REBIRTH_VOID_START = CENTURY_END_PROGRESS;
export const REBIRTH_RESEED_POINT = 0.97;
export const REBIRTH_IGNITE_START = 0.975;

export const LIFE_STAGE_ANCHORS: Readonly<Record<Exclude<MindLifeStage, 'rebirth'>, number>> = {
  birth: 0.029,    // ~3 岁
  growth: 0.135,   // ~14 岁
  prime: 0.384,    // ~40 岁
  twilight: 0.768, // ~80 岁
  death: 0.928,    // ~97 岁
};

export interface LifecycleEval {
  active: boolean;
  stage: MindLifeStage;
  progress: number;
  ageYears: number;
  growth: number;
  volumeScale: number;
  morphFactor: number;
  nodeBirthThreshold: number;
  aging: number;
  deathProgress: number;
  rebirthGlow: number;
  activity: number;
  peakActivity: number;
  synapseStrength: number;
  connectDistScale: number;
  maxConnScale: number;
  waveAmpScale: number;
  waveSpeedScale: number;
  pulseRateScale: number;
  pulseSpeedScale: number;
  pulseSplitScale: number;
  longPulseRatioScale: number;
  pulseTailScale: number;
  pulseWidthScale: number;
  pulseIntensityScale: number;
  surgeRate: number;
  nodeBrightness: number;
  lineAlphaScale: number;
  dustAlphaScale: number;
  dustDissolveOutward: number;
  dustCollapsePull: number;
  auraIntensityScale: number;
  auraSizeScale: number;
  bloomScale: number;
  autoRotateScale: number;
  desaturate: number;
  youthTint: number;
  twilightTint: number;
  deathStyle: MindDeathStyle;
}

export function createLifecycleEval(): LifecycleEval {
  return {
    active: false,
    stage: 'prime',
    progress: 0.384,
    ageYears: 40,
    growth: 1,
    volumeScale: 1,
    morphFactor: 1,
    nodeBirthThreshold: 2,
    aging: 0,
    deathProgress: 0,
    rebirthGlow: 0,
    activity: 1,
    peakActivity: 1,
    synapseStrength: 1,
    connectDistScale: 1,
    maxConnScale: 1,
    waveAmpScale: 1,
    waveSpeedScale: 1,
    pulseRateScale: 1,
    pulseSpeedScale: 1,
    pulseSplitScale: 1,
    longPulseRatioScale: 1,
    pulseTailScale: 1,
    pulseWidthScale: 1,
    pulseIntensityScale: 1,
    surgeRate: 0,
    nodeBrightness: 1,
    lineAlphaScale: 1,
    dustAlphaScale: 1,
    dustDissolveOutward: 0,
    dustCollapsePull: 0,
    auraIntensityScale: 1,
    auraSizeScale: 1,
    bloomScale: 1,
    autoRotateScale: 1,
    desaturate: 0,
    youthTint: 0,
    twilightTint: 0,
    deathStyle: 'dissolve',
  };
}

/**
 * Deterministically roll a distinct peak activity potential for each reborn lifetime
 * across `[0.65, 1.72]`, ensuring consecutive generations visibly differ in temperament
 * (from contemplative ~70% lives to blazing ~165% radiant storms).
 */
export function rollGenerationPeakActivity(
  seed: number,
  generation: number,
  previousPeak?: number
): number {
  const minPeak = 0.65;
  const maxPeak = 1.72;
  const span = maxPeak - minPeak;

  let h = ((seed * 374761393) ^ (generation * 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  let u = h / 4294967296;
  let candidate = minPeak + u * span;

  if (previousPeak !== undefined && Math.abs(candidate - previousPeak) < 0.24) {
    u = (u + 0.43) % 1.0;
    candidate = minPeak + u * span;
    if (Math.abs(candidate - previousPeak) < 0.2) {
      candidate = previousPeak > 1.18 ? minPeak + 0.14 : maxPeak - 0.12;
    }
  }

  return Math.round(candidate * 100) / 100;
}

function setPrimeIdentity(out: LifecycleEval, params: MindParams): LifecycleEval {
  out.active = false;
  out.stage = 'prime';
  out.progress = clamp(params.lifeProgress, 0, 1);
  out.ageYears = 38;
  out.growth = 1;
  out.volumeScale = 1;
  out.morphFactor = 1;
  out.nodeBirthThreshold = 2;
  out.aging = 0;
  out.deathProgress = 0;
  out.rebirthGlow = 0;
  out.activity = 1;
  out.peakActivity = 1;
  out.synapseStrength = 1;
  out.connectDistScale = 1;
  out.maxConnScale = 1;
  out.waveAmpScale = 1;
  out.waveSpeedScale = 1;
  out.pulseRateScale = 1;
  out.pulseSpeedScale = 1;
  out.pulseSplitScale = 1;
  out.longPulseRatioScale = 1;
  out.pulseTailScale = 1;
  out.pulseWidthScale = 1;
  out.pulseIntensityScale = 1;
  out.surgeRate = 0;
  out.nodeBrightness = 1;
  out.lineAlphaScale = 1;
  out.dustAlphaScale = 1;
  out.dustDissolveOutward = 0;
  out.dustCollapsePull = 0;
  out.auraIntensityScale = 1;
  out.auraSizeScale = 1;
  out.bloomScale = 1;
  out.autoRotateScale = 1;
  out.desaturate = 0;
  out.youthTint = 0;
  out.twilightTint = 0;
  out.deathStyle = params.deathStyle;
  return out;
}

function populateFromDimensions(
  out: LifecycleEval,
  stage: MindLifeStage,
  progress: number,
  ageYears: number,
  growth: number,
  morphFactor: number,
  activity: number,
  peakActivity: number,
  aging: number,
  deathProgress: number,
  primePulse: number,
  deathStyle: MindDeathStyle
): LifecycleEval {
  const g = clamp(growth, 0, 1);
  const rawAct = clamp(activity, 0, 1.85);
  const age = clamp(aging, 0, 1);
  const dead = clamp(deathProgress, 0, 1);
  const aliveGate = 1.0 - smoothstep(0.08, 0.96, dead);

  // Physical volume: tiny smooth embryo (0.18x) -> full mature brain (1.0x) -> mild atrophy in twilight
  const baseVol = 0.18 + 0.82 * Math.pow(g, 0.82) + primePulse;
  const atrophy = 1.0 - age * 0.13;
  let deathVolMod = 1.0;
  if (deathStyle === 'collapse') {
    deathVolMod = 1.0 - smoothstep(0.0, 0.92, dead) * 0.74;
  } else if (deathStyle === 'fade') {
    deathVolMod = 1.0 - dead * 0.04;
  }
  const volumeScale = Math.max(0.12, baseVol * atrophy * deathVolMod);

  const effectiveAct = rawAct * (1.0 - smoothstep(0.0, 0.72, dead));
  const actNorm = clamp(effectiveAct, 0, 1);
  const actPow = Math.pow(actNorm, 0.65);
  const overdrive = Math.max(0, effectiveAct - 0.82);

  // True neurogenesis proliferation: starts with ~2.4% (~15) core neurons -> multiplies to 100% across growth!
  const nodeBirthThreshold = 0.024 + 0.996 * Math.pow(g, 1.32);
  const sparseCompensation = 1.0 + 0.58 * Math.pow(1.0 - clamp(nodeBirthThreshold, 0, 1), 1.15) * (1.0 - age);

  out.active = true;
  out.stage = stage;
  out.progress = progress;
  out.ageYears = clamp(ageYears, 0, 100);
  out.growth = g;
  out.volumeScale = volumeScale;
  out.morphFactor = clamp(morphFactor * (1.0 - age * 0.16), 0, 1);
  out.nodeBirthThreshold = nodeBirthThreshold;
  out.aging = age;
  out.deathProgress = dead;
  out.rebirthGlow = 0;
  out.activity = effectiveAct;
  out.peakActivity = clamp(peakActivity, 0.5, 1.85);

  // Synaptogenesis in growth, synaptic pruning in twilight, fracture in death
  out.synapseStrength =
    (0.26 + 0.74 * smoothstep(0.04, 0.86, g)) *
    (1.0 - age * 0.6) *
    (1.0 - smoothstep(0.0, 0.86, dead));

  // Scale proximity threshold proportionally with brain volume & early sparsity so tiny 15-node embryos connect cleanly
  out.connectDistScale = volumeScale * sparseCompensation * (1.0 - age * 0.2);
  out.maxConnScale =
    (0.42 + 0.58 * g) * (1.0 - age * 0.56) * (1.0 - smoothstep(0.0, 0.85, dead) * 0.95);

  // Breathing & fluctuation vigor (surges noticeably at blazing peak!)
  out.waveAmpScale =
    (0.24 + 0.76 * (0.36 * g + 0.64 * actNorm) + overdrive * 0.34) * (1.0 - dead * 0.96);
  out.waveSpeedScale =
    (0.26 + 0.74 * (0.28 + 0.72 * actNorm) + overdrive * 0.38) *
    (1.0 - age * 0.45) *
    (1.0 - dead * 0.95);

  // Electrifying synaptic comet pulse dynamics: quiet birth -> blazing overdrive prime -> fading twilight -> silent death
  out.pulseRateScale =
    effectiveAct <= 0.01
      ? 0
      : (Math.pow(actNorm, 1.25) * 1.9 + overdrive * 3.15) * (0.28 + 0.72 * g);
  out.pulseSpeedScale =
    (0.32 + 0.8 * actPow + overdrive * 0.62) * (0.45 + 0.55 * volumeScale);
  out.pulseSplitScale =
    (Math.pow(actNorm, 1.38) * 1.32 + overdrive * 0.78) *
    smoothstep(0.14, 0.72, g) *
    (1.0 - age * 0.85);
  out.longPulseRatioScale = clamp(0.32 + 0.88 * actNorm + overdrive * 0.55, 0.25, 1.75);
  out.pulseTailScale =
    (0.28 + 0.8 * Math.pow(actNorm, 0.6) + overdrive * 0.36) * (0.36 + 0.64 * volumeScale);
  out.pulseWidthScale = (0.46 + 0.54 * volumeScale) * (0.72 + 0.28 * actPow + overdrive * 0.16);
  out.pulseIntensityScale = (0.24 + 0.9 * actPow + overdrive * 0.42) * (1.0 - dead * 0.85);

  // Periodic cascading "eureka" thought surges when cognition enters radiant peak
  out.surgeRate =
    effectiveAct > 0.62 && dead < 0.05
      ? Math.pow(effectiveAct - 0.62, 1.32) * 0.72 * smoothstep(0.3, 0.9, g)
      : 0;

  // Luminosity, stardust, inner aura & bloom
  out.nodeBrightness =
    (0.58 + 0.48 * actPow + overdrive * 0.24) * (1.0 - age * 0.32) * aliveGate;
  out.lineAlphaScale =
    (0.25 + 0.75 * smoothstep(0.0, 0.66, g)) *
    (0.55 + 0.45 * actNorm + overdrive * 0.18) *
    (1.0 - age * 0.48) *
    (1.0 - smoothstep(0.0, 0.8, dead));
  out.dustAlphaScale =
    (0.22 + 0.78 * smoothstep(0.0, 0.7, g)) *
    (1.0 + overdrive * 0.22) *
    (1.0 - age * 0.34) *
    (1.0 - smoothstep(0.22, 0.98, dead));
  out.dustDissolveOutward =
    deathStyle === 'dissolve' ? smoothstep(0.05, 1.0, dead) * 3.8 + age * 0.35 : 0;
  out.dustCollapsePull = deathStyle === 'collapse' ? smoothstep(0.0, 0.95, dead) * 0.82 : 0;

  out.auraIntensityScale =
    (0.36 + 0.66 * Math.pow(actNorm, 0.8) + overdrive * 0.48) *
    (1.0 - age * 0.46) *
    (1.0 - smoothstep(0.08, 0.9, dead));
  out.auraSizeScale = 0.26 + 0.74 * volumeScale;
  out.bloomScale =
    (0.42 + 0.66 * Math.pow(actNorm, 0.85) + overdrive * 0.36) *
    (1.0 - age * 0.34) *
    (1.0 - smoothstep(0.12, 0.94, dead));
  out.autoRotateScale =
    (0.34 + 0.66 * (0.36 * g + 0.64 * actNorm) + overdrive * 0.28) *
    (1.0 - age * 0.46) *
    (1.0 - smoothstep(0.0, 0.88, dead));

  // Color grading: tender cyan-ivory birth -> vivid prime -> desaturated cool slate twilight
  out.desaturate = clamp(age * 0.78 + dead * 0.2, 0, 0.95);
  out.youthTint = (1.0 - smoothstep(0.0, 0.56, g)) * (1.0 - age);
  out.twilightTint = clamp(age * 0.68 + dead * 0.24, 0, 0.92);
  out.deathStyle = deathStyle;

  return out;
}

/**
 * Pure, zero-allocation evaluator mapping `MindParams` lifecycle settings
 * into continuous geometric, topological, pulse, and shader parameters.
 */
export function evaluateLifecycleState(
  params: MindParams,
  out: LifecycleEval = createLifecycleEval()
): LifecycleEval {
  if (params.lifecycleMode === 'off') {
    return setPrimeIdentity(out, params);
  }

  if (params.lifecycleMode === 'manual') {
    const g = clamp(params.manualGrowth, 0, 1);
    const act = clamp(params.manualActivity, 0, 1.8);
    const rawAge = clamp(params.manualAging, 0, 1);
    const aging = smoothstep(0.0, 0.72, rawAge);
    const deathProgress = smoothstep(0.58, 1.0, rawAge);
    const morphFactor = smoothstep(0.08, 0.88, g);

    let stage: MindLifeStage;
    if (rawAge >= 0.82) stage = 'death';
    else if (rawAge >= 0.26) stage = 'twilight';
    else if (g < 0.28) stage = 'birth';
    else if (g < 0.76) stage = 'growth';
    else stage = 'prime';

    const manualAgeYears = rawAge > 0.01 ? 65 + rawAge * 35 : g * 38;

    return populateFromDimensions(
      out,
      stage,
      clamp(params.lifeProgress, 0, 1),
      manualAgeYears,
      g,
      morphFactor,
      act,
      Math.max(1.0, act),
      aging,
      deathProgress,
      0,
      params.deathStyle
    );
  }

  // Timeline mode: human 100-year proportioned arc Birth -> Growth -> Prime -> Twilight -> Death -> (Rebirth)
  const p = clamp(params.lifeProgress, 0, 1);
  const peakActivity = clamp(params.lifePeakActivity ?? 1.35, 0.5, 1.85);

  // Seamless rebirth dawn ignition right before wrapping 1.0 -> 0.0
  if (params.enableRebirth && p >= REBIRTH_IGNITE_START) {
    const rf = smoothstep(REBIRTH_IGNITE_START, 1.0, p);
    const dawnPulse = Math.sin(rf * Math.PI);

    out.active = true;
    out.stage = 'rebirth';
    out.progress = p;
    out.ageYears = 0;
    out.growth = 0;
    out.volumeScale = 0.13 + 0.05 * rf; // lands smoothly on p=0's 0.18
    out.morphFactor = 0;
    out.nodeBirthThreshold = 0.024 * rf; // lands smoothly on p=0's 0.024
    out.aging = 0;
    out.deathProgress = 0;
    out.rebirthGlow = dawnPulse;
    out.activity = 0;
    out.peakActivity = peakActivity;
    out.synapseStrength = 0.26 * rf;
    out.connectDistScale = out.volumeScale * 1.56;
    out.maxConnScale = 0.42 * rf;
    out.waveAmpScale = 0.24 * rf;
    out.waveSpeedScale = 0.26 * rf;
    out.pulseRateScale = 0;
    out.pulseSpeedScale = 0.18;
    out.pulseSplitScale = 0;
    out.longPulseRatioScale = 0.32;
    out.pulseTailScale = 0.16;
    out.pulseWidthScale = 0.4;
    out.pulseIntensityScale = 0.24 * rf;
    out.surgeRate = 0;
    out.nodeBrightness = 0.58 * rf; // lands smoothly on p=0's 0.58
    out.lineAlphaScale = 0.1375 * rf; // lands smoothly on p=0's 0.25 * 0.55
    out.dustAlphaScale = 0.22 * rf; // lands smoothly on p=0's 0.22
    out.dustDissolveOutward = 0;
    out.dustCollapsePull = (1.0 - rf) * 0.55; // gently draws newborn stardust inward to center
    out.auraIntensityScale = 0.36 * Math.sin(rf * Math.PI * 0.5) + 0.34 * dawnPulse;
    out.auraSizeScale = 0.26 + 0.74 * out.volumeScale;
    out.bloomScale = 0.42 * rf + 0.24 * dawnPulse;
    out.autoRotateScale = 0.34 * rf;
    out.desaturate = 0;
    out.youthTint = 1.0;
    out.twilightTint = 0;
    out.deathStyle = params.deathStyle;
    return out;
  }

  const ageYears = clamp((p / CENTURY_END_PROGRESS) * 100, 0, 100);

  let stage: MindLifeStage;
  if (p < STAGE_BIRTH_END) stage = 'birth';
  else if (p < STAGE_GROWTH_END) stage = 'growth';
  else if (p < STAGE_PRIME_END) stage = 'prime';
  else if (p < STAGE_TWILIGHT_END) stage = 'twilight';
  else stage = 'death';

  // Physical neurogenesis & cortical folding complete by ~23–25 years old (0.23–0.24)
  const growth = smoothstep(0.0, 0.23, p);
  const morphFactor = smoothstep(0.03, 0.24, p);
  // Gradual biological aging unfolds across 63–95 years old (0.61–0.91)
  const aging = smoothstep(0.61, 0.91, p);
  // Terminal dying transition spans final 93.5–100 years old (0.898–0.96)
  const deathProgress = smoothstep(0.898, REBIRTH_VOID_START, p);

  // Activity curve across the human century:
  // - Quiet newborn awakening (0–3 yrs) -> rapid cognitive surge across childhood/youth (3–24 yrs)
  // - Broad luminous 40-year adulthood plateau (22–65 yrs, zenith around 28–45 yrs, rich maturity into 60s)
  // - Three-decade twilight decline (65–94 yrs) settling onto living baseline `twilightFloor` (~22%)
  //   plus a gentle late-life nostalgic flicker (~83 yrs)
  // - Smooth shutoff to 0% only after crossing into final death (94–96.5 yrs)
  const twilightFloor = Math.min(
    peakActivity * 0.65,
    clamp(params.lifeTwilightFloor ?? 0.22, 0, 0.6)
  );
  const actRise = smoothstep(0.025, 0.24, p);
  const matureSlope = 1.0 - 0.12 * smoothstep(0.42, 0.62, p);
  const primeLevel = peakActivity * matureSlope;
  const twilightDecline = smoothstep(0.6, 0.85, p);
  const aliveActivityLevel = primeLevel + (twilightFloor - primeLevel) * twilightDecline;

  const remWindow = 1.0 - smoothstep(0.865, 0.898, p);
  const reminiscence =
    0.08 * Math.exp(-Math.pow((p - 0.8) / 0.035, 2)) * remWindow * clamp(peakActivity, 0.6, 1.3);

  const deathShutoff = 1.0 - smoothstep(0.9, 0.924, p);
  const rawActivity = clamp((actRise * aliveActivityLevel + reminiscence) * deathShutoff, 0, 1.85);
  const activity = rawActivity < 1e-4 ? 0 : rawActivity;

  const primePulse = 0.025 * Math.exp(-Math.pow((p - 0.38) / 0.16, 2));

  return populateFromDimensions(
    out,
    stage,
    p,
    ageYears,
    growth,
    morphFactor,
    activity,
    peakActivity,
    aging,
    deathProgress,
    primePulse,
    params.deathStyle
  );
}

export function buildLifecycleSnapshot(
  params: MindParams,
  lc: LifecycleEval,
  generation: number,
  activeNodes: number,
  totalNodes: number
): LifecycleSnapshot {
  return {
    mode: params.lifecycleMode,
    stage: lc.stage,
    progress: lc.progress,
    ageYears: lc.ageYears,
    growth: lc.growth,
    activity: lc.activity,
    peakActivity: lc.peakActivity,
    aging: lc.aging,
    deathProgress: lc.deathProgress,
    activeNodes,
    totalNodes,
    deathStyle: params.deathStyle,
    autoPlay: params.lifeAutoPlay,
    enableRebirth: params.enableRebirth,
    generation,
  };
}
