// The left nav (documentation/plans/plan-left-nav-layout.md, decision 1, "The left nav", step 4; the one left column of
// plan-top-level-models.md, Model 6; its projects as cards, plan-left-nav-cards.md, step 3): one drawn piece, under the top bar
// on the left of every page a signed-in person works from wider than a phone (Home, the Calendar, To-do and Map pages, a
// space), from the top bar's foot to the window's foot. From top to bottom (the corrected rail Thomas approved, 2026-12-21):
//
//   1. the Today area: a slightly tinted band, a hairline under it, holding one white card: your places (showPlaces: Today, then
//      the destinations the person keeps on, each a link with a count where there is one (placeCount)), a divider, then All
//      <spaces> with its "N need you" mark, last, in the same place in and out of a project. Out of a project it is the row
//      selected where Today would be (the view out of a project is the All <spaces> view) and a press shows Home's cards; in a
//      project it opens the view out of a project in place (aria-expanded; again, Escape, or a pick closes it);
//   2. the projects (showSpaces), straight on the page's colour (decision 19, no card holding cards), scrolling as one, its
//      scrollbar not drawn, so the inset is the same on both edges:
//      - not in a project: Find (from FIND_FROM projects), "Pinned" with how many, over the projects the person pinned, in pin order, a
//        big card or a short row by the same rule (not drawn with none), "Needs you" with how many, over the big cards of the projects that need the
//        person or have a call live (with none, "Nothing needs you"; when a pinned one does, "1 pinned above needs you"), then "Everything else" with how many, over the deck: one medium
//        card, then short rows (or, with no projects at all, an empty card), then "You can join": the spaces they may join or ask to enter;
//        Every card and row has a "..." menu (Pin or Unpin);
//      - in a project: the card is the project's: its cover, its menu button (Pin or Unpin, Leave <space>) and its workspaces (`layout-tabs`,
//        space.js, held in the card: hold). No deck and no other project's card. With All projects open, the view above, and
//        "+ New <space>" after the deck.
//      The cards and the deck are public/space-card.js's pieces; this keeps them by id and moves them (live order, decision 14:
//      never while the pointer or focus is on them or a deck row is shown; the move slides unless motion is reduced; a project
//      that rises to need the person is said once, politely);
//   3. the foot, a white card at the bottom, which stays put: the fold button at its start, then, out of a project, "+ New <space>" (for whoever may make
//      one); in a project the plus (New workspace, New workspace for everyone, Manage tabs: a menu, nothing made on a press),
//      then Set up (space.js places its element), named Configuration.
//
// Folding (step 5, decisions 2 and 9): the fold button narrows the nav to the nav strip, 56px (--space-nav-w-folded): your places
// and All projects as icons in the same card, the cover cards as marks with their counts, the deck as overlapping initials shown
// one at a time the same way, in a project the project's mark with its workspaces' icons under it, then the foot's icons. Every control left
// names itself with the shared tooltip (data-tip, public/tooltip.js) as well as its aria-label. Where it starts: with no choice
// kept, the window's width decides (folded from 641 to 1200px, NAV_FOLD_QUERY) and keeps deciding as the window changes; a press
// on the fold or open button is a choice, kept in this browser for every space under one key (NAV_KEY, { folded }), and wins at
// every width from then on. Nothing else writes the key. The fold never reaches a phone: the nav is not drawn there.
//
// The phone drawer (plan-left-nav-cards.md, "Phone", step 5): on a phone this same element is what the menu button opens
// (left-column.js columnDrawer puts it in the top bar's menu, the registry's right zone, brand.js's panel): setDrawer(true) draws
// it there, open, the whole width of the drawer, the same column in and out of a project; Leave is the project's card's menu, as
// wide. A fold is never drawn in the drawer and the drawer never writes the key.
//
// The page owns what each control does (space.js: pressLayoutTab, openTabMenu, enterSetup, openNewWorkspaceMenu, leaveSpace; the
// data side, what the places and the projects are, is public/left-column.js's); this piece owns the structure, its name and the
// controls it draws itself. Colours are the theme's tokens (style.css, "the left nav"; system.css's spacecard block). Its code
// name is `space-nav`, its word "left nav", never "rail" (the chat column's fold is the rail).
import { drawSpaceCard, drawSpaceCardMenu, drawSpaceCovers, drawSpaceDeck, drawSpaceDeckRow, drawSpacePin, drawSpacePins, needCount, paintSpaceTone, spaceMenuTrigger } from './space-card.js';

// The fold, remembered in this browser for every space (plan-left-nav-layout.md, "Folding"): { folded: true|false }, written
// only by a press on the fold or open button.
export const NAV_KEY = 'app.spaceNav';
// "A narrow desktop window" (decision 9): wider than a phone, at most 1200px (the line Home moves its Modules column at).
export const NAV_FOLD_QUERY = '(min-width: 641px) and (max-width: 1200px)';

// The person's choice from what is stored: true (folded), false (open), or null when there is none (nothing stored, or
// something that is not a record of one). Pure, for check-nav.
export function readNavFold(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  return v && typeof v === 'object' && typeof v.folded === 'boolean' ? v.folded : null;
}

// Whether the nav is folded: the person's choice when there is one, at every width; else the window's width (`narrow`:
// NAV_FOLD_QUERY matches). Pure, for check-nav.
export function navFolded({ choice = null, narrow = false } = {}) {
  return typeof choice === 'boolean' ? choice : Boolean(narrow);
}

