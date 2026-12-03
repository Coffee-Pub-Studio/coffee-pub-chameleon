// The Workspace, the one layout the host owns (documentation/plans/plan-workspaces.md; plan-shared-workspaces.md, step 1), and
// how a page reads the workspaces modules declare. Every other tab is a module's own workspace (`surfaces.workspace` in its
// module.json; the Conference's is on its built-in entry), so no module is named in this file: a space page reads them from
// the server's list (GET /api/spaces/:id/layouts, `system`), and the template editors from the modules they already list
// (`workspacesOf`). Set up's Layouts section (space-setup.js), a template's tab list (tab-list.js), the tab bar (primary-nav.js)
// and what a visit opens (opens-with.js) read this file and keep no list of their own. The server's side is SYSTEM_IDS in
// server/layouts.js and declaredWorkspaces in server/module-workspaces.js. No imports: pages and check scripts can load it alone.
const LAYOUTS = Object.freeze([
  Object.freeze({ id: 'workspace', name: 'Workspace', icon: 'columns' })
]);

export const LAYOUT_IDS = Object.freeze(LAYOUTS.map((l) => l.id));
export const LAYOUT_NAMES = Object.freeze(Object.fromEntries(LAYOUTS.map((l) => [l.id, l.name])));
export const LAYOUT_ICONS = Object.freeze(Object.fromEntries(LAYOUTS.map((l) => [l.id, l.icon])));
// What a module's workspace id looks like (a module's own id), and what a layout for everyone's id looks like (`l` and six characters).
export const WORKSPACE_ID = /^[a-z][a-z0-9-]{1,31}$/;
export const isSavedLayoutId = (id) => typeof id === 'string' && /^l[a-z0-9]{6}$/.test(id);

// The workspaces a list of modules declares, [{ id, name, icon }] in id order, the way the server lists them. A module is
// { id, name, icon, workspace? } or an installed module's manifest ({ ..., surfaces: { workspace } }); `workspace` is the
// declaration { name?, icon? }, the name and icon the module's own when it leaves them out.
export function workspacesOf(list) {
  const found = new Map();
  for (const m of Array.isArray(list) ? list : []) {
    const w = m && (m.workspace || (m.surfaces && m.surfaces.workspace));
    if (!w || typeof m.id !== 'string' || !WORKSPACE_ID.test(m.id) || m.id === 'workspace' || found.has(m.id)) continue;
    found.set(m.id, { id: m.id, name: String(w.name || m.name || m.id), icon: String(w.icon || m.icon || 'puzzle-piece') });
  }
  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id));
}
