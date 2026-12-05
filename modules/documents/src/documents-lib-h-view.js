// ---- documents-lib-h-view.js: how wide the page is shown (the view: Fit width or a zoom level; no page, no host) ----------------
//
// A person's view is 'fit' (the sheet fills the window, up to fitMax) or a zoom level in percent (100 is Actual size: the 48rem
// sheet, centred). Zoom scales the sheet's width and its text together. The page keeps the choice per person, in this browser.
const DL_VIEW = Object.freeze({ fit: 'fit', levels: Object.freeze([50, 75, 100, 125, 150, 200, 300, 400, 500]), actual: 100, sheetRem: 48, fitMaxRem: 120 });

// -> 'fit' or a level in DL_VIEW.levels; anything else (nothing, a stray value, a number between levels) is Fit width.
function dlCleanView(v) {
  if (v === 'fit') return 'fit';
  const n = typeof v === 'string' && /^\d{2,3}$/.test(v) ? Number(v) : v;
  return DL_VIEW.levels.includes(n) ? n : 'fit';
}
// The value kept in the browser, and read back.
const dlViewStore = (v) => String(dlCleanView(v));
const dlViewRead = (s) => dlCleanView(typeof s === 'string' ? s : null);
// What is said in the zoom label.
const dlViewLabel = (v) => { const c = dlCleanView(v); return c === 'fit' ? 'Fit width' : `${c}%`; };
// -> { zoom, widthRem, maxRem }: the scale of the sheet (its text with it) and its width in its own (scaled) rem; Fit width is
// the window's width (widthRem null) up to maxRem. The page also never lets the sheet pass the window.
function dlViewSheet(v) {
  const c = dlCleanView(v);
  if (c === 'fit') return { zoom: 1, widthRem: null, maxRem: DL_VIEW.fitMaxRem };
  return { zoom: c / 100, widthRem: DL_VIEW.sheetRem, maxRem: DL_VIEW.sheetRem };
}
// Fit width on a Fluid sheet: the scale that makes the 48rem sheet as wide as the window, from 100% (a narrow window is not shrunk) up to 200%.
const dlFluidFit = (avail, sheetW) => (Number.isFinite(avail) && avail > 0 && sheetW > 0 ? Math.min(2, Math.max(1, avail / sheetW)) : 1);
// The next view for zoom in (dir 1) or zoom out (-1). Fit width counts as Actual size when stepping. Stops at the ends.
function dlViewStep(v, dir) {
  const c = dlCleanView(v);
  const at = DL_VIEW.levels.indexOf(c === 'fit' ? DL_VIEW.actual : c);
  const to = Math.min(DL_VIEW.levels.length - 1, Math.max(0, at + (dir < 0 ? -1 : 1)));
  return DL_VIEW.levels[to];
}
// What a key press asks for: 'in', 'out' or 'actual' (Ctrl or Cmd with + = - or 0, not with Alt), else null.
function dlViewKey(e) {
  if (!e || !(e.ctrlKey || e.metaKey) || e.altKey) return null;
  if (e.key === '+' || e.key === '=') return 'in';
  if (e.key === '-' || e.key === '_') return 'out';
  if (e.key === '0') return 'actual';
  return null;
}

// ---- the list's look: rows or thumbnails (a person's own choice, kept in this browser) ----------------------------------------
const DL_LISTVIEWS = Object.freeze([{ id: 'list', label: 'List', icon: 'list' }, { id: 'thumbs', label: 'Thumbnails', icon: 'table-cells-large' }]);
// -> 'list' or 'thumbs'; anything else (nothing, a stray value) is the list.
const dlCleanListView = (v) => (v === 'thumbs' ? 'thumbs' : 'list');

