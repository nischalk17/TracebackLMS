import { h, f3, f2, signed, hbars, forest, strip, calibration, divBars, simStrip, heatmap, legend, table, figure } from './charts.js';

const load = (n) => fetch(`data/${n}.json`).then((r) => { if (!r.ok) throw new Error(`could not load ${n}.json`); return r.json(); });
const [kt, cv, abl, sd, ret, qs] = await Promise.all(['kt', 'cv', 'abl', 'sd', 'retrieval', 'questions'].map(load));

/* ---------- theme ---------- */
const root = document.documentElement;
const themeBtn = document.getElementById('theme');
const prefersDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const current = () => root.dataset.theme || (prefersDark() ? 'dark' : 'light');
const forced = new URLSearchParams(location.search).get('theme');
const saved = localStorage.getItem('tb-theme');
if (forced === 'light' || forced === 'dark') root.dataset.theme = forced;
else if (saved) root.dataset.theme = saved;
const paintThemeBtn = () => { themeBtn.textContent = current() === 'dark' ? 'Light mode' : 'Dark mode'; };
themeBtn.addEventListener('click', () => {
  const next = current() === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  localStorage.setItem('tb-theme', next);
  paintThemeBtn();
});
paintThemeBtn();

/* ---------- numbers: everything below comes from the result files ---------- */
const n0 = (n) => n.toLocaleString('en-US');
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const M = kt.models;
const SHIP = M.logistic_regression_skill_difficulty;
const SHIPARM = ret.arms['gemini-embedding-001@900'];
const ship5 = SHIPARM.metrics['recall@5'].value;
const nAns = ret.questions.answerable;
const gain30 = sd.mean_over_folds.class_30.auc - sd.mean_over_folds.baseline.auc;
const gru = cv.decision.gru_skill_agnostic;

const V = {
  rows: n0(kt.rows),
  students: n0(kt.students),
  nAnswerable: String(nAns),
  nLessons: String(ret.corpus.lessons),
  nArms: String(Object.keys(ret.arms).length),
  topK: String(ret.shipped_setup.top_k),
  chunk: String(ret.shipped_setup.chunk_chars),
  embedModel: ret.shipped_setup.embedding_model,
  minOthers: '10',
};
document.querySelectorAll('[data-v]').forEach((el) => { el.textContent = V[el.dataset.v] ?? ''; });

/* ---------- KPI tiles ---------- */
const lossEveryFold = sd.log_loss_improvement_per_fold.class_30.every((x) => x > 0);
const kpis = [
  { label: 'Mastery model, held-out AUC', value: f3(SHIP.auc), sub: `95% interval ${f3(SHIP.auc_ci95[0])} to ${f3(SHIP.auc_ci95[1])}, on ${n0(kt.test_students)} students the model never saw. Best simple rule: ${f3(M.skill_accuracy_heuristic.auc)}.` },
  { label: 'Gain from the class-based feature', value: signed(gain30, 3), sub: `AUC in ${cv.cv.folds}-fold cross-validation, simulated class of 30.${lossEveryFold ? ' Log loss improved in every fold.' : ''}` },
  { label: 'Retrieval Recall@5', value: f3(ship5), sub: `${Math.round(ship5 * nAns)} of ${nAns} questions, MRR ${f3(SHIPARM.metrics.mrr.value)}. A small synthetic benchmark.` },
  { label: "A GRU's gain (not shipped)", value: signed(gru.gain_mean, 3), sub: `AUC over logistic regression: below the ${cv.decision.min_gain_auc.toFixed(2)} bar fixed before the run, so the simpler model stays.` },
];
document.getElementById('kpis').append(...kpis.map((k) => h('li', { class: 'kpi' }, h('p', { class: 'label' }, k.label), h('p', { class: 'value' }, k.value), h('p', { class: 'sub' }, k.sub))));

