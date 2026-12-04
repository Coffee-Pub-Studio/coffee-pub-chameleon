// The left nav (documentation/plans/plan-left-nav-layout.md, decision 1, "The left nav", step 4): one drawn piece, under
// the top bar on the left of a space wider than a phone, from the top bar's foot to the window's foot, beside the status
// strip and the work area. From top to bottom:
//
//   1. the head: the space switcher (`space-switcher`, space.js: the space's icon, its name and a caret; its menu is the
//      shared switcher's: the spaces, New <space word>, Leave last);
//   2. the list, which scrolls inside the nav: the workspaces (`layout-tabs`, space.js: one row each in layoutTabs()
//      order, the faces and the chevron menu beside each; the one shown has aria-current="page" and the chosen fill),
//      under the workspace shown its modules (drawModules: navModules() rows, indented, the name and unread count; a press
//      brings that module's window into view and gives it focus, nothing else), then New workspace (a plus, and a
//      chevron for its menu: New workspace for everyone, Manage tabs);
//   3. a gap, then the foot, which stays put: Set up (owners, the admin and moderators; space.js places its element) and
//      the fold button (step 5).
//
// Folding (step 5, decisions 2 and 9): the fold button narrows the nav to the nav strip, 56px of icons
// (--space-nav-w-folded): the switcher as the space's icon, each workspace's icon (who is on it as a small count, not
// faces), New workspace's plus, Set up and the open button. The module rows, the chevrons and the names are not drawn;
// every control left names itself with the shared tooltip (data-tip, public/tooltip.js) as well as its aria-label, and a
// workspace's menu or New workspace's still opens on a right-click or Shift+F10. Where it starts: with no choice kept, the
// window's width decides (folded from 641 to 1200px, NAV_FOLD_QUERY) and keeps deciding as the window changes; a press on
// the fold or open button is a choice, kept in this browser for every space under one key (NAV_KEY, { folded }), and wins
// at every width from then on. Nothing else writes the key. The fold never reaches a phone: the nav is not drawn there.
//
// The phone drawer (step 6, "Phones"): on a phone this same element is what the menu button opens (space.js puts it in the top
// bar's menu, the registry's right zone, brand.js's panel): setDrawer(true) draws it there, the switcher at its top, the
// workspaces with the shown one's modules, New workspace, and in the foot Leave (showLeave: Leave was the tab bar's) in
// place of Set up and the fold button (Set up stays the menu's own entry there). A fold is never drawn in the drawer and the
// drawer never writes the key: the fold button is not there, and `space-nav-folded` is off while it is a drawer.
//
// The page owns what each control does (space.js: pressLayoutTab, openTabMenu, enterSetup, openNewWorkspace, leaveSpace); this
// piece owns the structure, its name and the rows it draws itself (the modules, New workspace, Leave). Its folded 56px strip (step 5) is a class on `el` (`space-nav-folded`):
// every row is an icon and a name, so a fold hides the names and keeps the icons. The page is told of a fold (onFold) so
// the canvas fits the width it gained or lost (space.js: canvas.resized and applyLayout, the resize's own path). Colours are the theme's tokens
// (style.css, "the left nav"). Its code name is `space-nav`, its word "left nav", never "rail" (the chat column's fold
// is the rail).

// The nav's accessible name: "<space's name> and workspaces". Pure, for check-nav.
export function spaceNavLabel(name) {
  const n = String(name || '').trim();
  return n ? `${n} and workspaces` : 'Workspaces';
}

// The module rows under the workspace shown: navModules()'s rows (public/primary-nav.js) that are open in it. A row only
// brings its module into view (it opens, closes and moves nothing: the plan's lean), so a module that is not open has
// no row. Pure, for check-nav.
export function navModuleRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && r.open);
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

