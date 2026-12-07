// Small SVG chart helpers, no dependencies. Marks follow the data-viz specs:
// thin bars with a 4px rounded data end, 2px lines, >=8px dots with a 2px surface ring,
// hairline solid gridlines, a tooltip on hover AND keyboard focus, and a table view for every chart.
// Labels and names are inserted with textContent, never as HTML.

const NS = 'http://www.w3.org/2000/svg';

export function h(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}
export function s(tag, attrs = {}, ...kids) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  for (const c of kids.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}
export const lin = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) * (r1 - r0)) / (d1 - d0);
export const f3 = (n) => n.toFixed(3);
export const f2 = (n) => n.toFixed(2);
export const signed = (n, d = 4) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(d);

/* ---------- tooltip ---------- */
const tip = h('div', { class: 'tip', role: 'tooltip', hidden: true });
document.addEventListener('DOMContentLoaded', () => document.body.append(tip));
if (document.readyState !== 'loading') document.body.append(tip);

/** content: { title?: string, rows: [[value, label], ...] }  (values lead, labels follow) */
export function showTip(x, y, content) {
  tip.replaceChildren();
  if (content.title) tip.append(h('div', { class: 't' }, content.title));
  for (const [v, l] of content.rows ?? []) tip.append(h('div', { class: 'r' }, h('b', {}, v), h('span', {}, l)));
  tip.hidden = false;
  const pad = 14;
  const r = tip.getBoundingClientRect();
  let left = x + pad;
  let top = y + pad;
  if (left + r.width > window.innerWidth - 8) left = x - r.width - pad;
  if (top + r.height > window.innerHeight - 8) top = y - r.height - pad;
  tip.style.left = `${Math.max(8, left)}px`;
  tip.style.top = `${Math.max(8, top)}px`;
}
export const hideTip = () => { tip.hidden = true; };
export function bindTip(node, getContent) {
  node.addEventListener('pointermove', (e) => showTip(e.clientX, e.clientY, getContent()));
  node.addEventListener('pointerleave', hideTip);
  node.addEventListener('focus', () => {
    const r = node.getBoundingClientRect();
    showTip(r.left + r.width / 2, r.top, getContent());
  });
  node.addEventListener('blur', hideTip);
}

/* ---------- shared pieces ---------- */
function frame(W, H, label) {
  return s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label });
}
function gridX(svg, X, ticks, fmt, y0, y1, labelY) {
  for (const t of ticks) {
    svg.append(
      s('line', { class: 't-grid', x1: X(t), x2: X(t), y1: y0, y2: y1 }),
      s('text', { class: 't-tick', x: X(t), y: labelY, 'text-anchor': 'middle' }, fmt(t)),
    );
  }
}
function rowLabels(svg, r, x, cy) {
  svg.append(s('text', { class: 't-label', x, y: r.sub ? cy - 3 : cy + 4, 'text-anchor': 'end' }, r.label));
  if (r.sub) svg.append(s('text', { class: 't-label-2', x, y: cy + 11, 'text-anchor': 'end' }, r.sub));
}
const markColor = (r) => (r.accent ? 'var(--accent)' : 'var(--muted-mark)');
function roundedBar(x0, x1, y, hgt) {
  const r = Math.min(4, Math.max(0, x1 - x0));
  return `M${x0},${y} H${x1 - r} a${r},${r} 0 0 1 ${r},${r} V${y + hgt - r} a${r},${r} 0 0 1 ${-r},${r} H${x0} Z`;
}

/* ---------- horizontal bars with a confidence whisker ---------- */
export function hbars(rows, o) {
  const { min, max, ticks, fmt = f3, left = 232, width = 600, rowH = 40, barH = 16, right = 74, label } = o;
  const H = rows.length * rowH + 30;
  const X = lin(min, max, left, width - right);
  const svg = frame(width, H, label);
  gridX(svg, X, ticks, fmt, 0, H - 26, H - 8);
  svg.append(s('line', { class: 't-axis', x1: X(min), x2: X(min), y1: 0, y2: H - 26 }));
  rows.forEach((r, i) => {
    const cy = i * rowH + rowH / 2;
    rowLabels(svg, r, left - 14, cy);
    svg.append(s('path', { d: roundedBar(X(min), X(r.value), cy - barH / 2, barH), fill: markColor(r) }));
    let end = X(r.value);
    if (r.lo != null) {
      end = X(r.hi);
      svg.append(
        s('line', { x1: X(r.lo), x2: X(r.hi), y1: cy, y2: cy, stroke: 'var(--ink)', 'stroke-width': 2 }),
        s('line', { x1: X(r.lo), x2: X(r.lo), y1: cy - 5, y2: cy + 5, stroke: 'var(--ink)', 'stroke-width': 2 }),
        s('line', { x1: X(r.hi), x2: X(r.hi), y1: cy - 5, y2: cy + 5, stroke: 'var(--ink)', 'stroke-width': 2 }),
      );
    }
    svg.append(s('text', { class: 't-val', x: end + 9, y: cy + 4 }, r.valueLabel ?? fmt(r.value)));
    const hit = s('rect', { class: 'mark-hit', x: 0, y: i * rowH, width, height: rowH, fill: 'transparent', tabindex: 0, 'aria-label': r.aria ?? `${r.label}: ${fmt(r.value)}` });
    bindTip(hit, () => r.tip);
    svg.append(hit);
  });
  return svg;
}