/* ---------- screenshots ---------- */
const shots = [
  ['01-catalog.png', 'Course catalog'],
  ['02-lesson-code.png', 'A lesson with a code example'],
  ['03-quiz-review.png', 'Quiz review: your answer, the right answer and why'],
  ['04-mastery.png', 'Per-skill mastery from the trained model'],
  ['05-assistant.png', 'Ask this course: a cited answer from the lessons'],
  ['06-instructor-analytics.png', "Instructor view: a class's weakest skills"],
];
document.getElementById('shots').append(...shots.map(([f, c]) => h('figure', {}, h('a', { href: `img/${f}`, 'aria-label': `${c} (opens full size)` }, h('img', { src: `img/${f}`, alt: c, loading: 'lazy' })), h('figcaption', {}, c))));

/* ---------- panels ---------- */
const NAMES = {
  majority_class: 'Majority class',
  overall_accuracy_heuristic: 'Overall-accuracy rule',
  skill_accuracy_heuristic: 'Skill-accuracy rule',
  logistic_regression: 'Logistic, history only',
  logistic_regression_skill_difficulty: 'Logistic + class feature',
  logistic_regression_skill_difficulty_best_case: 'Same, best-case difficulty',
  gru_skill_agnostic: 'GRU, no skill ids',
  dkt_skill_ids: 'DKT, needs skill ids',
};

function ktPanel() {
  const order = ['majority_class', 'overall_accuracy_heuristic', 'skill_accuracy_heuristic', 'logistic_regression', 'logistic_regression_skill_difficulty', 'logistic_regression_skill_difficulty_best_case'];
  const rows = order.map((k) => {
    const m = M[k];
    const ci = m.auc_ci95[0] === m.auc_ci95[1] ? null : m.auc_ci95;
    return {
      label: NAMES[k] + (k === 'logistic_regression_skill_difficulty' ? ' (shipped)' : ''),
      value: m.auc,
      lo: ci?.[0],
      hi: ci?.[1],
      accent: k === 'logistic_regression_skill_difficulty',
      tip: { title: NAMES[k], rows: [[f3(m.auc), 'AUC'], [ci ? `${f3(ci[0])} to ${f3(ci[1])}` : 'none', '95% interval'], [f3(m.accuracy), 'accuracy'], [f3(m.log_loss), 'log loss'], [f3(m.brier), 'Brier score']] },
    };
  });
  const aucFig = figure({
    title: 'Held-out AUC by model',
    sub: `${n0(kt.test_students)} test students, ${n0(kt.test_rows)} answers, split by student. Bars start at 0.5, which is guessing. Whiskers are 95% bootstrap intervals; the shipped model is highlighted.`,
    body: hbars(rows, { min: 0.5, max: 0.76, ticks: [0.5, 0.55, 0.6, 0.65, 0.7, 0.75], label: 'Held-out AUC by model' }),
    takeaway: `The shipped model's interval (${f3(SHIP.auc_ci95[0])} to ${f3(SHIP.auc_ci95[1])}) does not overlap the best baseline's (${f3(M.skill_accuracy_heuristic.auc_ci95[0])} to ${f3(M.skill_accuracy_heuristic.auc_ci95[1])}), so the gain is not noise. It is also modest. Accuracy is a weak metric here: ${(kt.base_rate_correct * 100).toFixed(1)}% of answers are correct, so always predicting "correct" scores ${f3(M.majority_class.accuracy)}.`,
    tableEl: table({
      head: ['Model', 'AUC', '95% interval', 'Accuracy', 'Log loss', 'Brier'],
      rows: order.map((k) => [NAMES[k], f3(M[k].auc), `${f3(M[k].auc_ci95[0])} to ${f3(M[k].auc_ci95[1])}`, f3(M[k].accuracy), f3(M[k].log_loss), f3(M[k].brier)]),
      shipRow: order.indexOf('logistic_regression_skill_difficulty'),
    }),
  });

  const cal = kt.calibration_shipped_model;
  const calFig = figure({
    title: 'Calibration: does a 70% prediction come true 70% of the time?',
    sub: 'Held-out answers grouped into ten bins by predicted probability.',
    legendEl: legend([{ kind: 'line', color: 'var(--accent)', text: 'Observed rate' }, { kind: 'line', color: 'var(--muted-mark)', text: 'Perfect calibration' }]),
    body: calibration(cal.map((c) => ({ x: c.mean_predicted, y: c.observed_rate, n: c.n })), { label: 'Calibration of the shipped model' }),
    takeaway: `Close to the diagonal, which matters because the app shows a percentage to a student. The lowest-probability bin is slightly over-confident: ${f2(cal[0].mean_predicted)} predicted, ${f2(cal[0].observed_rate)} observed.`,
    tableEl: table({ head: ['Bin', 'Mean predicted', 'Observed', 'Answers'], rows: cal.map((c, i) => [String(i + 1), f3(c.mean_predicted), f3(c.observed_rate), n0(c.n)]) }),
  });

  const coefs = Object.entries(kt.coefficients).sort((a, b) => b[1] - a[1]);
  const coefFig = figure({
    title: 'What the model learned',
    sub: 'Standardised coefficients. Right of zero pushes the predicted chance of a correct answer up; left pushes it down.',
    body: divBars(coefs.map(([k, v]) => ({ label: k, value: v, tip: { title: k, rows: [[signed(v, 3), v >= 0 ? 'raises the predicted chance' : 'lowers the predicted chance']] } })), { min: -0.1, max: 0.55, ticks: [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5], label: 'Model coefficients' }),
    takeaway: 'How the student does overall is the strongest signal, then how hard the class finds the skill, then how the student did on this skill. The two count features are slightly negative; that is not evidence that practice hurts.',
    tableEl: table({ head: ['Feature', 'Coefficient'], rows: coefs.map(([k, v]) => [k, signed(v, 3)]) }),
  });
  return h('div', { class: 'panel-grid' }, aucFig, calFig, coefFig);
}

