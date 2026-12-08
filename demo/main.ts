import './style.css';
import { createThinkingMind, MindFormMode } from '../src/index';
import { setupDemoGui } from './ui';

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
        ? '移动鼠标引力互动 · 滚轮缩放 · 右键平移 · 双击触发彗星脉冲 · 右上角实时调参'
        : '左键旋转 · 滚轮缩放 · 移动鼠标引力互动 · 双击触发彗星脉冲 · 右上角实时调参';
  }
}

const mindScene = createThinkingMind(container, {
  formMode: 'brain',
  onModeChange: updateHudForMode,
});

setupDemoGui(mindScene);
