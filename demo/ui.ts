import GUI from 'lil-gui';
import {
  DEFAULT_MIND_PARAMS,
  LifecycleSnapshot,
  MindDeathStyle,
  MindFormMode,
  MindLifecycleMode,
  MindLifeStage,
  ThinkingMindScene,
} from '../src/index';

const STAGE_LABELS: Record<MindLifeStage, string> = {
  birth: '初生萌芽',
  growth: '成长塑形',
  prime: '壮年巅峰',
  twilight: '末年衰退',
  death: '归于寂灭',
  rebirth: '轮回重生',
};

export interface DemoUiHandle {
  gui: GUI;
  syncLifecycle: (snap: LifecycleSnapshot) => void;
}

export function setupDemoGui(mindScene: ThinkingMindScene): DemoUiHandle {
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

  // 0. Lifecycle Evolution (Birth -> Growth -> Prime -> Twilight -> Death -> Rebirth)
  const lifeFolder = gui.addFolder('0. 生命周期演化');
  const lifeModeCtrl = lifeFolder
    .add(params, 'lifecycleMode', {
      '时间轴演播': 'timeline',
      '独立维度自由调节': 'manual',
      '关闭（常驻壮年）': 'off',
    })
    .name('演化模式')
    .onChange((val: MindLifecycleMode) => {
      mindScene.setLifecycleMode(val);
    });
  const lifeProgressCtrl = lifeFolder
    .add(params, 'lifeProgress', 0.0, 1.0, 0.002)
    .name('生命周期进度')
    .onChange((val: number) => {
      mindScene.setLifeProgress(val);
    });
  const lifeAutoPlayCtrl = lifeFolder
    .add(params, 'lifeAutoPlay')
    .name('自动播放一生')
    .onChange((val: boolean) => {
      if (val) mindScene.playLifecycle();
      else mindScene.pauseLifecycle();
    });
  lifeFolder.add(params, 'lifeDuration', 12, 120, 1).name('一生时长 (秒)').onChange(syncLive);
  const enableRebirthCtrl = lifeFolder
    .add(params, 'enableRebirth')
    .name('死亡后轮回重生')
    .onChange(() => {
      syncLive();
      syncLifecycle(mindScene.getLifecycleState());
    });
  const deathStyleCtrl = lifeFolder
    .add(params, 'deathStyle', {
      '余烬逸散（化作星尘）': 'dissolve',
      '熄灭静默（暗淡沉寂）': 'fade',
      '回归坍缩（向心收敛）': 'collapse',
    })
    .name('末年与死亡样式')
    .onChange((val: MindDeathStyle) => {
      mindScene.setDeathStyle(val);
    });
  const peakActivityCtrl = lifeFolder
    .add(params, 'lifePeakActivity', 0.55, 1.8, 0.02)
    .name('本世巅峰活跃值')
    .onChange(() => {
      syncLive();
      syncLifecycle(mindScene.getLifecycleState());
    });
  const twilightFloorCtrl = lifeFolder
    .add(params, 'lifeTwilightFloor', 0.0, 0.5, 0.02)
    .name('末年活跃下限')
    .onChange(() => {
      syncLive();
      syncLifecycle(mindScene.getLifecycleState());
    });
  const randomizePeakCtrl = lifeFolder
    .add(params, 'randomizePeakPerLife')
    .name('每世随机巅峰活跃')
    .onChange(syncLive);
  const manualGrowthCtrl = lifeFolder
    .add(params, 'manualGrowth', 0.0, 1.0, 0.01)
    .name('发育成长度 (自由)')
    .onChange(() => {
      if (params.lifecycleMode !== 'manual') mindScene.setLifecycleMode('manual');
      else syncLive();
    });
  const manualActivityCtrl = lifeFolder
    .add(params, 'manualActivity', 0.0, 1.7, 0.01)
    .name('思维活跃度 (自由)')
    .onChange(() => {
      if (params.lifecycleMode !== 'manual') mindScene.setLifecycleMode('manual');
      else syncLive();
    });
  const manualAgingCtrl = lifeFolder
    .add(params, 'manualAging', 0.0, 1.0, 0.01)
    .name('衰老消逝度 (自由)')
    .onChange(() => {
      if (params.lifecycleMode !== 'manual') mindScene.setLifecycleMode('manual');
      else syncLive();
    });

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
    rebirth: () => {
      mindScene.rebirth(true);
      seedController.updateDisplay();
    },
    randomizeSeed: () => {
      params.seed = Math.floor(Math.random() * 99999) + 1;
      seedController.updateDisplay();
      mindScene.rebuildMind();
    },
    resetDefaults: () => {
      const currentMode = params.formMode;
      Object.assign(params, DEFAULT_MIND_PARAMS, {
        formMode: currentMode,
        lifecycleMode: 'timeline',
        lifeProgress: 0.012,
        lifeAutoPlay: true,
        lifeDuration: 50,
        enableRebirth: true,
        lifePeakActivity: 1.38,
        randomizePeakPerLife: true,
        manualActivity: 1.35,
      });
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      syncModePills(currentMode);
      mindScene.setFormMode(currentMode);
      mindScene.syncRenderParams(true);
      syncLifecycle(mindScene.getLifecycleState());
    },
  };

  const seedController = gui.add(params, 'seed', 1, 99999, 1).name('随机种子').onChange(scheduleRebuild);
  gui.add(actions, 'burst').name('⚡ 触发思维脉冲爆发');
  gui.add(actions, 'rebirth').name('✦ 立即开启新一世重生');
  gui.add(actions, 'randomizeSeed').name('🎲 随机新神经结构');
  gui.add(actions, 'resetDefaults').name('↺ 恢复默认参数');

  lifeFolder.close();
  formFolder.close();
  webFolder.close();
  pulseFolder.close();
  gravityFolder.close();
  lookFolder.close();
  syncModePills(params.formMode);

  // Bottom Interactive Lifecycle Dock bindings
  const playBtn = document.getElementById('lc-play-btn') as HTMLButtonElement | null;
  const playIcon = document.getElementById('lc-play-icon');
  const rebirthBtn = document.getElementById('lc-rebirth-btn') as HTMLButtonElement | null;
  const stageBadge = document.getElementById('lc-stage-badge');
  const stageText = document.getElementById('lc-stage-text');
  const stageMetrics = document.getElementById('lc-stage-metrics');
  const loopBtn = document.getElementById('lc-loop-btn') as HTMLButtonElement | null;
  const scrubber = document.getElementById('lc-scrubber') as HTMLInputElement | null;
  const timelinePanel = document.getElementById('lc-timeline-panel');
  const manualPanel = document.getElementById('lc-manual-panel');
  const offPanel = document.getElementById('lc-off-panel');

  const modeBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#lc-mode-group button.seg-btn')
  );
  const deathBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#lc-death-group button.seg-btn')
  );
  const stageJumpBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#lc-timeline-panel button.stage-jump')
  );

  const manualGrowthInput = document.getElementById('lc-manual-growth') as HTMLInputElement | null;
  const manualActivityInput = document.getElementById('lc-manual-activity') as HTMLInputElement | null;
  const manualAgingInput = document.getElementById('lc-manual-aging') as HTMLInputElement | null;
  const manualGrowthVal = document.getElementById('lc-manual-growth-val');
  const manualActivityVal = document.getElementById('lc-manual-activity-val');
  const manualAgingVal = document.getElementById('lc-manual-aging-val');

  let isScrubbing = false;

  playBtn?.addEventListener('click', () => {
    if (params.lifecycleMode !== 'timeline') {
      mindScene.playLifecycle();
    } else if (params.lifeAutoPlay) {
      mindScene.pauseLifecycle();
    } else {
      mindScene.playLifecycle();
    }
  });

  rebirthBtn?.addEventListener('click', () => {
    mindScene.rebirth(true);
    seedController.updateDisplay();
  });

  loopBtn?.addEventListener('click', () => {
    params.enableRebirth = !params.enableRebirth;
    enableRebirthCtrl.updateDisplay();
    mindScene.syncRenderParams(false);
    syncLifecycle(mindScene.getLifecycleState());
  });

  for (const btn of modeBtns) {
    btn.addEventListener('click', () => {
      const m = btn.dataset.lmode as MindLifecycleMode | undefined;
      if (!m) return;
      if (m === 'manual' && params.lifecycleMode === 'timeline') {
        // Carry over current timeline growth/activity/aging smoothly into manual controls!
        const snap = mindScene.getLifecycleState();
        params.manualGrowth = Number(snap.growth.toFixed(2));
        params.manualActivity = Number(Math.min(1.7, snap.activity).toFixed(2));
        params.manualAging = Number(Math.max(snap.aging * 0.65, snap.deathProgress).toFixed(2));
      }
      mindScene.setLifecycleMode(m);
    });
  }

  for (const btn of deathBtns) {
    btn.addEventListener('click', () => {
      const style = btn.dataset.death as MindDeathStyle | undefined;
      if (style) mindScene.setDeathStyle(style);
    });
  }

  for (const btn of stageJumpBtns) {
    btn.addEventListener('click', () => {
      const p = Number(btn.dataset.progress);
      if (Number.isFinite(p)) {
        mindScene.setLifeProgress(p);
      }
    });
  }

  scrubber?.addEventListener('pointerdown', () => {
    isScrubbing = true;
  });
  const endScrub = () => {
    isScrubbing = false;
  };
  scrubber?.addEventListener('pointerup', endScrub);
  scrubber?.addEventListener('pointercancel', endScrub);
  scrubber?.addEventListener('change', endScrub);
  scrubber?.addEventListener('input', () => {
    if (!scrubber) return;
    mindScene.setLifeProgress(Number(scrubber.value));
  });

  manualGrowthInput?.addEventListener('input', () => {
    params.manualGrowth = Number(manualGrowthInput.value);
    if (params.lifecycleMode !== 'manual') mindScene.setLifecycleMode('manual');
    else mindScene.syncRenderParams(false);
    syncLifecycle(mindScene.getLifecycleState());
  });
  manualActivityInput?.addEventListener('input', () => {
    params.manualActivity = Number(manualActivityInput.value);
    if (params.lifecycleMode !== 'manual') mindScene.setLifecycleMode('manual');
    else mindScene.syncRenderParams(false);
    syncLifecycle(mindScene.getLifecycleState());
  });
  manualAgingInput?.addEventListener('input', () => {
    params.manualAging = Number(manualAgingInput.value);
    if (params.lifecycleMode !== 'manual') mindScene.setLifecycleMode('manual');
    else mindScene.syncRenderParams(false);
    syncLifecycle(mindScene.getLifecycleState());
  });

  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
    e.preventDefault();
    if (params.lifecycleMode !== 'timeline' || !params.lifeAutoPlay) {
      mindScene.playLifecycle();
    } else {
      mindScene.pauseLifecycle();
    }
  });

  function syncLifecycle(snap: LifecycleSnapshot): void {
    if (playIcon) {
      playIcon.textContent = snap.mode === 'timeline' && snap.autoPlay ? '⏸' : '▶';
    }
    if (stageBadge) {
      stageBadge.dataset.stage = snap.stage;
    }
    if (stageText) {
      const label = STAGE_LABELS[snap.stage] ?? '壮年巅峰';
      if (snap.mode === 'off') {
        stageText.textContent = '常驻 · 壮年巅峰';
      } else if (snap.mode === 'timeline') {
        const ageDisplay = snap.stage === 'rebirth' ? '新生' : `${Math.round(snap.ageYears)} 岁`;
        stageText.textContent = `第 ${snap.generation} 世 · ${label} · ${ageDisplay}`;
      } else {
        stageText.textContent = `第 ${snap.generation} 世 · ${label}`;
      }
    }
    if (stageMetrics) {
      const aPct = Math.round(snap.activity * 100);
      const peakPct = Math.round(snap.peakActivity * 100);
      if (snap.mode === 'timeline') {
        stageMetrics.textContent = `节点 ${snap.activeNodes}/${snap.totalNodes} · 活跃 ${aPct}% · 本世峰 ${peakPct}%`;
      } else if (snap.mode === 'manual') {
        stageMetrics.textContent = `节点 ${snap.activeNodes}/${snap.totalNodes} · 活跃 ${aPct}%`;
      } else {
        stageMetrics.textContent = `节点 ${snap.totalNodes}/${snap.totalNodes}`;
      }
    }

    for (const btn of modeBtns) {
      btn.classList.toggle('active', btn.dataset.lmode === snap.mode);
    }
    for (const btn of deathBtns) {
      btn.classList.toggle('active', btn.dataset.death === snap.deathStyle);
    }
    for (const btn of stageJumpBtns) {
      const matchStage = snap.stage === 'rebirth' ? 'birth' : snap.stage;
      btn.classList.toggle('active', btn.dataset.stage === matchStage);
    }

    loopBtn?.classList.toggle('active', snap.enableRebirth);
    timelinePanel?.classList.toggle('hidden', snap.mode !== 'timeline');
    manualPanel?.classList.toggle('hidden', snap.mode !== 'manual');
    offPanel?.classList.toggle('hidden', snap.mode !== 'off');

    if (scrubber && !isScrubbing) {
      scrubber.value = snap.progress.toFixed(3);
    }

    if (manualGrowthInput) manualGrowthInput.value = String(params.manualGrowth);
    if (manualActivityInput) manualActivityInput.value = String(params.manualActivity);
    if (manualAgingInput) manualAgingInput.value = String(params.manualAging);
    if (manualGrowthVal) manualGrowthVal.textContent = `${Math.round(params.manualGrowth * 100)}%`;
    if (manualActivityVal) manualActivityVal.textContent = `${Math.round(params.manualActivity * 100)}%`;
    if (manualAgingVal) manualAgingVal.textContent = `${Math.round(params.manualAging * 100)}%`;

    lifeModeCtrl.updateDisplay();
    lifeProgressCtrl.updateDisplay();
    lifeAutoPlayCtrl.updateDisplay();
    enableRebirthCtrl.updateDisplay();
    deathStyleCtrl.updateDisplay();
    peakActivityCtrl.updateDisplay();
    twilightFloorCtrl.updateDisplay();
    randomizePeakCtrl.updateDisplay();
    manualGrowthCtrl.updateDisplay();
    manualActivityCtrl.updateDisplay();
    manualAgingCtrl.updateDisplay();
    seedController.updateDisplay();
  }

  syncLifecycle(mindScene.getLifecycleState());

  return { gui, syncLifecycle };
}
