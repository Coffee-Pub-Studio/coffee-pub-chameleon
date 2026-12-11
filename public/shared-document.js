// A shared page's document drawn as a read-only page (documentation/plans/plan-share-link.md, "Pages half"; plan-shared-pages-rich.md, "The drawing
// piece and the public page"). One drawing piece for the three places that show it: the public page of a link (public/shared.js), the preview in the
// share sheet (public/share-sheet.js) and print. It takes the document the server keeps (server/page-share.js, the header comment and cleanDocument:
// { title, when?, sections: [{ heading, note?, required?, rows: [{ id, time?, icon?, title?, required?, blocks: [block] }] }] }) and draws every word
// as text (textContent and text nodes), never as HTML: tools/check-share-page-ui.mjs fails this file on innerHTML, outerHTML, insertAdjacentHTML or
// document.write. Element names are only the ones chosen here; an icon is only ever the name of a Font Awesome icon in a class; an `href` is set only
// from a run's `link`, and only when it is an absolute https, http or mailto address (the server checked it already). Styles: /shared-document.css,
// theme tokens only.
//
//   drawDocument(document, { level, row })   -> the <article class="sd-doc">; `level` the title's heading level (1 by default, sections one below, rows two
//                                              below, a block's heading 1 to 3 below the row); `row(li, row, body, section)` is called for each row as it is
//                                              drawn (the preview adds its Leave out button, or "Always shown", there)
//   keep(document, included, leftOut)        -> the document as the server keeps it: blocks whose kind is off dropped at every depth (a quote or columns
//                                              left with nothing goes too), rows left out dropped, a row left with no blocks and no title dropped
//   kindsOf(row)                             -> the kinds of detail a row's blocks hold, at every depth (a Set)
//   rowLabel(row)                            -> a row's name for a person: its title, else the start of its first words
//   plainOf(text)                            -> inline text (a string or runs) as one plain string
import { h, fa } from '/file-viewer-views.js';

const ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const TONES = ['neutral', 'ok', 'warn', 'danger'];
const ALIGNS = ['left', 'center', 'right'];
const MARK_TAG = { code: 'code', bold: 'strong', italic: 'em', strike: 's' };
const MARK_ORDER = ['code', 'strike', 'italic', 'bold']; // innermost first
const TONE_ICON = { ok: 'circle-check', warn: 'triangle-exclamation', danger: 'circle-xmark', neutral: 'circle-info' };

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []);

// ---- the server's drop rules (server/page-share.js, block and cleanDocument), so the preview shows exactly what leaves ----------------------------
function keepBlock(b, on) {
  if (!isObj(b)) return null;
  const out = { ...b };
  if (b.type === 'quote') {
    out.blocks = list(b.blocks).map((x) => keepBlock(x, on)).filter(Boolean);
    if (!out.blocks.length) return null;
  } else if (b.type === 'columns') {
    out.columns = list(b.columns).map((col) => list(col).map((x) => keepBlock(x, on)).filter(Boolean));
    if (out.columns.every((col) => !col.length)) return null;
  }
  return on.has(b.kind) ? out : null;
}

export function keep(document, included, leftOut) {
  const on = new Set(included);
  const out = new Set(leftOut);
  return {
    ...document,
    sections: list(document.sections).map((s) => ({
      ...s,
      rows: list(s.rows)
        .map((r) => ({ ...r, blocks: list(r.blocks).map((b) => keepBlock(b, on)).filter(Boolean) }))
        .filter((r) => !out.has(r.id) && (r.blocks.length || r.title !== undefined)),
    })),
  };
}

export function kindsOf(row) {
  const kinds = new Set();
  const walk = (b) => {
    if (!isObj(b)) return;
    if (typeof b.kind === 'string') kinds.add(b.kind);
    list(b.blocks).forEach(walk);
    list(b.columns).forEach((col) => list(col).forEach(walk));
  };
  list(row && row.blocks).forEach(walk);
  return kinds;
}

export function plainOf(text) {
  if (typeof text === 'string') return text;
  return list(text).map((r) => (isObj(r) && typeof r.text === 'string' ? r.text : '')).join('');
}

function firstWords(b) {
  if (!isObj(b)) return '';
  if (b.text !== undefined) return plainOf(b.text);
  if (b.type === 'list' || b.type === 'tasks') return plainOf(list(b.items)[0] && b.items[0].text);
  if (b.type === 'table') return list(b.head || list(b.rows)[0]).map(plainOf).filter(Boolean).join(', ');
  for (const x of [...list(b.blocks), ...list(b.columns).flat()]) { const w = firstWords(x); if (w) return w; }
  return '';
}