function cvPanel() {
  const keys = ['overall_accuracy_heuristic', 'skill_accuracy_heuristic', 'logistic_regression', 'gru_skill_agnostic', 'dkt_skill_ids'];
  const subs = { gru_skill_agnostic: `+${gru.gain_mean.toFixed(3)} over logistic; under the bar`, dkt_skill_ids: 'cannot ship: needs skill ids' };
  const rows = keys.map((k) => {
    const s = cv.summary[k];
    return { label: NAMES[k], sub: subs[k], values: s.auc_per_fold, mean: s.auc_mean, accent: k === 'logistic_regression', valueLabel: `${f3(s.auc_mean)} ± ${f3(s.auc_sd)}` };
  });
  const gruAll = gru.gain_per_fold.every((g) => g > 0);
  const dktWins = cv.decision.dkt_skill_ids.gain_per_fold.every((g) => g >= cv.decision.min_gain_auc);
  const cvFig = figure({
    title: `${cv.cv.folds}-fold cross-validation over students`,
    sub: `One dot per fold, the dark tick is the mean. Every student is in exactly one test fold. Majority class (${f3(cv.summary.majority_class.auc_mean)}) is off the left edge.`,
    body: strip(rows, { min: 0.66, max: 0.76, ticks: [0.66, 0.68, 0.7, 0.72, 0.74, 0.76], rowH: 46, label: 'AUC per fold for each model' }),
    takeaway: `Decision rule fixed before the run: a sequence model replaces logistic regression only if it beats it by at least ${cv.decision.min_gain_auc.toFixed(2)} AUC in every fold and needs no skill ids. The GRU ${gruAll ? 'beats it in every fold' : 'does not win every fold'} but only by ${f3(Math.min(...gru.gain_per_fold))} to ${f3(Math.max(...gru.gain_per_fold))}, so it does not ship. The DKT ${dktWins ? 'clears the bar in every fold' : 'does not clear the bar everywhere'}, but needs skill ids the LMS does not have.`,
    tableEl: table({ head: ['Model', ...Array.from({ length: cv.cv.folds }, (_, i) => `Fold ${i + 1}`), 'Mean', 'SD'], rows: keys.map((k) => [NAMES[k], ...cv.summary[k].auc_per_fold.map(f3), f3(cv.summary[k].auc_mean), f3(cv.summary[k].auc_sd)]) }),
    scroll: true,
  });

  const ref = abl.cv_reference_mean_auc;
  const aRows = [
    { label: 'Logistic, history only', value: abl.mean_auc.logistic_regression },
    { label: '+ skill difficulty', value: abl.mean_auc.logistic_plus_skill_difficulty, accent: true },
    { label: '+ skill one-hot (knows which skill)', value: abl.mean_auc.logistic_plus_skill_onehot },
    { label: 'DKT, for reference', value: ref.dkt_skill_ids },
  ].map((r) => ({ ...r, tip: { title: r.label, rows: [[f3(r.value), 'mean AUC over folds']] } }));
  const gap = (abl.mean_auc.logistic_plus_skill_onehot - abl.mean_auc.logistic_regression) / (ref.dkt_skill_ids - abl.mean_auc.logistic_regression);
  const ablFig = figure({
    title: 'Is the DKT\'s lead just "it knows which skill is asked"?',
    sub: 'Exploratory: run after seeing the cross-validation result, not part of the decision rule. Same folds; bars start at 0.5.',
    body: hbars(aRows, { min: 0.5, max: 0.78, ticks: [0.5, 0.6, 0.7], left: 262, rowH: 38, label: 'Mean AUC with skill identity added' }),
    takeaway: `Knowing which skill is asked closes about ${Math.round(gap * 100)}% of the gap between logistic regression and the DKT, and one difficulty number per skill closes most of that. That is what led to the class-based feature.`,
    tableEl: table({ head: ['Model', 'Mean AUC'], rows: aRows.map((r) => [r.label, f3(r.value)]) }),
  });
  return h('div', { class: 'panel-grid' }, cvFig, ablFig);
}

