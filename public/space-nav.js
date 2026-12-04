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
//   3. a gap, then the foot, which stays put: Set up (owners, the admin and moderators; space.js places its element).
//
// The page owns what each control does (space.js: pressLayoutTab, openTabMenu, enterSetup, openNewWorkspace); this piece
// owns the structure, its name and the rows it draws itself (the modules, New workspace). The same piece is what the
// phone's menu drawer will draw (step 6), and its folded 56px strip (step 5) is a class on `el` (`space-nav-folded`):
// every row is an icon and a name, so a fold hides the names and keeps the icons. Colours are the theme's tokens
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

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createSpaceNav({ doc = document, onModule = null, onNew = null, onNewMenu = null } = {}) {
  const el = doc.createElement('nav');
  el.className = 'space-nav';
  el.id = 'space-nav';
  el.setAttribute('aria-label', spaceNavLabel(''));
  el.hidden = true;
  el.innerHTML = `
    <div class="space-nav-head"></div>
    <div class="space-nav-list">
      <div class="space-nav-new" hidden>
        <button type="button" class="core-link space-nav-row" id="space-nav-new" data-tip="New workspace"><i class="fa-solid fa-plus fa-fw" aria-hidden="true"></i><span class="core-label">New workspace</span></button>
        <button type="button" class="layout-tab-menu space-nav-new-menu" id="space-nav-new-menu" data-tip="More for workspaces" aria-label="More for workspaces" aria-haspopup="menu" aria-expanded="false"><i class="fa-solid fa-chevron-down fa-fw" aria-hidden="true"></i></button>
      </div>
    </div>
    <div class="space-nav-foot"></div>`;
  const head = el.querySelector('.space-nav-head');
  const list = el.querySelector('.space-nav-list');
  const foot = el.querySelector('.space-nav-foot');
  const newRow = el.querySelector('.space-nav-new');
  const newButton = newRow.querySelector('#space-nav-new');
  const newMenu = newRow.querySelector('#space-nav-new-menu');
  newButton.addEventListener('click', () => onNew?.(newButton));
  newMenu.addEventListener('click', () => onNewMenu?.(newMenu));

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

  return { el, head, list, foot, modules, newButton, newMenu, hold, setName, drawModules, showNew };
}
