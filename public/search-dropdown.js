// The header's search dropdown (Thomas, 2026-12-23): the field in the global header is a real text field; while you type (two characters
// or more, 250 ms after the last key) the best results drop down under it in a small list, and Enter opens the highlighted one. The full
// window (public/search-window.js) stays for more: its "Open full search" row, and the "N more in <space>" rows, open it carrying the
// words (and the one space). The rows, their marks and the answer are the window's own (search-window.js helpers, GET /api/search); the
// drop is the shared dense popover; the listbox keys are the shared list's (public/pick-list.js).
//
//   attachSearchDropdown({ box, input, config, keys })
//     box     the element the list hangs from (position: relative); input  its text field
//     config() -> null (no search here yet) or { search(q, { space, signal }), spaces(), words, onOpen(ref, { newTab }), onSpace(space, { newTab }),
//               openFull(text, only) }   `only`: { id, name } to open the window narrowed to that one space, else null
//     keys()   the shortcut shown on the "Open full search" row ('' when none)
//   -> { close() }
//
// The ARIA combobox: role="combobox" on the field, role="listbox" on the list, aria-activedescendant on the field, the count said by
// a polite live line.
import { createPickList } from './pick-list.js';
import { pickRow, pickListbox } from './pick-window.js';
import { drawSpaceMark } from './space-card.js';
import { YOURS, spacesNamed, rangesOf, foundWords, resultRowEl, markedText, groupHead, moreRow, spaceMarkOf } from './search-window.js';

const Q_MIN = 2;
const WAIT = 250; // ms after the last key, as the window
const PER_GROUP = 2; // rows a group shows here before "N more in <space>"
let uid = 0;