// The menu caret: the one small filled triangle that says "this opens a menu", on a control that names what it opens (the
// phone's top-bar switcher draws it from here). A chevron means expand or collapse, never a menu. `extra` is the control's own
// class. Pure, for check-nav.
export const MENU_CARET_CLASSES = 'fa-solid fa-caret-down fa-fw';
export function menuCaretHtml(extra = '') {
  return `<i class="${MENU_CARET_CLASSES}${extra ? ` ${extra}` : ''}" aria-hidden="true"></i>`;
}

// The fold button's words: what pressing it does. Pure, for check-nav.
export function foldWords(folded) {
  return folded ? 'Expand the left nav' : 'Collapse the left nav';
}

// Your places (Model 6; Thomas, 2026-12-20): Today is always on (it is the person's dashboard, Home); of the environment's
// destinations Calendar, To-do and Members are on until the person turns them off, Map and any other are off until they turn it on.
// The person chooses on their profile (Look, "Left nav"), kept in this browser as the fold is: { <destination id>: true |
// false }, written only by that choice. Pure, for check-left-column.
export const PLACES_KEY = 'app.columnPlaces';
export const PLACES_ON_FIRST = ['calendar', 'todo', 'members'];
export function readPlaceChoice(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return {}; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([k, on]) => /^[a-z][a-z0-9-]{1,31}$/.test(k) && typeof on === 'boolean'));
}
export function placeOn(id, choice = {}) {
  if (id === 'today') return true;
  return typeof choice[id] === 'boolean' ? choice[id] : PLACES_ON_FIRST.includes(id);
}

// Your places, in their order (Model 6: Today, Calendar, To-do, Members, Map): Today always, then each destination GET /api/destinations
// lists for this person (`destinations`: [{ id, name, icon, href }], so only places they may read) that is on (`choice`,
// placeOn), the known ones in this order and any other after them. `needs`: how many rows of Today's read need the person
// (Today's count; null while it is not read). `current`: the place whose page shows ('today', a destination's id, or '').
// Pure, for check-left-column.
const PLACE_ORDER = ['today', 'calendar', 'todo', 'members', 'map'];
export function columnPlaces({ destinations = [], needs = null, current = '', choice = {}, counts = {} } = {}) {
  const out = [{ id: 'today', icon: 'sun', label: 'Today', href: '/', count: Number.isInteger(needs) && needs > 0 ? needs : 0 }];
  for (const d of Array.isArray(destinations) ? destinations : []) {
    if (!d || typeof d.id !== 'string' || !/^[a-z][a-z0-9-]{1,31}$/.test(d.id) || d.id === 'today' || !placeOn(d.id, choice)) continue;
    if (typeof d.href !== 'string' || !/^\/[a-z][a-z0-9-]*$/.test(d.href) || out.some((p) => p.id === d.id)) continue;
    out.push({ id: d.id, icon: /^[a-z0-9-]{1,40}$/.test(d.icon || '') ? d.icon : 'puzzle-piece', label: String(d.name || d.id).trim().slice(0, 40) || d.id, href: d.href, count: 0 });
  }
  const rank = (p) => { const i = PLACE_ORDER.indexOf(p.id); return i < 0 ? PLACE_ORDER.length : i; };
  return out.map((p, i) => ({ ...p, at: i })).sort((x, y) => rank(x) - rank(y) || x.at - y.at)
    .map(({ at, ...p }) => ({ ...p, ...placeCount(p, counts), current: p.id === current }));
}

// What a place's count says. `words` follows the row's name, so the number is never read bare. Today's is the solid badge
// (needs you); the others are quiet (data-tone="quiet"): `calendar` events today, `todo` { open, late } (my open to-dos, `late`
// how many of them are overdue), `members` people online now. Nothing at 0 or when not known. Pure, for check-left-column.
const whole = (n) => (Number.isInteger(n) && n > 0 ? n : 0);
export function placeCount(place, counts = {}) {
  if (place.id === 'today') return place.count ? { words: `${place.count} need${place.count === 1 ? 's' : ''} you` } : {};
  const got = counts?.[place.id];
  const count = whole(place.id === 'todo' ? got?.open : got);
  if (!count) return {};
  if (place.id === 'calendar') return { count, quiet: true, words: `${count} event${count === 1 ? '' : 's'} today` };
  if (place.id === 'members') return { count, quiet: true, words: `${count} online now` };
  if (place.id !== 'todo') return {};
  const late = Math.min(whole(got.late), count);
  return { count, quiet: true, ...(late ? { late: true } : {}), words: `${count} open to-do${count === 1 ? '' : 's'}${late ? `, ${late} overdue` : ''}` };
}

// How many are online now, from GET /api/presence's `users`, as the Members page says it: the person's ties only (`tied`,
// which is never set on the person asking, nor in a guest's answer), never an agent, never themselves. Pure, for check-left-column.
export function onlineCount(users = [], me = '') {
  return (Array.isArray(users) ? users : []).filter((u) => u && u.tied === true && !u.agent && u.key !== me && (u.present || u.online)).length;
}

// The mark on All projects (plan-left-nav-cards.md): how many of the person's spaces need them,
// from Today's `spaces` rows (`needs` on each), never counting the one open. '' with none: "1 needs you", "2 need you". Pure.
export function needWords(rows = [], openId = '') {
  const n = (Array.isArray(rows) ? rows : []).filter((r) => r && r.id !== openId && Number(r.needs) > 0).length;
  if (!n) return '';
  return n === 1 ? '1 needs you' : `${n} need you`;
}