/* ---------- forest plot: a dot with a whisker per row ---------- */
export function forest(rows, o) {
  const { min, max, ticks, fmt = f3, left = 252, width = 820, rowH = 30, right = 84, ref, refLabel, label } = o;
  const H = rows.length * rowH + 40;
  const X = lin(min, max, left, width - right);
  const svg = frame(width, H, label);
  gridX(svg, X, ticks, fmt, 8, H - 26, H - 8);
  svg.append(s('line', { class: 't-axis', x1: X(min), x2: X(min), y1: 8, y2: H - 26 }));
  if (ref != null) {
    svg.append(
      s('line', { x1: X(ref), x2: X(ref), y1: 8, y2: H - 26, stroke: 'var(--accent)', 'stroke-width': 1.5 }),
      s('text', { class: 't-tick', x: X(ref) + 4, y: 7, fill: 'var(--accent)' }, refLabel ?? ''),
    );
  }
  rows.forEach((r, i) => {
    const cy = 14 + i * rowH + rowH / 2;
    if (r.gap) return;
    rowLabels(svg, r, left - 14, cy);
    svg.append(
      s('line', { x1: X(r.lo), x2: X(r.hi), y1: cy, y2: cy, stroke: markColor(r), 'stroke-width': 2 }),
      s('circle', { cx: X(r.value), cy, r: 5, fill: markColor(r), stroke: 'var(--card)', 'stroke-width': 2 }),
      s('text', { class: 't-val', x: X(r.hi) + 9, y: cy + 4 }, r.valueLabel ?? fmt(r.value)),
    );
    const hit = s('rect', { class: 'mark-hit', x: 0, y: cy - rowH / 2, width, height: rowH, fill: 'transparent', tabindex: 0, 'aria-label': r.aria ?? `${r.label}: ${fmt(r.value)}` });
    bindTip(hit, () => r.tip);
    svg.append(hit);
  });
  return svg;
}

/* ---------- strip: several dots per row (one per fold) plus the mean ---------- */
export function strip(rows, o) {
  const { min, max, ticks, fmt = f3, left = 222, width = 620, rowH = 40, right = 112, refs = [], label } = o;
  const H = rows.length * rowH + 40;
  const X = lin(min, max, left, width - right);
  const svg = frame(width, H, label);
  gridX(svg, X, ticks, fmt, 8, H - 26, H - 8);
  svg.append(s('line', { class: 't-axis', x1: X(min), x2: X(min), y1: 8, y2: H - 26 }));
  for (const ref of refs) {
    svg.append(
      s('line', { x1: X(ref.x), x2: X(ref.x), y1: 8, y2: H - 26, stroke: ref.color ?? 'var(--ink-2)', 'stroke-width': 1.5 }),
      s('text', { class: 't-tick', x: X(ref.x) + 4, y: 7 }, ref.label),
    );
  }
  rows.forEach((r, i) => {
    const cy = 14 + i * rowH + rowH / 2;
    rowLabels(svg, r, left - 14, cy);
    svg.append(s('line', { x1: X(r.mean), x2: X(r.mean), y1: cy - 11, y2: cy + 11, stroke: 'var(--ink)', 'stroke-width': 2 }));
    r.values.forEach((v, k) => {
      svg.append(s('circle', { cx: X(v), cy, r: 4.5, fill: markColor(r), stroke: 'var(--card)', 'stroke-width': 2 }));
      const hit = s('circle', { class: 'mark-hit', cx: X(v), cy, r: 12, fill: 'transparent', tabindex: 0, 'aria-label': `${r.label}, fold ${k + 1}: ${fmt(v)}` });
      bindTip(hit, () => ({ title: r.label, rows: [[fmt(v), `fold ${k + 1}`], [fmt(r.mean), 'mean of all folds']] }));
      svg.append(hit);
    });
    svg.append(s('text', { class: 't-val', x: width - right + 14, y: cy + 4 }, r.valueLabel ?? fmt(r.mean)));
  });
  return svg;
}

