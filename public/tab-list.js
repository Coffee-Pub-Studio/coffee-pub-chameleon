// A template's tab list (plan-template-tab-list.md; plan-shared-workspaces.md, step 6): one row per workspace in the order a new
// space shows them, each with its pin (shown in the bar, or not) and two arrows. A row is a module's workspace (the Conference's
// too) or one of the template's shared workspaces. The rows are Set up's Tabs in the bar rows (space-setup.js, the Layout tab: the
// same classes and markup, drawn with the same pieces below): the first shown row is the first tab (plan-settings-cleanup.md,
// decision 12). The list lives in the page: a move reorders the rows, and `readTabList` reads them back as the template's `workspace.tabs`,
// [{ id, show } | { shared: <name>, show }]. Both template editors (the host console and Manage) draw and read it through here.
//
// A template's list names only the modules the template lists, and the Conference (the server refuses another): the editors draw a row
// for those and no more (`listed`, the template's modules). The host console's editor has the modules' list on the same page, so
// `syncModuleRows` adds a row when a module is ticked there and takes it away when it is not.
//
// A shared workspace's row is keyed by its card in the editor (`shared:<key>`, template-layout.js mountTemplateWorkspaces), not
// by its name, so renaming it keeps its place; its name is the row's text, read back as `shared`. `syncSharedRows` follows the
// cards: a new one's row comes at the end, shown; a removed one's goes; a renamed one's name follows.
import { escapeHtml } from '/brand.js';

const e = escapeHtml;
import { WORKSPACE_ID } from './layout-ids.js';
import { pinButtonHtml, moveButtonsHtml, setPin, isPinned } from './tab-row.js';

const SHARED = 'shared:';
// The Conference is a workspace tab whatever a template lists (server/templates.js: a tab row may name it, and a list that
// leaves it out gets it when the template offers it).
const ALWAYS = 'conference';
// The workspaces a template may have a row for, from `workspaces` ([{ id, name, icon }]): the ones its modules declare (`listed`,
// the template's `modules` object or a list of ids) and the Conference's. No `listed`: every one.
const idsOf = (listed) => (Array.isArray(listed) ? listed : listed && typeof listed === 'object' ? Object.keys(listed) : null);
export function listedWorkspaces(workspaces, listed = null) {
  const ids = idsOf(listed);
  return (Array.isArray(workspaces) ? workspaces : []).filter((w) => w && (!ids || w.id === ALWAYS || ids.includes(w.id)));
}
// The cards a template's `workspace.shared` starts with in its editor, [{ key, name, icon? }]: keyed `k0`, `k1` ... in their
// order, as template-layout.js mountTemplateWorkspaces keys them, so the list's markup can be drawn before the cards are mounted.
export function sharedCards(shared) {
  const list = (Array.isArray(shared) ? shared : []).filter((s) => s && typeof s === 'object');
  return list.map((s, i) => ({ key: `k${i}`, name: String(s.name || ''), ...(typeof s.icon === 'string' && s.icon ? { icon: s.icon } : {}) }));
}
const sharedId = (key) => `${SHARED}${key}`;
// The workspaces a row may name: the template's shared ones (`shared`, [{ key, name, icon? }], in their order), then each one
// the modules declare (`workspaces`, [{ id, name, icon }], from layout-ids.js workspacesOf over the modules the page lists), in
// the default order. A row a template names that is not in the list (a module this environment does not have on) keeps its
// place, shown by its id, when the template lists that module.
const KNOWN = (workspaces, shared) => [
  ...(Array.isArray(shared) ? shared : []).filter((s) => s && typeof s.key === 'string').map((s) => ({ id: sharedId(s.key), name: String(s.name || ''), icon: s.icon || 'columns' })),
  ...(Array.isArray(workspaces) ? workspaces : []).filter((w) => w && WORKSPACE_ID.test(w.id))
];
const nameIn = (known, id) => (known.find((k) => k.id === id) || {}).name || id;
const iconIn = (known, id) => (known.find((k) => k.id === id) || {}).icon || 'puzzle-piece';
export const tabName = (id, workspaces = [], shared = []) => nameIn(KNOWN(workspaces, shared), id);

