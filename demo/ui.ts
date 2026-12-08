import GUI from 'lil-gui';
import {
  DEFAULT_MIND_PARAMS,
  MindFormMode,
  ThinkingMindScene,
} from '../src/index';

export function setupDemoGui(mindScene: ThinkingMindScene): GUI {
  const params = mindScene.params;
  const gui = new GUI({ title: 'thinking-mind-anime 控制台', width: 285 });

  let rebuildTimer: number | null = null;
  const scheduleRebuild = () => {
    if (rebuildTimer !== null) {
      window.clearTimeout(rebuildTimer);
    }
    rebuildTimer = window.setTimeout(() => {
      rebuildTimer = null;
      mindScene.rebuildMind();
    }, 100);
  };

  const syncLive = () => mindScene.syncRenderParams(false);
  const syncRecolor = () => mindScene.syncRenderParams(true);

  const modePills = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#mode-bar button.mode-pill')
  );
  const syncModePills = (activeMode: MindFormMode) => {
    for (const pill of modePills) {
      pill.classList.toggle('active', pill.dataset.mode === activeMode);
    }
  };

  const applyMode = (mode: MindFormMode) => {
    params.formMode = mode;
    syncModePills(mode);
    modeController.updateDisplay();
    mindScene.setFormMode(mode);
  };

  const modeController = gui
    .add(params, 'formMode', {
      '3D 大脑网络': 'brain',
      '3D 球形网络': 'sphere',
      '2D 平面网络': 'plane2d',
    })
    .name('形态模式')
    .onChange((val: MindFormMode) => {
      syncModePills(val);
      mindScene.setFormMode(val);
    });

  for (const pill of modePills) {
    pill.addEventListener('click', () => {
      const m = pill.dataset.mode as MindFormMode | undefined;
      if (m) applyMode(m);
    });
  }

  // 1. Sculptural Form Dimensions
  const formFolder = gui.addFolder('1. 形态与尺寸');
  formFolder.add(params, 'brainSculpt', 0.0, 1.0, 0.02).name('大脑塑形度 (脑模式)').onChange(scheduleRebuild);
  formFolder.add(params, 'hemisphereGap', 0.0, 0.65, 0.02).name('左右半球沟裂').onChange(scheduleRebuild);
  formFolder.add(params, 'corticalFolds', 0.0, 0.4, 0.01).name('脑回纹理起伏').onChange(scheduleRebuild);
  formFolder.add(params, 'sphereRadius', 3.5, 9.0, 0.1).name('球体半径 (球模式)').onChange(scheduleRebuild);
  formFolder.add(params, 'scaleX', 3.5, 9.5, 0.1).name('脑左右宽度').onChange(scheduleRebuild);
  formFolder.add(params, 'scaleY', 2.8, 7.5, 0.1).name('脑穹顶高度').onChange(scheduleRebuild);
  formFolder.add(params, 'scaleZ', 4.0, 10.5, 0.1).name('脑前后纵深').onChange(scheduleRebuild);
  formFolder.add(params, 'innerNodeRatio', 0.0, 0.55, 0.02).name('内部核心节点占比').onChange(scheduleRebuild);

  // 2. particles.js Fluctuating Topological Web & Stable 2D Delaunay Mesh
  const webFolder = gui.addFolder('2. 拓扑波动网 (particles.js)');
  webFolder.add(params, 'stable2DMesh').name('2D 稳定德劳内网格').onChange(syncLive);
  webFolder.add(params, 'nodeCount', 180, 1000, 20).name('神经节点数').onChange(scheduleRebuild);
  webFolder.add(params, 'connectDist', 0.9, 3.4, 0.05).name('连线距离阈值').onChange(syncLive);
  webFolder.add(params, 'maxConnections', 2, 10, 1).name('单点最大连线').onChange(syncLive);
  webFolder.add(params, 'waveAmp', 0.0, 0.45, 0.01).name('波动振幅').onChange(syncLive);
  webFolder.add(params, 'waveSpeed', 0.0, 2.2, 0.05).name('波动速度').onChange(syncLive);
  webFolder.add(params, 'lineOpacity', 0.05, 1.0, 0.02).name('连线亮度').onChange(syncLive);
  webFolder.add(params, 'nodeSize', 0.4, 1.8, 0.05).name('节点大小').onChange(syncLive);

  // 3. Synaptic Thought Pulses: Tapered Comet Ribbons, Splits & Long Paths
  const pulseFolder = gui.addFolder('3. 思维脉冲 · 分裂与长路径');
  pulseFolder.add(params, 'enablePulses').name('开启思维脉冲').onChange(syncLive);
  pulseFolder.add(params, 'pulseRate', 0.4, 8.0, 0.2).name('自发激发频率').onChange(syncLive);
  pulseFolder.add(params, 'pulseSpeed', 0.8, 8.0, 0.1).name('常规脉冲速度').onChange(syncLive);
  pulseFolder.add(params, 'longPulseRatio', 0.0, 1.0, 0.02).name('长路径脉冲占比').onChange(syncLive);
  pulseFolder.add(params, 'longPulseSpeedMult', 1.0, 3.5, 0.05).name('长路径加速倍率').onChange(syncLive);
  pulseFolder.add(params, 'pulseSplitChance', 0.0, 0.9, 0.02).name('节点分裂概率').onChange(syncLive);
  pulseFolder.add(params, 'pulseTailLength', 0.8, 6.5, 0.1).name('彗尾拖尾长度').onChange(syncLive);
  pulseFolder.add(params, 'pulseTailWidth', 0.04, 0.28, 0.01).name('彗尾头部宽度').onChange(syncLive);
  pulseFolder.add(params, 'pulseIntensity', 0.3, 2.5, 0.05).name('脉冲亮度').onChange(syncLive);

  // 4. Optional Mouse Gravity Interaction
  const gravityFolder = gui.addFolder('4. 鼠标引力互动');
  gravityFolder.add(params, 'enableMouseGravity').name('开启鼠标引力').onChange(syncLive);
  gravityFolder
    .add(params, 'mouseGravityMode', { '柔和吸引': 'attract', '柔和排斥': 'repel' })
    .name('引力模式')
    .onChange(syncLive);
  gravityFolder.add(params, 'mouseGravityStrength', 0.0, 1.6, 0.05).name('引力强度').onChange(syncLive);
  gravityFolder.add(params, 'mouseGravityRadius', 1.8, 9.0, 0.2).name('影响半径').onChange(syncLive);

  // 5. Palette, Stardust & Bloom
  const lookFolder = gui.addFolder('5. 色彩 · 星尘 · 辉光');
  lookFolder
    .add(params, 'colorTheme', {
      '翡翠鎏金 → 宇宙蓝紫': 'emeraldCosmic',
      '暖橙 → 紫罗兰 → 冰蓝': 'auroraCyber',
      '量子冰蓝思维': 'quantumCyan',
    })
    .name('配色主题')
    .onChange(() => {
      syncRecolor();
      scheduleRebuild();
    });
  lookFolder.add(params, 'goldAccentRatio', 0.0, 0.65, 0.02).name('鎏金亮点比例').onChange(syncRecolor);
  lookFolder.add(params, 'innerCoreGlow', 0.0, 1.2, 0.02).name('深层核心微光').onChange(syncLive);
  lookFolder.add(params, 'dustCount', 0, 7000, 250).name('意识星尘数').onChange(scheduleRebuild);
  lookFolder.add(params, 'bloomStrength', 0.0, 1.5, 0.02).name('Bloom 强度').onChange(syncLive);
  lookFolder.add(params, 'bloomRadius', 0.0, 1.1, 0.02).name('Bloom 半径').onChange(syncLive);
  lookFolder.add(params, 'bloomThreshold', 0.05, 0.9, 0.02).name('Bloom 阈值').onChange(syncLive);
  lookFolder.add(params, 'exposure', 0.5, 1.7, 0.02).name('全局曝光').onChange(syncLive);
  lookFolder.add(params, 'autoRotate').name('缓慢自动旋转').onChange(syncLive);
  lookFolder.add(params, 'autoRotateSpeed', 0.0, 2.0, 0.05).name('旋转速度').onChange(syncLive);

  const actions = {
    burst: () => mindScene.triggerThoughtBurst(),
    randomizeSeed: () => {
      params.seed = Math.floor(Math.random() * 99999) + 1;
      seedController.updateDisplay();
      mindScene.rebuildMind();
    },
    resetDefaults: () => {
      const currentMode = params.formMode;
      Object.assign(params, DEFAULT_MIND_PARAMS, { formMode: currentMode });
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      syncModePills(currentMode);
      mindScene.setFormMode(currentMode);
      mindScene.syncRenderParams(true);
    },
  };

  const seedController = gui.add(params, 'seed', 1, 99999, 1).name('随机种子').onChange(scheduleRebuild);
  gui.add(actions, 'burst').name('⚡ 触发思维脉冲爆发');
  gui.add(actions, 'randomizeSeed').name('🎲 随机新神经结构');
  gui.add(actions, 'resetDefaults').name('↺ 恢复默认参数');

  formFolder.close();
  webFolder.close();
  pulseFolder.close();
  gravityFolder.close();
  lookFolder.close();
  syncModePills(params.formMode);

  return gui;
}
