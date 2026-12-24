// The header's search, wired once for every page that draws the shared header (plan-global-search.md; Thomas, 2026-12-24: search is
// global, so Profile, Manage and a module's page have it too, not only the pages with the left column). brand.js draws the box and
// holds its state (setHeaderSearch); this is what the box opens with:
//   createPageSearch(...)   the search itself: the shared question (search-query.js), what the dropdown under the field needs, the
//                           search window (search-window.js) and Ctrl+K (Cmd+K on a Mac). left-column.js uses it for the pages that
//                           draw the column, with the column's own spaces; wirePageSearch (below) for the others.
//   wirePageSearch()        a page with no column: brand.js's renderTopbar calls it, unless the page draws the column (left-column.js
//                           claims the box when it loads). The spaces are the person's own, read from presence.
import { api, setHeaderSearch, headerSearchFocus, word, pickSpace, onHeaderSearchClaimed } from '/brand.js';
import { columnSpaces } from '/primary-nav.js';
import { openOwn, openRef } from '/dashboard.js';
import { openSearch, SEARCH_KEY } from '/search-window.js';
import { createSearchQuery } from '/search-query.js';
import { formatHotkey, hotkeyMatches, isMac } from '/hotkeys.js';

// `doc`: the page's document. `holds()`/`open()`: whether the page is inside a project, and which (the default scope). `spaces()`: the
// person's projects, as columnSpaces gives them. `usable()`: whether this page has a search now (no column here: an aside, a guest).
// `beforeOpen()`: runs before the window opens, once the box could not take the keyboard back (the phone menu closes under it).
// `callKeys()`: the keys the person set for their calls; one of them set to Search's own keys wins, so the shortcut and its hint are not there.
export function createPageSearch({ doc = document, holds = () => false, open = () => '', spaces = () => [], usable = () => true, beforeOpen = () => {}, callKeys = () => [] } = {}) {
  // What search asks beyond the words (search-query.js), shared by the header's box and the window: the scope (inside a project it is that
  // project, the x one press away; else all) and the filters. Search is a question, not a view: it starts again when the page changes.
  const query = createSearchQuery({ defaultScope: () => { const id = holds() ? open() : ''; const p = id && spaces().find((x) => x.id === id); return p ? { id: p.id, name: p.name } : null; } });
  let searching = null; // the search window while it is open
  const keysOn = () => !callKeys().includes(SEARCH_KEY);
  const onOpen = (ref, how) => (ref.scope === 'person' ? openOwn(ref, [open(), ...spaces().map((p) => p.id)].filter(Boolean), how) : openRef(ref, how));
  const onSpace = (p, { newTab }) => { if (newTab) window.open(p.href, '_blank', 'noopener'); else pickSpace(p.id); };
  // `params`: the scope and filters as the read takes them (search-query.js, params()); `after` the next block (Keep searching).
  const read = (q, { signal, ...params } = {}) => api('GET', `/api/search?${new URLSearchParams({ ...(q ? { q } : {}), ...params })}`, undefined, undefined, signal);
  // What the dropdown under the header's field needs: the same search, the same ways of opening a result, and the window for more.
  const dropConfig = {
    query,
    paused: () => Boolean(searching),
    search: read,
    spaces,
    get words() { return { one: word('space'), many: word('space', { many: true }) }; },
    onOpen,
    onSpace,
    openFull: (text) => search(text),
  };
  // `text`: what was typed in the header's box, already in the window's field, the caret after it.
  function search(text = '') {
    if (searching) { searching.input.focus(); if (!text) searching.input.select(); return; }
    // The keyboard goes back to the header's box (its button on a phone), else the page says where (beforeOpen).
    if (!headerSearchFocus()) beforeOpen();
    searching = openSearch({
      value: text,
      query,
      doc,
      spaces,
      words: { one: word('space'), many: word('space', { many: true }) },
      search: read,
      onOpen,
      onSpace,
      onClose: () => { searching = null; query.reset(); }, // the question ends with its window
    });
  }
  // The keys (they focus the header's box, which opens the window), in whichever window the page is in (the column moves with the canvas
  // when that is popped out). A module that took the press keeps it, and so does another window open over the page.
  const heard = new WeakSet();
  // A window open over the page, the page's own or a module's (one that runs in the page draws its windows in its shadow root).
  const windowOpen = (d) => Boolean(d.querySelector('dialog:modal') || [...d.querySelectorAll('[data-in-page-module]')].some((e) => e.shadowRoot?.querySelector('dialog:modal')));
  function listenIn(d, here = () => true) {
    if (heard.has(d)) return;
    heard.add(d);
    d.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.repeat || !here() || !hotkeyMatches(event, SEARCH_KEY) || !keysOn()) return;
      if (!usable()) return;
      if (!searching && windowOpen(d)) return;
      event.preventDefault();
      if (searching || !headerSearchFocus({ select: true })) search(); // the header's field takes the keys; on a phone the window
    });
  }
  // What the header is told: shown, the shortcut and its spoken form, what opens, what the dropdown needs.
  const header = () => ({ shown: usable(), keys: keysOn() ? formatHotkey(SEARCH_KEY) : '', spoken: isMac ? 'Meta+K' : 'Control+K', open: (text) => search(text), drop: dropConfig });
  return { query, search, listenIn, header, dropConfig };
}

// A page with no column (Profile, Manage, a module's own page and its settings). The person's spaces come from presence, read once and when
// someone comes or goes; a refused read (no session) leaves the box out.
let wired = false;
export function wirePageSearch(doc = document) {
  if (wired) return;
  wired = true;
  let list = [];
  let mine = null; // the presence read, or null until it comes
  const state = createPageSearch({ doc, spaces: () => list, usable: () => Boolean(mine) });
  const refresh = async () => {
    const seen = await api('GET', '/api/presence').catch(() => null);
    if (onHeaderSearchClaimed()) return; // the page drew the column after all
    mine = seen ? { spaces: Array.isArray(seen.spaces) ? seen.spaces : [], users: Array.isArray(seen.users) ? seen.users : [] } : null;
    list = mine ? columnSpaces({ spaces: mine.spaces, users: mine.users }).list : [];
    setHeaderSearch(state.header());
  };
  state.listenIn(doc, () => !onHeaderSearchClaimed());
  doc.addEventListener('app:presence', refresh);
  refresh();
}
