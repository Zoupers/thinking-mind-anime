export { createThinkingMind, ThinkingMindScene, NeuralMindScene } from './scene';
export { NeuralMind } from './mind/neuralMind';
export {
  evaluateLifecycleState,
  createLifecycleEval,
  rollGenerationPeakActivity,
  LIFE_STAGE_ANCHORS,
  CENTURY_END_PROGRESS,
  STAGE_BIRTH_END,
  STAGE_GROWTH_END,
  STAGE_PRIME_END,
  STAGE_TWILIGHT_END,
} from './mind/lifecycle';
export type { LifecycleEval } from './mind/lifecycle';
export { buildStableDelaunayEdges } from './math/delaunay2d';
export type { Point2D } from './math/delaunay2d';
export { SeededRandom, NoiseField } from './math/random';
export { DEFAULT_MIND_PARAMS } from './types';
export type {
  ColorTheme,
  LifecycleSnapshot,
  MindDeathStyle,
  MindFormMode,
  MindLifecycleMode,
  MindLifeStage,
  MindParams,
  MouseGravityMode,
  ThinkingMindOptions,
} from './types';
