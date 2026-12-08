# thinking-mind-anime

[![MIT License](https://img.shields.io/badge/license-MIT-10b981.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6.svg)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-peer%20%3E%3D0.160-049ef4.svg)](https://threejs.org/)

**English** | [简体中文](./README.zh-CN.md)

Interactive 3D & 2D neural thought constellation and synaptic comet-pulse visualization library powered by **Three.js**.

**[Live Interactive Demo → https://zoupers.github.io/thinking-mind-anime/](https://zoupers.github.io/thinking-mind-anime/)**

---

## Features

- **Three Seamless Thought Forms (`formMode`)**
  - `'brain'` — Sculpted 3D dual-hemisphere cerebral cortex with subtle longitudinal fissure, cortical folds, and deep inner synaptic core.
  - `'sphere'` — Luminous 3D celestial thought sphere with quasi-uniform Fibonacci outer shell and radiant core.
  - `'plane2d'` — Stable, zero-crossing, acute-free **2D Delaunay triangulation** neural field (Poisson-spaced + relaxed) that flexes and breathes elastically.
- **Silky Comet-Tail Synaptic Pulses**
  - Camera-facing tapered plasma ribbons with Chaikin corner-rounding across multiple connected edges.
  - Biological **node-level branching splits**, refractory-period anti-looping, smooth terminal absorption drain, and **high-speed forward-steered long-path insight pulses**.
- **Optional 3D / 2D Mouse Gravity Field**
  - Smooth elastic attraction (`'attract'`) or repulsion (`'repel'`) that gently bends the neural web and awakens nearby synaptic cascades as the pointer glides over the canvas.
- **Dual-Layer Developer API**
  - **Turnkey DOM Mount**: `createThinkingMind(container, options)` (includes responsive `ResizeObserver`, optional transparent canvas, bloom post-processing, smooth 3D/2D camera glide, and `OrbitControls`).
  - **Low-Level Three.js Component**: `new NeuralMind(params)` — drop `mind.group` directly into any existing Three.js scene.
- **Zero Extra Runtime Dependencies**
  - Only `three` as a `peerDependency`; ships clean ESM, CJS, and full `.d.ts` TypeScript declarations.

---

## Installation

```bash
npm install thinking-mind-anime three
```

---

## Quick Start

### 1. Turnkey Mount into Any DOM Container

```ts
import { createThinkingMind } from 'thinking-mind-anime';

const container = document.getElementById('mind-canvas')!;

const mind = createThinkingMind(container, {
  formMode: 'brain',          // 'brain' | 'sphere' | 'plane2d'
  colorTheme: 'emeraldCosmic', // 'emeraldCosmic' | 'auroraCyber' | 'quantumCyan'
  enableMouseGravity: true,
  pulseSplitChance: 0.44,
  // Use `background: null` for a transparent canvas layered over your own page background
});

// Switch forms smoothly at runtime
mind.setFormMode('plane2d');
mind.setColorTheme('auroraCyber');

// Update any subset of parameters dynamically
mind.updateParams({
  pulseTailLength: 4.0,
  longPulseSpeedMult: 2.4,
  mouseGravityMode: 'repel',
});

// Trigger a dramatic cascading thought burst
mind.triggerThoughtBurst();

// Lifecycle cleanup (e.g. in React useEffect return / Vue onUnmounted)
mind.dispose();
```

### 2. Embed `NeuralMind` Inside an Existing Three.js Scene

```ts
import * as THREE from 'three';
import { NeuralMind, DEFAULT_MIND_PARAMS } from 'thinking-mind-anime';

const mind = new NeuralMind({
  ...DEFAULT_MIND_PARAMS,
  formMode: 'sphere',
  sphereRadius: 6,
});

scene.add(mind.group);

function animate(elapsedSeconds: number, deltaSeconds: number) {
  mind.update(elapsedSeconds, deltaSeconds, camera, null);
  renderer.render(scene, camera);
}

// Cleanup when unmounting
mind.dispose();
```

---

## API Reference

### `createThinkingMind(container: HTMLElement, options?: ThinkingMindOptions): ThinkingMindScene`

#### Key Scene Options (`ThinkingMindOptions`)

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `formMode` | `'brain' \| 'sphere' \| 'plane2d'` | `'brain'` | Initial geometry layout |
| `colorTheme` | `'emeraldCosmic' \| 'auroraCyber' \| 'quantumCyan'` | `'emeraldCosmic'` | Built-in color palette |
| `background` | `string \| number \| null` | `'#02040a'` | Background color, or `null` for transparent canvas |
| `showBackdrop` | `boolean` | `true` | Render the deep cosmic radial sky dome |
| `showStarfield` | `boolean` | `true` | Render distant background parallax stars |
| `enableControls` | `boolean` | `true` | Enable `OrbitControls` interaction |
| `enableDoubleClickBurst` | `boolean` | `true` | Trigger pulse burst on canvas double-click |
| `stable2DMesh` | `boolean` | `true` | Use zero-crossing Bowyer-Watson Delaunay mesh in 2D |
| `enablePulses` | `boolean` | `true` | Enable synaptic comet pulses & splits |
| `pulseSpeed` | `number` | `3.1` | Base pulse velocity (world units/sec) |
| `longPulseRatio` | `number` | `0.38` | Ratio of fast forward-steered long-path pulses |
| `longPulseSpeedMult` | `number` | `2.15` | Speed multiplier for long-path pulses |
| `pulseSplitChance` | `number` | `0.44` | Probability of branching split at each visited node |
| `pulseTailLength` | `number` | `3.4` | Physical length of tapered comet ribbon tail |
| `pulseTailWidth` | `number` | `0.068` | Base half-width behind the comet head |
| `enableMouseGravity` | `boolean` | `true` | Enable elastic pointer attraction/repulsion |
| `mouseGravityMode` | `'attract' \| 'repel'` | `'attract'` | Pointer gravity direction |
| `mouseGravityStrength` | `number` | `0.65` | Elastic pointer displacement strength |
| `onModeChange` | `(mode: MindFormMode) => void` | `undefined` | Callback invoked when form mode switches |

#### Instance Methods (`ThinkingMindScene`)

- `setFormMode(mode)` — Switch layout with smooth camera transition.
- `setColorTheme(theme)` — Switch color theme immediately.
- `updateParams(patch)` — Update any parameters (automatically chooses instant sync vs. geometry rebuild).
- `triggerThoughtBurst(sparkCount?)` — Launch an immediate branching pulse cascade.
- `pause()` / `resume()` — Pause or resume rendering loop.
- `resize()` — Manually resync viewport dimensions (handled automatically via `ResizeObserver`).
- `dispose()` — Release all WebGL buffers, shaders, listeners, and remove canvas from DOM.

---

## Performance Benchmarks

Measured against the compiled ESM bundle (`dist/index.js`) via `npm run bench` (Node v26; 60fps frame budget = **16.67 ms**), using zero-allocation `Vector3` pools and spatial hashing on the simulation hot path:

| Benchmark | Mean | P50 | P95 | Throughput |
| --- | ---: | ---: | ---: | ---: |
| 2D Delaunay triangulation (620 pts, init only) | 7.63 ms | 7.92 ms | 12.52 ms | 131 ops/s |
| Init 3D Brain (620 nodes) | 9.70 ms | 9.82 ms | 12.49 ms | 103 ops/s |
| Init 3D Sphere (620 nodes) | 6.77 ms | 6.80 ms | 8.35 ms | 148 ops/s |
| Init 2D Delaunay Field (620 nodes) | 14.55 ms | 14.21 ms | 17.79 ms | 69 ops/s |
| **Per-frame `update()` — 3D Brain (620 nodes + burst + gravity)** | **1.40 ms** | **1.17 ms** | **2.99 ms** | **~714 fps** |
| **Per-frame `update()` — 3D Sphere (620 nodes + burst + gravity)** | **0.88 ms** | **0.80 ms** | **1.28 ms** | **~1134 fps** |
| **Per-frame `update()` — 2D Delaunay (620 nodes + burst + gravity)** | **0.40 ms** | **0.34 ms** | **0.76 ms** | **~2492 fps** |
| **Per-frame `update()` — 3D Brain Stress (1000 nodes + burst)** | **1.36 ms** | **1.26 ms** | **2.01 ms** | **~735 fps** |

---

## Local Development & Publishing

```bash
# 1. Install dependencies
npm install

# 2. Start interactive demo playground locally
npm run dev

# 3. Typecheck, unit tests & performance benchmark
npm run typecheck
npm test
npm run bench

# 4. Build npm library bundle (ESM + CJS + .d.ts -> dist/)
npm run build:lib

# 5. Build static GitHub Pages demo site (-> dist-demo/)
npm run build:demo
```

### Deploying to GitHub Pages & Publishing to npm

1. Push this repository to `https://github.com/Zoupers/thinking-mind-anime` on branch `main`.
2. In GitHub repository **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. Every push to `main` automatically deploys the demo to `https://zoupers.github.io/thinking-mind-anime/`.
3. To publish to npm via GitHub Actions, add your npm automation token as repository secret **`NPM_TOKEN`**, then tag and push a release:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
   Or publish locally via `npm login && npm publish --access public`.

---

## License

[MIT](./LICENSE) © 2026 Zoupers