// The fold button's words: what pressing it does. Pure, for check-nav.
export function foldWords(folded) {
  return folded ? 'Expand the left nav' : 'Collapse the left nav';
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createSpaceNav({ doc = document, onModule = null, onNew = null, onNewMenu = null, onFold = null, onLeave = null } = {}) {
  const el = doc.createElement('nav');
  el.className = 'space-nav';
  el.id = 'space-nav';
  el.setAttribute('aria-label', spaceNavLabel(''));
  el.hidden = true;
  el.innerHTML = `
    <div class="space-nav-head"></div>
    <div class="space-nav-list">
      <div class="space-nav-new" hidden>
        <button type="button" class="core-link space-nav-row" id="space-nav-new" data-tip="New workspace" aria-label="New workspace"><i class="fa-solid fa-plus fa-fw" aria-hidden="true"></i><span class="core-label">New workspace</span></button>
        <button type="button" class="layout-tab-menu space-nav-new-menu" id="space-nav-new-menu" data-tip="More for workspaces" aria-label="More for workspaces" aria-haspopup="menu" aria-expanded="false"><i class="fa-solid fa-chevron-down fa-fw" aria-hidden="true"></i></button>
      </div>
    </div>
    <div class="space-nav-foot">
      <button type="button" class="core-link space-nav-row space-nav-leave" id="space-nav-leave" hidden><i class="fa-solid fa-right-from-bracket fa-fw" aria-hidden="true"></i><span class="core-label"></span></button>
      <button type="button" class="space-nav-fold" id="space-nav-fold" aria-controls="space-nav"><i class="fa-solid fa-fw" aria-hidden="true"></i></button>
    </div>`;
  const head = el.querySelector('.space-nav-head');
  const list = el.querySelector('.space-nav-list');
  const foot = el.querySelector('.space-nav-foot');
  const newRow = el.querySelector('.space-nav-new');
  const newButton = newRow.querySelector('#space-nav-new');
  const newMenu = newRow.querySelector('#space-nav-new-menu');
  const foldButton = el.querySelector('#space-nav-fold');
  const leaveButton = el.querySelector('#space-nav-leave');
  leaveButton.addEventListener('click', () => onLeave?.(leaveButton));
  newButton.addEventListener('click', () => onNew?.(newButton));
  newMenu.addEventListener('click', () => onNewMenu?.(newMenu));
  // Right-click, the menu key (Shift+F10) or a long press: New workspace's menu, as its chevron opens it (the folded nav
  // draws no chevron, so this is how Manage tabs is reached there).
  newButton.addEventListener('contextmenu', (event) => {
    if (!onNewMenu) return;
    event.preventDefault();
    onNewMenu(newButton);
  });

  // The modules of the workspace shown: one group, placed right after that workspace's row (its faces, chevron and
  // Modified mark), so the list reads in order for the keyboard and a screen reader.
  const modules = doc.createElement('div');
  modules.className = 'space-nav-modules';
  modules.setAttribute('role', 'group');
  modules.hidden = true;
  modules.addEventListener('click', (event) => {
    const b = event.target.closest('[data-nav-module]');
    if (b) onModule?.(b.dataset.navModule, b);
  });
  let modulesDrawn = '';

  // The elements the page owns, each in its slot: the switcher in the head, the workspaces list first in the list, Set up
  // in the foot. Moved only when out of place, so focus and listeners stay.
  function hold({ switcher = null, workspaces = null, setup = null } = {}) {
    if (switcher && switcher.parentNode !== head) head.append(switcher);
    if (workspaces && workspaces.parentNode !== list) list.insertBefore(workspaces, newRow);
    if (setup && setup.parentNode !== foot) foot.prepend(setup);
  }

  function setName(name) {
    el.setAttribute('aria-label', spaceNavLabel(name));
  }

  // `rows`: navModules() for the workspace shown; `after`: the last element of that workspace's row in the workspaces
  // list (null: none shown, the group goes). `label`: the workspace's name, for the group's name.
  function drawModules(rows, { after = null, label = '' } = {}) {
    const shown = after ? navModuleRows(rows) : [];
    const key = JSON.stringify([label, shown.map((r) => [r.id, r.label, r.unread, r.current])]);
    if (key !== modulesDrawn) {
      modulesDrawn = key;
      const had = doc.activeElement && modules.contains(doc.activeElement) ? doc.activeElement.dataset.navModule : null;
      modules.innerHTML = shown.map((r) => {
        const said = r.unread ? `${r.label}, ${r.unread} new` : r.label;
        const badge = r.unread ? `<span class="sdk-badge" aria-hidden="true">${r.unread > 9 ? '9+' : r.unread}</span>` : '';
        return `<button type="button" class="core-link space-nav-row space-nav-module" data-nav-module="${esc(r.id)}" aria-label="${esc(said)}"><span class="core-label">${esc(r.label)}</span>${badge}</button>`;
      }).join('');
      modules.setAttribute('aria-label', label ? `${label}: open` : 'Open');
      if (had) modules.querySelector(`[data-nav-module="${CSS.escape(had)}"]`)?.focus();
    }
    modules.hidden = !shown.length;
    if (!shown.length) { if (modules.isConnected) modules.remove(); return; }
    if (after && after.nextSibling !== modules) after.after(modules);
  }

  // New workspace: shown for anyone who may make one (never a guest or an agent); `full` greys it (the limit is reached)
  // and says why on hover; its press then opens the row's menu, where the greyed entry says it too.
  function showNew({ shown = false, full = false, hint = '' } = {}) {
    newRow.hidden = !shown;
    newButton.setAttribute('aria-disabled', String(Boolean(full)));
    newButton.dataset.tip = full && hint ? hint : 'New workspace';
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

  return { el, head, list, foot, modules, newButton, newMenu, foldButton, leaveButton, hold, setName, drawModules, showNew, showLeave, setFolded, setDrawer, isDrawer: () => drawer, isFolded: foldedNow, nameRows, watch };
}