export function rowLabel(row) {
  if (row && typeof row.title === 'string' && row.title.trim()) return row.title;
  for (const b of list(row && row.blocks)) {
    const w = firstWords(b).replace(/\s+/g, ' ').trim();
    if (w) return w.length > 60 ? `${w.slice(0, 59)}…` : w;
  }
  return 'A part with no title';
}

// ---- inline text ------------------------------------------------------------------------------------------------------------------------------------
// The one test an address passes before it becomes an `href`: absolute https, http or mailto, nothing hidden in it. The server checked it already.
function safeLink(v) {
  if (typeof v !== 'string' || !/^(?:https?:\/\/|mailto:)/i.test(v) || /[\s\u0000-\u001F\u007F-\u009F]/.test(v)) return null;
  try {
    const u = new URL(v);
    if (!['https:', 'http:', 'mailto:'].includes(u.protocol) || u.username || u.password) return null;
    return u.href;
  } catch { return null; }
}

// Inline text into `el`: a string as one text node; runs as text nodes wrapped in the elements their marks name, and in a link when they have one.
// A line break stays a line break (the stylesheet keeps white space: pre-wrap).
function inline(el, text) {
  if (typeof text === 'string') { if (text) el.append(document.createTextNode(text)); return el; }
  for (const r of list(text)) {
    if (!isObj(r) || typeof r.text !== 'string') continue;
    let node = document.createTextNode(r.text);
    const marks = list(r.marks);
    for (const m of MARK_ORDER) {
      if (!marks.includes(m)) continue;
      const wrap = document.createElement(MARK_TAG[m]);
      wrap.className = `sd-m-${m}`;
      wrap.append(node);
      node = wrap;
    }
    const href = safeLink(r.link);
    if (href) {
      const a = document.createElement('a');
      a.className = 'sd-link';
      a.href = href;
      a.rel = 'noopener noreferrer nofollow';
      a.target = '_blank';
      a.append(node);
      node = a;
    }
    el.append(node);
  }
  return el;
}
const textEl = (tag, cls, text) => inline(h(tag, cls), text);

// ---- blocks -------------------------------------------------------------------------------------------------------------------------------------------
function heading(level, cls, text) {
  // A heading deeper than h6 (the preview starts at h4) keeps its level for a screen reader.
  const el = level <= 6 ? h(`h${level}`, cls) : h('p', cls);
  if (level > 6) { el.setAttribute('role', 'heading'); el.setAttribute('aria-level', String(level)); }
  return inline(el, text);
}

function drawList(items, ordered, depth) {
  const el = h(ordered ? 'ol' : 'ul', `sd-list sd-depth-${depth}`);
  for (const it of list(items)) {
    if (!isObj(it)) continue;
    const li = textEl('li', 'sd-list-entry', it.text);
    if (Array.isArray(it.items) && it.items.length) li.append(drawList(it.items, ordered, depth + 1));
    el.append(li);
  }
  return el;
}

function drawTasks(items) {
  const el = h('ul', 'sd-tasks');
  for (const it of list(items)) {
    if (!isObj(it)) continue;
    const done = it.done === true;
    const li = h('li', `sd-task${done ? ' is-done' : ''}`);
    const box = h('span', 'sd-task-box');
    box.append(fa(done ? 'square-check' : 'square'));
    li.append(box, h('span', 'sd-sr', done ? 'Done: ' : 'Not done: '), textEl('span', 'sd-task-text', it.text));
    el.append(li);
  }
  return el;
}

function drawTable(b) {
  const wrap = h('div', 'sd-table-wrap');
  wrap.tabIndex = 0; // a wide table scrolls sideways, by the keyboard too
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', 'Table');
  const table = h('table', `sd-table${b.compact ? ' is-compact' : ''}`);
  const align = list(b.align);
  const cell = (tag, c, i, scope) => {
    const el = textEl(tag, 'sd-cell', c);
    if (scope) el.scope = scope;
    if (ALIGNS.includes(align[i]) && align[i] !== 'left') el.classList.add(`is-${align[i]}`);
    return el;
  };
  if (Array.isArray(b.head)) {
    const thead = h('thead');
    const tr = h('tr');
    b.head.forEach((c, i) => tr.append(cell('th', c, i, 'col')));
    thead.append(tr);
    table.append(thead);
  }
  const tbody = h('tbody');
  for (const row of list(b.rows)) {
    const tr = h('tr');
    list(row).forEach((c, i) => tr.append(cell('td', c, i)));
    tbody.append(tr);
  }
  table.append(tbody);
  if (Array.isArray(b.footer) && b.footer.length) {
    const tfoot = h('tfoot', 'sd-foot');
    for (const row of b.footer) {
      const tr = h('tr');
      list(row).forEach((c, i) => tr.append(cell('td', c, i)));
      tfoot.append(tr);
    }
    table.append(tfoot);
  }
  wrap.append(table);
  return wrap;
}

