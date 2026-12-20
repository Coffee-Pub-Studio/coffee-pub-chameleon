// The left nav (documentation/plans/plan-left-nav-layout.md, decision 1, "The left nav", step 4): one drawn piece, under
// the top bar on the left of a space wider than a phone, from the top bar's foot to the window's foot, beside the status
// strip and the work area. From top to bottom:
//
//   1. the head: the space switcher (`space-switcher`, space.js: the space's icon, its name and a caret; its menu is the
//      shared switcher's: the spaces, New <space word>, Leave last);
//   2. the list, which scrolls inside the nav: the workspaces (`layout-tabs`, space.js: one row each in layoutTabs()
//      order, the faces and the caret menu beside each; the one shown has aria-current="page" and the chosen fill). There
//      are no module rows: what a workspace holds is not something to press in the nav (Thomas, 2026-12-04), and no New
//      workspace row: a press there made a workspace by accident (Thomas, 2026-12-04);
//   3. a gap, then the foot, which stays put: the fold button (step 5) at its start, then the plus (a menu button: New
//      workspace, New workspace for everyone, Manage tabs; it opens the menu and makes nothing on a press), then Set up
//      (owners, the admin and moderators; space.js places its element), named Configuration.
//
// Folding (step 5, decisions 2 and 9): the fold button narrows the nav to the nav strip, 56px of icons
// (--space-nav-w-folded): the switcher as the space's icon, each workspace's icon (who is on it as a small count, not
// faces), then the open button, the plus and Set up in the foot. The carets and the names are not drawn;
// every control left names itself with the shared tooltip (data-tip, public/tooltip.js) as well as its aria-label, and a
// workspace's menu still opens on a right-click or Shift+F10, as the plus's does. Where it starts: with no choice kept, the
// window's width decides (folded from 641 to 1200px, NAV_FOLD_QUERY) and keeps deciding as the window changes; a press on
// the fold or open button is a choice, kept in this browser for every space under one key (NAV_KEY, { folded }), and wins
// at every width from then on. Nothing else writes the key. The fold never reaches a phone: the nav is not drawn there.
//
// The phone drawer (step 6, "Phones"): on a phone this same element is what the menu button opens (space.js puts it in the top
// bar's menu, the registry's right zone, brand.js's panel): setDrawer(true) draws it there, the switcher at its top, the
// workspaces, and in the foot the plus and Leave (showLeave: Leave was the tab bar's) in
// place of Set up and the fold button (Set up stays the menu's own entry there). A fold is never drawn in the drawer and the
// drawer never writes the key: the fold button is not there, and `space-nav-folded` is off while it is a drawer.
//
// The one left column (documentation/plans/plan-top-level-models.md, Model 6; Thomas, 2026-12-20): the same piece is drawn on
// every page a signed-in person works from (Home, the Calendar, To-do and Map pages, a space), and grows two parts above the
// head. First "your places" (showPlaces: Today, then the destinations the person keeps on, each a link with a count where
// their Today read gives one), fixed at the top; then the project's heading (showProject: the space word, and a mark when
// other spaces need the person). The head and the list below are the project's: a space's own switcher and workspaces where
// the page holds them (hold), else, with no space open, the column's own switcher, "Choose a <space>" (showChooser). Nothing
// swaps on entering a space; only the highlighted row moves. The data side (what the places, counts and rows are) is
// public/left-column.js's; this piece draws them.
//
// The page owns what each control does (space.js: pressLayoutTab, openTabMenu, enterSetup, openNewWorkspaceMenu, leaveSpace); this
// piece owns the structure, its name and the controls it draws itself (the fold, the plus, Leave). Its folded 56px strip (step 5) is a class on `el` (`space-nav-folded`):
// every row is an icon and a name, so a fold hides the names and keeps the icons. The page is told of a fold (onFold) so
// the canvas fits the width it gained or lost (space.js: canvas.resized and applyLayout, the resize's own path). Colours are the theme's tokens
// (style.css, "the left nav"). Its code name is `space-nav`, its word "left nav", never "rail" (the chat column's fold
// is the rail).

