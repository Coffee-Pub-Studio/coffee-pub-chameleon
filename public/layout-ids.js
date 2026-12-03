// How a page reads the workspaces that can be tabs (documentation/plans/plan-shared-workspaces.md, decisions 1, 2 and 13). The
// host owns none: a module's workspace is the module's own (`surfaces.workspace` in its module.json; the Conference's is on its
// built-in entry), and a shared workspace is a layout for everyone. So no module and no workspace is named in this file: a space
// page reads them from the server (GET /api/spaces/:id/layouts, `system`, `shared` and `bar`), and the template editors from
// the modules they already list (`workspacesOf`) and the template's own shared workspaces. Set up's Layout tab
// (space-setup.js), a template's tab list (tab-list.js), the tab bar (primary-nav.js) and what a visit opens (opens-with.js)
// read this file and keep no list of their own. The server's side is declaredWorkspaces in server/module-workspaces.js. No
// imports: pages and check scripts can load it alone.

// What a module's workspace id looks like (a module's own id), and what a shared workspace's id looks like (`l` and six characters).
export const WORKSPACE_ID = /^[a-z][a-z0-9-]{1,31}$/;
export const isSavedLayoutId = (id) => typeof id === 'string' && /^l[a-z0-9]{6}$/.test(id);

// The workspaces a list of modules declares, [{ id, name, icon }] in id order, the way the server lists them. A module is
// { id, name, icon, workspace? } or an installed module's manifest ({ ..., surfaces: { workspace } }); `workspace` is the
// declaration { name?, icon? }, the name and icon the module's own when it leaves them out.
export function workspacesOf(list) {
  const found = new Map();
  for (const m of Array.isArray(list) ? list : []) {
    const w = m && (m.workspace || (m.surfaces && m.surfaces.workspace));
    if (!w || typeof m.id !== 'string' || !WORKSPACE_ID.test(m.id) || found.has(m.id)) continue;
    found.set(m.id, { id: m.id, name: String(w.name || m.name || m.id), icon: String(w.icon || m.icon || 'puzzle-piece') });
  }
  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id));
}