// The rows a list draws, whole: the listed rows in their order (a `{ shared: <name> }` row read as its card's key), then every
// workspace it leaves out, hidden, in the default order, a shared one shown. No list is the default: every workspace shown, the
// shared ones first.
export function tabRows(tabs, workspaces = [], shared = [], listed = null) {
  const known = KNOWN(listedWorkspaces(workspaces, listed), shared);
  const ofList = idsOf(listed);
  const mayName = (id) => !ofList || id === ALWAYS || ofList.includes(id);
  const ids = known.map((k) => k.id);
  const byName = new Map((Array.isArray(shared) ? shared : []).map((s) => [String(s.name || '').toLowerCase(), sharedId(s.key)]));
  const seen = new Set();
  const rows = [];
  for (const r of Array.isArray(tabs) ? tabs : []) {
    if (!r || typeof r !== 'object') continue;
    const id = typeof r.shared === 'string' ? byName.get(r.shared.toLowerCase()) : r.id;
    if (typeof id !== 'string' || !(ids.includes(id) || (!id.startsWith(SHARED) && WORKSPACE_ID.test(id) && mayName(id))) || seen.has(id)) continue;
    seen.add(id);
    rows.push({ id, show: r.show === true });
  }
  if (!rows.length) return ids.map((id) => ({ id, show: true }));
  return [...rows, ...ids.filter((id) => !seen.has(id)).map((id) => ({ id, show: id.startsWith(SHARED) }))];
}
function rowHtml(r, known, { top, bottom }) {
  const name = e(nameIn(known, r.id));
  return `<li class="setup-layout-row" data-tab-id="${e(r.id)}">
        <div class="setup-layout-head"><i class="fa-solid fa-${e(iconIn(known, r.id))} fa-fw" aria-hidden="true"></i><span class="setup-layout-name" data-tab-name>${name}</span>
          <span class="setup-layout-move">${pinButtonHtml({ name, pinned: r.show, attr: 'data-tab-show' })}${moveButtonsHtml({ name, attr: 'data-tab-move', top, bottom })}</span></div></li>`;
}

// The list as markup. Read only: names in order, hidden ones said, no controls.
export function tabListHtml(tabs, { editable, workspaces = [], shared = [], listed = null }) {
  const known = KNOWN(listedWorkspaces(workspaces, listed), shared);
  const rows = tabRows(tabs, workspaces, shared, listed);
  if (!editable) {
    return `<ol class="tp-phase-list" data-tab-read>${rows.map((r) => `<li>${e(nameIn(known, r.id))}${r.show ? '' : ' <span class="hint">(hidden)</span>'}</li>`).join('')}</ol>`;
  }
  const items = rows.map((r, i) => rowHtml(r, known, { top: i === 0, bottom: i === rows.length - 1 })).join('');
  return `<ul class="setup-layout-rows" data-tab-list data-tab-default="${e(known.map((k) => k.id).join(' '))}">${items}</ul><p class="visually-hidden" data-tab-live role="status" aria-live="polite"></p>`;
}

