import './style.css';
import { createThinkingMind, LifecycleSnapshot, MindFormMode } from '../src/index';
import { DemoUiHandle, setupDemoGui } from './ui';

const container = document.getElementById('app');
if (!container) {
  throw new Error('Missing #app mount container');
}

const titleEl = document.querySelector('#hud .hud-title');
const hintEl = document.querySelector('#hud .hud-hint');

function updateHudForMode(mode: MindFormMode): void {
  if (titleEl) {
    titleEl.textContent =
      mode === 'plane2d'
        ? 'THINKING MIND · 2D 德劳内神经网络'
        : mode === 'sphere'
          ? 'THINKING MIND · 3D 球形思考网络'
          : 'THINKING MIND · 3D 大脑思维网络';
  }
  if (hintEl) {
    hintEl.textContent =
      mode === 'plane2d'
        ? '移动鼠标引力互动 · 滚轮缩放 · 双击触发彗星脉冲 · 底部演播一生周期 · Space 播放/暂停'
        : '左键旋转 · 滚轮缩放 · 鼠标引力互动 · 双击脉冲爆发 · 底部演播生老病死与轮回 · Space 播放/暂停';
  }
}

let uiHandle: DemoUiHandle | null = null;

const mindScene = createThinkingMind(container, {
  formMode: 'brain',
  lifecycleMode: 'timeline',
  lifeProgress: 0.012,
  lifeAutoPlay: true,
  lifeDuration: 50,
  enableRebirth: true,
  deathStyle: 'dissolve',
  lifePeakActivity: 1.38,
  randomizePeakPerLife: true,
  manualActivity: 1.35,
  onModeChange: updateHudForMode,
  onLifecycleUpdate: (snap: LifecycleSnapshot) => {
    uiHandle?.syncLifecycle(snap);
  },
});

uiHandle = setupDemoGui(mindScene);
