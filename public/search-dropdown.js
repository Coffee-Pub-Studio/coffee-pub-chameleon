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
//   -> { close(), sync() }   sync(): the slots drawn again (the page changed what they hold)
//
// The ARIA combobox: role="combobox" on the field, role="listbox" on the list, aria-activedescendant on the field, the count said by
// a polite live line.
import { createPickList } from './pick-list.js';
import { pickRow, pickListbox } from './pick-window.js';
import { drawSpaceMark } from './space-card.js';
import { spacesNamed, rangesOf, foundWords, resultRowEl, markedText, groupHead, moreRow, spaceMarkOf } from './search-window.js';
import { YOURS, createSearchRun } from './search-query.js';
import { createSearchControls, cutFootEl } from './search-controls.js';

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
  const chipsAt = make('div', 'topbar-search-chips'); // the applied filters, at the top
  const note = make('p', 'sdk-pick-status topbar-search-note');
  const list = pickListbox(make, `${id}-l`, { label: 'Search results' });
  const foot = make('div', 'topbar-search-foot');
  const hints = make('p', 'topbar-search-hints');
  hints.setAttribute('aria-hidden', 'true');
  hints.innerHTML = '<span><kbd>\u2191</kbd><kbd>\u2193</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span>';
  const said = make('p', 'visually-hidden');
  said.setAttribute('role', 'status');
  drop.append(chipsAt, note, list, foot, hints, said);
  box.append(drop);
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-haspopup', 'listbox');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-autocomplete', 'list');

  let timer = 0;
  let fresh = false; // the rows drawn are for what is typed
  let answered = false; // there is something drawn for this text
  let drawnFor = ''; // the words the rows are for
  let asked = false; // a request is on its way
  let controls = null;
  let controlsFor = null;
  let unlisten = () => {};
  const typed = () => input.value.replace(/\s+/g, ' ').trim();
  const isOpen = () => !drop.hidden;
  const queryNow = () => { const c = config(); return c && c.query ? c.query : null; };
  const filtered = () => { const q = queryNow(); return Boolean(q && q.count() > 0); };
  const asking = () => Boolean(input.value) || filtered(); // there is a question: words, or filters alone
  const runOf = createSearchRunOnce();
  function createSearchRunOnce() {
    let r = null;
    let q = null;
    return () => {
      const cfg = config();
      if (!cfg || !cfg.query) return null;
      if (!r || q !== cfg.query) { q = cfg.query; r = createSearchRun({ query: cfg.query, search: (text, params) => config().search(text, params), onChange: () => { if (isOpen() && r.answer) paint(); } }); }
      return r;
    };
  }
  const pick = createPickList({ list, input, id, make, onChoose: (value, { event }) => {
    if (event.type === 'keydown' && !fresh) { if (!asked && asking()) run(); return; } // the rows are for other words: ask now, open nothing
    if (value) value({ newTab: Boolean(event.metaKey || event.ctrlKey), event });
  } });

  // The scope chip and the Filters button, in the box's own slots; drawn when the page has said what this search is.
  function sync() {
    const cfg = config();
    const lead = box.querySelector('[data-slot=lead]');
    const tail = box.querySelector('[data-slot=tail]');
    if (!cfg || !cfg.query) { if (lead) lead.hidden = true; if (tail) tail.hidden = true; return; }
    if (controlsFor !== cfg.query) {
      unlisten();
      controlsFor = cfg.query;
      controls = createSearchControls({ doc, query: cfg.query, spaces: () => config()?.spaces() || [], words: () => config()?.words, search: (q, p) => config().search(q, p), text: typed });
      if (lead) lead.replaceChildren(controls.scope);
      if (tail) tail.replaceChildren(controls.filters);
      chipsAt.replaceChildren(controls.chips);
      unlisten = cfg.query.on(() => {
        controls.sync();
        if (config() && config().paused && config().paused()) return; // the window has the question now
        if (asking() && (typed() === '' || [...typed()].length >= Q_MIN || filtered())) run(); else if (isOpen() && !asking()) close();
      });
    }
    if (lead) lead.hidden = false;
    if (tail) tail.hidden = false;
    controls.sync();
  }

  function open() { drop.hidden = false; input.setAttribute('aria-expanded', 'true'); }
  function close() {
    clearTimeout(timer);
    runOf()?.cancel();
    asked = false;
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
    return { label: null, rows: [{ el, value: () => { const cfg = config(); leave(); cfg?.openFull(text); } }] };
  };

  function groupsFor(q, got, cfg) {
    const words = cfg.words;
    const spaces = cfg.spaces();
    const text = drawnFor;
    const out = [];
    // Narrowing to one space (its "N more" row): the window opens on it, with the words and the filters kept.
    const toFull = (only) => () => { leave(); if (only) cfg.query.setScope({ id: only.id, name: only.name }); cfg.openFull(text); };
    const named = cfg.query.scope() || cfg.query.count() ? [] : spacesNamed(spaces, q);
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

  // The answer so far drawn: its rows, the foot when the read stopped early, and the line that says what was found.
  function paint() {
    const run_ = runOf();
    const cfg = config();
    const got = run_ && run_.answer;
    if (!cfg || !got) return;
    const q = drawnFor;
    const at = pick.active();
    const { out, named } = groupsFor(q, got, cfg);
    const found = foundWords(got, named, cfg.words);
    out.push(fullRow(q));
    const message = found ? (q ? '' : 'No words typed') : q ? `Nothing found for "${q}"` : 'Nothing matches these filters';
    note.textContent = message;
    note.hidden = !message;
    pick.draw(out);
    if (run_.keeping && at > 0) pick.setActive(at, false); // the rows grow under the person's choice
    const el = cutFootEl(make, {
      answer: got, run: run_, words: cfg.words, scoped: Boolean(cfg.query.scope()),
      onKeep: () => { if (!fresh) return; run_.keep(q).then((r) => { if (r && r.failed) { note.textContent = "Couldn't keep searching. Try again."; note.hidden = false; } said.textContent = foundWords(run_.answer, 0, cfg.words); }); },
      onStop: () => run_.stop(),
      onOne: () => controls && controls.openScope(),
    });
    foot.replaceChildren(...(el ? [el] : []));
    open();
    said.textContent = [message, found].filter(Boolean).join('. ');
  }

  async function run() {
    clearTimeout(timer);
    sync();
    const cfg = config();
    const run_ = runOf();
    const q = typed();
    if (!cfg || !run_ || !asking()) { close(); return; }
    if (q && [...q].length < Q_MIN) {
      run_.cancel();
      fresh = false;
      answered = false;
      foot.replaceChildren();
      show(`Type at least ${Q_MIN} characters.`);
      said.textContent = '';
      return;
    }
    asked = true;
    fresh = false;
    list.setAttribute('aria-busy', 'true');
    searching();
    said.textContent = '';
    const got = await run_.ask(q);
    if (!got.current) return; // typed on, or closed
    asked = false;
    list.removeAttribute('aria-busy');
    fresh = !got.failed;
    answered = true;
    drawnFor = q;
    if (got.failed) {
      foot.replaceChildren();
      const out = [fullRow(q)];
      show("Couldn't search. Try again.", out);
      said.textContent = "Couldn't search. Try again.";
      return;
    }
    controls?.noteAnswer(got.answer, q);
    paint();
  }

  input.addEventListener('input', () => {
    clearTimeout(timer);
    fresh = false;
    if (!input.value) { queryNow()?.reset(); if (!filtered()) { close(); return; } }
    if (!config()) return;
    if (typed() && [...typed()].length < Q_MIN) { run(); return; }
    timer = setTimeout(run, WAIT);
    searching();
  });
  input.addEventListener('focus', () => { sync(); if (asking() && config() && !isOpen()) { if (answered) open(); else run(); } });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      if (isOpen()) { event.preventDefault(); event.stopPropagation(); close(); } else if (input.value) { event.preventDefault(); event.stopPropagation(); input.value = ''; answered = false; queryNow()?.reset(); }
      return;
    }
    if (event.key === 'Enter' && !isOpen()) { if (asking() && config()) { event.preventDefault(); run(); } return; }
    if (event.key === 'ArrowDown' && !isOpen() && asking() && config()) { event.preventDefault(); if (answered) open(); else run(); return; }
    if (isOpen()) pick.key(event);
  });
  const inMenu = (t) => Boolean(t && t.closest && t.closest('.host-menu')); // the scope and Filters menus are the box's own
  const outside = (event) => { if (isOpen() && !box.contains(event.target) && !inMenu(event.target)) close(); };
  doc.addEventListener('pointerdown', outside, true);
  box.addEventListener('focusout', (event) => { if (isOpen() && event.relatedTarget && !box.contains(event.relatedTarget) && !inMenu(event.relatedTarget)) close(); });
  sync();
  return { close, sync, focus: (select = false) => { input.focus({ preventScroll: true }); if (select) input.select(); } };
}