function sdPanel() {
  const arms = [['class_10', 'Class of 10 students'], ['class_30', 'Class of 30 students'], ['class_100', 'Class of 100 students'], ['all', 'All training students (best case)']];
  const rows = arms.map(([k, label]) => {
    const g = sd.auc_gain_per_fold[k];
    return { label, values: g, mean: mean(g), accent: k === 'class_30', valueLabel: `mean ${signed(mean(g), 4)}` };
  });
  const g30 = sd.auc_gain_per_fold.class_30;
  const g10 = sd.auc_gain_per_fold.class_10;
  const fig = figure({
    title: 'AUC gained by adding "how other students do on this skill"',
    sub: `Per fold, against the same model without it. ${sd.design.random_classes_per_fold} random classes drawn per fold, each student's first ${sd.design.answers_counted_per_student_per_skill} answers counted. Classes are simulated from ASSISTments students.`,
    body: strip(rows, { min: -0.004, max: 0.018, ticks: [0, 0.005, 0.01, 0.015], fmt: (v) => v.toFixed(3), rowH: 46, left: 232, width: 680, refs: [{ x: 0.005, label: '0.005 bar' }, { x: 0.01, label: '0.01 bar' }], label: 'AUC gain per fold by class size' }),
    takeaway: `With a class of 30 the gain was ${signed(Math.min(...g30), 4)} to ${signed(Math.max(...g30), 4)} across folds. With 10 students it was ${signed(Math.min(...g10), 4)} to ${signed(Math.max(...g10), 4)}, so one fold got slightly worse. That is why the LMS uses the feature only where at least ${V.minOthers} other students have answered the skill.`,
    tableEl: table({ head: ['Difficulty estimated from', ...Array.from({ length: cv.cv.folds }, (_, i) => `Fold ${i + 1}`), 'Mean'], rows: arms.map(([k, l]) => [l, ...sd.auc_gain_per_fold[k].map((v) => signed(v, 4)), signed(mean(sd.auc_gain_per_fold[k]), 4)]) }),
    scroll: true,
  });
  const cond = sd.decision.conditions;
  const names = { '1_all_auc_gain_ge_0.01_every_fold': 'With all training students, AUC gain of at least 0.01 in every fold', '2_class30_auc_gain_ge_0.005_every_fold': 'With a class of 30, AUC gain of at least 0.005 in every fold', '3_class30_log_loss_not_worse_every_fold': 'With a class of 30, log loss no worse in every fold' };
  const ruleFig = figure({
    title: 'The decision rule, fixed before the run',
    sub: 'All three conditions had to hold for the feature to be added to the model.',
    body: table({ head: ['Condition', 'Result'], rows: Object.entries(cond).map(([k, v]) => [names[k] ?? k, v ? 'Met' : 'Not met']) }),
    takeaway: `Outcome: ${sd.decision.add_feature_to_shipped_model ? 'the feature was added and shipped.' : 'the feature was not added.'} The classes are simulated, so this has not been tried on real LMS cohorts.`,
  });
  return h('div', { class: 'panel-grid' }, fig, ruleFig);
}

