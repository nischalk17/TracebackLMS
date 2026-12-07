// Fails when the numbers the site shows disagree with the numbers the README states.
// The site reads the JSON result files; the README is typed by hand. This keeps them honest.
//   node site/verify.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const readme = readFileSync(join(root, 'README.md'), 'utf8');
const mlReadme = readFileSync(join(root, 'ml/README.md'), 'utf8');
const retReadme = readFileSync(join(root, 'ml/retrieval-eval/README.md'), 'utf8');

const kt = json('ml/knowledge-tracing/results/results.json');
const cv = json('ml/knowledge-tracing/results/cv_results.json');
const sd = json('ml/knowledge-tracing/results/skill_difficulty.json');
const ret = json('ml/retrieval-eval/results/results.json');

const f = (n, d = 3) => n.toFixed(d);
const sign = (n, d = 4) => (n >= 0 ? '+' : '-') + Math.abs(n).toFixed(d);
let failed = 0;
const expect = (label, text, needle) => {
  const ok = text.includes(needle);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${needle}`);
};

const m = kt.models;
const ship = m.logistic_regression_skill_difficulty;
expect('shipped AUC and CI', readme, `${f(ship.auc)} (${f(ship.auc_ci95[0])} to ${f(ship.auc_ci95[1])})`);
expect('history-only AUC and CI', readme, `${f(m.logistic_regression.auc)} (${f(m.logistic_regression.auc_ci95[0])} to ${f(m.logistic_regression.auc_ci95[1])})`);
expect('best baseline AUC', readme, f(m.skill_accuracy_heuristic.auc));
expect('rows', readme, kt.rows.toLocaleString('en-US'));
expect('students', readme, kt.students.toLocaleString('en-US'));
expect('test rows', readme, kt.test_rows.toLocaleString('en-US'));
expect('GRU CV mean', mlReadme, f(cv.summary.gru_skill_agnostic.auc_mean));
expect('LR CV mean', mlReadme, f(cv.summary.logistic_regression.auc_mean));
expect('DKT CV mean', mlReadme, f(cv.summary.dkt_skill_ids.auc_mean));
expect('class-30 gain', mlReadme, sign(sd.mean_over_folds.class_30.auc - sd.mean_over_folds.baseline.auc));

const arm = ret.arms['gemini-embedding-001@900'].metrics;
expect('retrieval Recall@5', retReadme, f(arm['recall@5'].value));
expect('retrieval MRR', retReadme, f(arm.mrr.value));
expect('retrieval MRR CI', retReadme, `${f(arm.mrr.ci95[0])} to ${f(arm.mrr.ci95[1])}`);

const model = readFileSync(join(root, 'backend/src/mastery/mastery-model.ts'), 'utf8');
expect('class feature minimum (shown on the site)', model, 'minOtherStudents: 10');
expect('answers counted per student', model, 'maxAnswersPerStudent: 5');

if (failed) {
  console.error(`\n${failed} number(s) in the docs disagree with the result files.`);
  process.exit(1);
}
console.log('\nall checked numbers agree');
