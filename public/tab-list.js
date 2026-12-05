// A template's tab list (plan-template-tab-list.md; plan-shared-workspaces.md, step 6): one row per workspace in the order a new
// space shows them, each with a Show check, Move up and Move down. A row is a module's workspace (the Conference's too) or one of
// the template's shared workspaces. The rows are Set up's Tabs in the bar rows (space-setup.js, the Layout tab: the same classes
// and markup, without its Opens first radio): the first shown row is the one that opens first, so it carries the mark. The list
// lives in the page: a move reorders the rows, and `readTabList` reads them back as the template's `workspace.tabs`,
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
// The row that opens first: the first one shown.
const firstOf = (rows) => (rows.find((r) => r.show) || {}).id;
const mark = '<span class="sdk-status" data-tone="ok" data-tab-first>Opens first</span>';

function rowHtml(r, known, { first, top, bottom }) {
  const name = e(nameIn(known, r.id));
  return `<li class="setup-layout-row" data-tab-id="${e(r.id)}">
        <div class="setup-layout-head"><i class="fa-solid fa-${e(iconIn(known, r.id))} fa-fw" aria-hidden="true"></i><span class="setup-layout-name" data-tab-name>${name}</span>${first ? mark : ''}
          <span class="setup-layout-move"><button type="button" class="btn btn-small" data-tab-move="up" aria-label="Move ${name} up"${top ? ' disabled' : ''}><i class="fa-solid fa-arrow-up" aria-hidden="true"></i> Move up</button><button type="button" class="btn btn-small" data-tab-move="down" aria-label="Move ${name} down"${bottom ? ' disabled' : ''}><i class="fa-solid fa-arrow-down" aria-hidden="true"></i> Move down</button></span></div>
        <div class="setup-layout-controls">
          <label class="sdk-choice-row setup-layout-show"><span class="sdk-choice-text"><span class="sdk-choice-label">Show in the bar</span></span><input type="checkbox" class="sdk-switch" role="switch" data-tab-show aria-label="Show ${name} in the bar"${r.show ? ' checked' : ''}></label>
        </div></li>`;
}

// The list as markup. Read only: names in order, hidden ones said, the first one marked, no controls.
export function tabListHtml(tabs, { editable, workspaces = [], shared = [], listed = null }) {
  const known = KNOWN(listedWorkspaces(workspaces, listed), shared);
  const rows = tabRows(tabs, workspaces, shared, listed);
  const first = firstOf(rows);
  if (!editable) {
    return `<ol class="tp-phase-list" data-tab-read>${rows.map((r) => `<li>${e(nameIn(known, r.id))}${r.show ? '' : ' <span class="hint">(hidden)</span>'}${r.id === first ? ` ${mark}` : ''}</li>`).join('')}</ol>`;
  }
  const items = rows.map((r, i) => rowHtml(r, known, { first: r.id === first, top: i === 0, bottom: i === rows.length - 1 })).join('');
  return `<ul class="setup-layout-rows" data-tab-list data-tab-default="${e(known.map((k) => k.id).join(' '))}">${items}</ul><p class="visually-hidden" data-tab-live role="status" aria-live="polite"></p>`;
}

// What the rows say now, the first shown one marked and the ends' buttons off. Called after every move or Show change.
function settle(list) {
  const items = [...list.querySelectorAll('[data-tab-id]')];
  const first = items.find((li) => li.querySelector('[data-tab-show]').checked);
  items.forEach((li, i) => {
    li.querySelector('[data-tab-move="up"]').disabled = i === 0;
    li.querySelector('[data-tab-move="down"]').disabled = i === items.length - 1;
    const has = li.querySelector('[data-tab-first]');
    if (li === first && !has) li.querySelector('.setup-layout-move').insertAdjacentHTML('beforebegin', mark);
    else if (li !== first && has) has.remove();
  });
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
      li.querySelector('[data-tab-show]').setAttribute('aria-label', `Show ${name} in the bar`);
    }
  }
  for (const k of known) {
    if (list.querySelector(`[data-tab-id="${CSS.escape(k.id)}"]`)) continue;
    list.insertAdjacentHTML('beforeend', rowHtml({ id: k.id, show: true }, known, { first: false, top: false, bottom: false }));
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
    list.insertAdjacentHTML('beforeend', rowHtml({ id: w.id, show: true }, known, { first: false, top: false, bottom: false }));
  }
  const sharedIds = String(list.dataset.tabDefault || '').split(' ').filter((id) => id.startsWith(SHARED));
  list.dataset.tabDefault = [...sharedIds, ...allowed.map((w) => w.id)].join(' ');
  settle(list);
}

// A press on a Move button anywhere under `root`: the row goes past its neighbour, the live region says where it is now,
// and the focus stays on the pressed button (the other one when that end has no further to go). True when it was one.
export function tabListClick(ev) {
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
// A change of a Show check anywhere under `root`; True when it was one.
export function tabListChange(ev) {
  if (!ev.target.matches || !ev.target.matches('[data-tab-show]')) return false;
  settle(ev.target.closest('[data-tab-list]'));
  return true;
}

// The rows as the template's `workspace.tabs`, in the order on the page (a shared row as { shared: <its name>, show }); null
// while they are the default (every workspace shown, in the default order), which a template says by leaving the list out.
// Null too with no list on the page (read only). The page draws a row only for a module the template lists (the server
// refuses a row that names another), so every row is read.
export function readTabList(root) {
  const items = [...root.querySelectorAll('[data-tab-id]')];
  if (!items.length) return null;
  const rows = items.map((li) => ({ id: li.dataset.tabId, show: li.querySelector('[data-tab-show]').checked, name: li.querySelector('[data-tab-name]')?.textContent || '' }));
  const standard = String(root.querySelector('[data-tab-list]')?.dataset.tabDefault || '').split(' ');
  if (rows.length === standard.length && rows.every((r, i) => r.show && r.id === standard[i])) return null;
  return rows.map((r) => (r.id.startsWith(SHARED) ? { shared: r.name.trim(), show: r.show } : { id: r.id, show: r.show }));
}