/* ---------- retrieval ---------- */
const ARM_LABEL = (name) => {
  if (name.startsWith('random')) return 'Random order';
  if (name.startsWith('hybrid')) return 'Hybrid: BM25 + Gemini 001, 900 chars';
  const m = name.match(/^(.*?)@(\d+)(.*)$/);
  const model = { bm25: 'BM25 keywords', 'gemini-embedding-001': 'Gemini embedding 001', 'gemini-embedding-2': 'Gemini embedding 2', 'bge-small-en-v1.5': 'bge-small (local)' }[m[1]] ?? m[1];
  return `${model}, ${m[2]} chars${m[3] ? ' (no lesson title)' : ''}`;
};
const COL_LABEL = (name) => {
  if (name.startsWith('hybrid')) return 'Hybrid · 900';
  const m = name.match(/^(.*?)@(\d+)(.*)$/);
  const model = { bm25: 'BM25', 'gemini-embedding-001': 'Gemini 001', 'gemini-embedding-2': 'Gemini 2', 'bge-small-en-v1.5': 'bge-small' }[m[1]] ?? m[1];
  return `${model}${m[3] ? ' no title' : ''} · ${m[2]}`;
};
const ARM_ORDER = ['random@900', 'bm25@300', 'bm25@600', 'bm25@900', 'bm25@1500', 'gemini-embedding-001@300', 'gemini-embedding-001@600', 'gemini-embedding-001@900', 'gemini-embedding-001@1500', 'gemini-embedding-001@900 (no title)', 'hybrid bm25+gemini-embedding-001@900', 'gemini-embedding-2@300', 'gemini-embedding-2@600', 'gemini-embedding-2@900', 'gemini-embedding-2@1500', 'bge-small-en-v1.5@300', 'bge-small-en-v1.5@600', 'bge-small-en-v1.5@900', 'bge-small-en-v1.5@1500'];

