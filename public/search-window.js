// Search (documentation/plans/plan-global-search.md, "The page"): the window that finds objects across the person's spaces, opened from
// the header's search box and Ctrl+K (public/left-column.js). It reads GET /api/search (server/search.js) and draws what came back:
// the spaces whose own name matches (from the list the page has, no request), "Yours", then a group for each space. The window, its rows
// and its keyboard are public/pick-window.js's, shared with the object picker.
//
//   openSearch({ doc, value, query, spaces, words, search, onOpen, onSpace, onClose })
//     value      what is typed already (the header's box), in the window's own field
//     query      the shared question (search-query.js: the scope and the filters), the header's own: the scope chip, the Filters button and
//                the applied filters are drawn under the field (search-controls.js), and the read stopped early ends in a foot with Keep searching
//     spaces()   the person's spaces as the column has them (columnSpaces: { id, name, tone, mark })
//     words      { one, many }: what a space is called here
//     search(q, { space, kind, state, when, person, after, signal }) -> Promise<the answer>   GET /api/search
//     onOpen(ref, { newTab })      a result was chosen
//     onSpace(space, { newTab })   a space was chosen by its name
//   -> the pick window
//
// Everything the server sends is text and is set as text: a matched word is a <mark> element made here around a piece of it.
import { openPickWindow, pickRow } from './pick-window.js';
import { drawSpaceMark } from './space-card.js';
import { YOURS, createSearchQuery, createSearchRun, manyOf } from './search-query.js';
import { createSearchControls, cutFootEl } from './search-controls.js';

export const SEARCH_KEY = 'Mod+KeyK';
export { YOURS };
const Q_MIN = 2;
const Q_MAX = 100;
const WAIT = 250; // ms after the last key
const NARROW_LEAD = 20; // characters shown before a match in an object's own words on a phone
const NAMES_MAX = 5; // spaces shown by name before "N more", as many as a group's rows

// --- pure, for check-search-window ---------------------------------------------------------------------------------------
const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ');
const wordsOf = (q) => [...new Set(fold(String(q || '')).split(/\s+/).filter(Boolean))];
const some = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// Where the words typed stand in a text, as the server finds them (any case, accents aside): [[start, end], ...] in order, none
// overlapping. The server gives these for a line of an object's own words; a title and a subtitle are marked with this.
export function rangesOf(text, q) {
  let s = '';
  const from = [];
  const to = [];
  let i = 0;
  for (const ch of String(text || '')) {
    const f = fold(ch);
    if (!f && to.length) to[to.length - 1] = i + ch.length; // a mark on its own belongs to the letter before it
    for (let k = 0; k < f.length; k += 1) { from.push(i); to.push(i + ch.length); }
    s += f;
    i += ch.length;
  }
  const found = [];
  for (const w of wordsOf(q)) for (let p = s.indexOf(w); p >= 0; p = s.indexOf(w, p + w.length)) found.push([from[p], to[p + w.length - 1]]);
  found.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const out = [];
  for (const [a, b] of found) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

// A text cut at its ranges: [{ text, on }], whole again when joined. A range that does not fit the text is skipped.
export function piecesOf(text, ranges = []) {
  const t = String(text || '');
  const out = [];
  let i = 0;
  for (const r of Array.isArray(ranges) ? ranges : []) {
    const [a, b] = Array.isArray(r) ? r : [];
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < i || b <= a || b > t.length) continue;
    if (a > i) out.push({ text: t.slice(i, a), on: false });
    out.push({ text: t.slice(a, b), on: true });
    i = b;
  }
  if (i < t.length) out.push({ text: t.slice(i), on: false });
  return out;
}

