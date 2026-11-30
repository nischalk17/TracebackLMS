import { readFileSync } from 'fs';
import { join } from 'path';
import {
  classDifficulty,
  computeMastery,
  confidenceFor,
  nextStepFeatures,
  predict,
  smooth,
} from './mastery.features';
import type { MasteryModel } from './mastery.model';

const golden = JSON.parse(
  readFileSync(
    join(__dirname, '../../../ml/knowledge-tracing/golden.json'),
    'utf8',
  ),
) as {
  features: string[];
  modelFeatures: string[];
  difficultyConfig: {
    priorWeight: number;
    minOtherStudents: number;
    maxAnswersPerStudent: number;
  };
  cases: {
    skillHistory: number[];
    overallHistory: number[];
    features: number[];
  }[];
  difficultyCases: {
    otherStudents: number;
    correct: number;
    answers: number;
    baseRate: number;
    value: number;
  }[];
  modelCases: {
    skillHistory: number[];
    overallHistory: number[];
    difficulty: number;
    features: number[];
  }[];
};

const model = (over: Partial<MasteryModel> = {}): MasteryModel => ({
  version: 1,
  features: golden.features,
  mean: [0, 0, 0, 0, 0, 0, 0],
  scale: [1, 1, 1, 1, 1, 1, 1],
  coef: [0, 0, 0, 0, 0, 0, 0],
  intercept: 0,
  prior: 0.5,
  priorWeight: 2,
  recentWindow: 3,
  trainedOn: { dataset: 'test', rows: 1, students: 1 },
  heldOut: { auc: 0.7, accuracy: 0.7 },
  ...over,
});

describe('features match the Python implementation (golden file)', () => {
  it.each(golden.cases.map((c, i) => [i, c] as const))('case %i', (_i, c) => {
    const got = nextStepFeatures(c.skillHistory, c.overallHistory);
    expect(got).toHaveLength(c.features.length);
    got.forEach((value, idx) => expect(value).toBeCloseTo(c.features[idx], 10));
  });
});

const diffCfg = (baseRate: number) => ({
  ...golden.difficultyConfig,
  baseRate,
});

describe('skill difficulty matches the Python implementation (golden file)', () => {
  it.each(golden.difficultyCases.map((c, i) => [i, c] as const))(
    'case %i',
    (_i, c) => {
      const got = classDifficulty(
        { students: c.otherStudents, correct: c.correct, answers: c.answers },
        diffCfg(c.baseRate),
      );
      expect(got.value).toBeCloseTo(c.value, 10);
      expect(got.used).toBe(
        c.otherStudents >= golden.difficultyConfig.minOtherStudents,
      );
    },
  );

  it('is neutral when nobody else has answered the skill', () => {
    expect(classDifficulty(undefined, diffCfg(0.6))).toEqual({
      value: 0.6,
      used: false,
    });
  });
});

describe('the 8-feature model vector matches the Python implementation', () => {
  it.each(golden.modelCases.map((c, i) => [i, c] as const))(
    'case %i',
    (_i, c) => {
      const got = nextStepFeatures(
        c.skillHistory,
        c.overallHistory,
        undefined,
        c.difficulty,
      );
      expect(got).toHaveLength(golden.modelFeatures.length);
      got.forEach((value, idx) =>
        expect(value).toBeCloseTo(c.features[idx], 10),
      );
    },
  );

  it('adds the difficulty as the last feature and leaves the others alone', () => {
    const base = nextStepFeatures([1, 0], [1, 0, 1]);
    const full = nextStepFeatures([1, 0], [1, 0, 1], undefined, 0.42);
    expect(base).toHaveLength(7);
    expect(full.slice(0, 7)).toEqual(base);
    expect(full[7]).toBe(0.42);
  });
});

describe('smooth', () => {
  it('returns the prior with no data and moves toward the data as it grows', () => {
    expect(smooth(0, 0)).toBe(0.5);
    expect(smooth(2, 2)).toBeCloseTo(3 / 4);
    expect(smooth(90, 100)).toBeGreaterThan(smooth(9, 10));
  });
});