function retrievalPanel() {
  const shipMrr = SHIPARM.metrics.mrr.value;
  const rows = ARM_ORDER.map((name) => {
    const a = ret.arms[name];
    const mrr = a.metrics.mrr;
    const isShip = name === 'gemini-embedding-001@900';
    const v = a.vs_shipped;
    return {
      label: ARM_LABEL(name),
      value: mrr.value,
      lo: mrr.ci95[0],
      hi: mrr.ci95[1],
      accent: isShip,
      tip: { title: ARM_LABEL(name), rows: [[f3(mrr.value), `MRR (${f3(mrr.ci95[0])} to ${f3(mrr.ci95[1])})`], [f3(a.metrics['recall@5'].value), 'Recall@5'], [v ? `${signed(v.mrr_diff, 3)} (${signed(v.mrr_diff_ci95[0], 3)} to ${signed(v.mrr_diff_ci95[1], 3)})` : 'the shipped setup', 'MRR vs shipped']] },
    };
  });
  const tbl = table({
    sortable: true,
    shipRow: ARM_ORDER.indexOf('gemini-embedding-001@900'),
    head: ['Setup', 'R@1', 'R@3', 'R@5', 'MRR', 'MRR 95% interval', 'Lesson R@5', 'Unreachable', 'MRR vs shipped'],
    rows: ARM_ORDER.map((name) => {
      const a = ret.arms[name];
      const m = a.metrics;
      const v = a.vs_shipped;
      return [ARM_LABEL(name), { t: f3(m['recall@1'].value), v: m['recall@1'].value }, { t: f3(m['recall@3'].value), v: m['recall@3'].value }, { t: f3(m['recall@5'].value), v: m['recall@5'].value }, { t: f3(m.mrr.value), v: m.mrr.value }, `${f3(m.mrr.ci95[0])} to ${f3(m.mrr.ci95[1])}`, { t: f3(m['lesson_recall@5'].value ?? m['lesson_recall@5']), v: m['lesson_recall@5'].value ?? m['lesson_recall@5'] }, { t: String(a.unreachable_questions), v: a.unreachable_questions }, v ? { t: signed(v.mrr_diff, 3), v: v.mrr_diff } : { t: 'shipped', v: 0 }];
    }),
  });
  const bm = ret.arms['bm25@900'].vs_shipped;
  const fig = figure({
    title: 'Mean reciprocal rank (MRR) by retrieval setup',
    sub: `${nAns} answerable questions over ${ret.corpus.courses} courses of 6 lessons. A dot is the MRR, the whisker its 95% interval. The vertical line marks the shipped setup. Click a column heading in the table to sort.`,
    body: forest(rows, { min: 0.5, max: 1.0, ticks: [0.5, 0.6, 0.7, 0.8, 0.9, 1.0], ref: shipMrr, refLabel: 'shipped', left: 330, rowH: 30, label: 'MRR with confidence interval per retrieval setup' }),
    takeaway: `No setup passed the rule fixed before the first run (${ret.decision.rule}), so the shipped one stays. BM25 at 900 characters is statistically indistinguishable from it (${signed(bm.mrr_diff, 3)}, interval ${signed(bm.mrr_diff_ci95[0], 3)} to ${signed(bm.mrr_diff_ci95[1], 3)}), so do not read this as proof that embeddings beat keywords. 300-character passages are clearly worse because the chunker cuts through the evidence.`,
    tableEl: tbl,
    scroll: true,
  });
  fig.querySelector('details').open = true;
  return h('div', {}, fig);
}

/* ---------- tabs ---------- */
const TABS = [
  ['kt', 'Mastery model', ktPanel],
  ['cv', 'Cross-validation', cvPanel],
  ['sd', 'Class-based feature', sdPanel],
  ['ret', 'Retrieval', retrievalPanel],
];
const tabsEl = document.getElementById('tabs');
const panelsEl = document.getElementById('panels');
panelsEl.replaceChildren();
const tabBtns = [];
TABS.forEach(([id, label, build], i) => {
  const btn = h('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': `panel-${id}`, 'aria-selected': String(i === 0), tabindex: i === 0 ? 0 : -1 }, label);
  const panel = h('div', { class: 'panel', role: 'tabpanel', id: `panel-${id}`, 'aria-labelledby': `tab-${id}`, hidden: i !== 0 }, build());
  tabBtns.push([btn, panel]);
  tabsEl.append(btn);
  panelsEl.append(panel);
});
function selectTab(i, focus) {
  tabBtns.forEach(([b, p], k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; p.hidden = k !== i; });
  if (focus) tabBtns[i][0].focus();
}
tabBtns.forEach(([b], i) => {
  b.addEventListener('click', () => selectTab(i));
  b.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); selectTab((i + d + tabBtns.length) % tabBtns.length, true); }
  });
});
const hashTab = TABS.findIndex(([id]) => location.hash === `#tab-${id}`);
if (hashTab > 0) selectTab(hashTab);

