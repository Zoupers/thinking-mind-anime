import { describe, expect, it } from 'vitest';
import {
  CENTURY_END_PROGRESS,
  DEFAULT_MIND_PARAMS,
  evaluateLifecycleState,
  LIFE_STAGE_ANCHORS,
  rollGenerationPeakActivity,
  STAGE_BIRTH_END,
  STAGE_GROWTH_END,
  STAGE_PRIME_END,
  STAGE_TWILIGHT_END,
} from '../src/index';

describe('Lifecycle evolution curves (evaluateLifecycleState)', () => {
  it('returns constant prime identity when lifecycleMode is off', () => {
    const lc = evaluateLifecycleState({ ...DEFAULT_MIND_PARAMS, lifecycleMode: 'off', lifeProgress: 0.95 });
    expect(lc.active).toBe(false);
    expect(lc.stage).toBe('prime');
    expect(lc.volumeScale).toBe(1);
    expect(lc.morphFactor).toBe(1);
    expect(lc.activity).toBe(1);
    expect(lc.aging).toBe(0);
    expect(lc.deathProgress).toBe(0);
    expect(lc.nodeBrightness).toBe(1);
  });

  it('progresses chronologically through birth -> growth -> prime -> twilight -> death -> rebirth', () => {
    const at = (lifeProgress: number, enableRebirth = true) =>
      evaluateLifecycleState({
        ...DEFAULT_MIND_PARAMS,
        lifecycleMode: 'timeline',
        lifeProgress,
        enableRebirth,
      });

    const birth = at(LIFE_STAGE_ANCHORS.birth);
    const growth = at(LIFE_STAGE_ANCHORS.growth);
    const prime = at(LIFE_STAGE_ANCHORS.prime);
    const twilight = at(LIFE_STAGE_ANCHORS.twilight);
    const death = at(LIFE_STAGE_ANCHORS.death);
    const voidBeat = at(0.966);
    const rebirth = at(0.988, true);
    const finalDeathNoRebirth = at(1.0, false);

    expect(birth.stage).toBe('birth');
    expect(growth.stage).toBe('growth');
    expect(prime.stage).toBe('prime');
    expect(twilight.stage).toBe('twilight');
    expect(death.stage).toBe('death');
    expect(rebirth.stage).toBe('rebirth');
    expect(finalDeathNoRebirth.stage).toBe('death');

    // Human 100-year stage durations: prime longest (~41%) > twilight (~28%) > growth (~15%) > birth (~6%) ≈ death (~6%)
    const birthSpan = STAGE_BIRTH_END;
    const growthSpan = STAGE_GROWTH_END - STAGE_BIRTH_END;
    const primeSpan = STAGE_PRIME_END - STAGE_GROWTH_END;
    const twilightSpan = STAGE_TWILIGHT_END - STAGE_PRIME_END;
    const deathSpan = CENTURY_END_PROGRESS - STAGE_TWILIGHT_END;
    expect(primeSpan).toBeGreaterThan(twilightSpan);
    expect(twilightSpan).toBeGreaterThan(growthSpan);
    expect(growthSpan).toBeGreaterThan(birthSpan);
    expect(primeSpan).toBeGreaterThan(deathSpan * 5);

    // Human ageYears mapping (~3, ~14, ~40, ~80, ~97, 100)
    expect(birth.ageYears).toBeCloseTo(3, 0);
    expect(growth.ageYears).toBeCloseTo(14, 0);
    expect(prime.ageYears).toBeCloseTo(40, 0);
    expect(twilight.ageYears).toBeCloseTo(80, 0);
    expect(death.ageYears).toBeCloseTo(97, 0);
    expect(voidBeat.ageYears).toBe(100);

    // Growth: small smooth embryonic vesicle -> large sculpted mature brain -> mild twilight atrophy
    expect(birth.volumeScale).toBeLessThan(0.38);
    expect(birth.morphFactor).toBeLessThan(0.1);
    expect(growth.volumeScale).toBeGreaterThan(birth.volumeScale);
    expect(prime.volumeScale).toBeGreaterThan(0.98);
    expect(prime.morphFactor).toBe(1);
    expect(twilight.volumeScale).toBeLessThan(prime.volumeScale);

    // Activity: quiet birth -> blazing prime -> fading twilight -> silent death
    expect(birth.activity).toBeLessThan(0.05);
    expect(growth.activity).toBeGreaterThan(0.35);
    expect(prime.activity).toBeGreaterThan(1.2);
    expect(twilight.activity).toBeLessThan(prime.activity * 0.55);
    expect(death.activity).toBe(0);

    // Void stillness and no-rebirth terminal silence
    expect(voidBeat.nodeBrightness).toBe(0);
    expect(voidBeat.lineAlphaScale).toBe(0);
    expect(voidBeat.auraIntensityScale).toBe(0);
    expect(finalDeathNoRebirth.nodeBrightness).toBe(0);
    expect(finalDeathNoRebirth.activity).toBe(0);

    // Rebirth dawn spark ignites before wrapping to 0
    expect(rebirth.rebirthGlow).toBeGreaterThan(0.5);
    expect(rebirth.auraIntensityScale).toBeGreaterThan(0.2);
  });

  it('maintains seamless continuity across rebirth wrap (p = 1.0 -> p = 0.0)', () => {
    const endOfRebirth = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'timeline',
      lifeProgress: 1.0,
      enableRebirth: true,
    });
    const startOfBirth = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'timeline',
      lifeProgress: 0.0,
      enableRebirth: true,
    });

    expect(endOfRebirth.volumeScale).toBeCloseTo(startOfBirth.volumeScale, 3);
    expect(endOfRebirth.nodeBirthThreshold).toBeCloseTo(startOfBirth.nodeBirthThreshold, 3);
    expect(endOfRebirth.nodeBrightness).toBeCloseTo(startOfBirth.nodeBrightness, 3);
    expect(endOfRebirth.lineAlphaScale).toBeCloseTo(startOfBirth.lineAlphaScale, 3);
    expect(endOfRebirth.dustAlphaScale).toBeCloseTo(startOfBirth.dustAlphaScale, 3);
    expect(endOfRebirth.auraIntensityScale).toBeCloseTo(startOfBirth.auraIntensityScale, 3);
    expect(endOfRebirth.bloomScale).toBeCloseTo(startOfBirth.bloomScale, 3);
  });

  it('differentiates all three death styles cleanly (dissolve, fade, collapse)', () => {
    const dissolve = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'timeline',
      lifeProgress: LIFE_STAGE_ANCHORS.death,
      deathStyle: 'dissolve',
    });
    const fade = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'timeline',
      lifeProgress: LIFE_STAGE_ANCHORS.death,
      deathStyle: 'fade',
    });
    const collapse = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'timeline',
      lifeProgress: LIFE_STAGE_ANCHORS.death,
      deathStyle: 'collapse',
    });

    expect(dissolve.dustDissolveOutward).toBeGreaterThan(1.0);
    expect(dissolve.dustCollapsePull).toBe(0);

    expect(fade.dustDissolveOutward).toBe(0);
    expect(fade.dustCollapsePull).toBe(0);

    expect(collapse.dustCollapsePull).toBeGreaterThan(0.3);
    expect(collapse.volumeScale).toBeLessThan(fade.volumeScale * 0.75);
  });

  it('decouples growth, activity, and aging independently in manual mode', () => {
    const hyperInfant = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'manual',
      manualGrowth: 0.1,
      manualActivity: 1.0,
      manualAging: 0.0,
    });
    const sleepingAdult = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'manual',
      manualGrowth: 1.0,
      manualActivity: 0.0,
      manualAging: 0.0,
    });

    expect(hyperInfant.volumeScale).toBeLessThan(0.4);
    expect(hyperInfant.pulseRateScale).toBeGreaterThan(0.25);

    expect(sleepingAdult.volumeScale).toBeCloseTo(1.0, 3);
    expect(sleepingAdult.pulseRateScale).toBe(0);
  });

  it('rolls distinct peak activity levels per generation and supercharges blazing peaks', () => {
    let peak = 1.38;
    const seen: number[] = [peak];
    for (let gen = 2; gen <= 6; gen++) {
      const nextPeak = rollGenerationPeakActivity(42 + gen * 997, gen, peak);
      expect(nextPeak).toBeGreaterThanOrEqual(0.65);
      expect(nextPeak).toBeLessThanOrEqual(1.72);
      expect(Math.abs(nextPeak - peak)).toBeGreaterThanOrEqual(0.18);
      seen.push(nextPeak);
      peak = nextPeak;
    }
    expect(new Set(seen).size).toBeGreaterThanOrEqual(5);

    const serenePrime = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'timeline',
      lifeProgress: 0.5,
      lifePeakActivity: 0.72,
    });
    const blazingPrime = evaluateLifecycleState({
      ...DEFAULT_MIND_PARAMS,
      lifecycleMode: 'timeline',
      lifeProgress: 0.5,
      lifePeakActivity: 1.58,
    });

    expect(blazingPrime.activity).toBeGreaterThan(1.5);
    expect(blazingPrime.pulseRateScale).toBeGreaterThan(serenePrime.pulseRateScale * 2.5);
    expect(blazingPrime.pulseSpeedScale).toBeGreaterThan(serenePrime.pulseSpeedScale * 1.4);
    expect(blazingPrime.surgeRate).toBeGreaterThan(0.4);
  });

  it('maintains a living twilight activity floor until death begins', () => {
    for (const lifePeakActivity of [0.68, 1.38, 1.65]) {
      for (const p of [0.82, 0.86, 0.895]) {
        const lateTwilight = evaluateLifecycleState({
          ...DEFAULT_MIND_PARAMS,
          lifecycleMode: 'timeline',
          lifeProgress: p,
          lifePeakActivity,
          lifeTwilightFloor: 0.22,
        });
        expect(lateTwilight.stage).toBe('twilight');
        expect(lateTwilight.activity).toBeGreaterThanOrEqual(0.219);
        expect(lateTwilight.pulseRateScale).toBeGreaterThan(0.2);
      }

      const enteredDeath = evaluateLifecycleState({
        ...DEFAULT_MIND_PARAMS,
        lifecycleMode: 'timeline',
        lifeProgress: LIFE_STAGE_ANCHORS.death,
        lifePeakActivity,
        lifeTwilightFloor: 0.22,
      });
      expect(enteredDeath.stage).toBe('death');
      expect(enteredDeath.activity).toBe(0);
    }
  });
});
