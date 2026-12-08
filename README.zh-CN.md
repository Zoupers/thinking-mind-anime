# thinking-mind-anime

[![MIT License](https://img.shields.io/badge/license-MIT-10b981.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6.svg)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-peer%20%3E%3D0.160-049ef4.svg)](https://threejs.org/)

[English](./README.md) | **简体中文**

基于 **Three.js** 构建的交互式 3D / 2D **思维拓扑波动网络**与**彗星流光突触脉冲**可视化库。

**[在线交互演示站 → https://zoupers.github.io/thinking-mind-anime/](https://zoupers.github.io/thinking-mind-anime/)**

---

## 核心特性

- **三种形态一键平滑切换（`formMode`）**
  - `'brain'` — 雕塑感 3D 双半球大脑皮层网络（含左右半球纵裂、细腻脑回起伏与深层思维核心）。
  - `'sphere'` — 悬浮 3D 球形思考网络（外层斐波那契发光球壳 + 内部翡翠鎏金核心节点）。
  - `'plane2d'` — 零交叉、去锐角划痕的 **2D 德劳内稳定三角网**（泊松间距 + 排斥松弛 + Bowyer-Watson 剖分），随波浪与引力弹性伸缩。
- **丝滑流星彗尾与仿生突触分裂传递**
  - 面向相机的渐细光带网格（Billboard Ribbon），结合 2 轮 Chaikin 拐角圆角平滑，跨节点转弯如流动光带。
  - 支持**节点级分支分裂（Y/多叉级联）**、**生物不应期防回弹**、**终点平滑吸收收尾**，以及前向动量导向的**高速长路径思维脉冲**。
- **可选 3D / 2D 鼠标引力互动**
  - 支持 **`'attract'`（柔和吸引）** 与 **`'repel'`（柔和排斥）** 两种模式，光标滑过时弹性牵引周围网络并唤醒附近突触脉冲。
- **双层开发者 API**
  - **开箱即用挂载**：`createThinkingMind(container, options)`（内置 `ResizeObserver` 容器自适应、可选 `background: null` 透明画布、Bloom 后期、3D/2D 镜头平滑过渡、`OrbitControls`）。
  - **底层 Three.js 组件**：`new NeuralMind(params)` — 可将 `mind.group` 直接嵌入任意已有 Three.js 场景。
- **轻量无冗余依赖**
  - 仅将 `three` 声明为 `peerDependencies`，输出纯净 ESM、CJS 与完整 `.d.ts` 类型声明（gzip 仅约 18 kB），且兼容 SSR / Node 环境。

---

## 安装

```bash
npm install thinking-mind-anime three
```

---

## 快速上手

### 1. 一行挂载到任意 DOM 容器

```ts
import { createThinkingMind } from 'thinking-mind-anime';

const container = document.getElementById('mind-canvas')!;

const mind = createThinkingMind(container, {
  formMode: 'brain',          // 'brain' | 'sphere' | 'plane2d'
  colorTheme: 'emeraldCosmic', // 'emeraldCosmic' | 'auroraCyber' | 'quantumCyan'
  enableMouseGravity: true,
  pulseSplitChance: 0.44,
  // 若希望透明背景叠加在自己的网页上，传入 background: null 即可
});

// 运行时平滑切换形态与主题
mind.setFormMode('plane2d');
mind.setColorTheme('auroraCyber');

// 局部更新任意参数（自动判断实时同步或重建几何）
mind.updateParams({
  pulseTailLength: 4.0,
  longPulseSpeedMult: 2.4,
  mouseGravityMode: 'repel',
});

// 触发一次级联思维脉冲爆发
mind.triggerThoughtBurst();

// 组件卸载时释放 WebGL 资源与监听
mind.dispose();
```

### 2. 嵌入现有 Three.js 场景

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

// 卸载清理
mind.dispose();
```

---

## 性能基准测试

在热路径中使用零分配 `Vector3` 缓冲池与空间哈希加速。以下为在 Node v26 下对编译后 ESM 产物（`dist/index.js`）执行 `npm run bench` 的实测 CPU 耗时（60fps 每帧总预算为 **16.67 ms**）：

| 基准项 | Mean | P50 | P95 | 理论帧率 / 吞吐 |
| --- | ---: | ---: | ---: | ---: |
| 2D 德劳内三角剖分（620 点，仅初始化一次） | 7.63 ms | 7.92 ms | 12.52 ms | 131 ops/s |
| 初始化 3D 大脑（620 节点） | 9.70 ms | 9.82 ms | 12.49 ms | 103 ops/s |
| 初始化 3D 球形（620 节点） | 6.77 ms | 6.80 ms | 8.35 ms | 148 ops/s |
| 初始化 2D 德劳内网络（620 节点） | 14.55 ms | 14.21 ms | 17.79 ms | 69 ops/s |
| **每帧更新 — 3D 大脑（620 节点 + 爆发 + 引力）** | **1.40 ms** | **1.17 ms** | **2.99 ms** | **~714 fps** |
| **每帧更新 — 3D 球形（620 节点 + 爆发 + 引力）** | **0.88 ms** | **0.80 ms** | **1.28 ms** | **~1134 fps** |
| **每帧更新 — 2D 德劳内（620 节点 + 爆发 + 引力）** | **0.40 ms** | **0.34 ms** | **0.76 ms** | **~2492 fps** |
| **每帧更新 — 3D 压力测试（1000 节点 + 爆发）** | **1.36 ms** | **1.26 ms** | **2.01 ms** | **~735 fps** |

---

## 常用配置项（`ThinkingMindOptions`）

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `formMode` | `'brain' \| 'sphere' \| 'plane2d'` | `'brain'` | 初始几何形态 |
| `colorTheme` | `'emeraldCosmic' \| 'auroraCyber' \| 'quantumCyan'` | `'emeraldCosmic'` | 内置配色主题 |
| `background` | `string \| number \| null` | `'#02040a'` | 画布背景色，传 `null` 开启透明背景 |
| `showBackdrop` | `boolean` | `true` | 是否显示深空微光背景穹顶 |
| `showStarfield` | `boolean` | `true` | 是否显示远景视差星空 |
| `enableControls` | `boolean` | `true` | 是否启用 `OrbitControls` 交互 |
| `enableDoubleClickBurst` | `boolean` | `true` | 是否允许双击画布触发脉冲爆发 |
| `stable2DMesh` | `boolean` | `true` | 2D 模式是否使用稳定零交叉德劳内三角网 |
| `enablePulses` | `boolean` | `true` | 是否开启突触脉冲与分裂级联 |
| `pulseSpeed` | `number` | `3.1` | 常规脉冲移动速度（单位/秒） |
| `longPulseRatio` | `number` | `0.38` | 高速长路径脉冲占比 |
| `longPulseSpeedMult` | `number` | `2.15` | 长路径脉冲加速倍率 |
| `pulseSplitChance` | `number` | `0.44` | 抵达节点时的分支分裂概率 |
| `pulseTailLength` | `number` | `3.4` | 流星彗尾长度 |
| `pulseTailWidth` | `number` | `0.068` | 彗尾头部半宽 |
| `enableMouseGravity` | `boolean` | `true` | 是否开启鼠标引力互动 |
| `mouseGravityMode` | `'attract' \| 'repel'` | `'attract'` | 鼠标引力模式（吸引 / 排斥） |
| `mouseGravityStrength` | `number` | `0.65` | 鼠标引力强度 |
| `onModeChange` | `(mode: MindFormMode) => void` | `undefined` | 形态切换回调 |

---

## 本地开发、测试与发布

```bash
# 安装依赖
npm install

# 启动本地交互演示站
npm run dev

# 类型检查 + 单元测试
npm run typecheck
npm test

# 运行性能基准测试（自动编译库产物后实测）
npm run bench

# 构建 npm 发布包 (ESM + CJS + .d.ts -> dist/)
npm run build:lib

# 构建 GitHub Pages 静态演示站 (-> dist-demo/)
npm run build:demo
```

---

## 开源协议

[MIT](./LICENSE) © 2026 Zoupers