// Opens on (plan-project-dashboard.md, "What a project opens with"): the Dashboard, else one of the list's shown rows, by name; the
// template's `opensOn`. Drawn above the list by both editors, inside the same `[data-opens-scope]`, and kept to the list's rows by
// syncOpensOn. A shared workspace's value is its row's key, so a rename keeps the choice.
const opensId = (opensOn, shared) => {
  if (typeof opensOn === 'string') return opensOn;
  const name = opensOn && typeof opensOn.shared === 'string' ? opensOn.shared.toLowerCase() : null;
  const card = name === null ? null : (Array.isArray(shared) ? shared : []).find((s) => String(s.name || '').toLowerCase() === name);
  return card ? sharedId(card.key) : 'dashboard';
};
const optionsHtml = (rows, value) => [['dashboard', 'Dashboard'], ...rows].map(([v, label]) => `<option value="${e(v)}"${v === value ? ' selected' : ''}>${e(label)}</option>`).join('');
export function opensOnHtml(opensOn, tabs, { editable, workspaces = [], shared = [], listed = null }) {
  const known = KNOWN(listedWorkspaces(workspaces, listed), shared);
  const rows = tabRows(tabs, workspaces, shared, listed).filter((r) => r.show).map((r) => [r.id, nameIn(known, r.id)]);
  const want = opensId(opensOn, shared);
  const value = rows.some(([id]) => id === want) ? want : 'dashboard';
  if (!editable) return `<dl class="tf-read"><div class="tf-line"><dt>Opens on</dt><dd>${e((rows.find(([id]) => id === value) || [, 'Dashboard'])[1])}</dd></div></dl>`;
  return `<label class="sdk-field"><span class="sdk-label">Opens on</span><select data-opens-on>${optionsHtml(rows, value)}</select><span class="sdk-hint">What people see first when they enter.</span><span class="sdk-hint" data-opens-note role="status"></span></label>`;
}
// The choices follow the rows: a new name, a new order, one unpinned or gone. The chosen one gone from the tabs: the Dashboard, and a
// line says so.
function syncOpensOn(list) {
  const scope = list.closest('[data-opens-scope]');
  const select = scope && scope.querySelector('[data-opens-on]');
  if (!select) return;
  const rows = [...list.querySelectorAll('[data-tab-id]')].filter((li) => isPinned(li.querySelector('[data-tab-show]'))).map((li) => [li.dataset.tabId, li.querySelector('[data-tab-name]').textContent]);
  const had = select.selectedOptions[0];
  const kept = !had || had.value === 'dashboard' || rows.some(([id]) => id === had.value);
  const note = scope.querySelector('[data-opens-note]');
  if (!kept) note.textContent = `${had.textContent} isn't in the tabs now, so it opens on the Dashboard.`;
  select.onchange = () => { note.textContent = ''; }; // picked again: the line has done its work
  select.innerHTML = optionsHtml(rows, kept && had ? had.value : 'dashboard');
}
// The field as the template's `opensOn`: null for the Dashboard (a template says it by leaving the key out), a module's id, or
// { shared: <its name> }; undefined with no field on the page (read only).
export function readOpensOn(root) {
  const select = root.querySelector('[data-opens-on]');
  if (!select) return undefined;
  if (select.value === 'dashboard') return null;
  return select.value.startsWith(SHARED) ? { shared: select.selectedOptions[0].textContent.trim() } : select.value;
}

// The ends' buttons off, and Opens on's choices. Called after every change to the rows.
function settle(list) {
  const items = [...list.querySelectorAll('[data-tab-id]')];
  items.forEach((li, i) => {
    li.querySelector('[data-tab-move="up"]').disabled = i === 0;
    li.querySelector('[data-tab-move="down"]').disabled = i === items.length - 1;
  });
  syncOpensOn(list);
}
export const settleTabList = (root) => { const list = root.querySelector('[data-tab-list]'); if (list) settle(list); };

// The shared rows follow the editor's cards (`shared`, [{ key, name, icon? }] in their order): a card with no row gets one at the
// end, shown; a row whose card is gone goes; each row's name is its card's. The default order (`data-tab-default`) follows too.
export function syncSharedRows(root, shared = []) {
  const list = root.querySelector('[data-tab-list]');
  if (!list) return;
  const entries = (Array.isArray(shared) ? shared : []).filter((s) => s && typeof s.key === 'string');
  const known = KNOWN([], entries);
  for (const li of [...list.querySelectorAll('[data-tab-id]')]) {
    const id = li.dataset.tabId;
    if (!id.startsWith(SHARED)) continue;
    if (!known.some((k) => k.id === id)) { li.remove(); continue; }
    const name = nameIn(known, id);
    const label = li.querySelector('[data-tab-name]');
    if (label.textContent !== name) {
      label.textContent = name;
      li.querySelector('[data-tab-move="up"]').setAttribute('aria-label', `Move ${name} up`);
      li.querySelector('[data-tab-move="down"]').setAttribute('aria-label', `Move ${name} down`);
      li.querySelector('[data-tab-show]').setAttribute('aria-label', `Pin ${name}`);
    }
  }
  for (const k of known) {
    if (list.querySelector(`[data-tab-id="${CSS.escape(k.id)}"]`)) continue;
    list.insertAdjacentHTML('beforeend', rowHtml({ id: k.id, show: true }, known, { top: false, bottom: false }));
  }
  const modules = String(list.dataset.tabDefault || '').split(' ').filter((id) => id && !id.startsWith(SHARED));
  list.dataset.tabDefault = [...known.map((k) => k.id), ...modules].join(' ');
  settle(list);
}