// The line under "Needs you" (plan-left-nav-cards.md, decision 6): a pinned space that needs the person shows once, in Pinned, and
// is not counted under "Needs you", so the line says how many are up there ("1 pinned above needs you", with cards under the label
// "1 more pinned above needs you"), which keeps this group's words true to All <spaces>' count. '' with nothing to say. Pure.
export function pinnedNeedWords(pinned = [], cover = 0) {
  const n = (Array.isArray(pinned) ? pinned : []).filter((p) => needCount(p) > 0).length;
  if (!n) return cover ? '' : 'Nothing needs you';
  return `${n}${cover ? ' more' : ''} pinned above ${n === 1 ? 'needs' : 'need'} you`;
}

// Whether the column's order may change now (decision 14): never while the pointer is over a card or row, focus is on one, or
// a deck row is shown (reached for), or a card's menu is open; the re-sort waits for them to end. Pure, for check-left-column.
export function orderHeld({ pointer = false, focus = false, shown = false, menu = false } = {}) {
  return Boolean(pointer || focus || shown || menu);
}

// Find (plan-left-nav-cards.md, step 6): the field shows from this many projects; it filters by name, in the page. 30, not 12
// (Thomas, 2026-12-21: scrolling is faster until about 30 spaces), so the rail shows no field for now.
export const FIND_FROM = 30;
const plain = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
// Whether a project's name has what was typed in it, case and accent aside. Nothing typed matches all. Pure, for check-left-column.
export function findMatches(name, typed) {
  const q = plain(typed);
  return !q || plain(name).includes(q);
}

// The projects that rose to need the person between two orders (ids in `before`'s and `after`'s cover lists with their needs), for
// the one polite line ("Linden Bakery needs you"); nothing on the first order (`before` null). Pure, for check-left-column.
export function roseToNeed(before, after = []) {
  if (!before) return [];
  const had = new Map(before.map((p) => [p.id, Number(p.needs) > 0]));
  return after.filter((p) => Number(p.needs) > 0 && had.has(p.id) && !had.get(p.id));
}

