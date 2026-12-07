// Assembles the static site into _site/ from site/ plus the project's own result files.
// There is deliberately no second copy of any number: the page reads these JSON files.
//   node site/build.mjs
import { cpSync, mkdirSync, rmSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '_site');

const data = {
  'kt.json': 'ml/knowledge-tracing/results/results.json',
  'cv.json': 'ml/knowledge-tracing/results/cv_results.json',
  'abl.json': 'ml/knowledge-tracing/results/ablations.json',
  'sd.json': 'ml/knowledge-tracing/results/skill_difficulty.json',
  'retrieval.json': 'ml/retrieval-eval/results/results.json',
  'questions.json': 'ml/retrieval-eval/questions.json',
};

// Empty the folder instead of deleting it: on Windows a running local server can hold it open.
mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) rmSync(join(out, entry), { recursive: true, force: true });
mkdirSync(join(out, 'data'), { recursive: true });
mkdirSync(join(out, 'img'), { recursive: true });

for (const f of ['index.html', 'styles.css', 'app.js', 'charts.js']) {
  copyFileSync(join(root, 'site', f), join(out, f));
}
cpSync(join(root, 'site', 'fonts'), join(out, 'fonts'), { recursive: true });

for (const [name, src] of Object.entries(data)) {
  const from = join(root, src);
  if (!existsSync(from)) throw new Error(`missing result file: ${src}`);
  copyFileSync(from, join(out, 'data', name));
}
cpSync(join(root, 'screenshots'), join(out, 'img'), { recursive: true });
copyFileSync(join(root, 'frontend/public/favicon.svg'), join(out, 'img', 'favicon.svg'));

console.log(`built ${out}`);
