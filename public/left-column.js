// The one left column's data (documentation/plans/plan-top-level-models.md, Model 6; its projects as cards,
// plan-left-nav-cards.md, step 3). public/space-nav.js draws the column; this fills it on every page that has it (the space page,
// Home included, and the Calendar, To-do and Map pages), from reads the person already has, so it needs no new sight:
//   - your places: Today, then the destinations GET /api/destinations lists for this person (brand.js's destinationsNow and
//     app:destinations) that they keep on (PLACES_KEY, set on their profile), Today's count the person's Today read's needs;
//   - the projects: their spaces from presence (GET /api/presence, or the page's own copy of it: `presence`), in the order of the
//     Today read's `spaces` rows, split into cover cards (a need or a call live) and the deck (splitSpaces), with the mark "N need
//     you" on All <spaces> (selected out of a project, in Today's place); the spaces they may join or ask to enter; in a project, that project's cover card (`holds`).
// What a press does is brand.js's (the switcher's menu did the same: pickSpace, joinFromMenu, askFromMenu, newSpace,
// showAllSpaces). The Today read is GET /api/today, the one Home draws; it is read as the column starts, when asked (refresh),
// and when the window comes back into view; the order then changes live (space-nav.js keeps the card under the pointer or focus).
import { api, destinationsNow, word, pickSpace, joinFromMenu, askFromMenu, newSpace, showAllSpaces, mayMakeSpaceNow, setMenuNav } from '/brand.js';
import { nav } from '/nav-bar.js';
import { columnPlaces, needWords, readPlaceChoice, PLACES_KEY } from '/space-nav.js';
import { columnSpaces } from '/primary-nav.js';
import { splitSpaces } from '/space-card.js';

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
// copy of GET /api/presence ({ spaces, users }, or null while it has none); without it the column reads presence itself.
export function wireLeftColumn(spaceNav, { current = () => '', open = () => '', holds = () => false, presence = null } = {}) {
  let today = null; // { needs, spaces } from GET /api/today, or null until read (or when refused)
  let ownPresence = null; // GET /api/presence, read here when the page keeps no copy
  const presenceNow = () => (typeof presence === 'function' ? presence() : ownPresence);
  function paint() {
    const doc = spaceNav.el.ownerDocument;
    const held = holds();
    // Out of a project the column's view is All <spaces>: that row is selected where Today would be (Thomas, 2026-12-21).
    const place = current();
    const allSelected = !held && place === 'today';
    spaceNav.showPlaces(columnPlaces({ destinations: destinationsNow(), needs: today ? today.needs.length : null, current: allSelected ? '' : place, choice: placeChoiceNow(doc) }));
    const openId = open();
    const seen = presenceNow();
    const { list, joins } = columnSpaces({ spaces: seen?.spaces, users: seen?.users, rows: today?.spaces, needs: today?.needs });
    const { cover, deck } = splitSpaces(list);
    spaceNav.showSpaces({
      inProject: held,
      word: word('space', { many: true, cap: true }),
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
