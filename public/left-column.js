// The one left column's data (documentation/plans/plan-top-level-models.md, Model 6; its projects as cards,
// plan-left-nav-cards.md, step 3). public/space-nav.js draws the column; this fills it on every page that has it (the space page,
// Home included, and the Calendar, To-do and Map pages), from reads the person already has, so it needs no new sight:
//   - your places: Today, then the destinations GET /api/destinations lists for this person (brand.js's destinationsNow and
//     app:destinations) that they keep on (PLACES_KEY, set on their profile), Today's count the person's Today read's needs,
//     Calendar's its `on` rows, To-do's its `counts.todo`, and the people's who presence says is online (space-nav.js, placeCount);
//   - the projects: their spaces from presence (GET /api/presence, or the page's own copy of it: `presence`), in the order of the
//     Today read's `spaces` rows, split into cover cards (a need or a call live) and the deck (splitSpaces), with the mark "N need
//     you" on All <spaces> (selected out of a project, in Today's place); the spaces they may join or ask to enter; in a project, that project's cover card (`holds`).
//   - the pins (plan-left-nav-cards.md, "Pinning a project"; documentation/api/api-pinned-spaces.md): the projects the person pinned, from
//     GET /api/me/pinned-spaces, shown first (splitSpaces); Pin and Unpin are in every card's "..." menu, opened here, saved one by one;
//   - the conversations the person is in (an aside: presence's `asides`; private-call.js has their words), a temporary card each, whose
//     menu is Leave, until it ends;
//   - Search (plan-global-search.md, step 2): the header's box (brand.js, setHeaderSearch) and Ctrl+K (Cmd+K on a Mac) open the search window (search-window.js), which
//     asks the server's search (server/search.js) and finds the projects above by name; a result opens as one of Today's rows does (dashboard.js openRef).
// What a press does is brand.js's (the switcher's menu did the same: pickSpace, joinFromMenu, askFromMenu, newSpace,
// showAllSpaces). The Today read is GET /api/today, the one Home draws; it is read as the column starts, when asked (refresh),
// and when the window comes back into view; the order then changes live (space-nav.js keeps the card under the pointer or focus).
import { api, closeNavMenu, setHeaderSearch, claimHeaderSearch, destinationsNow, word, noticeToast, pickSpace, joinFromMenu, askFromMenu, newSpace, showAllSpaces, mayMakeSpaceNow, setMenuNav, actionToast, myKey } from '/brand.js';
import { nav } from '/nav-bar.js';
import { createSpaceNav, columnPlaces, onlineCount, needWords, readPlaceChoice, PLACES_KEY } from '/space-nav.js';
import { columnSpaces } from '/primary-nav.js';
import { splitSpaces, isBigCard } from '/space-card.js';
import { openHostMenu } from '/host-menu.js';
import { createPageSearch } from '/header-search.js';
import { temporaryCards, privateWords, othersIn } from '/private-call.js';

claimHeaderSearch(); // this page draws the column, so the column's search is the header's (header-search.js, wirePageSearch is for pages without one)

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

// The left column of a place's own page (a destination's, Members), beside its frame in `body`: no space is open there, `id` is the
// place marked. A fold gives the page the width at once; on a phone it is the top bar menu's drawer, and back when the window widens.
export function mountPageColumn({ body, id, me = null, phoneQuery }) {
  const column = createSpaceNav({ onFold: () => window.dispatchEvent(new Event('resize')) });
  const setDrawer = columnDrawer(column);
  const place = () => {
    const drawer = phoneQuery.matches;
    setDrawer(drawer, { visible: () => phoneQuery.matches });
    if (!drawer && body.firstElementChild !== column.el) body.prepend(column.el);
  };
  body.prepend(column.el);
  column.el.hidden = false;
  place();
  phoneQuery.addEventListener('change', place);
  wireLeftColumn(column, { current: () => id, open: () => '', holds: () => false, callKeys: () => { const k = me?.callPrefs || {}; return [k.muteKey, k.camKey, k.pttKey]; } });
}

// The most a person may pin (server/store.js, MAX_PINNED; the server refuses a fourth all the same).
export const MAX_PINNED = 3;
// The Pin or Unpin row of a project's menu (host-menu.js's entry): at the most, Pin is shown but off, with why. Pure, for check-left-column.
export function pinEntry(id, pinned, onPick) {
  if (pinned.includes(id)) return { icon: 'thumbtack-slash', label: 'Unpin', onPick: () => onPick(false) };
  if (pinned.length >= MAX_PINNED) return { icon: 'thumbtack', label: 'Pin', disabled: true, hint: 'Unpin one first.' };
  return { icon: 'thumbtack', label: 'Pin', onPick: () => onPick(true) };
}