/* ---------- heatmap ---------- */
const root2 = document.getElementById('heatmap-root');
const live = document.getElementById('hm-live');
const heatArms = ARM_ORDER.filter((n) => ret.arms[n].ranks);
const qList = qs.filter((q) => q.type !== 'unanswerable');
const state = { type: 'all', model: 'all', size: 'all', sort: 'id' };
const modelOf = (n) => (n.startsWith('bm25') ? 'bm25' : n.startsWith('hybrid') ? 'hybrid' : n.startsWith('gemini-embedding-2') ? 'gem2' : n.startsWith('gemini-embedding-001') ? 'gem1' : 'bge');
const sizeOf = (n) => n.match(/@(\d+)/)[1];
const bucket = (rank) => (rank == null ? 'gone' : rank === 1 ? 'o1' : rank === 2 ? 'o2' : rank <= 5 ? 'o3' : 'miss');

function seg(label, key, options) {
  const wrap = h('div', { class: 'filter-group' }, h('span', {}, label));
  const group = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  const btns = options.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(state[key] === v), onclick: () => { state[key] = v; btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v))); render(); } }, t));
  group.append(...btns);
  wrap.append(group);
  return wrap;
}
const filterRow = h('div', { class: 'filters' },
  seg('Question type', 'type', [['all', 'All'], ['lexical', 'Lexical'], ['paraphrase', 'Paraphrase']]),
  seg('Setup', 'model', [['all', 'All'], ['gem1', 'Gemini 001'], ['gem2', 'Gemini 2'], ['bge', 'bge-small'], ['bm25', 'BM25']]),
  seg('Passage size', 'size', [['all', 'All'], ['300', '300'], ['600', '600'], ['900', '900'], ['1500', '1500']]),
  seg('Sort questions', 'sort', [['id', 'By id'], ['hard', 'Hardest first']]),
);
const heatBox = h('div');
root2.append(filterRow, heatBox);

