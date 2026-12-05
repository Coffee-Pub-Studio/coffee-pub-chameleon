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

export function createSpaceNav({ doc = document, onAdd = null, onFold = null, onLeave = null } = {}) {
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
    for (const b of el.querySelectorAll('button')) {
      const ours = 'navTip' in b.dataset;
      if (foldedNow()) {
        if (b.hasAttribute('data-tip') && !ours) continue;
        if (b.hasAttribute('title')) { b.dataset.navTitle = b.getAttribute('title'); b.removeAttribute('title'); }
        const words = b.querySelector('.core-label, .crumb-label')?.textContent.trim() || b.dataset.navTitle || b.getAttribute('aria-label');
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

  return { el, head, list, foot, addButton, foldButton, leaveButton, hold, setName, showAdd, showLeave, setFolded, setDrawer, isDrawer: () => drawer, isFolded: foldedNow, nameRows, watch };
}