export function attachSearchDropdown({ box, input, config, keys = () => '' }) {
  const doc = box.ownerDocument;
  const id = `topbar-search-${++uid}`;
  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const drop = make('div', 'sdk-popover sdk-popover-dense topbar-search-drop');
  drop.hidden = true;
  const note = make('p', 'sdk-pick-status topbar-search-note');
  const list = pickListbox(make, `${id}-l`, { label: 'Search results' });
  const hints = make('p', 'topbar-search-hints');
  hints.setAttribute('aria-hidden', 'true');
  hints.innerHTML = '<span><kbd>\u2191</kbd><kbd>\u2193</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span>';
  const said = make('p', 'visually-hidden');
  said.setAttribute('role', 'status');
  drop.append(note, list, hints, said);
  box.append(drop);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-haspopup', 'listbox');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-autocomplete', 'list');

  let timer = 0;
  let asking = null;
  let fresh = false; // the rows drawn are for what is typed
  let answered = false; // there is something drawn for this text
  const typed = () => input.value.replace(/\s+/g, ' ').trim();
  const isOpen = () => !drop.hidden;
  const pick = createPickList({ list, input, id, make, onChoose: (value, { event }) => {
    if (event.type === 'keydown' && !fresh) { if (!asking && [...typed()].length >= Q_MIN) run(); return; } // the rows are for other words: ask now, open nothing
    if (value) value({ newTab: Boolean(event.metaKey || event.ctrlKey), event });
  } });

  function open() { drop.hidden = false; input.setAttribute('aria-expanded', 'true'); }
  function close() {
    clearTimeout(timer);
    asking?.abort();
    asking = null;
    drop.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  // Hand over: the list goes and the field empties; what was typed goes with the caller.
  function leave() { close(); input.value = ''; fresh = false; answered = false; }
  function show(message, groups = []) {
    note.textContent = message;
    note.hidden = !message;
    pick.draw(groups);
    open();
  }
  // Words typed: the line says so at once; rows drawn for earlier words stay until the new ones come (Enter opens none of them, see `fresh`).
  function searching() {
    note.textContent = 'Searching...';
    note.hidden = false;
    if (!isOpen()) { pick.draw([]); open(); }
  }
  const fullRow = (text) => {
    const el = pickRow(make, { icons: ['expand'], title: 'Open full search', meta: keys() });
    return { label: null, rows: [{ el, value: () => { const cfg = config(); leave(); cfg?.openFull(text, null); } }] };
  };

  function groupsFor(q, got, cfg) {
    const words = cfg.words;
    const spaces = cfg.spaces();
    const text = typed();
    const out = [];
    const toFull = (only) => () => { leave(); cfg.openFull(text, only); };
    const named = spacesNamed(spaces, q);
    if (named.length) {
      const rows = named.slice(0, PER_GROUP).map((p) => ({ el: pickRow(make, { lead: drawSpaceMark(p), title: markedText(make, doc, p.name, rangesOf(p.name, q)) }), value: ({ newTab }) => { leave(); cfg.onSpace(p, { newTab }); } }));
      if (named.length > rows.length) rows.push(moreRow(make, `${named.length - rows.length} more ${named.length - rows.length === 1 ? words.one : words.many}`, toFull(null)));
      out.push({ label: groupHead(make, words.many.charAt(0).toUpperCase() + words.many.slice(1)), rows });
    }
    const add = (g, head, to, name) => {
      const rows = g.rows.slice(0, PER_GROUP).map((r) => ({ el: resultRowEl(make, doc, r, q), value: ({ newTab }) => { leave(); cfg.onOpen(r.ref, { newTab }); } }));
      const left = (g.more || 0) + g.rows.length - rows.length;
      if (left) rows.push(moreRow(make, `${left} more in ${name}`, toFull(to)));
      out.push({ label: head, rows });
    };
    if (got.yours) add(got.yours, groupHead(make, 'Yours'), { id: YOURS, name: 'Yours' }, 'Yours');
    for (const g of got.groups) add(g, groupHead(make, g.space.name, spaceMarkOf(spaces, g.space)), g.space, g.space.name);
    return { out, named: named.length };
  }

  async function run() {
    clearTimeout(timer);
    asking?.abort();
    asking = null;
    const cfg = config();
    const q = typed();
    if (!cfg || !input.value) { close(); return; }
    if ([...q].length < Q_MIN) {
      fresh = false;
      answered = false;
      show(`Type at least ${Q_MIN} characters.`);
      said.textContent = '';
      return;
    }
    const mine = new AbortController();
    asking = mine;
    fresh = false;
    list.setAttribute('aria-busy', 'true');
    searching();
    said.textContent = '';
    let got = null;
    let failed = false;
    try { got = await cfg.search(q, { space: '', signal: mine.signal }); } catch (err) { failed = true; }
    if (asking !== mine || mine.signal.aborted) return; // typed on, or closed
    asking = null;
    list.removeAttribute('aria-busy');
    fresh = !failed;
    answered = true;
    const { out, named } = failed ? { out: [], named: 0 } : groupsFor(q, got, cfg);
    const found = failed ? '' : foundWords(got, named, cfg.words);
    out.push(fullRow(typed()));
    const message = failed ? "Couldn't search. Try again." : found ? '' : `Nothing found for "${q}"`;
    show(message, out);
    said.textContent = [failed ? "Couldn't search. Try again." : '', found || (failed ? '' : `Nothing found for "${q}".`)].filter(Boolean).join(' ');
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    fresh = false;
    if (!input.value) { close(); return; }
    if (!config()) return;
    if ([...typed()].length < Q_MIN) { run(); return; }
    timer = setTimeout(run, WAIT);
    searching();
  });
  input.addEventListener('focus', () => { if (input.value && config() && !isOpen()) { if (answered) open(); else run(); } });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      if (isOpen()) { event.preventDefault(); event.stopPropagation(); close(); } else if (input.value) { event.preventDefault(); event.stopPropagation(); input.value = ''; answered = false; }
      return;
    }
    if (event.key === 'Enter' && !isOpen()) { if (input.value && config()) { event.preventDefault(); run(); } return; }
    if (event.key === 'ArrowDown' && !isOpen() && input.value && config()) { event.preventDefault(); if (answered) open(); else run(); return; }
    if (isOpen()) pick.key(event);
  });
  const outside = (event) => { if (isOpen() && !box.contains(event.target)) close(); };
  doc.addEventListener('pointerdown', outside, true);
  box.addEventListener('focusout', (event) => { if (isOpen() && event.relatedTarget && !box.contains(event.relatedTarget)) close(); });
  return { close, focus: (select = false) => { input.focus({ preventScroll: true }); if (select) input.select(); } };
}