function drawStamp(b) {
  const tone = TONES.includes(b.tone) ? b.tone : 'neutral';
  const p = h('p', 'sd-stamp-line');
  const s = h('span', 'sd-stamp');
  s.dataset.tone = tone;
  s.append(fa(TONE_ICON[tone]), h('span', 'sd-stamp-text', typeof b.text === 'string' ? b.text : ''));
  p.append(s);
  return p;
}

// One block, as its element. `ctx.level` the row's heading level.
function drawBlock(b, ctx) {
  let el = null;
  switch (b.type) {
    case 'heading': el = heading(ctx.level + ([1, 2, 3].includes(b.level) ? b.level : 3), `sd-h sd-h${[1, 2, 3].includes(b.level) ? b.level : 3}`, b.text); break;
    case 'paragraph': el = textEl('p', 'sd-p', b.text); break;
    case 'field': {
      el = h('div', `sd-field${b.label ? '' : ' no-label'}`);
      if (b.label) el.append(h('dt', 'sd-label', b.label));
      el.append(textEl('dd', 'sd-text', b.text));
      break;
    }
    case 'list': el = drawList(b.items, b.ordered === true, 1); break;
    case 'tasks': el = drawTasks(b.items); break;
    case 'table': el = drawTable(b); break;
    case 'quote': el = h('blockquote', 'sd-quote'); drawBlocks(el, b.blocks, ctx); break;
    case 'code': { el = h('pre', 'sd-code'); el.append(h('code', '', typeof b.text === 'string' ? b.text : '')); break; }
    case 'divider': el = h('hr', 'sd-divider'); break;
    case 'columns': {
      const cols = list(b.columns);
      el = h('div', `sd-columns sd-columns-${cols.length === 3 ? 3 : 2}`);
      for (const col of cols) { const c = h('div', 'sd-column'); drawBlocks(c, col, ctx); el.append(c); }
      break;
    }
    case 'stamp': el = drawStamp(b); break;
    default: return null; // a type this piece does not know is not drawn
  }
  if (typeof b.kind === 'string') el.dataset.kind = b.kind;
  return el;
}

// Blocks into `parent`; fields that follow each other share one label and value grid.
function drawBlocks(parent, blocks, ctx) {
  let grid = null;
  for (const b of list(blocks)) {
    if (!isObj(b)) continue;
    const el = drawBlock(b, ctx);
    if (!el) continue;
    if (b.type === 'field') {
      if (!grid) { grid = h('dl', 'sd-fields'); parent.append(grid); }
      grid.append(el);
    } else {
      grid = null;
      parent.append(el);
    }
  }
}

function drawRow(r, hook, level, section) {
  const li = h('li', 'sd-row');
  const mark = h('span', 'sd-mark');
  const dot = h('span', 'sd-dot');
  if (typeof r.icon === 'string' && ICON_RE.test(r.icon)) dot.append(fa(r.icon));
  else dot.classList.add('is-plain');
  mark.append(dot);
  li.append(h('span', 'sd-time', r.time || ''), mark);
  const body = h('div', 'sd-body');
  if (typeof r.title === 'string' && r.title) body.append(heading(level, 'sd-title', r.title));
  drawBlocks(body, r.blocks, { level });
  li.append(body);
  if (!r.time) li.classList.add('no-time');
  if (hook) hook(li, r, body, section);
  return li;
}

export function drawDocument(document, { level = 1, row = null } = {}) {
  const art = h('article', 'sd-doc');
  const head = h('header', 'sd-head');
  head.append(heading(level, 'sd-doc-title', document.title || ''));
  if (document.when) {
    const when = h('p', 'sd-when');
    when.append(fa('calendar-days'), h('span', '', document.when));
    head.append(when);
  }
  art.append(head);
  for (const s of list(document.sections)) {
    if (!isObj(s)) continue;
    const sec = h('section', 'sd-section');
    sec.append(heading(level + 1, 'sd-heading', s.heading || ''));
    if (s.note) sec.append(h('p', 'sd-note', s.note));
    const rows = list(s.rows).filter(isObj);
    if (rows.length) {
      const ol = h('ol', 'sd-rows');
      for (const r of rows) ol.append(drawRow(r, row, level + 2, s));
      sec.append(ol);
    } else {
      sec.append(h('p', 'sd-none', 'Nothing here.'));
    }
    art.append(sec);
  }
  if (!list(document.sections).length) art.append(h('p', 'sd-none', 'Nothing here.'));
  return art;
}