/* ---------- calibration: observed against predicted ---------- */
export function calibration(points, o) {
  const { min = 0.15, max = 0.95, size = 400, label } = o;
  const m = { l: 52, r: 16, t: 12, b: 44 };
  const X = lin(min, max, m.l, size - m.r);
  const Y = lin(min, max, size - m.b, m.t);
  const svg = frame(size, size, label);
  svg.setAttribute('class', 'sq');
  const ticks = [0.2, 0.4, 0.6, 0.8];
  for (const t of ticks) {
    svg.append(
      s('line', { class: 't-grid', x1: X(t), x2: X(t), y1: m.t, y2: size - m.b }),
      s('line', { class: 't-grid', x1: m.l, x2: size - m.r, y1: Y(t), y2: Y(t) }),
      s('text', { class: 't-tick', x: X(t), y: size - m.b + 16, 'text-anchor': 'middle' }, f2(t)),
      s('text', { class: 't-tick', x: m.l - 8, y: Y(t) + 4, 'text-anchor': 'end' }, f2(t)),
    );
  }
  svg.append(
    s('line', { class: 't-axis', x1: m.l, x2: m.l, y1: m.t, y2: size - m.b }),
    s('line', { class: 't-axis', x1: m.l, x2: size - m.r, y1: size - m.b, y2: size - m.b }),
    s('text', { class: 't-tick', x: (m.l + size - m.r) / 2, y: size - 8, 'text-anchor': 'middle' }, 'Predicted chance of a correct answer'),
    s('text', { class: 't-tick', x: 12, y: (m.t + size - m.b) / 2, 'text-anchor': 'middle', transform: `rotate(-90 12 ${(m.t + size - m.b) / 2})` }, 'Observed'),
    s('line', { x1: X(min), y1: Y(min), x2: X(max), y2: Y(max), stroke: 'var(--muted-mark)', 'stroke-width': 2 }),
    s('polyline', { points: points.map((p) => `${X(p.x)},${Y(p.y)}`).join(' '), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
  );
  points.forEach((p, i) => {
    svg.append(s('circle', { cx: X(p.x), cy: Y(p.y), r: 4.5, fill: 'var(--accent)', stroke: 'var(--card)', 'stroke-width': 2 }));
    const hit = s('circle', { class: 'mark-hit', cx: X(p.x), cy: Y(p.y), r: 14, fill: 'transparent', tabindex: 0, 'aria-label': `Decile ${i + 1}: predicted ${f3(p.x)}, observed ${f3(p.y)}` });
    bindTip(hit, () => ({ title: `Decile ${i + 1} of held-out answers (${p.n.toLocaleString('en-US')} answers)`, rows: [[f3(p.x), 'mean predicted'], [f3(p.y), 'observed rate']] }));
    svg.append(hit);
  });
  return svg;
}

/* ---------- diverging bars: sign shown by side of zero, in words in the tooltip ---------- */
export function divBars(rows, o) {
  const { min, max, ticks, fmt = (v) => signed(v, 2), left = 140, width = 540, rowH = 32, barH = 14, label } = o;
  const H = rows.length * rowH + 34;
  const X = lin(min, max, left, width - 60);
  const svg = frame(width, H, label);
  gridX(svg, X, ticks, fmt, 0, H - 26, H - 8);
  svg.append(s('line', { class: 't-axis', x1: X(0), x2: X(0), y1: 0, y2: H - 26 }));
  rows.forEach((r, i) => {
    const cy = i * rowH + rowH / 2;
    const pos = r.value >= 0;
    svg.append(s('text', { class: 't-label', x: left - 14, y: cy + 4, 'text-anchor': 'end' }, r.label));
    const x0 = X(0);
    const x1 = X(r.value);
    const d = pos ? roundedBar(x0, x1, cy - barH / 2, barH) : `M${x0},${cy - barH / 2} H${x1 + 4} a4,4 0 0 0 -4,4 V${cy + barH / 2 - 4} a4,4 0 0 0 4,4 H${x0} Z`;
    svg.append(
      s('path', { d, fill: pos ? 'var(--accent)' : 'var(--neg)' }),
      s('text', { class: 't-val', x: pos ? x1 + 8 : x0 + 8, y: cy + 4, 'text-anchor': 'start' }, signed(r.value, 3)),
    );
    const hit = s('rect', { class: 'mark-hit', x: 0, y: i * rowH, width, height: rowH, fill: 'transparent', tabindex: 0, 'aria-label': `${r.label}: ${signed(r.value, 3)}` });
    bindTip(hit, () => r.tip);
    svg.append(hit);
  });
  return svg;
}

/* ---------- similarity strip: two rows of dots on one axis ---------- */
export function simStrip(groups, o) {
  const { min, max, ticks, left = 150, width = 1000, rowH = 60, right = 30, label } = o;
  const H = groups.length * rowH + 36;
  const X = lin(min, max, left, width - right);
  const svg = frame(width, H, label);
  gridX(svg, X, ticks, f2, 4, H - 26, H - 8);
  svg.append(s('line', { class: 't-axis', x1: X(min), x2: X(min), y1: 4, y2: H - 26 }));
  groups.forEach((g, gi) => {
    const cy = 8 + gi * rowH + rowH / 2;
    svg.append(s('text', { class: 't-label', x: left - 14, y: cy - 2, 'text-anchor': 'end' }, g.label), s('text', { class: 't-label-2', x: left - 14, y: cy + 12, 'text-anchor': 'end' }, g.sub));
    g.values.forEach((v, i) => {
      const jitter = (((i * 37) % 13) - 6) * 3.2;
      svg.append(s('circle', { cx: X(v), cy: cy + jitter, r: 4, fill: g.accent ? 'var(--accent)' : 'var(--neg)', stroke: 'var(--card)', 'stroke-width': 2 }));
      const hit = s('circle', { class: 'mark-hit', cx: X(v), cy: cy + jitter, r: 9, fill: 'transparent' });
      bindTip(hit, () => ({ title: g.label, rows: [[f3(v), 'top-1 cosine similarity']] }));
      svg.append(hit);
    });
  });
  return svg;
}

/* ---------- heatmap: questions by retrieval setup ---------- */
export function heatmap(grid, o) {
  const { cols, rows, cell, width, label, onActive } = o; // cell(r, c) -> {text, cls, tip, aria}
  const cw = 46;
  const ch = 20;
  const labelW = 66;
  const headH = 150;
  const footH = 28;
  const W = labelW + cols.length * cw + 8;
  const H = headH + rows.length * ch + footH;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: width ?? W, role: 'application', 'aria-label': label, tabindex: 0, style: `max-width:none;width:${width ?? W}px` });
  cols.forEach((c, ci) => {
    const x = labelW + ci * cw + cw / 2;
    svg.append(s('text', { class: 't-label-2', x, y: headH - 8, transform: `rotate(-52 ${x} ${headH - 8})`, 'text-anchor': 'start' }, c.label));
  });
  const FILL = { o1: 'var(--ord-1)', o2: 'var(--ord-2)', o3: 'var(--ord-3)', miss: 'var(--neg)', gone: 'url(#hatch)' };
  const INK = { o1: 'var(--on-ord-1)', o2: 'var(--on-ord-2)', o3: 'var(--on-ord-3)', miss: 'var(--on-neg)', gone: 'var(--ink-2)' };
  svg.append(
    s('defs', {}, s('pattern', { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, s('rect', { width: 6, height: 6, fill: 'var(--card)' }), s('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: 'var(--muted-mark)', 'stroke-width': 2 }))),
  );
  const cellsLayer = s('g');
  rows.forEach((r, ri) => {
    const y = headH + ri * ch;
    svg.append(s('text', { class: 't-label-2', x: labelW - 8, y: y + 14, 'text-anchor': 'end' }, r.label));
    cols.forEach((c, ci) => {
      const d = cell(r, c);
      const x = labelW + ci * cw;
      cellsLayer.append(
        s('rect', { x: x + 1, y: y + 1, width: cw - 2, height: ch - 2, rx: 2, fill: FILL[d.cls] }),
        s('text', { x: x + cw / 2, y: y + 14, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: INK[d.cls], 'font-variant-numeric': 'tabular-nums' }, d.text),
      );
    });
  });
  svg.append(cellsLayer);
  // footer: how many of the shown questions each setup finds in its top 5
  svg.append(s('text', { class: 't-label-2', x: labelW - 8, y: headH + rows.length * ch + 18, 'text-anchor': 'end' }, 'In top 5'));
  cols.forEach((c, ci) => {
    svg.append(s('text', { class: 't-val', x: labelW + ci * cw + cw / 2, y: headH + rows.length * ch + 18, 'text-anchor': 'middle', 'font-size': 11 }, String(c.hits)));
  });
  // one invisible hit layer + keyboard cursor
  const cursor = s('rect', { class: 'cell-focus', width: cw, height: ch, rx: 2, visibility: 'hidden' });
  svg.append(cursor);
  const hit = s('rect', { x: labelW, y: headH, width: cols.length * cw, height: rows.length * ch, fill: 'transparent' });
  svg.append(hit);
  let cur = null;
  const place = (ri, ci, fromPointer, ev) => {
    cur = { ri, ci };
    cursor.setAttribute('x', labelW + ci * cw);
    cursor.setAttribute('y', headH + ri * ch);
    cursor.setAttribute('visibility', 'visible');
    const d = cell(rows[ri], cols[ci]);
    if (fromPointer) showTip(ev.clientX, ev.clientY, d.tip);
    else {
      const rect = cursor.getBoundingClientRect();
      showTip(rect.left + rect.width / 2, rect.top, d.tip);
    }
    onActive?.(d.aria);
  };
  hit.addEventListener('pointermove', (e) => {
    const r = hit.getBoundingClientRect();
    const sx = W / svg.getBoundingClientRect().width;
    const ci = Math.floor(((e.clientX - r.left) * sx) / cw);
    const ri = Math.floor(((e.clientY - r.top) * sx) / ch);
    if (ci >= 0 && ci < cols.length && ri >= 0 && ri < rows.length) place(ri, ci, true, e);
  });
  hit.addEventListener('pointerleave', () => { hideTip(); cursor.setAttribute('visibility', 'hidden'); });
  svg.addEventListener('keydown', (e) => {
    const dir = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    if (!dir) return;
    e.preventDefault();
    const base = cur ?? { ri: 0, ci: 0 };
    const ri = Math.min(rows.length - 1, Math.max(0, base.ri + (cur ? dir[0] : 0)));
    const ci = Math.min(cols.length - 1, Math.max(0, base.ci + (cur ? dir[1] : 0)));
    place(ri, ci, false);
  });
  svg.addEventListener('blur', () => { hideTip(); cursor.setAttribute('visibility', 'hidden'); });
  return svg;
}

/* ---------- figure wrapper and table view ---------- */
export function legend(items) {
  return h('div', { class: 'legend' }, items.map((i) => h('span', {}, h('i', { class: i.kind ?? '', style: i.color ? `background:${i.color}` : null }), i.text)));
}

/** cells may be strings or {t, v} (display text and a sort value). */
export function table({ head, rows, sortable = false, shipRow = -1 }) {
  let data = rows.map((r, i) => ({ r, i }));
  const tbody = h('tbody');
  const draw = () => {
    tbody.replaceChildren(...data.map(({ r, i }) => h('tr', { class: i === shipRow ? 'ship' : null }, r.map((c, k) => h(k === 0 ? 'th' : 'td', { scope: k === 0 ? 'row' : null }, typeof c === 'object' ? c.t : c)))));
  };
  let dir = 1;
  const sortBy = (k) => {
    dir = -dir;
    const val = (c) => (typeof c === 'object' ? c.v : c);
    data.sort((a, b) => {
      const x = val(a.r[k]);
      const y = val(b.r[k]);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir;
    });
    draw();
  };
  const thead = h('thead', {}, h('tr', {}, head.map((t, k) => h('th', { scope: 'col' }, sortable ? h('button', { type: 'button', onclick: () => sortBy(k), title: 'Sort by this column' }, t) : t))));
  draw();
  return h('div', { class: 'tbl' }, h('table', {}, thead, tbody));
}

export function figure({ title, sub, legendEl, body, takeaway, tableEl, scroll = false }) {
  return h(
    'figure',
    { class: 'fig' },
    h('h3', {}, title),
    sub ? h('p', { class: 'sub' }, sub) : null,
    legendEl,
    scroll ? h('div', { class: 'scroll' }, body) : body,
    takeaway ? h('p', { class: 'takeaway' }, takeaway) : null,
    tableEl ? h('details', {}, h('summary', {}, 'Table view'), tableEl) : null,
  );
}