// The module rows follow the template's modules (the host console's editor, where they are ticked on the same page): a module
// that is ticked and has no row gets one at the end, shown; a row whose module is no longer ticked goes. `workspaces` is every
// workspace the page knows ([{ id, name, icon }]), `listed` the modules now ticked (a list of ids).
export function syncModuleRows(root, workspaces = [], listed = []) {
  const list = root.querySelector('[data-tab-list]');
  if (!list) return;
  const allowed = listedWorkspaces(workspaces, listed);
  const known = KNOWN(allowed, []);
  for (const li of [...list.querySelectorAll('[data-tab-id]')]) {
    const id = li.dataset.tabId;
    if (!id.startsWith(SHARED) && !allowed.some((w) => w.id === id)) li.remove();
  }
  for (const w of allowed) {
    if (list.querySelector(`[data-tab-id="${CSS.escape(w.id)}"]`)) continue;
    list.insertAdjacentHTML('beforeend', rowHtml({ id: w.id, show: true }, known, { top: false, bottom: false }));
  }
  const sharedIds = String(list.dataset.tabDefault || '').split(' ').filter((id) => id.startsWith(SHARED));
  list.dataset.tabDefault = [...sharedIds, ...allowed.map((w) => w.id)].join(' ');
  settle(list);
}

// A press on a pin or an arrow anywhere under `root`. A pin flips (pinned or not); an arrow moves the row past its neighbour,
// the live region says where it is now, and the focus stays on the pressed button (the other one when that end has no further
// to go). True when it was one.
export function tabListClick(ev) {
  const pin = ev.target.closest ? ev.target.closest('[data-tab-show]') : null;
  if (pin && !pin.disabled) {
    setPin(pin, !isPinned(pin));
    const live = pin.closest('[data-tab-list]')?.parentElement.querySelector('[data-tab-live]');
    syncOpensOn(pin.closest('[data-tab-list]'));
    if (live) live.textContent = `${pin.closest('[data-tab-id]').querySelector('[data-tab-name]').textContent}: ${isPinned(pin) ? 'pinned' : 'not pinned'}.`;
    return true;
  }
  const button = ev.target.closest ? ev.target.closest('[data-tab-move]') : null;
  if (!button || button.disabled) return false;
  const li = button.closest('[data-tab-id]');
  const list = li.parentElement;
  const down = button.dataset.tabMove === 'down';
  const other = down ? li.nextElementSibling : li.previousElementSibling;
  if (!other) return true;
  if (down) list.insertBefore(other, li);
  else list.insertBefore(li, other);
  settle(list);
  const place = [...list.children].indexOf(li) + 1;
  const live = list.parentElement.querySelector('[data-tab-live]');
  if (live) live.textContent = `${li.querySelector('[data-tab-name]').textContent} moved to position ${place}.`;
  (button.disabled ? li.querySelector('[data-tab-move]:not(:disabled)') : button)?.focus();
  return true;
}

// The rows as the template's `workspace.tabs`, in the order on the page (a shared row as { shared: <its name>, show }); null
// while they are the default (every workspace shown, in the default order), which a template says by leaving the list out.
// Null too with no list on the page (read only). The page draws a row only for a module the template lists (the server
// refuses a row that names another), so every row is read. `whole`: the rows even while they are the default (a template that
// names what it opens on names a row of its own list).
export function readTabList(root, { whole = false } = {}) {
  const items = [...root.querySelectorAll('[data-tab-id]')];
  if (!items.length) return null;
  const rows = items.map((li) => ({ id: li.dataset.tabId, show: isPinned(li.querySelector('[data-tab-show]')), name: li.querySelector('[data-tab-name]')?.textContent || '' }));
  const standard = String(root.querySelector('[data-tab-list]')?.dataset.tabDefault || '').split(' ');
  if (!whole && rows.length === standard.length && rows.every((r, i) => r.show && r.id === standard[i])) return null;
  return rows.map((r) => (r.id.startsWith(SHARED) ? { shared: r.name.trim(), show: r.show } : { id: r.id, show: r.show }));
}
