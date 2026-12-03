// Module workspaces (documentation/plans/plan-shared-workspaces.md, decision 2 and "The module workspace declaration"): a
// module declares its own workspace, `surfaces.workspace` in its module.json (checked by cleanManifest in server/modules.js),
// and it is a tab while the module is on. The built-in call module declares its in code, a `workspace` on its BUILTIN_MODULES
// entry (server/builtin-modules.js). The host names no module workspace: this file reads the declarations and nothing else
// (tools/check-module-workspaces.mjs fails when a host list names one). Pure.
'use strict';

const WORKSPACE_ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
// An id no workspace has any more: today's Workspace is a shared workspace now (plan-shared-workspaces.md, decision 13). Nothing
// is migrated: a stored one (in tabs, a last layout or a person's arrangements) is dropped on read, so no module may claim it.
const RETIRED_IDS = Object.freeze(['workspace']);

// What is wrong with a workspace id, as the end of a sentence, or null when it is fine.
function cleanWorkspaceId(id) {
  if (typeof id !== 'string' || !WORKSPACE_ID_RE.test(id)) return 'the id is 2 to 32 lowercase letters, digits and dashes, starting with a letter';
  if (RETIRED_IDS.includes(id)) return `"${id}" is the id of the old Workspace, which is a shared workspace now`;
  // A layout for everyone's id is `l` and six characters, a person's added workspace `w` and six (server/layouts.js, server/workspaces.js).
  if (/^[lw][a-z0-9]{6}$/.test(id)) return `"${id}" looks like the id of a saved or added workspace`;
  return null;
}
// Whether `id` could be a module's workspace id: well formed, and not the form of a shared or added workspace's.
const isDeclaredShape = (id) => cleanWorkspaceId(id) === null;

// Every declared workspace, by id (the id of the module that declares it): [{ id, workspace, builtin?, manifest?, entry?, destination? }]. `builtins` are the
// built-in modules ([{ id, workspace? }]), `enabled` the modules that are on ([{ manifest, entry }]). `destination` is the id of
// the main part the module declares for a host destination (the Calendar, the Map, the To-do list): such a workspace is listed
// while that destination answers in the space, as the destination's own page is. The first declaration of an id wins (the
// built-in ones, then the modules in id order); an id the host does not allow is passed over. In id order, which is the
// default tab order.
function declaredWorkspaces({ builtins = [], enabled = [] } = {}) {
  const found = [];
  for (const b of builtins) {
    if (b && b.workspace) found.push({ id: b.id, builtin: b, workspace: b.workspace });
  }
  for (const m of [...enabled].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id))) {
    const w = m.manifest.surfaces?.workspace;
    if (!w) continue;
    const main = (m.manifest.surfaces.destination || []).find((p) => p.part === 'main');
    found.push({ id: m.manifest.id, manifest: m.manifest, entry: m.entry, workspace: w, ...(main ? { destination: main.id } : {}) });
  }
  const seen = new Set();
  return found
    .filter((d) => isDeclaredShape(d.id) && !seen.has(d.id) && seen.add(d.id))
    .sort((a, b) => a.id.localeCompare(b.id));
}

module.exports = { RETIRED_IDS, WORKSPACE_ID_RE, cleanWorkspaceId, isDeclaredShape, declaredWorkspaces };