// The nav's accessible name: "<space's name> and workspaces". Pure, for check-nav.
export function spaceNavLabel(name) {
  const n = String(name || '').trim();
  return n ? `${n} and workspaces` : 'Workspaces';
}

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

// The menu caret: the one small filled triangle that says "this opens a menu". The space switcher's and each workspace
// row's draw it from here, so they stay one family (a chevron means expand or collapse, never a
// menu). `extra` is the control's own class (space-switcher-caret, ...). Pure, for check-nav.
export const MENU_CARET_CLASSES = 'fa-solid fa-caret-down fa-fw';
export function menuCaretHtml(extra = '') {
  return `<i class="${MENU_CARET_CLASSES}${extra ? ` ${extra}` : ''}" aria-hidden="true"></i>`;
}

// The fold button's words: what pressing it does. Pure, for check-nav.
export function foldWords(folded) {
  return folded ? 'Expand the left nav' : 'Collapse the left nav';
}

// Your places (Model 6; Thomas, 2026-12-20): Today is always on (it is the person's dashboard, Home); of the environment's
// destinations Calendar and To-do are on until the person turns them off, Map and any other are off until they turn it on.
// The person chooses on their profile (Look, "Left column"), kept in this browser as the fold is: { <destination id>: true |
// false }, written only by that choice. Pure, for check-left-column.
export const PLACES_KEY = 'app.columnPlaces';
export const PLACES_ON_FIRST = ['calendar', 'todo'];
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

// Your places, in their order (Model 6: Today, Calendar, To-do, Map): Today always, then each destination GET /api/destinations
// lists for this person (`destinations`: [{ id, name, icon, href }], so only places they may read) that is on (`choice`,
// placeOn), the known ones in this order and any other after them. `needs`: how many rows of Today's read need the person
// (Today's count; null while it is not read). `current`: the place whose page shows ('today', a destination's id, or '').
// Pure, for check-left-column.
const PLACE_ORDER = ['today', 'calendar', 'todo', 'map'];
export function columnPlaces({ destinations = [], needs = null, current = '', choice = {} } = {}) {
  const out = [{ id: 'today', icon: 'sun', label: 'Today', href: '/', count: Number.isInteger(needs) && needs > 0 ? needs : 0 }];
  for (const d of Array.isArray(destinations) ? destinations : []) {
    if (!d || typeof d.id !== 'string' || !/^[a-z][a-z0-9-]{1,31}$/.test(d.id) || d.id === 'today' || !placeOn(d.id, choice)) continue;
    if (typeof d.href !== 'string' || !/^\/[a-z][a-z0-9-]*$/.test(d.href) || out.some((p) => p.id === d.id)) continue;
    out.push({ id: d.id, icon: /^[a-z0-9-]{1,40}$/.test(d.icon || '') ? d.icon : 'puzzle-piece', label: String(d.name || d.id).trim().slice(0, 40) || d.id, href: d.href, count: 0 });
  }
  const rank = (p) => { const i = PLACE_ORDER.indexOf(p.id); return i < 0 ? PLACE_ORDER.length : i; };
  return out.map((p, i) => ({ ...p, at: i })).sort((x, y) => rank(x) - rank(y) || x.at - y.at)
    .map(({ at, ...p }) => ({ ...p, current: p.id === current }));
}

// The mark beside the project's heading (Model 6, choice 3): how many of the person's spaces need them, from Today's `spaces`
// rows (`needs` on each), never counting the one open. '' with none: "1 other needs you", "2 other need you". Pure.
export function otherNeedWords(rows = [], openId = '') {
  const n = (Array.isArray(rows) ? rows : []).filter((r) => r && r.id !== openId && Number(r.needs) > 0).length;
  if (!n) return '';
  return n === 1 ? '1 other needs you' : `${n} other need you`;
}

