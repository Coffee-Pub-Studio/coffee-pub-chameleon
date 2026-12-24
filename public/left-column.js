// The one left column's data (documentation/plans/plan-top-level-models.md, Model 6; its projects as cards,
// plan-left-nav-cards.md, step 3). public/space-nav.js draws the column; this fills it on every page that has it (the space page,
// Home included, and the Calendar, To-do and Map pages), from reads the person already has, so it needs no new sight:
//   - your places: Today, then the destinations GET /api/destinations lists for this person (brand.js's destinationsNow and
//     app:destinations) that they keep on (PLACES_KEY, set on their profile), Today's count the person's Today read's needs;
//   - the projects: their spaces from presence (GET /api/presence, or the page's own copy of it: `presence`), in the order of the
//     Today read's `spaces` rows, split into cover cards (a need or a call live) and the deck (splitSpaces), with the mark "N need
//     you" on All <spaces> (selected out of a project, in Today's place); the spaces they may join or ask to enter; in a project, that project's cover card (`holds`).
//   - Search (plan-global-search.md, step 2): the header's box (brand.js, setHeaderSearch) and Ctrl+K (Cmd+K on a Mac) open the search window (search-window.js), which
//     asks the server's search (server/search.js) and finds the projects above by name; a result opens as one of Today's rows does (dashboard.js openRef).
// What a press does is brand.js's (the switcher's menu did the same: pickSpace, joinFromMenu, askFromMenu, newSpace,
// showAllSpaces). The Today read is GET /api/today, the one Home draws; it is read as the column starts, when asked (refresh),
// and when the window comes back into view; the order then changes live (space-nav.js keeps the card under the pointer or focus).
import { api, closeNavMenu, setHeaderSearch, headerSearchFocus, destinationsNow, word, pickSpace, joinFromMenu, askFromMenu, newSpace, showAllSpaces, mayMakeSpaceNow, setMenuNav } from '/brand.js';
import { nav } from '/nav-bar.js';
import { columnPlaces, needWords, readPlaceChoice, PLACES_KEY } from '/space-nav.js';
import { columnSpaces } from '/primary-nav.js';
import { splitSpaces } from '/space-card.js';
import { openOwn, openRef } from '/dashboard.js';
import { openSearch, SEARCH_KEY } from '/search-window.js';
import { createSearchQuery } from '/search-query.js';
import { formatHotkey, hotkeyMatches, isMac } from '/hotkeys.js';

// The phone drawer (plan-left-nav-cards.md, "Phone"; step 5): on a phone the column is not drawn beside the page; the top bar's
// menu button opens it as the menu's drawer (the registry's right zone, brand.js's panel), open, never folded, the same column:
// out of a project your places, the cover cards, the deck (a tap shows a row in full), New and the join rows; in a project your places,
// All projects and the project's card with its menu (Leave) and workspaces. It replaces the phone menu's own list of spaces. One
// piece for every page that draws the column (the space page, the Calendar, To-do and Map pages): `set(on, { name, visible })`
// puts the column in the menu or takes it out (the page then puts it back in its own place), and tells the menu button
// (setMenuNav: the open project's name, '' out of a project). `visible()` is the registry's guard between a width change and
// the page's next call.
export function columnDrawer(spaceNav) {
  return function set(on, { name = '', visible = () => true } = {}) {
    const drawer = Boolean(on);
    if (drawer) {
      if (!nav.get('space-nav')) nav.register({ id: 'space-nav', bar: 'primary', zone: 'right', group: 'menu-where', order: 1.5, element: spaceNav.el, visible });
    } else if (nav.get('space-nav')) {
      nav.unregister('space-nav'); // out of the menu: the page puts it back in its own place
    }
    spaceNav.setDrawer(drawer);
    setMenuNav({ drawer, name: drawer ? name : '' });
  };
}

export function placeChoiceNow(doc = document) {
  try { return readPlaceChoice(doc.defaultView?.localStorage?.getItem(PLACES_KEY) ?? null); } catch { return {}; }
}

