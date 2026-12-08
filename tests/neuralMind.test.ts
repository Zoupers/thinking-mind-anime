import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ColorTheme,
  DEFAULT_MIND_PARAMS,
  MindFormMode,
  NeuralMind,
} from '../src/index';

function createTestCamera(mode: MindFormMode): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
  if (mode === 'plane2d') cam.position.set(0, 0, 19.2);
  else if (mode === 'sphere') cam.position.set(13.8, 4.8, 17.6);
  else cam.position.set(13.2, 4.4, 14.8);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  return cam;
}

function getMeshBuffers(mind: NeuralMind) {
  const points = mind.group.children.filter((c): c is THREE.Points => c instanceof THREE.Points);
  const lines = mind.group.children.filter(
    (c): c is THREE.LineSegments => c instanceof THREE.LineSegments
  );
  const meshes = mind.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
  return {
    nodePoints: points[0],
    headPoints: points[1],
    dustPoints: points[2],
    topoLines: lines[0],
    cometRibbon: meshes[0],
    auraMesh: meshes[1],
  };
}

describe('NeuralMind core simulation', () => {
  it.each<MindFormMode>(['brain', 'sphere', 'plane2d'])(
    'initializes %s mode cleanly with finite buffers and active topological links',
    (mode) => {
      const mind = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: mode, nodeCount: 360 });
      const cam = createTestCamera(mode);

      for (let f = 1; f <= 15; f++) {
        mind.update(f * 0.016, 0.016, cam, null);
      }

      const { nodePoints, topoLines, cometRibbon } = getMeshBuffers(mind);
      const posAttr = nodePoints.geometry.attributes.position as THREE.BufferAttribute;
      expect(posAttr.count).toBeGreaterThan(200);

      for (let i = 0; i < posAttr.array.length; i++) {
        expect(Number.isFinite(posAttr.array[i])).toBe(true);
      }

      expect(topoLines.geometry.drawRange.count).toBeGreaterThan(100);
      expect(cometRibbon.geometry.drawRange.count).toBeGreaterThan(0);

      mind.dispose();
    }
  );

  it('keeps all nodes strictly planar (z === 0) in plane2d mode under waves & mouse gravity', () => {
    const mind = new NeuralMind({
      ...DEFAULT_MIND_PARAMS,
      formMode: 'plane2d',
      nodeCount: 300,
      enableMouseGravity: true,
    });
    const cam = createTestCamera('plane2d');
    const cursor = new THREE.Vector3(2.4, -1.2, 0);

    for (let f = 1; f <= 20; f++) {
      mind.update(f * 0.016, 0.016, cam, cursor);
    }

    const { nodePoints } = getMeshBuffers(mind);
    const pos = nodePoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getZ(i)).toBe(0);
    }

    mind.dispose();
  });

  it('attracts and repels nearby nodes smoothly under mouse gravity', () => {
    const cursor = new THREE.Vector3(0, 0, 0);
    const cam = createTestCamera('plane2d');

    const baseMind = new NeuralMind({
      ...DEFAULT_MIND_PARAMS,
      formMode: 'plane2d',
      nodeCount: 240,
      waveAmp: 0,
      enableMouseGravity: false,
    });
    const attractMind = new NeuralMind({
      ...DEFAULT_MIND_PARAMS,
      formMode: 'plane2d',
      nodeCount: 240,
      waveAmp: 0,
      enableMouseGravity: true,
      mouseGravityMode: 'attract',
      mouseGravityStrength: 1.0,
    });
    const repelMind = new NeuralMind({
      ...DEFAULT_MIND_PARAMS,
      formMode: 'plane2d',
      nodeCount: 240,
      waveAmp: 0,
      enableMouseGravity: true,
      mouseGravityMode: 'repel',
      mouseGravityStrength: 1.0,
    });

    for (let f = 1; f <= 45; f++) {
      baseMind.update(f * 0.016, 0.016, cam, cursor);
      attractMind.update(f * 0.016, 0.016, cam, cursor);
      repelMind.update(f * 0.016, 0.016, cam, cursor);
    }

    const avgRadius = (m: NeuralMind) => {
      const pos = getMeshBuffers(m).nodePoints.geometry.attributes.position as THREE.BufferAttribute;
      let sum = 0;
      let count = 0;
      for (let i = 0; i < pos.count; i++) {
        const d = Math.hypot(pos.getX(i), pos.getY(i));
        if (d < 4.5) {
          sum += d;
          count++;
        }
      }
      return sum / Math.max(1, count);
    };

    const rBase = avgRadius(baseMind);
    const rAttract = avgRadius(attractMind);
    const rRepel = avgRadius(repelMind);

    expect(rAttract).toBeLessThan(rBase - 0.05);
    expect(rRepel).toBeGreaterThan(rBase + 0.05);

    baseMind.dispose();
    attractMind.dispose();
    repelMind.dispose();
  });

  it('spawns comet ribbons on triggerThoughtBurst and clears them when pulses are disabled', () => {
    const params = { ...DEFAULT_MIND_PARAMS, formMode: 'brain' as const, nodeCount: 300 };
    const mind = new NeuralMind(params);
    const cam = createTestCamera('brain');

    mind.triggerThoughtBurst(12);
    for (let f = 1; f <= 12; f++) {
      mind.update(f * 0.016, 0.016, cam, null);
    }

    const { cometRibbon, headPoints } = getMeshBuffers(mind);
    expect(cometRibbon.geometry.drawRange.count).toBeGreaterThan(30);
    expect(headPoints.geometry.drawRange.count).toBeGreaterThan(0);

    mind.syncParams({ ...params, enablePulses: false }, false);
    mind.update(0.3, 0.016, cam, null);
    expect(cometRibbon.geometry.drawRange.count).toBe(0);
    expect(headPoints.geometry.drawRange.count).toBe(0);

    mind.dispose();
  });

  it('recolors cleanly across all color themes without throwing', () => {
    const params = { ...DEFAULT_MIND_PARAMS, nodeCount: 240 };
    const mind = new NeuralMind(params);
    const themes: ColorTheme[] = ['emeraldCosmic', 'auroraCyber', 'quantumCyan'];
    for (const colorTheme of themes) {
      expect(() => mind.syncParams({ ...params, colorTheme }, true)).not.toThrow();
    }
    mind.dispose();
  });

  it('maintains real-time 60fps CPU budget (< 8ms avg/frame) under heavy burst + mouse gravity', () => {
    const mind = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: 'brain', nodeCount: 620 });
    const cam = createTestCamera('brain');
    const cursor = new THREE.Vector3(1.5, 0.8, 0.4);

    // Warm up JIT
    mind.triggerThoughtBurst(16);
    for (let i = 0; i < 15; i++) {
      mind.update(i * 0.016, 0.016, cam, cursor);
    }

    const frames = 90;
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
      if (i % 30 === 0) mind.triggerThoughtBurst(10);
      mind.update((i + 15) * 0.016, 0.016, cam, cursor);
    }
    const elapsedMs = performance.now() - t0;
    const avgFrameMs = elapsedMs / frames;

    // Generous CI ceiling (well inside 16.67ms 60fps frame budget, leaving room for WebGL draw & bloom)
    expect(avgFrameMs).toBeLessThan(8.0);
    mind.dispose();
  });
});