// ---- the list's grouping: none, A to Z, tag, author, edit date (a person's own choice, kept in this browser) -------------------
const DL_GROUPS = Object.freeze([{ id: 'none', label: 'None' }, { id: 'alpha', label: 'A to Z' }, { id: 'tag', label: 'Tag' }, { id: 'author', label: 'Author' }, { id: 'date', label: 'Edit date' }]);
const dlCleanGroup = (v) => (DL_GROUPS.some((g) => g.id === v && v !== 'none') ? v : 'none');
// Which the list shows ('docs', 'trash' or 'all'; the words are the page's): anything else is 'docs'.
const dlCleanShow = (v) => (v === 'trash' || v === 'all' ? v : 'docs');
// The edit date's headings, from the start of today's day (local): a day is 86,400,000 ms.
function dlDateGroup(iso, now) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return { id: 'older', label: 'Older', order: 4 };
  const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
  const days = Math.floor((d0.getTime() - t) / 86400000) + 1; // 0 or less: today
  if (days <= 0) return { id: 'today', label: 'Today', order: 0 };
  if (days === 1) return { id: 'yesterday', label: 'Yesterday', order: 1 };
  if (days < 7) return { id: 'week', label: 'This week', order: 2 };
  if (days < 30) return { id: 'month', label: 'This month', order: 3 };
  return { id: 'older', label: 'Older', order: 4 };
}
// items: [{ rec, t? }] in the order to keep inside a group; ctx: { now, tags(rec) -> [{ id, name }], author(rec) -> string }.
// -> null for 'none', else [{ id, label, items }] in heading order. A document with two tags is under both; one with none is under
// "No tag", last. A heading with nothing under it is not made.
function dlGroupDocs(items, by, ctx) {
  const g = dlCleanGroup(by);
  if (g === 'none') return null;
  const out = new Map();
  const put = (id, label, order, item) => { if (!out.has(id)) out.set(id, { id, label, order, items: [] }); out.get(id).items.push(item); };
  const cmp = (a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' });
  for (const item of items) {
    const rec = item.rec;
    if (g === 'alpha') {
      const first = String(rec.title || '').trim().charAt(0).toLocaleUpperCase();
      const letter = /^\p{L}$/u.test(first) ? first : '#';
      put(`alpha:${letter}`, letter, letter === '#' ? 1 : 0, item);
    } else if (g === 'tag') {
      const tags = ctx.tags(rec);
      if (!tags.length) put('tag:none', 'No tag', 1, item);
      for (const t of tags) put(`tag:${t.id}`, t.name, 0, item);
    } else if (g === 'author') {
      const name = ctx.author(rec) || 'Someone';
      put(`author:${name}`, name, 0, item);
    } else {
      const d = dlDateGroup(rec.editedAt, ctx.now);
      put(`date:${d.id}`, d.label, d.order, item);
    }
  }
  const groups = [...out.values()];
  if (g === 'date') groups.sort((a, b) => a.order - b.order);
  else groups.sort((a, b) => a.order - b.order || cmp(a, b));
  if (g === 'alpha') for (const grp of groups) grp.items.sort((a, b) => String(a.rec.title).localeCompare(String(b.rec.title), undefined, { sensitivity: 'base' }));
  return groups.map(({ id, label, items: its }) => ({ id, label, items: its }));
}

// ---- the editor: the Markdown text box or the rich editor (a person's own choice, kept in this browser) -----------------------
// The two choices of the shared view switch in the editing bar, Markdown first: it is what people get until they choose.
const DL_EDITVIEWS = Object.freeze([{ id: 'markdown', label: 'Markdown', icon: 'hashtag' }, { id: 'rich', label: 'Rich text', icon: 'align-left' }]);
// The switch's choice for "is it the rich editor", and back: anything but 'rich' (nothing, a stray value) is Markdown.
const dlEditViewId = (rich) => (rich ? 'rich' : 'markdown');
const dlEditViewIsRich = (id) => id === 'rich';

// The margins the Page menu offers (the ruler sets any other): the presets of a word processor. "top right bottom left" in inches.
const DL_MARGIN_PRESETS = Object.freeze([
  Object.freeze({ id: 'normal', label: 'Normal', margins: '1 1 1 1' }),
  Object.freeze({ id: 'narrow', label: 'Narrow', margins: '0.5 0.5 0.5 0.5' }),
  Object.freeze({ id: 'moderate', label: 'Moderate', margins: '1 0.75 1 0.75' }),
  Object.freeze({ id: 'wide', label: 'Wide', margins: '1 2 1 2' }),
]);
// ---- the page: its size, in one place (print reuses these later: @page takes the same inches and millimetres) --------------------
// Letter is 8.5 by 11 inches, A4 is 210 by 297 millimetres; a screen inch is 96 px, so Letter is 816 by 1056 px and A4 794 by 1123.
// The margins are the document's own (dlCleanMargins; 1 inch all round unless it says otherwise). `w`, `h` and `text` (the area inside the margins) are px, derived from the real size.
const DL_PAGE_DPI = 96;
const DL_PAGE_SIZES = Object.freeze({
  letter: Object.freeze({ id: 'letter', label: 'Letter', inW: 8.5, inH: 11, atPage: '8.5in 11in' }),
  a4: Object.freeze({ id: 'a4', label: 'A4', mmW: 210, mmH: 297, atPage: '210mm 297mm' }),
});
// -> { id, label, w, h, mt, mr, mb, ml, textW, textH, atPage } for 'letter' or 'a4' (anything else is Letter), with the margins as the string
// "top right bottom left" in inches (anything else is one inch all round); mt, mr, mb and ml are the margins in px.
function dlPageGeometry(id, margins) {
  const s = DL_PAGE_SIZES[id === 'a4' ? 'a4' : 'letter'];
  const px = (inches, mm) => Math.round(inches !== undefined ? inches * DL_PAGE_DPI : (mm / 25.4) * DL_PAGE_DPI);
  const w = px(s.inW, s.mmW);
  const h = px(s.inH, s.mmH);
  const [mt, mr, mb, ml] = dlMarginsOf(margins).map((n) => Math.round(n * DL_PAGE_DPI));
  return { id: s.id, label: s.label, w, h, mt, mr, mb, ml, textW: w - ml - mr, textH: h - mt - mb, atPage: s.atPage };
}
// Fit width on a Paper sheet: the scale that makes the page as wide as the window, up to 200% as Google Docs does (Actual size is the true-size page).
const DL_PAGE_FIT_MAX = 2;
const dlPageFit = (avail, pageW) => (Number.isFinite(avail) && avail > 0 && pageW > 0 ? Math.min(DL_PAGE_FIT_MAX, avail / pageW) : 1);
// The narrow floor: Fit width never takes a page below 60% of its width; a window narrower than that draws a Paper document as Fluid.
// `was` is the state now; it leaves the fallback only at DL_PAGE_HYST px above the floor, so a width on the threshold cannot flip it back and forth.
const DL_PAGE_FLOOR = 0.6;
const DL_PAGE_HYST = 8;
function dlPaperNarrow(avail, pageW, was) {
  if (!Number.isFinite(avail) || avail <= 0 || !(pageW > 0)) return Boolean(was);
  const floor = DL_PAGE_FLOOR * pageW;
  return was ? avail < floor + DL_PAGE_HYST : avail < floor;
}
// A Paper tile's preview: the text up to a manual break line (the break itself is not drawn).
function dlThumbPreview(text) {
  const lines = String(text || '').split('\n');
  const at = lines.findIndex((l) => l.trim() === DL_PAGE_BREAK_LINE);
  return (at < 0 ? lines : lines.slice(0, at)).join('\n').trimEnd();
}

// ---- find in the open document (issue #1355) -----------------------------------------------------------------------------------------
// The matches of a phrase in a list of strings (the blocks of the reading view, or the one text of the Markdown box): -> [{ b, start, end }], `b` the index of the
// string, at most `limit`. `ranges(query, text, { limit })` is host.util.text.ranges.
function dlFindInStrings(strings, query, ranges, limit) {
  const out = [];
  if (!String(query == null ? '' : query).trim()) return out;
  for (let b = 0; b < strings.length && out.length < limit; b += 1) {
    for (const r of ranges(query, strings[b], { limit: limit - out.length })) { out.push({ b, start: r.start, end: r.end }); if (out.length >= limit) break; }
  }
  return out;
}

// ---- the layout: Fluid or Paper (the document's own, kept in its record; the shared view switch in the editing bar) ----------------
const DL_LAYOUTS = Object.freeze([{ id: 'fluid', label: 'Fluid', icon: 'align-justify' }, { id: 'paper', label: 'Paper', icon: 'file' }]);
// The Page menu's entries after "Page colour...": the sizes, then the page numbers; -> [{ kind, id, label, current }].
function dlPageMenuModel(page) {
  const p = dlCleanPage(page);
  return [
    { kind: 'heading', label: 'Page size' },
    ...Object.values(DL_PAGE_SIZES).map((s) => ({ kind: 'size', id: s.id, label: s.label, current: p.pageSize === s.id })),
    { kind: 'heading', label: 'Margins' },
    ...DL_MARGIN_PRESETS.map((m) => ({ kind: 'margins', id: m.id, label: m.label, margins: m.margins, current: p.margins === m.margins })),
    { kind: 'heading', label: 'On the page' },
    { kind: 'numbers', id: 'numbers', label: 'Page numbers', current: p.pageNumbers },
    { kind: 'heading', label: 'Text size' },
    ...DL_TEXT_SIZES.map((s) => ({ kind: 'text', id: String(s.px), px: s.px, label: s.label, current: p.textSize === s.px })),
    { kind: 'heading', label: 'Font' },
    ...DL_FONTS.map((f) => ({ kind: 'font', id: f.id, label: f.label, current: p.font === f.id })),
  ];
}