function render() {
  const cols0 = heatArms.filter((n) => (state.model === 'all' || modelOf(n) === state.model) && (state.size === 'all' || sizeOf(n) === state.size));
  let rowsQ = qList.filter((q) => state.type === 'all' || q.type === state.type);
  const missed = (q) => cols0.filter((n) => { const r = ret.arms[n].ranks[q.id]; return r == null || r > 5; }).length;
  if (state.sort === 'hard') rowsQ = [...rowsQ].sort((a, b) => missed(b) - missed(a) || a.id.localeCompare(b.id));
  if (!cols0.length || !rowsQ.length) { heatBox.replaceChildren(h('p', { class: 'muted' }, 'No setups match these filters.')); return; }
  const cols = cols0.map((n) => ({ name: n, label: COL_LABEL(n), hits: rowsQ.filter((q) => { const r = ret.arms[n].ranks[q.id]; return r != null && r <= 5; }).length }));
  const rows = rowsQ.map((q) => ({ id: q.id, label: q.id, q }));
  const svg = heatmap(null, {
    cols, rows, label: `Retrieval rank of the first passage containing the evidence, ${rows.length} questions by ${cols.length} setups`,
    onActive: (t) => { live.textContent = t; },
    cell: (r, c) => {
      const rank = ret.arms[c.name].ranks[r.id];
      const txt = rank == null ? 'unreachable: the chunker split the evidence' : rank <= 5 ? `found at position ${rank}` : `missed: first useful passage at position ${rank}`;
      return {
        cls: bucket(rank),
        text: rank == null ? '–' : String(rank),
        aria: `${r.id}, ${ARM_LABEL(c.name)}: ${txt}`,
        tip: { title: `${r.id}: ${r.q.question}`, rows: [[rank == null ? 'unreachable' : String(rank), 'position of the first passage with the evidence'], [ARM_LABEL(c.name), r.q.type + ' question']] },
      };
    },
  });
  const tbl = table({
    head: ['Question', ...cols.map((c) => c.label)],
    rows: rows.map((r) => [`${r.id}: ${r.q.question}`, ...cols.map((c) => { const k = ret.arms[c.name].ranks[r.id]; return k == null ? 'unreachable' : String(k); })]),
  });
  const hard = qList.filter((q) => heatArms.every((n) => { const r = ret.arms[n].ranks[q.id]; return r == null || r > 5; }));
  const hardNote = hard.length ? `${hard.map((q) => q.id).join(', ')} ${hard.length === 1 ? 'is' : 'are'} missed by every setup shown above.` : '';
  heatBox.replaceChildren(figure({
    title: `${rows.length} questions by ${cols.length} setups`,
    sub: 'Darker green means the evidence was found earlier. The number in each cell is the position, so colour is never the only signal.',
    legendEl: legend([
      { kind: '', color: 'var(--ord-1)', text: '1st' },
      { kind: '', color: 'var(--ord-2)', text: '2nd' },
      { kind: '', color: 'var(--ord-3)', text: '3rd to 5th (still found)' },
      { kind: '', color: 'var(--neg)', text: '6th or lower (missed)' },
      { kind: 'hatch', text: 'Unreachable: the chunker split the evidence' },
    ]),
    body: svg,
    scroll: true,
    takeaway: `Read down a column to see how one setup does, across a row to see how hard one question is. ${hardNote} 300-character columns show the hatched cells: small passages cut through the evidence, so no ranking could find it.`,
    tableEl: tbl,
  }));
}
render();

/* ---------- similarity strip ---------- */
const embedArms = ARM_ORDER.filter((n) => ret.arms[n].unanswerable);
const simBox = h('div');
const sel = h('select', { id: 'sim-arm', 'aria-label': 'Embedding setup' }, embedArms.map((n) => h('option', { value: n }, ARM_LABEL(n))));
sel.value = 'gemini-embedding-001@900';
function renderSim() {
  const u = ret.arms[sel.value].unanswerable;
  const fig = figure({
    title: 'Can similarity tell "covered" from "not covered"?',
    sub: `Top-1 cosine similarity for the ${ret.questions.answerable} answerable questions and the ${ret.questions.unanswerable} the course does not cover. Exploratory: the assistant has no similarity cut-off today.`,
    legendEl: legend([{ kind: 'dot', color: 'var(--accent)', text: 'Answerable' }, { kind: 'dot', color: 'var(--neg)', text: 'Not covered' }]),
    body: simStrip([
      { label: 'Answerable', sub: `median ${f3(u.median_top1_answerable)}`, values: u.top1_answerable, accent: true },
      { label: 'Not covered', sub: `median ${f3(u.median_top1_unanswerable)}`, values: u.top1_unanswerable, accent: false },
    ], { min: 0.5, max: 0.9, ticks: [0.5, 0.6, 0.7, 0.8, 0.9], label: 'Top-1 similarity, answerable against not covered' }),
    takeaway: `Separation: AUC ${f3(u.auc_top1_similarity)}. The ranges overlap slightly (lowest answerable ${f3(u.min_top1_answerable)}, highest not covered ${f3(u.max_top1_unanswerable)}), and the scale differs by model. With only ${ret.questions.unanswerable} unanswerable questions this is a lead, not a tuned threshold.`,
  });
  simBox.replaceChildren(h('div', { class: 'filters' }, h('div', { class: 'filter-group' }, h('label', { for: 'sim-arm' }, 'Embedding setup'), sel)), fig);
}
sel.addEventListener('change', renderSim);
renderSim();
root2.append(simBox);