export function createSpaceNav({ doc = document, onAdd = null, onFold = null, onLeave = null, onPlace = null, onPick = null } = {}) {
  const el = doc.createElement('nav');
  el.className = 'space-nav';
  el.id = 'space-nav';
  el.setAttribute('aria-label', spaceNavLabel(''));
  el.hidden = true;
  el.innerHTML = `
    <div class="space-nav-head"></div>
    <div class="space-nav-list"></div>
    <div class="space-nav-foot">
      <button type="button" class="space-nav-fold" id="space-nav-fold" aria-controls="space-nav"><i class="fa-solid fa-fw" aria-hidden="true"></i></button>
      <button type="button" class="space-nav-add" id="space-nav-add" data-tip="New workspace" aria-label="New workspace" aria-haspopup="menu" aria-expanded="false" hidden><i class="fa-solid fa-plus fa-fw" aria-hidden="true"></i></button>
      <button type="button" class="core-link space-nav-row space-nav-leave" id="space-nav-leave" hidden><i class="fa-solid fa-right-from-bracket fa-fw" aria-hidden="true"></i><span class="core-label"></span></button>
    </div>`;
  const head = el.querySelector('.space-nav-head');
  const list = el.querySelector('.space-nav-list');
  const foot = el.querySelector('.space-nav-foot');
  const addButton = el.querySelector('#space-nav-add');
  const foldButton = el.querySelector('#space-nav-fold');
  const leaveButton = el.querySelector('#space-nav-leave');
  leaveButton.addEventListener('click', () => onLeave?.(leaveButton));

  // Your places (Model 6), first, then the project's heading, both above the head. Each place is a link (its page's address), so
  // a new tab works; a page that opens it another way (the space page, over a call) takes the press through onPlace.
  const places = doc.createElement('div');
  places.className = 'space-nav-places';
  places.setAttribute('role', 'group');
  places.setAttribute('aria-label', 'Your places');
  places.hidden = true;
  const project = doc.createElement('div');
  project.className = 'space-nav-project';
  project.hidden = true;
  project.innerHTML = '<span class="space-nav-project-word"></span><span class="space-nav-mark" hidden></span>';
  el.prepend(places, project);
  places.addEventListener('click', (event) => {
    const a = event.target.closest('a[data-place]');
    if (!a || !onPlace || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (onPlace(a.dataset.place, a.getAttribute('href'), a) === true) event.preventDefault();
  });
  // The column's own switcher, for a page with no space open (Model 6, Thomas 2026-12-20: Today, Calendar, To-do and Map are the
  // person's own, and they opt into a space with it): "Choose a <space>", the space switcher's look (the same classes, so it is
  // the same band); its menu is the shared switcher's (onPick).
  const pickWrap = doc.createElement('span');
  pickWrap.className = 'space-switcher space-nav-pick';
  pickWrap.hidden = true;
  pickWrap.innerHTML = `<button type="button" class="core-link space-switcher-button" id="space-nav-pick" aria-haspopup="menu" aria-expanded="false"><i class="fa-solid fa-folder-open fa-fw" aria-hidden="true"></i><span class="crumb-label"></span>${menuCaretHtml('space-switcher-caret')}</button>`;
  const pickButton = pickWrap.querySelector('button');
  pickButton.addEventListener('click', () => onPick?.(pickButton));
  head.append(pickWrap);
  // The plus opens the menu and nothing else: it never makes a workspace on a press (the entries do). Right-click, the menu key
  // (Shift+F10) and a long press open the same menu from the same button, so there is one place for it.
  addButton.addEventListener('click', () => onAdd?.(addButton));
  addButton.addEventListener('contextmenu', (event) => {
    if (!onAdd) return;
    event.preventDefault();
    onAdd(addButton);
  });

  // The elements the page owns, each in its slot: the switcher in the head, the workspaces list first in the list, Set up
  // last in the foot, after the fold button (the fold at the foot's start, Set up filling the rest; folded, the fold above
  // Set up). Moved only when out of place, so focus and listeners stay.
  function hold({ switcher = null, workspaces = null, setup = null } = {}) {
    if (switcher && switcher.parentNode !== head) head.append(switcher);
    if (workspaces && workspaces.parentNode !== list) list.append(workspaces);
    if (setup && setup.parentNode !== foot) foot.append(setup);
  }

  function setName(name) {
    el.setAttribute('aria-label', spaceNavLabel(name));
  }

  // The plus: shown for anyone who may make a workspace (never a guest or an agent). At the limit (`full`) its tooltip says
  // why; its press still opens the menu, where the greyed entry says it too.
  function showAdd({ shown = false, full = false, hint = '' } = {}) {
    addButton.hidden = !shown;
    addButton.dataset.tip = full && hint ? hint : 'New workspace';
  }

  // Leave, in the drawer only (the wide nav's Leave is the switcher's last entry): "Leave <space word>".
  function showLeave({ shown = false, label = 'Leave' } = {}) {
    leaveButton.hidden = !(shown && drawer);
    leaveButton.querySelector('.core-label').textContent = label;
  }

  // Your places: [{ id, icon, label, href, count, current }] (columnPlaces). None, or a page that has none: the part is not drawn.
  let placesDrawn = '';
  function showPlaces(list = []) {
    const rows = Array.isArray(list) ? list : [];
    places.hidden = !rows.length;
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
        const c = doc.createElement('span');
        c.className = 'space-nav-count';
        c.textContent = p.count > 99 ? '99+' : String(p.count);
        a.append(c);
        a.setAttribute('aria-label', `${p.label}, ${p.count} need${p.count === 1 ? 's' : ''} you`);
      }
      return a;
    }));
    if (had) places.querySelector(`a[data-place="${had}"]`)?.focus();
    nameRows();
  }
  // The project's heading: the space word, and the mark when other spaces need the person ('' for none).
  function showProject({ shown = false, word = '', mark = '' } = {}) {
    project.hidden = !shown;
    project.querySelector('.space-nav-project-word').textContent = word;
    const m = project.querySelector('.space-nav-mark');
    m.textContent = mark;
    m.hidden = !mark;
  }
  // No space open (Home, the Calendar, To-do and Map pages): the column's own switcher ("Choose a <space>") in the head, and the
  // page's own switcher and workspaces, if it holds any, not drawn (CSS, .space-nav-idle). `on: false`: the page's are shown.
  function showChooser({ on = false, label = '' } = {}) {
    el.classList.toggle('space-nav-idle', on);
    pickWrap.hidden = !on;
    if (!on) return;
    pickButton.querySelector('.crumb-label').textContent = label;
    pickButton.title = label;
    pickButton.setAttribute('aria-label', label);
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
        // A place's count goes with its name in the strip, where the count is a dot on its icon.
        const count = b.querySelector(':scope > .space-nav-count')?.textContent;
        if (count && words) { const said = `${words} (${count})`; if (b.dataset.tip !== said) b.dataset.tip = said; b.dataset.navTip = ''; continue; }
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
    el.classList.toggle('space-nav-drawer', drawer);
    paintFold();
    nameRows();
    if (retitled) {
      retitled.disconnect();
      if (foldedNow()) retitled.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['title', 'aria-label'], characterData: true });
    }
  }
  // The phone drawer (step 6): on, the nav is drawn open whatever the fold, with Leave in its foot; off, the fold is back as
  // it was. Writes nothing and tells the page of no fold (the canvas's width does not change by it).
  function setDrawer(on) {
    const next = Boolean(on);
    if (next === drawer) return;
    drawer = next;
    if (!drawer) leaveButton.hidden = true;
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

  return { el, head, list, foot, addButton, foldButton, leaveButton, pickButton, hold, setName, showAdd, showLeave, showPlaces, showProject, showChooser, setFolded, setDrawer, isDrawer: () => drawer, isFolded: foldedNow, nameRows, watch };
}