// `onOpenSpace(p, event)`: a project's card or deck row pressed (p is its data); `onAllSpaces()`: All projects out of a project;
// `onNewSpace()`: "+ New <space>"; `onJoin(row)`: a "You can join" row ({ id, name, kind: 'join' | 'request' | 'pending' }); `onCardMenu(p, from)`:
// a card's or row's menu (left-column.js opens it), from its button, a right-click or Shift+F10, under `from`; `iconClasses(id)`: how a cover card's
// faint icon id draws (brand.js's, from the admin's icon list; space-card.js assumes a solid name without it).
export function createSpaceNav({ doc = document, onAdd = null, onFold = null, onPlace = null, onOpenSpace = null, onAllSpaces = null, onNewSpace = null, onJoin = null, onCardMenu = null, iconClasses = null } = {}) {
  const el = doc.createElement('nav');
  el.className = 'space-nav';
  el.id = 'space-nav';
  el.setAttribute('aria-label', 'Your places');
  el.hidden = true;
  el.innerHTML = `
    <div class="space-nav-body">
      <button type="button" class="core-link space-nav-row space-nav-all" id="space-nav-all" hidden><i class="fa-solid fa-layer-group fa-fw" aria-hidden="true"></i><span class="core-label"></span><span class="space-nav-mark" hidden></span><span class="sdk-badge space-nav-count" aria-hidden="true" hidden></span></button>
      <div class="space-nav-rename"></div>
      <div class="space-nav-temporary" hidden></div>
      <div class="space-nav-current" hidden></div>
      <div class="space-nav-spaces" id="space-nav-spaces" hidden>
        <div class="space-nav-find" hidden><span class="sdk-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="space-nav-find" autocomplete="off" spellcheck="false" maxlength="60"></span></div>
        <p class="space-nav-nomatch" hidden></p>
        <p class="space-nav-label space-nav-group-label space-nav-pin-label" hidden><span>Pinned</span><span class="space-nav-group-count" aria-hidden="true"></span></p>
        <p class="space-nav-label space-nav-group-label space-nav-need-label" hidden><span>Needs you</span><span class="space-nav-group-count" aria-hidden="true"></span></p>
        <p class="space-nav-nothing" hidden>Nothing needs you</p>
        <p class="space-nav-label space-nav-group-label space-nav-deck-label" hidden><span>Everything else</span><span class="space-nav-group-count" aria-hidden="true"></span></p>
        <div class="space-nav-empty" hidden><p class="space-nav-empty-title"></p><p class="space-nav-empty-line"></p></div>
        <button type="button" class="core-link space-nav-row space-nav-add-space" id="space-nav-add-space" hidden><i class="fa-solid fa-plus fa-fw" aria-hidden="true"></i><span class="core-label"></span></button>
        <p class="space-nav-label space-nav-join-label" hidden>You can join</p>
        <div class="space-nav-joins" role="group" aria-label="You can join" hidden></div>
      </div>
      <p class="visually-hidden space-nav-said" aria-live="polite"></p>
      <p class="visually-hidden space-nav-found" aria-live="polite"></p>
    </div>
    <div class="space-nav-foot">
      <button type="button" class="space-nav-fold" id="space-nav-fold" aria-controls="space-nav"><i class="fa-solid fa-fw" aria-hidden="true"></i></button>
      <button type="button" class="space-nav-add" id="space-nav-add" data-tip="New workspace" aria-label="New workspace" aria-haspopup="menu" aria-expanded="false" hidden><i class="fa-solid fa-plus fa-fw" aria-hidden="true"></i></button>
    </div>`;
  const body = el.querySelector('.space-nav-body');
  const foot = el.querySelector('.space-nav-foot');
  const addButton = el.querySelector('#space-nav-add');
  const foldButton = el.querySelector('#space-nav-fold');

  // The Today area, first: a tinted band holding one white card, your places (Model 6) and, under a divider, All <spaces>. Each
  // place is a link (its page's address), so a new tab works; a page that opens it another way (the space page, over a call)
  // takes the press through onPlace.
  const band = doc.createElement('div');
  band.className = 'space-nav-today';
  band.hidden = true;
  const todayCard = doc.createElement('div');
  todayCard.className = 'space-nav-today-card';
  const places = doc.createElement('div');
  places.className = 'space-nav-places';
  places.setAttribute('role', 'group');
  places.setAttribute('aria-label', 'Your places');
  places.hidden = true;
  const divider = doc.createElement('div');
  divider.className = 'space-nav-divider';
  divider.hidden = true;
  todayCard.append(places, divider, el.querySelector('#space-nav-all'));
  band.append(todayCard);
  el.prepend(band);
  places.addEventListener('click', (event) => {
    const a = event.target.closest('a[data-place]');
    if (!a || !onPlace || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (onPlace(a.dataset.place, a.getAttribute('href'), a) === true) event.preventDefault();
  });
  // The plus opens the menu and nothing else: it never makes a workspace on a press (the entries do). Right-click, the menu key
  // (Shift+F10) and a long press open the same menu from the same button, so there is one place for it.
  addButton.addEventListener('click', () => onAdd?.(addButton));
  addButton.addEventListener('contextmenu', (event) => {
    if (!onAdd) return;
    event.preventDefault();
    onAdd(addButton);
  });

  // --- the projects (plan-left-nav-cards.md) ---
  // What a press does: public/left-column.js gives it (setSpaceActions), or the page through the options.
  const acts = { onOpenSpace, onAllSpaces, onNewSpace, onJoin, onCardMenu };
  function setSpaceActions(next = {}) { Object.assign(acts, next); }
  const allButton = todayCard.querySelector('#space-nav-all');
  const rename = body.querySelector('.space-nav-rename');
  const current = body.querySelector('.space-nav-current');
  const temporaryEl = body.querySelector('.space-nav-temporary');
  const spacesEl = body.querySelector('.space-nav-spaces');
  const deckLabel = spacesEl.querySelector('.space-nav-deck-label');
  const deckCount = deckLabel.querySelector('.space-nav-group-count');
  const pinLabel = spacesEl.querySelector('.space-nav-pin-label');
  const pinCount = pinLabel.querySelector('.space-nav-group-count');
  const needLabel = spacesEl.querySelector('.space-nav-need-label');
  const needGroupCount = needLabel.querySelector('.space-nav-group-count');
  const nothing = spacesEl.querySelector('.space-nav-nothing');
  const empty = spacesEl.querySelector('.space-nav-empty');
  const newButton = spacesEl.querySelector('#space-nav-add-space');
  const joinLabel = spacesEl.querySelector('.space-nav-join-label');
  const joinsEl = spacesEl.querySelector('.space-nav-joins');
  const said = body.querySelector('.space-nav-said');
  const found = body.querySelector('.space-nav-found');
  const findBox = spacesEl.querySelector('.space-nav-find');
  const findInput = findBox.querySelector('input');
  const noMatch = spacesEl.querySelector('.space-nav-nomatch');
  // The workspaces' place: inside the open project's cover card (hold).
  const list = doc.createElement('div');
  list.className = 'space-nav-list';
  const open = (p, event) => {
    if (inProject && allOpen) setAllOpen(false);
    acts.onOpenSpace?.(p, event);
  };
  const cardOpts = { onOpen: open, onMenu: (p, from) => acts.onCardMenu?.(p, from), iconClasses };
  const pins = drawSpacePins([], { keep: true, label: 'Pinned' });
  pins.hidden = true;
  const covers = drawSpaceCovers([], { keep: true, onOpen: open, label: 'Needs you' });
  covers.hidden = true;
  const deck = drawSpaceDeck([], { onOpen: open, label: 'Everything else' });
  deck.hidden = true;
  deckLabel.after(deck);
  pinLabel.after(pins);
  nothing.after(covers); // Find, its "no match" line, "Pinned" over what the person pinned, then "Needs you" over the big cards, or "Nothing needs you"
  newButton.addEventListener('click', () => acts.onNewSpace?.(newButton));
  joinsEl.addEventListener('click', (event) => {
    const b = event.target.closest('button[data-join]');
    if (b && !b.disabled) acts.onJoin?.({ id: b.dataset.join, kind: b.dataset.kind, name: b.dataset.name });
  });

  // All projects. Out of a project a press shows Home's cards in the page (over a call it keeps the call), as the Projects heading
  // did. In a project it opens the view out of a project in place of the project's card; a second press, Escape or a pick closes
  // it, and the keyboard goes back to the button.
  let inProject = false;
  let allOpen = false;
  let listed = false; // showSpaces has run: All projects is drawn
  let temporaryOpen = ''; // the conversation open on the page, in the open project's place
  let allSelected = false; // out of a project, on the page where Today would be selected
  function setAllOpen(on, { focus = false } = {}) {
    allOpen = Boolean(on) && inProject;
    paintParts();
    if (focus) allButton.focus();
  }
  allButton.addEventListener('click', () => {
    if (inProject) setAllOpen(!allOpen);
    else acts.onAllSpaces?.();
  });
  el.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !allOpen || !spacesEl.contains(doc.activeElement) && doc.activeElement !== allButton) return;
    event.preventDefault();
    setAllOpen(false, { focus: true });
  });
  function paintParts() {
    allButton.hidden = !listed;
    divider.hidden = !listed;
    if (inProject) {
      allButton.setAttribute('aria-expanded', String(allOpen));
      allButton.setAttribute('aria-controls', 'space-nav-spaces');
      allButton.removeAttribute('aria-current');
    } else {
      allButton.removeAttribute('aria-expanded');
      allButton.removeAttribute('aria-controls');
      if (allSelected) allButton.setAttribute('aria-current', 'page'); else allButton.removeAttribute('aria-current');
    }
    current.hidden = !inProject || allOpen || Boolean(temporaryOpen);
    spacesEl.hidden = inProject && !allOpen;
    // "+ New <space>": out of a project in the foot, after the fold button; with All projects open, after the deck. Moved only
    // when out of place, so focus stays on it.
    if (inProject) { if (newButton.parentNode !== spacesEl) spacesEl.insertBefore(newButton, joinLabel); }
    else if (newButton.parentNode !== foot || newButton.previousElementSibling !== foldButton) foldButton.after(newButton);
  }

  // The open project's cover card: drawn again only when its data changes, the link swapped in the card so its menu button and
  // the workspaces stay (and the keyboard stays on the link). The card's menu: its button, a right-click on it, Shift+F10.
  let currentCard = null;
  let currentSig = '';
  let currentP = null;
  let cardMenu = null;
  function paintCurrent(p) {
    const sig = JSON.stringify(p);
    if (sig === currentSig && currentCard) return;
    currentSig = sig;
    currentP = p;
    const fresh = drawSpaceDeckRow(p, { onOpen: open, iconClasses }); // the medium cover card (48px), as the first of the rest is
    const link = fresh.querySelector('.sdk-space-card-link');
    link.setAttribute('aria-current', 'true');
    if (!currentCard) {
      const ul = doc.createElement('ul');
      ul.className = 'sdk-space-covers space-nav-current-list';
      currentCard = fresh;
      cardMenu = drawSpaceCardMenu(currentCard, p.name, (from) => acts.onCardMenu?.(currentP, from));
      cardMenu.id = 'space-nav-card-menu';
      currentCard.append(list);
      ul.append(currentCard);
      ul.classList.toggle('is-folded', foldedNow());
      current.append(ul);
    } else {
      const old = currentCard.querySelector('.sdk-space-card-link');
      const had = doc.activeElement === old;
      old.replaceWith(link);
      paintSpaceTone(currentCard, p.tone);
      currentCard.dataset.spaceId = p.id;
      if (had) link.focus();
    }
    current.firstElementChild.setAttribute('aria-label', p.name);
    cardMenu.setAttribute('aria-label', `${p.name}: menu`);
    nameRows();
  }

  // The cover cards and the deck, kept by project id (decision 14): an element is drawn again only when its data changed, and
  // otherwise moved, sliding from where it was (about 200ms) unless motion is reduced. While the pointer is on them, focus is in
  // them or a deck row is shown, the new order waits (orderHeld) and is put in at once when that ends.
  const kept = { pinned: new Map(), cover: new Map(), deck: new Map() };
  let pending = null;
  let lastList = null;
  const reduced = () => Boolean(doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const lists = [pins, covers, deck];
  const heldNow = () => orderHeld({
    pointer: lists.some((ul) => ul.matches(':hover')),
    focus: lists.some((ul) => ul.contains(doc.activeElement)) || doc.activeElement === findInput,
    shown: lists.some((ul) => ul.querySelector('.sdk-space-deck-row.is-shown')),
    menu: lists.some((ul) => ul.querySelector('[aria-expanded="true"]')),
  });
  function placeAll(ul, items, kind, draw) {
    const map = kept[kind];
    const want = new Set(items.map((p) => p.id));
    for (const [id, rec] of map) if (!want.has(id)) { rec.el.remove(); map.delete(id); }
    items.forEach((p, i) => {
      const sig = JSON.stringify(p);
      let rec = map.get(p.id);
      if (!rec || rec.sig !== sig) {
        const next = draw(p);
        if (rec) rec.el.replaceWith(next);
        rec = { el: next, sig };
        map.set(p.id, rec);
      }
      if (ul.children[i] !== rec.el) ul.insertBefore(rec.el, ul.children[i] || null);
    });
  }
  // Find: what is typed counts only while the field is drawn (from FIND_FROM projects, not folded).
  let total = 0;
  let words = { one: 'project', many: 'projects' };
  let shown = { pinned: [], cover: [], deck: [] };
  const finding = () => (!findBox.hidden && !foldedNow() ? findInput.value : '');
  function paintFind() {
    const on = total >= FIND_FROM && !foldedNow();
    findBox.hidden = !on;
    findInput.placeholder = `Find among ${total}`;
    findInput.setAttribute('aria-label', `Find among ${total} ${words.many}`);
    if (!on && findInput.value) { findInput.value = ''; found.textContent = ''; paintOrder(); }
  }
  function onFind() {
    paintOrder();
    const n = lists.reduce((sum, ul) => sum + ul.children.length, 0);
    found.textContent = !finding() ? '' : n ? (n === 1 ? `1 ${words.one} matches` : `${n} ${words.many} match`) : noMatch.textContent;
  }
  findInput.addEventListener('input', onFind);
  findInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !findInput.value) return;
    event.preventDefault();
    event.stopPropagation();
    findInput.value = '';
    onFind();
  });
  findInput.addEventListener('focusout', () => setTimeout(tryOrder, 0));
  function applyOrder(next) {
    pending = null;
    shown = { pinned: next.pinned || [], cover: next.cover || [], deck: next.deck || [] };
    paintOrder();
    const all = [...shown.pinned, ...shown.cover, ...shown.deck];
    const rose = roseToNeed(lastList, all);
    lastList = all.map((p) => ({ id: p.id, needs: p.needs }));
    if (rose.length) said.textContent = rose.map((p) => `${p.name} needs you`).join('. ');
    nameRows();
  }
  function paintOrder() {
    const q = finding();
    const pinned = shown.pinned.filter((p) => findMatches(p.name, q));
    const cover = shown.cover.filter((p) => findMatches(p.name, q));
    const quiet = shown.deck.filter((p) => findMatches(p.name, q));
    noMatch.hidden = !(q && total && !pinned.length && !cover.length && !quiet.length);
    const before = new Map();
    for (const kind of ['pinned', 'cover', 'deck']) for (const [id, rec] of kept[kind]) before.set(rec.el, rec.el.getBoundingClientRect().top);
    placeAll(pins, pinned, 'pinned', (p) => drawSpacePin(p, cardOpts));
    placeAll(covers, cover, 'cover', (p) => drawSpaceCard(p, cardOpts));
    placeAll(deck, quiet, 'deck', (p) => drawSpaceDeckRow(p, cardOpts));
    pins.hidden = !pinned.length;
    pinLabel.hidden = !pinned.length; // "Pinned" is there only with something pinned
    pinCount.textContent = String(pinned.length);
    covers.hidden = !cover.length;
    deck.hidden = !quiet.length;
    // The two labels are always shown, a 0 too (while finding, only one with a match).
    needLabel.hidden = q ? !cover.length : !total;
    deckLabel.hidden = q ? !quiet.length : !total;
    nothing.textContent = pinnedNeedWords(shown.pinned, cover.length);
    nothing.hidden = Boolean(q || !total || !nothing.textContent);
    needGroupCount.textContent = String(cover.length);
    deckCount.textContent = String(quiet.length);
    if (!reduced()) {
      for (const [node, top] of before) {
        if (!node.isConnected) continue;
        const dy = top - node.getBoundingClientRect().top;
        if (Math.abs(dy) < 1) continue;
        node.style.transition = 'none';
        node.style.transform = `translateY(${dy}px)`;
        doc.defaultView.requestAnimationFrame(() => {
          node.style.transition = 'transform 0.2s ease';
          node.style.transform = '';
          setTimeout(() => { node.style.transition = ''; }, 260);
        });
      }
    }
  }
  function tryOrder() {
    if (pending && !heldNow()) applyOrder(pending);
  }
  for (const ul of lists) {
    ul.addEventListener('pointerleave', () => setTimeout(tryOrder, 0));
    ul.addEventListener('focusout', () => setTimeout(tryOrder, 0));
  }
  if (typeof doc.defaultView?.MutationObserver === 'function') {
    const watched = new doc.defaultView.MutationObserver(() => setTimeout(tryOrder, 0));
    for (const ul of [pins, deck]) watched.observe(ul, { attributes: true, attributeFilter: ['class'], subtree: true });
  }

  // After Pin or Unpin the keyboard follows the card's menu button to where the card is now, unless the person has gone on elsewhere.
  function focusCardMenu(id) {
    if (doc.activeElement && doc.activeElement !== doc.body && !el.contains(doc.activeElement)) return;
    const card = [...el.querySelectorAll('.sdk-space-card')].find((c) => c.dataset.spaceId === id && c.getClientRects().length);
    if (card) spaceMenuTrigger(card).focus();
  }
  function say(text) { said.textContent = text; }

  // The projects, from left-column.js:
  //   inProject  a project is open and the page holds it (its card and workspaces are drawn); else the view out of a project
  //   many       the space word's plural as words run ("projects"); one, the space word; aOne, with its article to start a line ("A project")
  //   mark       "N need you" ('' for none), on All projects
  //   selected   out of a project, All projects is the row selected (where Today would be: the view out of a project is its view)
  //   pinned     the projects the person pinned, in pin order; cover, deck: the cover cards and the deck rows of the rest, in attention
  //              order (public/space-card.js's data)
  //   now        the person just pinned or unpinned one: the order changes at once, though the pointer or focus is on a card
  //   current    the open project's card data (inProject)
  //   temporary  the conversations the person is in (an aside): a big card each under All projects, wherever the person is, until it
  //              ends (public/left-column.js); temporaryOpen, the id of the one open on the page: it stands for the project's card
  //   joins      the "You can join" rows; mayMake: "+ New <space>" is drawn; loaded: the list has been read (no empty card before)
  function showSpaces({ inProject: inside = false, many = '', one = '', aOne = '', mark = '', selected = false, pinned = [], cover = [], deck: quiet = [], current: here = null, temporary = [], temporaryOpen: talking = '', joins = [], mayMake = false, loaded = false, now = false } = {}) {
    if (inProject !== Boolean(inside)) { inProject = Boolean(inside); if (!inProject) setAllOpen(false); }
    listed = true;
    allSelected = Boolean(selected);
    allButton.querySelector('.core-label').textContent = `All ${many}`;
    allButton.setAttribute('aria-label', mark ? `All ${many}, ${mark}` : `All ${many}`);
    const am = allButton.querySelector('.space-nav-mark');
    am.textContent = mark;
    am.hidden = !mark;
    const ac = allButton.querySelector('.space-nav-count');
    const n = Number.parseInt(mark, 10) || 0;
    ac.textContent = n > 99 ? '99+' : String(n);
    ac.hidden = !n;
    words = { one: one || 'project', many: many || 'projects' };
    total = pinned.length + cover.length + quiet.length;
    noMatch.textContent = `No ${words.one} matches`;
    paintFind();
    const none = loaded && !total;
    empty.hidden = !none;
    empty.querySelector('.space-nav-empty-title').textContent = `No ${many} yet`;
    empty.querySelector('.space-nav-empty-line').textContent = `${aOne} is where a group meets and works together.`;
    newButton.hidden = !mayMake;
    newButton.querySelector('.core-label').textContent = `New ${one}`;
    paintJoins(joins);
    paintTemporary(temporary, talking);
    if (inProject && !temporaryOpen) paintCurrent(here || { id: '', name: nameNow() });
    paintParts();
    pending = { pinned, cover, deck: quiet };
    if (now || !heldNow() || !lastList) applyOrder(pending);
  }
  // A conversation's card, drawn again only when something about it changed, the keyboard staying on it.
  let temporaryDrawn = '';
  function paintTemporary(list, talking) {
    temporaryOpen = list.some((p) => p.id === talking) ? talking : '';
    temporaryEl.hidden = !list.length;
    const sig = JSON.stringify([list, temporaryOpen]);
    if (sig === temporaryDrawn) return;
    temporaryDrawn = sig;
    const had = temporaryEl.contains(doc.activeElement) ? doc.activeElement.closest('.sdk-space-card')?.dataset.spaceId : '';
    const ul = drawSpaceCovers(list, { onOpen: open, onMenu: (p, from) => acts.onCardMenu?.(p, from), label: 'Temporary' });
    ul?.classList.toggle('is-folded', foldedNow());
    for (const card of ul ? ul.children : []) if (card.dataset.spaceId === temporaryOpen) card.querySelector('.sdk-space-card-link').setAttribute('aria-current', 'true');
    temporaryEl.replaceChildren(...(ul ? [ul] : []));
    if (had) [...temporaryEl.querySelectorAll('.sdk-space-card')].find((c) => c.dataset.spaceId === had)?.querySelector('.sdk-space-card-link').focus();
  }
  let joinsDrawn = '';
  function paintJoins(rows = []) {
    joinLabel.hidden = !rows.length;
    joinsEl.hidden = !rows.length;
    const key = JSON.stringify(rows);
    if (key === joinsDrawn) return;
    joinsDrawn = key;
    const had = doc.activeElement?.closest?.('button[data-join]')?.dataset.join || '';
    joinsEl.replaceChildren(...rows.map((r) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'core-link space-nav-row space-nav-join';
      b.dataset.join = r.id;
      b.dataset.kind = r.kind;
      b.dataset.name = r.name;
      if (r.kind === 'denied') b.disabled = true;
      b.innerHTML = `<i class="fa-solid fa-${r.kind === 'join' ? 'right-to-bracket' : 'hand'} fa-fw" aria-hidden="true"></i><span class="core-label"></span><span class="space-nav-join-words"></span>`;
      b.querySelector('.core-label').textContent = r.name;
      b.querySelector('.space-nav-join-words').textContent = r.words;
      b.setAttribute('aria-label', `${r.name}: ${r.words}`);
      return b;
    }));
    if (had) joinsEl.querySelector(`button[data-join="${CSS.escape(had)}"]`)?.focus();
    nameRows();
  }

  // The elements the page owns, each in its slot: the workspaces in the open project's card, Set up last in the foot (after the
  // fold button and the plus), and, while Set up is open for someone who may rename the space, the name's input (`rename`: an
  // element holding it, or null to take it out) above the card. Moved only when out of place, so focus and listeners stay.
  function hold({ workspaces = null, setup = null, rename: field } = {}) {
    if (workspaces && workspaces.parentNode !== list) list.append(workspaces);
    if (setup && setup.parentNode !== foot) foot.append(setup);
    if (field === null) rename.replaceChildren();
    else if (field && field.parentNode !== rename) rename.append(field);
  }

  // The open project's name: its card's, until the list has been read (or for a space not among the person's own).
  let name = '';
  function setName(next) {
    name = String(next || '').trim();
  }
  const nameNow = () => name;

  // The plus: shown for anyone who may make a workspace (never a guest or an agent). At the limit (`full`) its tooltip says
  // why; its press still opens the menu, where the greyed entry says it too.
  function showAdd({ shown = false, full = false, hint = '' } = {}) {
    addButton.hidden = !shown;
    addButton.dataset.tip = full && hint ? hint : 'New workspace';
  }

  // Your places: [{ id, icon, label, href, count, current }] (columnPlaces). None, or a page that has none: the part is not drawn.
  let placesDrawn = '';
  function showPlaces(list = []) {
    const rows = Array.isArray(list) ? list : [];
    places.hidden = !rows.length;
    band.hidden = !rows.length;
    const key = JSON.stringify(rows);
    if (key === placesDrawn) return;
    placesDrawn = key;
    const had = doc.activeElement?.closest?.('a[data-place]')?.dataset.place || '';
    places.replaceChildren(...rows.map((p) => {
      const a = doc.createElement('a');
      a.className = 'core-link space-nav-row space-nav-place';
      a.href = p.href;
      a.target = '_top';
      a.dataset.place = p.id;
      if (p.current) a.setAttribute('aria-current', 'page');
      a.innerHTML = `<i class="fa-solid fa-${p.icon} fa-fw" aria-hidden="true"></i><span class="core-label"></span>`;
      a.querySelector('.core-label').textContent = p.label;
      if (p.count) {
        if (p.late) {
          const mark = doc.createElement('span');
          mark.className = 'sdk-mark space-nav-late';
          mark.dataset.kind = 'late';
          mark.setAttribute('aria-hidden', 'true'); // said in the row's name
          a.append(mark);
        }
        const c = doc.createElement('span');
        c.className = 'sdk-badge space-nav-count';
        if (p.quiet) c.dataset.tone = 'quiet';
        c.textContent = p.count > 99 ? '99+' : String(p.count);
        a.append(c);
        a.setAttribute('aria-label', `${p.label}, ${p.words}`);
      }
      return a;
    }));
    if (had) places.querySelector(`a[data-place="${had}"]`)?.focus();
    nameRows();
  }
  // --- folding ---
  let folded = false;
  let drawer = false; // drawn in the phone's menu drawer: never folded there
  const foldedNow = () => folded && !drawer;
  const store = () => { try { return doc.defaultView?.localStorage || null; } catch { return null; } };
  function choice() {
    try { return readNavFold(store()?.getItem(NAV_KEY) ?? null); } catch { return null; }
  }
  // The width query of the window the nav is in (it moves with the canvas when popped out: watch()).
  let query = null;
  let queryView = null;
  function narrow() { return Boolean(query?.matches); }

  // While folded, every control names itself with the shared tooltip: its own data-tip, else the name its row shows open
  // (the workspace's, the space's), else its title or aria-label. A title is held back so the browser's own does not show
  // too. Run again as rows are drawn or renamed.
  function nameRows() {
    for (const b of el.querySelectorAll('button, a')) {
      const ours = 'navTip' in b.dataset;
      if (foldedNow()) {
        if (b.hasAttribute('data-tip') && !ours) continue;
        if (b.hasAttribute('title')) { b.dataset.navTitle = b.getAttribute('title'); b.removeAttribute('title'); }
        const words = b.querySelector('.core-label, .crumb-label')?.textContent.trim() || b.dataset.navTitle || b.getAttribute('aria-label');
        // A place's count goes with its name in the strip, where the count is a dot on its icon: the row's own name says
        // what the number is ("Calendar, 2 events today").
        const said = b.classList.contains('space-nav-place') && b.getAttribute('aria-label');
        if (said && words) { if (b.dataset.tip !== said) b.dataset.tip = said; b.dataset.navTip = ''; continue; }
        if (!words) continue;
        if (b.dataset.tip !== words) b.dataset.tip = words;
        b.dataset.navTip = '';
      } else if (ours) {
        delete b.dataset.tip;
        delete b.dataset.navTip;
        if ('navTitle' in b.dataset) { b.setAttribute('title', b.dataset.navTitle); delete b.dataset.navTitle; }
      }
    }
  }
  const retitled = typeof doc.defaultView?.MutationObserver === 'function'
    ? new doc.defaultView.MutationObserver(() => { if (foldedNow()) nameRows(); })
    : null;

  function paintFold() {
    const words = foldWords(folded);
    foldButton.setAttribute('aria-expanded', String(!folded));
    foldButton.setAttribute('aria-label', words);
    foldButton.dataset.tip = words;
    foldButton.querySelector('i').className = `fa-solid fa-angles-${folded ? 'right' : 'left'} fa-fw`;
  }

  // Fold or open; tells the page when it changed (the canvas fits the new width).
  function setFolded(on, { tell = true } = {}) {
    const next = Boolean(on);
    const changed = next !== folded;
    folded = next;
    paintNow();
    if (changed && tell) onFold?.(folded);
  }
  // The look for the state now: folded only wider than a phone (a drawer is never folded).
  function paintNow() {
    el.classList.toggle('space-nav-folded', foldedNow());
    for (const ul of [...lists, current.firstElementChild, temporaryEl.firstElementChild].filter(Boolean)) ul.classList.toggle('is-folded', foldedNow());
    el.classList.toggle('space-nav-drawer', drawer);
    paintFold();
    paintFind();
    paintOrder();
    nameRows();
    if (retitled) {
      retitled.disconnect();
      if (foldedNow()) retitled.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['title', 'aria-label'], characterData: true });
    }
  }
  // The phone drawer (step 5): on, the nav is drawn open whatever the fold; off, the fold is back as it was. Writes nothing and
  // tells the page of no fold (the canvas's width does not change by it).
  function setDrawer(on) {
    const next = Boolean(on);
    if (next === drawer) return;
    drawer = next;
    paintNow();
  }

  // With no choice kept the width decides, now and as the window crosses 1200px or a phone's width.
  function followWidth() {
    if (choice() === null) setFolded(narrow());
  }
  // Listen to the width of the window the nav is in now; the first call, and a move to another window, set the start.
  function watch(view = doc.defaultView) {
    const v = view || doc.defaultView;
    if (!v?.matchMedia || v === queryView) return;
    const first = !queryView;
    query?.removeEventListener?.('change', followWidth);
    queryView = v;
    query = v.matchMedia(NAV_FOLD_QUERY);
    query.addEventListener?.('change', followWidth);
    setFolded(navFolded({ choice: choice(), narrow: narrow() }), { tell: !first }); // the first is the start: nothing to fit yet
  }

  // The person's press: the choice is kept (the only write of the key), the nav follows, and the keyboard stays on the
  // button, which now says the opposite.
  foldButton.addEventListener('click', () => {
    const next = !folded;
    try { store()?.setItem(NAV_KEY, JSON.stringify({ folded: next })); } catch { /* private mode: not remembered */ }
    setFolded(next);
    foldButton.focus();
  });

  paintFold();
  watch(doc.defaultView);

  return { el, body, list, foot, addButton, foldButton, allButton, hold, setName, showAdd, showPlaces, showSpaces, focusCardMenu, say, setSpaceActions, setAllOpen, setFolded, setDrawer, isDrawer: () => drawer, isFolded: foldedNow, nameRows, watch };
}