describe('predict', () => {
  it('is 0.5 for a zero model and applies standardisation and weights', () => {
    expect(predict(model(), [1, 1, 1, 1, 1, 1, 1])).toBeCloseTo(0.5);
    const m = model({
      coef: [0, 2, 0, 0, 0, 0, 0],
      mean: [0, 0.5, 0, 0, 0, 0, 0],
      scale: [1, 0.5, 1, 1, 1, 1, 1],
    });
    // z = 2 * ((1.0 - 0.5) / 0.5) = 2  ->  sigmoid(2)
    expect(predict(m, [0, 1, 0, 0, 0, 0, 0])).toBeCloseTo(
      1 / (1 + Math.exp(-2)),
    );
  });

  it('rejects a feature vector of the wrong size', () => {
    expect(() => predict(model(), [1, 2])).toThrow(/feature count/);
  });
});

describe('computeMastery', () => {
  const rows = [
    { skill: 'Generics', correct: true },
    { skill: 'Interfaces', correct: false },
    { skill: 'Generics', correct: true },
    { skill: 'Interfaces', correct: false },
    { skill: 'Generics', correct: false },
  ];

  it('falls back to a smoothed accuracy estimate without a model', () => {
    const out = computeMastery(rows, null);
    expect(out.map((s) => s.skill)).toEqual(['Interfaces', 'Generics']); // weakest first
    const generics = out.find((s) => s.skill === 'Generics')!;
    expect(generics).toMatchObject({
      attempts: 3,
      correct: 2,
      method: 'estimate',
    });
    expect(generics.mastery).toBeCloseTo((2 + 1) / (3 + 2), 3);
    expect(generics.confidence).toBe('medium');
  });

  it('uses the model when one is provided', () => {
    const out = computeMastery(rows, model({ intercept: 2 }));
    expect(out.every((s) => s.method === 'model')).toBe(true);
    expect(out[0].mastery).toBeCloseTo(1 / (1 + Math.exp(-2)), 3);
  });

  it('returns nothing for a student with no answers', () => {
    expect(computeMastery([], null)).toEqual([]);
  });
});

describe('computeMastery with the skill-difficulty feature', () => {
  const rows = [
    { skill: 'Generics', correct: true },
    { skill: 'Interfaces', correct: false },
  ];
  // only the difficulty feature has weight: z = 3 * (difficulty - 0.6) / 0.1
  const diffModel = model({
    version: 2,
    features: golden.modelFeatures,
    mean: [0, 0, 0, 0, 0, 0, 0, 0.6],
    scale: [1, 1, 1, 1, 1, 1, 1, 0.1],
    coef: [0, 0, 0, 0, 0, 0, 0, 3],
    difficulty: {
      priorWeight: 10,
      baseRate: 0.6,
      minOtherStudents: 10,
      maxAnswersPerStudent: 5,
    },
  });
  const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
  const byName = (out: ReturnType<typeof computeMastery>, s: string) =>
    out.find((m) => m.skill === s)!;

  it('uses class data when enough other students answered, and flags it', () => {
    const stats = new Map([
      ['Generics', { students: 12, correct: 20, answers: 40 }], // hard-ish: 0.5
    ]);
    const out = computeMastery(rows, diffModel, stats);
    const expected = sigmoid((3 * ((20 + 10 * 0.6) / (40 + 10) - 0.6)) / 0.1);
    expect(byName(out, 'Generics').mastery).toBeCloseTo(expected, 3);
    expect(byName(out, 'Generics').usesClassData).toBe(true);
    // no class data for Interfaces: neutral difficulty, so z = 0
    expect(byName(out, 'Interfaces').mastery).toBeCloseTo(0.5, 3);
    expect(byName(out, 'Interfaces').usesClassData).toBe(false);
  });

  it('ignores the class when fewer than the minimum other students answered', () => {
    const stats = new Map([
      ['Generics', { students: 9, correct: 0, answers: 45 }], // would be very hard
    ]);
    const out = computeMastery(rows, diffModel, stats);
    expect(byName(out, 'Generics').mastery).toBeCloseTo(0.5, 3); // neutral
    expect(byName(out, 'Generics').usesClassData).toBe(false);
  });

  it('never flags class data for a model without a difficulty block', () => {
    const out = computeMastery(rows, model(), new Map());
    expect(out.every((m) => m.usesClassData === false)).toBe(true);
  });
});

describe('confidenceFor', () => {
  it('flags tiny samples as low confidence', () => {
    expect([0, 2, 3, 7, 8, 20].map(confidenceFor)).toEqual([
      'low',
      'low',
      'medium',
      'medium',
      'high',
      'high',
    ]);
  });
});
