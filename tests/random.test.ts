import { describe, expect, it } from 'vitest';
import { clamp, NoiseField, SeededRandom, smoothstep } from '../src/math/random';

describe('SeededRandom', () => {
  it('produces identical deterministic sequences for the same seed', () => {
    const a = new SeededRandom(12345);
    const b = new SeededRandom(12345);
    for (let i = 0; i < 50; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('produces distinct sequences for different seeds', () => {
    const a = new SeededRandom(42);
    const b = new SeededRandom(43);
    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());
    expect(seqA).not.toEqual(seqB);
  });

  it('respects range bounds and produces finite gaussian samples', () => {
    const rng = new SeededRandom(999);
    for (let i = 0; i < 200; i++) {
      const r = rng.range(-5, 12);
      expect(r).toBeGreaterThanOrEqual(-5);
      expect(r).toBeLessThan(12);
      expect(Number.isFinite(rng.gaussian())).toBe(true);
    }
  });

  it('generates sorted Poisson events strictly within [start, end)', () => {
    const rng = new SeededRandom(77);
    const events = rng.poissonEvents(0.1, 0.9, 5);
    for (let i = 0; i < events.length; i++) {
      expect(events[i]).toBeGreaterThanOrEqual(0.1);
      expect(events[i]).toBeLessThan(0.9);
      if (i > 0) {
        expect(events[i]).toBeGreaterThan(events[i - 1]);
      }
    }
  });
});

describe('NoiseField & math helpers', () => {
  it('returns deterministic, finite, smooth values in 1D, 2D, and 3D', () => {
    const n1 = new NoiseField(42);
    const n2 = new NoiseField(42);
    expect(n1.noise1D(1.37)).toBe(n2.noise1D(1.37));
    expect(n1.noise2D(2.1, -3.4)).toBe(n2.noise2D(2.1, -3.4));
    expect(n1.noise3D(0.5, 1.2, -0.8)).toBe(n2.noise3D(0.5, 1.2, -0.8));

    // Smoothness check: tiny input step yields tiny output delta
    const a = n1.noise3D(1.0, 2.0, 3.0);
    const b = n1.noise3D(1.001, 2.0, 3.0);
    expect(Math.abs(a - b)).toBeLessThan(0.02);
  });

  it('evaluates clamp and smoothstep accurately', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(smoothstep(0, 1, -0.5)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(0, 1, 1.5)).toBe(1);
  });
});