export function placeChoiceNow(doc = document) {
  try { return readPlaceChoice(doc.defaultView?.localStorage?.getItem(PLACES_KEY) ?? null); } catch { return {}; }
}

// Leaving a conversation for good, from its card or its page (POST /api/asides/:id/leave). When that ended it, one notice says its
// messages are gone. `aside` is presence's record, `names(key)` a person's name.
export async function leaveConversation(aside, nameOf) {
  let ended = false;
  try { ({ ended } = await api('POST', `/api/asides/${encodeURIComponent(aside.id)}/leave`)); } catch { return; } // over already
  if (!ended || !aside.private) return;
  const said = privateWords({ private: true, others: othersIn(aside, myKey(), nameOf).map((p) => p.name) });
  actionToast({ icon: 'lock', title: said.ended, text: said.endedText });
}

// `current()`: the place whose page shows ('today', a destination's id, or ''); `open()`: the id of the space open on this
// page, or ''; `holds()`: whether the page shows that space's own card and workspaces in the column. `presence()`: the page's own
// copy of GET /api/presence ({ spaces, users }, or null while it has none); without it the column reads presence itself. `callKeys()`: the keys the person set for their calls (hotkeys.js's
// form); one of them set to Search's own keys wins, so the shortcut and its hint are not there. `openMenu()`: the page's own rows of the
// open project's menu (Leave <space>), after Pin or Unpin. `talking()`: the id of the conversation open on this page, or ''; `awayOn()`: the id
// of the call the person is Away on, or ''; `talkMenu(aside)`: the page's own rows of a conversation's menu (without it, Leave).
export function wireLeftColumn(spaceNav, { current = () => '', open = () => '', holds = () => false, presence = null, callKeys = () => [], openMenu = () => [], talking = () => '', awayOn = () => '', talkMenu = null } = {}) {
  let today = null; // { needs, spaces, on, counts } from GET /api/today, or null until read (or when refused)
  let ownPresence = null; // GET /api/presence, read here when the page keeps no copy
  let pinned = []; // the ids the person pinned, in pin order (GET /api/me/pinned-spaces)
  let pinSaves = 0; // how many times a Pin or Unpin began or ended: a read that began before is older than it
  const presenceNow = () => (typeof presence === 'function' ? presence() : ownPresence);
  // The search itself (header-search.js): shared with every page that has the header and no column.
  const pageSearch = createPageSearch({
    doc: spaceNav.el.ownerDocument,
    holds,
    open,
    spaces: () => spacesNow,
    usable: () => !spaceNav.el.hidden || spaceNav.isDrawer(), // no column here (an aside, a guest): no search
    // Out of the phone's menu (which closes under the window), the keyboard goes to the menu's button.
    beforeOpen: () => { if (spaceNav.isDrawer()) closeNavMenu({ focus: true }); },
    callKeys,
  });
  const { query } = pageSearch;
  let hereWas = null;
  // `now`: the person just pinned or unpinned one, so the order changes at once (showSpaces).
  function paint({ now = false } = {}) {
    const doc = spaceNav.el.ownerDocument;
    const held = holds();
    const here = held ? open() : ''; // the project open, or none: Home, Today and the other places are one page to search from
    if (hereWas !== null && hereWas !== here) query.reset();
    hereWas = here;
    // Out of a project the column's view is All <spaces>: that row is selected where Today would be (Thomas, 2026-12-21).
    const place = current();
    const allSelected = !held && place === 'today';
    const openId = open();
    const seen = presenceNow();
    // The places' counts, from the two reads the column has already: Today's (what is on today; the person's open to-dos,
    // `counts.todo`) and presence's (who is online).
    const counts = { calendar: today?.on.length, todo: today?.counts?.todo, members: onlineCount(seen?.users, myKey()) };
    spaceNav.showPlaces(columnPlaces({ destinations: destinationsNow(), needs: today ? today.needs.length : null, current: allSelected ? '' : place, choice: placeChoiceNow(doc), counts }));
    setHeaderSearch(pageSearch.header());
    pageSearch.listenIn(doc, () => spaceNav.el.ownerDocument === doc);
    const { list, joins } = columnSpaces({ spaces: seen?.spaces, users: seen?.users, rows: today?.spaces, needs: today?.needs });
    spacesNow = list;
    const { pinned: pins, cover, deck } = splitSpaces(list, pinned);
    asides = seen?.asides || [];
    const awayAt = awayOn();
    const temporary = temporaryCards({ asides, users: seen?.users, me: myKey(), awayOn: awayAt, word: word('aside', { cap: true }) });
    spaceNav.showSpaces({
      inProject: held,
      many: word('space', { many: true }),
      one: word('space'),
      aOne: word('space', { a: true, cap: true }),
      mark: needWords(today ? today.spaces : [], held ? openId : ''),
      selected: allSelected,
      pinned: pins.map((p) => (isBigCard(p) ? cardOf(p) : rowOf(p))),
      cover: cover.map(cardOf),
      deck: deck.map(rowOf),
      current: held ? cardOf(list.find((p) => p.id === openId)) : null,
      temporary,
      temporaryOpen: talking(),
      joins,
      mayMake: mayMakeSpaceNow(),
      loaded: Boolean(seen),
      now,
    });
    spaceNav.el.setAttribute('aria-label', `Your places and ${word('space', { many: true })}`);
  }
  // A project's data as a big card (its line what is going on) and as a row (its line when it was seen).
  const cardOf = (p) => (p ? (({ status, seen: s, ...rest }) => ({ ...rest, line: status }))(p) : null);
  const rowOf = ({ status, seen: s, ...rest }) => ({ ...rest, line: s });
  let asides = []; // the conversations as last painted (presence's records)
  let spacesNow = []; // the projects as last painted, for the ones found by name
  let asking = 0;
  async function refresh() {
    const n = ++asking;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const saves = pinSaves;
    const [got, pres, pins] = await Promise.all([
      api('GET', `/api/today${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`).catch(() => null),
      typeof presence === 'function' ? null : api('GET', '/api/presence').catch(() => null),
      api('GET', '/api/me/pinned-spaces').catch(() => null),
    ]);
    if (n !== asking) return;
    // No counts and no mark when Today is refused: the column still leads everywhere.
    today = got ? { needs: Array.isArray(got.needs) ? got.needs : [], spaces: Array.isArray(got.spaces) ? got.spaces : [], on: Array.isArray(got.on) ? got.on : [], counts: got.counts || {} } : null;
    if (pres) ownPresence = { spaces: Array.isArray(pres.spaces) ? pres.spaces : [], users: Array.isArray(pres.users) ? pres.users : [], asides: Array.isArray(pres.asides) ? pres.asides : [] };
    if (Array.isArray(pins?.pinnedSpaces) && saves === pinSaves) pinned = pins.pinnedSpaces;
    paint();
  }
  // Pin or Unpin, one project a call (a page left open elsewhere undoes nothing). The card moves once it is saved; if it is not, it stays
  // and a notice says why.
  async function pin(p, on) {
    pinSaves += 1;
    try {
      const got = await api(on ? 'PUT' : 'DELETE', `/api/me/spaces/${encodeURIComponent(p.id)}/pin`);
      pinned = Array.isArray(got.pinnedSpaces) ? got.pinnedSpaces : [];
    } catch (err) {
      pinSaves += 1;
      noticeToast(err.message, { kind: 'danger' });
      refresh(); // pinned or unpinned elsewhere, perhaps: the menu is right the next time
      return;
    }
    pinSaves += 1;
    paint({ now: true });
    spaceNav.focusCardMenu(p.id);
    spaceNav.say(`${p.name} ${on ? 'pinned' : 'unpinned'}`);
  }
  // A card's or row's menu, on every page with the column: Pin or Unpin, then, on the open project's, the page's own rows (Leave <space>).
  function openCardMenu(p, from) {
    const aside = p.temporary ? asides.find((a) => a.id === p.id) : null;
    if (aside) {
      openHostMenu(from, talkMenu ? talkMenu(aside) : [{ icon: 'right-from-bracket', label: 'Leave', onPick: () => leaveConversation(aside, nameOf).then(refresh) }]);
      return;
    }
    const entry = p.id ? pinEntry(p.id, pinned, (on) => pin(p, on)) : null;
    if (entry?.disabled) spaceNav.say(`${entry.label}: ${entry.hint}`); // a row that is off takes no keyboard focus, so it is said
    openHostMenu(from, [entry, ...(holds() && (!p.id || p.id === open()) ? openMenu() : [])].filter(Boolean));
  }
  const nameOf = (key) => (presenceNow()?.users || []).find((u) => u.key === key)?.displayName || '';
  // A "You can join" row: join and enter, ask, or withdraw the ask; the rows are read again after.
  async function joinRow(row) {
    if (row.kind === 'join') return joinFromMenu(row.id);
    await askFromMenu(row.id, row.kind === 'pending' ? 'DELETE' : 'POST');
    refresh();
  }
  document.addEventListener('app:destinations', () => paint());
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
    onCardMenu: (p, from) => openCardMenu(p, from),
  });
  paint();
  refresh();
  // `spaces()`: the person's spaces as last painted (columnSpaces), for the phone's More.
  return { paint, refresh, spaces: () => spacesNow };
}
