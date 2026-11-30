/**
 * How the skill-difficulty feature is computed (ml/knowledge-tracing/difficulty.py).
 * Absent in version-1 models, which use the 7 history features only.
 */
export interface DifficultyConfig {
  /** Pseudo-answers at the base rate (smoothing). */
  priorWeight: number;
  /** Neutral value, used when too few other students have answered the skill. */
  baseRate: number;
  /** Below this many OTHER students the feature is neutral (also a privacy guard). */
  minOtherStudents: number;
  /** Only each student's first N answers on a skill are counted. */
  maxAnswersPerStudent: number;
}

/** Shape of the exported logistic-regression model (see ml/knowledge-tracing/train.py). */
export interface MasteryModel {
  version: number;
  features: string[];
  mean: number[];
  scale: number[];
  coef: number[];
  intercept: number;
  prior: number;
  priorWeight: number;
  recentWindow: number;
  difficulty?: DifficultyConfig;
  trainedOn: { dataset: string; rows: number; students: number };
  heldOut: { auc: number; accuracy: number; evaluatedWith?: string };
}