// A match's line with at most `lead` characters before its first marked word, cut between words, so a narrow screen's one line still
// shows the word: { snippet, at }, the offsets moved with it.
export function leadCut({ snippet, at } = {}, lead = 60) {
  const first = Array.isArray(at) && Array.isArray(at[0]) ? at[0][0] : 0;
  if (typeof snippet !== 'string' || !(first > lead)) return { snippet, at };
  const gap = snippet.slice(first - lead, first).search(/\s\S/);
  const cut = gap < 0 ? first : first - lead + gap + 1;
  return { snippet: `…${snippet.slice(cut)}`, at: at.map(([a, b]) => [a - cut + 1, b - cut + 1]) };
}

// The spaces whose name holds every word typed.
export function spacesNamed(spaces, q) {
  const words = wordsOf(q);
  return words.length ? (Array.isArray(spaces) ? spaces : []).filter((p) => p && words.every((w) => fold(String(p.name || '')).includes(w))) : [];
}

// The line under the field, from the answer's `textKinds`: the kinds whose own words are searched, by name. Before any answer
// (null) it names none.
export function helpWords(textKinds) {
  if (!Array.isArray(textKinds)) return 'Finds things by title, and some by the words inside them.';
  const names = [...new Set(textKinds.map((k) => manyOf(k && k.kindName)).filter(Boolean))];
  return names.length ? `Finds titles, and the words inside ${listed(names)}. Everything else is found by title.` : 'Finds things by title.';
}

// What was found, in one line, for the eye and for a screen reader: "12 found in 3 projects and Yours", "1 project by name".
export function foundWords({ yours = null, groups = [], moreGroups = 0 } = {}, named = 0, words = { one: 'space', many: 'spaces' }) {
  const count = (g) => (g ? g.rows.length + (g.more || 0) : 0);
  const mine = count(yours);
  const n = groups.reduce((sum, g) => sum + count(g), mine);
  const names = named ? `${some(named, words.one, words.many)} by name` : '';
  if (!n) return names;
  const where = [groups.length ? `${moreGroups ? 'the first ' : ''}${some(groups.length, words.one, words.many)}` : '', mine ? 'Yours' : ''].filter(Boolean).join(' and ');
  return `${n} found in ${where}${names ? `, ${names}` : ''}`;
}

// What a row says at its end: "Done", else its day ("3 Jan", with the year when it is another one), else ''.
export function rowEnd(row, now = new Date()) {
  if (row.done) return 'Done';
  if (typeof row.when !== 'string') return '';
  const isDay = /^\d{4}-\d{2}-\d{2}$/.test(row.when); // a day is that day everywhere: read at noon here
  const d = new Date(isDay ? `${row.when}T12:00:00` : row.when);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }).format(d);
}

// --- the rows, shared with the header's dropdown (public/search-dropdown.js) -------------------------------------------------
// `make(tag, cls, text)` makes an element, `doc` makes text nodes. A matched word is a <mark> made around a piece of the text.
export const markedText = (make, doc, text, ranges) => piecesOf(text, ranges).map((p) => (p.on ? make('mark', '', p.text) : doc.createTextNode(p.text)));
export const groupHead = (make, text, mark = null) => { const e = make('div', 'sdk-pick-group-head'); e.append(...(mark ? [mark] : []), make('span', 'sdk-pick-group-name', text)); return e; };
export const moreRow = (make, text, value) => {
  const el = make('div', 'sdk-row sdk-pick-row sdk-pick-more');
  el.append(make('span', 'sdk-row-main', text));
  return { el, value };
};
// A result as a row: its kind, title and subtitle with the words marked, the object's own words when they matched, its end.
export function resultRowEl(make, doc, r, q, lead) {
  const kind = [r.kindName, r.module && r.module.name !== r.kindName ? r.module.name : ''].filter(Boolean).join(' · ');
  const line = r.match && r.match.where === 'text' ? leadCut(r.match, lead) : null;
  const el = pickRow(make, {
    icons: [r.module && r.module.icon],
    number: r.number,
    title: markedText(make, doc, r.title || 'Untitled', r.title ? rangesOf(r.title, q) : []),
    sub: [doc.createTextNode(kind), ...(r.subtitle ? [doc.createTextNode(kind ? ' · ' : ''), ...markedText(make, doc, r.subtitle, rangesOf(r.subtitle, q))] : [])],
    line: line ? markedText(make, doc, line.snippet, line.at) : '',
    meta: rowEnd(r),
  });
  el.classList.toggle('is-done', Boolean(r.done));
  return el;
}
export const spaceMarkOf = (spaces, space) => drawSpaceMark({ ...space, mark: (spaces.find((p) => p.id === space.id) || {}).mark }, { size: 'sm' });

