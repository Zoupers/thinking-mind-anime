import { performance } from 'node:perf_hooks';
import * as THREE from 'three';
import {
  buildStableDelaunayEdges,
  DEFAULT_MIND_PARAMS,
  NeuralMind,
  SeededRandom,
} from '../dist/index.js';

function makePoints2D(count) {
  const rng = new SeededRandom(42);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const pts = [];
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt((i + 0.5) / count) * 11;
    const th = i * golden + rng.range(-0.18, 0.18);
    pts.push({ x: Math.cos(th) * r, y: Math.sin(th) * r * 0.6 });
  }
  return pts;
}

function measure(name, fn, { warmup = 12, iterations = 120, isFrame = false } = {}) {
  for (let i = 0; i < warmup; i++) fn(i);

  const samples = new Float64Array(iterations);
  const memBefore = process.memoryUsage().heapUsed;

  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    fn(i + warmup);
    samples[i] = performance.now() - t0;
  }

  const memAfter = process.memoryUsage().heapUsed;
  const sorted = Array.from(samples).sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / iterations;
  const p50 = sorted[Math.floor(iterations * 0.5)];
  const p95 = sorted[Math.min(iterations - 1, Math.floor(iterations * 0.95))];
  const p99 = sorted[Math.min(iterations - 1, Math.floor(iterations * 0.99))];
  const heapKbPerOp = (memAfter - memBefore) / 1024 / iterations;

  return {
    name,
    mean,
    p50,
    p95,
    p99,
    fpsOrOps: isFrame ? `${Math.round(1000 / Math.max(0.001, mean))} fps` : `${(1000 / Math.max(0.001, mean)).toFixed(1)} ops/s`,
    heapKbPerOp,
  };
}

function formatTable(title, rows) {
  console.log(`\n=== ${title} ===`);
  console.log(
    `${'Benchmark'.padEnd(50)} | ${'Mean'.padStart(9)} | ${'P50'.padStart(9)} | ${'P95'.padStart(9)} | ${'P99'.padStart(9)} | ${'Throughput'.padStart(12)}`
  );
  console.log('-'.repeat(112));
  for (const r of rows) {
    console.log(
      `${r.name.padEnd(50)} | ${(r.mean.toFixed(3) + ' ms').padStart(9)} | ${(r.p50.toFixed(3) + ' ms').padStart(9)} | ${(r.p95.toFixed(3) + ' ms').padStart(9)} | ${(r.p99.toFixed(3) + ' ms').padStart(9)} | ${r.fpsOrOps.padStart(12)}`
    );
  }
}

console.log(`thinking-mind-anime performance benchmark (Node ${process.version})`);

// 1. 2D Delaunay Triangulation Benchmarks
const pts300 = makePoints2D(300);
const pts620 = makePoints2D(620);

const delaunayRows = [
  measure('buildStableDelaunayEdges (300 pts)', () => buildStableDelaunayEdges(pts300, 3.0, 19), {
    warmup: 3,
    iterations: 20,
  }),
  measure('buildStableDelaunayEdges (620 pts - default)', () => buildStableDelaunayEdges(pts620, 2.9, 19), {
    warmup: 2,
    iterations: 10,
  }),
];
formatTable('2D Delaunay Triangulation', delaunayRows);

// 2. Initialization Cost Benchmarks
const initRows = [
  measure(
    'new NeuralMind — 3D Brain (620 nodes)',
    () => {
      const m = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: 'brain' });
      m.dispose();
    },
    { warmup: 2, iterations: 12 }
  ),
  measure(
    'new NeuralMind — 3D Sphere (620 nodes)',
    () => {
      const m = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: 'sphere' });
      m.dispose();
    },
    { warmup: 2, iterations: 12 }
  ),
  measure(
    'new NeuralMind — 2D Delaunay (620 nodes)',
    () => {
      const m = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: 'plane2d' });
      m.dispose();
    },
    { warmup: 2, iterations: 10 }
  ),
];
formatTable('Initialization (Geometry + Buffers)', initRows);

// 3. Per-Frame 60fps Hot Path Benchmarks
const cam3D = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
cam3D.position.set(13.2, 4.4, 14.8);
cam3D.lookAt(0, 0, 0);
cam3D.updateMatrixWorld();

const cam2D = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
cam2D.position.set(0, 0, 19.2);
cam2D.lookAt(0, 0, 0);
cam2D.updateMatrixWorld();

const cursor = new THREE.Vector3(1.8, 0.6, 0);

const brainMind = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: 'brain', nodeCount: 620 });
const sphereMind = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: 'sphere', nodeCount: 620 });
const plane2DMind = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: 'plane2d', nodeCount: 620 });
const stressMind = new NeuralMind({ ...DEFAULT_MIND_PARAMS, formMode: 'brain', nodeCount: 1000 });

brainMind.triggerThoughtBurst(14);
sphereMind.triggerThoughtBurst(14);
plane2DMind.triggerThoughtBurst(14);
stressMind.triggerThoughtBurst(18);

const frameRows = [
  measure(
    'update() — 3D Brain (620 nodes + burst + gravity)',
    (i) => {
      if (i % 45 === 0) brainMind.triggerThoughtBurst(8);
      brainMind.update(i * 0.016, 0.016, cam3D, cursor);
    },
    { warmup: 20, iterations: 240, isFrame: true }
  ),
  measure(
    'update() — 3D Sphere (620 nodes + burst + gravity)',
    (i) => {
      if (i % 45 === 0) sphereMind.triggerThoughtBurst(8);
      sphereMind.update(i * 0.016, 0.016, cam3D, cursor);
    },
    { warmup: 20, iterations: 240, isFrame: true }
  ),
  measure(
    'update() — 2D Delaunay (620 nodes + burst + grav)',
    (i) => {
      if (i % 45 === 0) plane2DMind.triggerThoughtBurst(8);
      plane2DMind.update(i * 0.016, 0.016, cam2D, cursor);
    },
    { warmup: 20, iterations: 240, isFrame: true }
  ),
  measure(
    'update() — 3D Brain STRESS (1000 nodes + burst)',
    (i) => {
      if (i % 45 === 0) stressMind.triggerThoughtBurst(12);
      stressMind.update(i * 0.016, 0.016, cam3D, cursor);
    },
    { warmup: 20, iterations: 180, isFrame: true }
  ),
];

brainMind.dispose();
sphereMind.dispose();
plane2DMind.dispose();
stressMind.dispose();

formatTable('Per-Frame Simulation Hot Path (60fps budget = 16.67 ms)', frameRows);