// `current()`: the place whose page shows ('today', a destination's id, or ''); `open()`: the id of the space open on this
// page, or ''; `holds()`: whether the page shows that space's own card and workspaces in the column. `presence()`: the page's own
// copy of GET /api/presence ({ spaces, users }, or null while it has none); without it the column reads presence itself. `callKeys()`: the keys the person set for their calls (hotkeys.js's
// form); one of them set to Search's own keys wins, so the shortcut and its hint are not there.
export function wireLeftColumn(spaceNav, { current = () => '', open = () => '', holds = () => false, presence = null, callKeys = () => [] } = {}) {
  let today = null; // { needs, spaces } from GET /api/today, or null until read (or when refused)
  let ownPresence = null; // GET /api/presence, read here when the page keeps no copy
  const presenceNow = () => (typeof presence === 'function' ? presence() : ownPresence);
  // What search asks beyond the words (search-query.js), shared by the header's box and the window: the scope (inside a project it is that
  // project, the x one press away; else all) and the filters. Search is a question, not a view: it starts again when the page changes.
  const query = createSearchQuery({ defaultScope: () => { const id = holds() ? open() : ''; const p = id && spacesNow.find((x) => x.id === id); return p ? { id: p.id, name: p.name } : null; } });
  let hereWas = null;
  function paint() {
    const doc = spaceNav.el.ownerDocument;
    const held = holds();
    const here = held ? open() : ''; // the project open, or none: Home, Today and the other places are one page to search from
    if (hereWas !== null && hereWas !== here) query.reset();
    hereWas = here;
    // Out of a project the column's view is All <spaces>: that row is selected where Today would be (Thomas, 2026-12-21).
    const place = current();
    const allSelected = !held && place === 'today';
    spaceNav.showPlaces(columnPlaces({ destinations: destinationsNow(), needs: today ? today.needs.length : null, current: allSelected ? '' : place, choice: placeChoiceNow(doc) }));
    const openId = open();
    const seen = presenceNow();
    setHeaderSearch({ shown: !spaceNav.el.hidden || spaceNav.isDrawer(), keys: searchKeysOn() ? formatHotkey(SEARCH_KEY) : '', spoken: isMac ? 'Meta+K' : 'Control+K', open: (text) => search(text), drop: dropConfig });
    listenIn(doc);
    const { list, joins } = columnSpaces({ spaces: seen?.spaces, users: seen?.users, rows: today?.spaces, needs: today?.needs });
    spacesNow = list;
    const { cover, deck } = splitSpaces(list);
    spaceNav.showSpaces({
      inProject: held,
      many: word('space', { many: true }),
      one: word('space'),
      aOne: word('space', { a: true, cap: true }),
      mark: needWords(today ? today.spaces : [], held ? openId : ''),
      selected: allSelected,
      cover: cover.map(({ status, seen: s, ...p }) => ({ ...p, line: status })),
      deck: deck.map(({ status, seen: s, ...p }) => ({ ...p, line: s })),
      current: held ? cardOf(list.find((p) => p.id === openId)) : null,
      joins,
      mayMake: mayMakeSpaceNow(),
      loaded: Boolean(seen),
    });
    spaceNav.el.setAttribute('aria-label', `Your places and ${word('space', { many: true })}`);
  }
  const cardOf = (p) => (p ? (({ status, seen: s, ...rest }) => ({ ...rest, line: status }))(p) : null);
  // --- Search ---
  let spacesNow = []; // the projects as last painted, for the ones found by name
  let searching = null; // the search window while it is open
  const searchKeysOn = () => !callKeys().includes(SEARCH_KEY);
  // What the dropdown under the header's field needs: the same search, the same ways of opening a result, and the window for more.
  const dropConfig = {
    query,
    paused: () => Boolean(searching),
    // `params`: the scope and filters as the read takes them (search-query.js, params()); `after` the next block (Keep searching).
    search: (q, { signal, ...params } = {}) => api('GET', `/api/search?${new URLSearchParams({ ...(q ? { q } : {}), ...params })}`, undefined, undefined, signal),
    spaces: () => spacesNow,
    get words() { return { one: word('space'), many: word('space', { many: true }) }; },
    onOpen: (ref, how) => (ref.scope === 'person' ? openOwn(ref, [open(), ...spacesNow.map((p) => p.id)].filter(Boolean), how) : openRef(ref, how)),
    onSpace: (p, { newTab }) => { if (newTab) window.open(p.href, '_blank', 'noopener'); else pickSpace(p.id); },
    openFull: (text) => search(text),
  };
  // `text`: what was typed in the header's box, already in the window's field, the caret after it.
  function search(text = '') {
    if (searching) { searching.input.focus(); if (!text) searching.input.select(); return; }
    // The keyboard goes back to the header's box (its button on a phone), else, out of the phone's menu (which closes under the
    // window), to the menu's button.
    if (!headerSearchFocus() && spaceNav.isDrawer()) closeNavMenu({ focus: true });
    searching = openSearch({
      value: text,
      query,
      doc: spaceNav.el.ownerDocument,
      spaces: () => spacesNow,
      words: { one: word('space'), many: word('space', { many: true }) },
      search: dropConfig.search,
      onOpen: (ref, how) => (ref.scope === 'person' ? openOwn(ref, [open(), ...spacesNow.map((p) => p.id)].filter(Boolean), how) : openRef(ref, how)),
      onSpace: (p, { newTab }) => { if (newTab) window.open(p.href, '_blank', 'noopener'); else pickSpace(p.id); },
      onClose: () => { searching = null; query.reset(); }, // the question ends with its window
    });
  }
  // The keys (they focus the header's box, which opens the window), in whichever window the column is in (it moves with the canvas when that is popped out). A module that took the
  // press keeps it, and so does another window open over the page.
  const heard = new WeakSet();
  // A window open over the page, the page's own or a module's (one that runs in the page draws its windows in its shadow root).
  const windowOpen = (doc) => Boolean(doc.querySelector('dialog:modal') || [...doc.querySelectorAll('[data-in-page-module]')].some((e) => e.shadowRoot?.querySelector('dialog:modal')));
  function listenIn(doc) {
    if (heard.has(doc)) return;
    heard.add(doc);
    doc.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.repeat || spaceNav.el.ownerDocument !== doc || !hotkeyMatches(event, SEARCH_KEY) || !searchKeysOn()) return;
      if (spaceNav.el.hidden && !spaceNav.isDrawer()) return; // no column here (an aside, a guest)
      if (!searching && windowOpen(doc)) return;
      event.preventDefault();
      if (searching || !headerSearchFocus({ select: true })) search(); // the header's field takes the keys; on a phone the window
    });
  }
  let asking = 0;
  async function refresh() {
    const n = ++asking;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const [got, pres] = await Promise.all([
      api('GET', `/api/today${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`).catch(() => null),
      typeof presence === 'function' ? null : api('GET', '/api/presence').catch(() => null),
    ]);
    if (n !== asking) return;
    // No counts and no mark when Today is refused: the column still leads everywhere.
    today = got ? { needs: Array.isArray(got.needs) ? got.needs : [], spaces: Array.isArray(got.spaces) ? got.spaces : [] } : null;
    if (pres) ownPresence = { spaces: Array.isArray(pres.spaces) ? pres.spaces : [], users: Array.isArray(pres.users) ? pres.users : [] };
    paint();
  }
  // A "You can join" row: join and enter, ask, or withdraw the ask; the rows are read again after.
  async function joinRow(row) {
    if (row.kind === 'join') return joinFromMenu(row.id);
    await askFromMenu(row.id, row.kind === 'pending' ? 'DELETE' : 'POST');
    refresh();
  }
  document.addEventListener('app:destinations', paint);
  // The person's choice on their profile, from another tab of this browser.
  window.addEventListener('storage', (event) => { if (event.key === PLACES_KEY) paint(); });
  // Back in view: Today and presence again, so the order is what it is now.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  // Someone came, left or moved (brand.js, the notification stream): the counts and faces are Today's rows and the order is
  // Today's, so Today and the people are read again (a page with its own copy of the people reads that itself, space.js).
  document.addEventListener('app:presence', () => refresh());
  spaceNav.setSpaceActions({
    onOpenSpace: (p) => pickSpace(p.id),
    onAllSpaces: () => showAllSpaces(),
    onNewSpace: () => newSpace(),
    onJoin: (row) => joinRow(row),
  });
  paint();
  refresh();
  return { paint, refresh };
}