// --- the window ------------------------------------------------------------------------------------------------------------
let textKinds = null; // the last answer's, so the next opening says it at once

export function openSearch({ doc = document, value = '', query = createSearchQuery(), spaces = () => [], words = { one: 'space', many: 'spaces' }, search, onOpen = () => {}, onSpace = () => {}, onClose = () => {} } = {}) {
  let asked = false; // a request is on its way
  let timer = 0;
  let fresh = false; // what is drawn is for what is typed
  let drawnFor = ''; // the words the rows are for
  let allNames = false; // every space that matches by name, not the first NAMES_MAX
  let off = () => {};

  const w = openPickWindow({
    doc, title: 'Search', placeholder: `Search your ${words.many}`, maxLength: Q_MAX, name: 'sdk-dialog-search', said: false, describe: helpWords(textKinds),
    onType: () => { fresh = false; said.textContent = ''; clearTimeout(timer); timer = setTimeout(go, typed().length < Q_MIN ? 0 : WAIT); },
    onChoose: (pick, { event }) => {
      if (event.type === 'keydown' && !fresh) { if (!asked) go(); return; } // the rows are for other words: ask now, open nothing
      if (pick) pick({ newTab: Boolean(event.metaKey || event.ctrlKey) });
    },
    onClose: () => { clearTimeout(timer); runs.cancel(); off(); onClose(); },
  });
  const { make } = w;
  const typed = () => w.input.value.replace(/\s+/g, ' ').trim();
  const runs = createSearchRun({ query, search: (q, p) => search(q, p), onChange: () => { if (runs.answer && drawnFor !== null) { paint(); } } });
  const said = make('p', 'visually-hidden'); // read out once the results are there, never while asking
  said.setAttribute('role', 'status');
  const note = make('p', 'sdk-pick-note'); // what the list leaves out
  note.hidden = true;
  w.body.append(note, said);

  // Under the field: where to look, the Filters button and the applied filters, the same pieces as the header's box (search-controls.js).
  const controls = createSearchControls({ doc, query, spaces, words: () => words, search, text: typed, labelled: true });
  const row = make('div', 'search-window-row');
  row.append(controls.scope, controls.filters, controls.chips);
  w.top.after(row);
  controls.sync();
  off = query.on(() => { controls.sync(); w.input.focus(); fresh = false; go(); });
  w.input.addEventListener('keydown', (event) => {
    if (event.key === 'Backspace' && query.scope() && !w.input.value && !event.repeat) { event.preventDefault(); query.setScope(null); }
  });
  w.dlg.append(w.foot);
  w.foot.hidden = true;
  w.foot.classList.add('search-window-foot');

  const marked = (text, ranges) => markedText(make, doc, text, ranges);
  const label = (text, mark = null) => groupHead(make, text, mark);
  const more = (text, value) => moreRow(make, text, value);
  function resultRow(r, q) {
    const el = resultRowEl(make, doc, r, q, doc.defaultView?.innerWidth <= 640 ? NARROW_LEAD : undefined);
    return { el, value: (how) => { w.close(); onOpen(r.ref, how); } };
  }
  const spaceRow = (p) => ({ el: pickRow(make, { lead: drawSpaceMark(p), title: marked(p.name, rangesOf(p.name, drawnFor)) }), value: (how) => { w.close(); onSpace(p, how); } });
  const markOf = (space) => spaceMarkOf(spaces(), space);

  function paint() {
    const q = drawnFor;
    const got = runs.answer || { groups: [] };
    const scope = query.scope();
    const groups = [];
    const named = scope || query.count() ? [] : spacesNamed(spaces(), q);
    if (named.length) {
      const shown = allNames ? named : named.slice(0, NAMES_MAX);
      const rows = shown.map(spaceRow);
      if (named.length > shown.length) rows.push(more(some(named.length - shown.length, `more ${words.one}`, `more ${words.many}`), () => { const at = shown.length; allNames = true; paint(); w.setActive(at); }));
      groups.push({ label: label(words.many.charAt(0).toUpperCase() + words.many.slice(1)), rows });
    }
    const group = (g, head, to, moreWords) => {
      const rows = g.rows.map((r) => resultRow(r, q));
      if (g.more && !scope) rows.push(more(moreWords, () => query.setScope(to)));
      groups.push({ label: head, rows });
    };
    if (got.yours) group(got.yours, label('Yours'), { id: YOURS, name: 'Yours' }, `${got.yours.more} more in Yours`);
    for (const g of got.groups) group(g, label(g.space.name, markOf(g.space)), { id: g.space.id, name: g.space.name }, `${g.more} more in ${g.space.name}`);
    const at = w.active();
    w.draw(groups);
    if (runs.keeping && at > 0) w.setActive(at, false); // the rows grow under the person's choice
    // The read stopped before the end: the foot says so, and goes on from there. In one project alone there is no more to go to.
    const foot = cutFootEl(make, {
      answer: runs.answer, run: runs, words, scoped: Boolean(scope),
      onKeep: () => { if (!fresh) return; runs.keep(drawnFor).then((r) => { if (r && r.failed) { note.textContent = "Couldn't keep searching. Try again."; note.hidden = false; } w.status.textContent = foundWords(runs.answer, 0, words); said.textContent = w.status.textContent; }); },
      onStop: () => runs.stop(),
      onOne: () => controls.openScope(),
    });
    w.foot.replaceChildren(...(foot ? [foot] : []));
    w.foot.hidden = !foot;

    const left = scope ? [got.yours, ...got.groups].reduce((n, g) => n + ((g && g.more) || 0), 0) : got.moreGroups || 0;
    note.textContent = got.cut && scope && !got.next ? 'There is too much here to search all of it.'
      : left ? (scope ? `${left} more. Narrow your words to see them.` : `${some(left, `more ${words.one} matches`, `more ${words.many} match`)}. Narrow your words to see ${left === 1 ? 'it' : 'them'}.`) : '';
    note.hidden = !note.textContent;
    return foundWords(got, named.length, words);
  }

  async function go() {
    clearTimeout(timer);
    const q = typed();
    allNames = false;
    said.textContent = '';
    w.foot.hidden = true;
    if ([...q].length < Q_MIN && (q || !query.count())) {
      runs.clear();
      asked = false;
      drawnFor = '';
      paint();
      w.status.textContent = `Type at least ${Q_MIN} characters.`;
      return;
    }
    asked = true;
    w.status.textContent = 'Searching...';
    const got = await runs.ask(q);
    if (!got.current) return; // typed on, or closed
    asked = false;
    if (!got.failed) {
      if (!query.scope() && Array.isArray(got.answer.textKinds)) { textKinds = got.answer.textKinds; w.help.textContent = helpWords(textKinds); }
      controls.noteAnswer(got.answer, q);
    }
    drawnFor = q;
    fresh = !got.failed; // after a failure Enter asks again
    const found = paint();
    const none = q ? `Nothing found for "${q}".` : 'Nothing matches these filters.';
    w.status.textContent = [got.failed ? "Couldn't search. Try again." : '', !q && found ? 'No words typed.' : '', found].filter(Boolean).join(' ') || none;
    said.textContent = w.status.textContent;
  }
  if (value) { w.input.value = String(value).slice(0, Q_MAX); w.input.setSelectionRange(w.input.value.length, w.input.value.length); } // typed in the header's box first
  go();
  return w;
}
