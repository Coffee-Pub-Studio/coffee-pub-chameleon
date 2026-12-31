'use strict';
// Every route an agent may ever reach, and the permission each needs (documentation/plans/plan-agent-matrix.md, "One list").
//
// The code holds what is possible; the Roles grid's Agent column chooses within it. A route not on this list is never
// reachable by an agent's token, whatever any column says (the gate answers 403 "An agent can't do that."). A route on it
// is let on only when its place check passes and what it `needs` holds:
//   - a permission key (a row of the Roles grid): it must be ticked in the agent's column;
//   - `module`: the module's own permission, which the route itself checks against the agent's column once the request
//     names the module (module data, objects, the actions list and the action route);
//   - `always`: nothing to tick (the agent's own `me`, the kinds of object, its own request's status, the MCP door, whose
//     tool calls come back through the gate as the route they wrap and need what that route needs).
//
// Each entry: { kind, method, path, counts, place, needs }.
//   kind:   `agent`, the ordinary agent, or `setup`, the set-up agent (documentation/plans/plan-admin-agent.md). A token
//           reaches only its own kind's entries: each kind gets 403 on the other's routes.
//   method: the Express method, lower case (get, post, patch, delete).
//   path:   the route as the app registers it.
//   counts: what a call costs against the agent's limits: `read`, `write`, or `mcp` (POST /mcp, see server/index.js).
//   place:  the gate's check of the place a call names (agentAt in server/index.js): none, spaceParam, spaceScope, spaceQuery
//           (the `space` in the query, with no `scope`), linkRef, resolveRefs, madeParam (a space the set-up agent made,
//           plan-admin-agent decision 3).
//   needs:  a permission key, `module` or `always`. An entry without one stops the server at start.
//
// Not on it: GET /api/spaces/:id (Set up's read, which answers a member "owners only"), every other chat route (the
// live stream, deleting, hiding or changing a message, reactions, pictures, Keep, link previews, private messages, commands and /ai), and
// every other comment route (starting a thread, deleting a comment or a thread).

const AGENT_ROUTES = Object.freeze([
  { kind: 'agent', method: 'get', path: '/api/agent/me', counts: 'read', place: 'none', needs: 'always' },
  { kind: 'agent', method: 'get', path: '/api/modules/:id/context', counts: 'read', place: 'spaceScope', needs: 'module' },
  { kind: 'agent', method: 'get', path: '/api/modules/:id/data', counts: 'read', place: 'spaceScope', needs: 'module' },
  { kind: 'agent', method: 'get', path: '/api/modules/:id/data/:key', counts: 'read', place: 'spaceScope', needs: 'module' },
  // A day's weather, from a module that declares `weather` (plan-itinerary-weather.md, step 5; MCP read_weather).
  { kind: 'agent', method: 'get', path: '/api/modules/:id/weather', counts: 'read', place: 'spaceScope', needs: 'module' },
  // The space's own weather, from the place a module declares (plan-weather-users.md, step 1; MCP read_weather without module).
  { kind: 'agent', method: 'get', path: '/api/spaces/:id/weather', counts: 'read', place: 'spaceParam', needs: 'module' },
  // The agent's own Today, read only (plan-today.md, phase 5; MCP read_today): its spaces' needs, on and changed rows, each
  // module read through its own column's read row (the route reads as the agent, so `module`); never a visits mark.
  { kind: 'agent', method: 'get', path: '/api/agent/today', counts: 'read', place: 'none', needs: 'module' },
  { kind: 'agent', method: 'get', path: '/api/objects/search', counts: 'read', place: 'spaceScope', needs: 'module' },
  { kind: 'agent', method: 'get', path: '/api/objects/links', counts: 'read', place: 'linkRef', needs: 'module' },
  { kind: 'agent', method: 'get', path: '/api/objects/kinds', counts: 'read', place: 'none', needs: 'always' },
  // The objects format's JSON Schema: every kind and its typed details (plan-agent-edit-delete.md, "The contract", 5; MCP
  // object_format).
  { kind: 'agent', method: 'get', path: '/api/objects/format/schema', counts: 'read', place: 'none', needs: 'always' },
  { kind: 'agent', method: 'post', path: '/api/objects/resolve', counts: 'read', place: 'resolveRefs', needs: 'module' },
  { kind: 'agent', method: 'get', path: '/api/spaces/:id/members', counts: 'read', place: 'spaceParam', needs: 'agentMembers' },
  { kind: 'agent', method: 'get', path: '/api/spaces/:id/actions', counts: 'read', place: 'spaceParam', needs: 'module' },
  { kind: 'agent', method: 'post', path: '/api/spaces/:id/action', counts: 'write', place: 'spaceParam', needs: 'module' },
  { kind: 'agent', method: 'get', path: '/api/spaces/:id/action/:requestId', counts: 'read', place: 'spaceParam', needs: 'always' },
  // Asking a person to delete one object (plan-agent-edit-delete.md, decision 2 and "The contract", 3): the ask changes
  // nothing; a person approves or declines it through their own routes, which are never on this list. And its own ask's
  // state (MCP ask_to_delete, ask_status).
  { kind: 'agent', method: 'post', path: '/api/spaces/:id/delete-asks', counts: 'write', place: 'spaceParam', needs: 'agentDelete' },
  { kind: 'agent', method: 'get', path: '/api/agent/asks/:id', counts: 'read', place: 'none', needs: 'always' },
  { kind: 'agent', method: 'get', path: '/api/spaces/:id/chat', counts: 'read', place: 'spaceParam', needs: 'chatRead' },
  { kind: 'agent', method: 'post', path: '/api/spaces/:id/chat', counts: 'write', place: 'spaceParam', needs: 'chat' },
  // Comments (plan-agent-documents-whiteboard.md, decision 3 and "The contract", 7): with the Agent column's `comment` row, an
  // agent reads every thread of a module it may read, replies, resolves or reopens a thread it started and edits its own
  // comment. The routes add their own checks for an agent (server/comments.js). Starting a thread is never a route: a module's
  // action answers a `comment` effect (server/action-effects.js), so the module checks its anchor. Never a delete, a re-anchor,
  // or a thread or comment of someone else's (MCP read_comments, reply_comment, resolve_comment, edit_comment).
  { kind: 'agent', method: 'get', path: '/api/spaces/:id/comments', counts: 'read', place: 'spaceParam', needs: 'comment' },
  { kind: 'agent', method: 'post', path: '/api/spaces/:id/comments/:thread', counts: 'write', place: 'spaceParam', needs: 'comment' },
  { kind: 'agent', method: 'patch', path: '/api/spaces/:id/comments/:thread', counts: 'write', place: 'spaceParam', needs: 'comment' },
  { kind: 'agent', method: 'patch', path: '/api/spaces/:id/comments/:thread/:comment', counts: 'write', place: 'spaceParam', needs: 'comment' },
  // Adding one file to a space's Vault (plan-agent-vault.md, step 1; MCP add_file): with the Agents group's "Add files to the
  // Vault" row, then the Vault's own `add` row in the Agent column, as for anyone. The route adds the agent's own limits
  // (AGENT_FILE_LIMITS). Never reading a file's bytes, removing, renaming, changing who sees it, a thumbnail or a share link:
  // none of those routes is on this list.
  { kind: 'agent', method: 'post', path: '/api/modules/:id/library', counts: 'write', place: 'spaceQuery', needs: 'agentFiles' },
  // The space's tags (plan-tags.md, "API"; Thomas, 2026-12-20: agents manage tags, an option in the Roles grid): any agent
  // reads the list of a space it works in; with the Agent column's `manageTags` row it makes, renames, recolours and deletes
  // them there. The routes keep their own checks (a name's rules, a module named by `from` that uses tags and that the agent
  // may write in for a new one, the module limits); an agent is a caller whose permissions are its column. A delete is
  // direct: the owner's tick is the consent, and the tag no longer shows on any object that held it (MCP list_tags, add_tag,
  // change_tag, delete_tag). Tagging an object is a module's action, never one of these.
  { kind: 'agent', method: 'get', path: '/api/spaces/:id/tags', counts: 'read', place: 'spaceParam', needs: 'always' },
  { kind: 'agent', method: 'post', path: '/api/spaces/:id/tags', counts: 'write', place: 'spaceParam', needs: 'manageTags' },
  { kind: 'agent', method: 'patch', path: '/api/spaces/:id/tags/:tag', counts: 'write', place: 'spaceParam', needs: 'manageTags' },
  { kind: 'agent', method: 'delete', path: '/api/spaces/:id/tags/:tag', counts: 'write', place: 'spaceParam', needs: 'manageTags' },
  { kind: 'agent', method: 'post', path: '/mcp', counts: 'mcp', place: 'none', needs: 'always' },
  { kind: 'agent', method: 'get', path: '/mcp', counts: 'read', place: 'none', needs: 'always' },
  // The set-up agent (plan-admin-agent.md, steps 1 and 2): its own reads, making and changing the spaces it made, the
  // environment's members, and asking an owner about people in a space it made. It reads no module data and no Chat, and
  // nothing in a space. Each route is its own (never PATCH /api/spaces/:id opened to an agent) and takes a fixed body.
  // Anything about people waits for an owner's yes whatever the column says: the box lets it ask, never do. Its MCP door
  // (that plan's step 3) is the same /mcp, which lists it only its own tools (server/mcp.js, SETUP_TOOLS); each tool call
  // comes back through the gate as one of the routes above.
  { kind: 'setup', method: 'get', path: '/api/agent/me', counts: 'read', place: 'none', needs: 'always' },
  { kind: 'setup', method: 'get', path: '/api/agent/templates', counts: 'read', place: 'none', needs: 'always' },
  { kind: 'setup', method: 'get', path: '/api/agent/icons', counts: 'read', place: 'none', needs: 'always' },
  { kind: 'setup', method: 'post', path: '/api/agent/spaces', counts: 'write', place: 'none', needs: 'agentMakeSpaces' },
  { kind: 'setup', method: 'patch', path: '/api/agent/spaces/:id', counts: 'write', place: 'madeParam', needs: 'agentChangeSpaces' },
  { kind: 'setup', method: 'get', path: '/api/agent/people', counts: 'read', place: 'none', needs: 'agentAskPeople' },
  { kind: 'setup', method: 'post', path: '/api/agent/spaces/:id/asks', counts: 'write', place: 'madeParam', needs: 'agentAskPeople' },
  { kind: 'setup', method: 'get', path: '/api/agent/asks/:id', counts: 'read', place: 'none', needs: 'always' },
  { kind: 'setup', method: 'post', path: '/mcp', counts: 'mcp', place: 'none', needs: 'always' },
  { kind: 'setup', method: 'get', path: '/mcp', counts: 'read', place: 'none', needs: 'always' },
].map((entry) => Object.freeze(entry)));

// The rows of the Roles grid only an agent column has (the "Agents" group); people's columns show no box on them, and
// `column` names the one agent column that has a box on it.
const AGENT_ONLY_PERMISSIONS = Object.freeze([
  Object.freeze({ key: 'agentMembers', label: 'See who is in {a space}', group: 'Agents', agentOnly: true, column: 'agent' }),
  // Off by default; with it an agent may ask, never delete: a person approves each ask (plan-agent-edit-delete.md, decision 2).
  Object.freeze({ key: 'agentDelete', label: 'Ask to delete {objects}', group: 'Agents', agentOnly: true, column: 'agent' }),
  // Off by default; with it an agent may add files to a space's Vault (plan-agent-vault.md, decision 1).
  Object.freeze({ key: 'agentFiles', label: 'Add files to the Vault', group: 'Agents', agentOnly: true, column: 'agent' }),
  Object.freeze({ key: 'agentMakeSpaces', label: 'Make {spaces}', group: 'Agents', agentOnly: true, column: 'setup' }),
  Object.freeze({ key: 'agentChangeSpaces', label: 'Rename and change {spaces}', group: 'Agents', agentOnly: true, column: 'setup' }),
  Object.freeze({ key: 'agentAskPeople', label: 'Ask to add people', group: 'Agents', agentOnly: true, column: 'setup' }),
]);

// The built-in rows the Agent column may ever tick. Every other built-in row is never an agent's (the call, pictures,
// reactions, screen share, asides, private calls, mute, kick, guest links, managing comments, AI, the images). Module rows
// are worked out from the manifests (agentModuleKeys).
const AGENT_BUILT_IN = Object.freeze(['chatRead', 'chat', 'agentMembers', 'agentDelete', 'comment', 'agentFiles', 'manageTags']);

// The Agent column as agents work today (decision 5): read Chat and see members on, Send chat messages, Ask to delete,
// Comment, Add files and the tags off (plan-agent-documents-whiteboard.md, contract 7, plan-agent-vault.md and Thomas,
// 2026-12-20: an owner or the admin ticks it). Module rows start at their member default (store.roleSetRaw).
const AGENT_DEFAULTS = Object.freeze({ chatRead: true, chat: false, agentMembers: true, agentDelete: false, comment: false, agentFiles: false, manageTags: false });

// The rows the set-up agent's column may ever tick: only its own. Every other row, built-in or a module's, is never the
// set-up agent's (it reads nothing in a space). They start off (plan-agent-matrix.md, decision 5): nothing it can do
// until an owner ticks something.
const SETUP_BUILT_IN = Object.freeze(['agentMakeSpaces', 'agentChangeSpaces', 'agentAskPeople']);
const SETUP_DEFAULTS = Object.freeze({ agentMakeSpaces: false, agentChangeSpaces: false, agentAskPeople: false });

// What a set-up agent may do in a day, on top of the agent limits (plan-admin-agent.md, "Limits"): spaces made, and changes
// to the spaces it made (a rename, a description, an icon; one call is one change), and its asks waiting at once.
const SETUP_LIMITS = Object.freeze({ made: 5, changes: 30, waiting: 10 });

// What a set-up agent may ask an owner about a person in a space it made (plan-admin-agent.md, "What it may do"): add them,
// take them off, tick or untick them as the space's moderator. An ask (either kind of agent's) waits AGENT_ASK_DAYS for an
// answer, then expires; a person may undo an agent's direct change (a set-up agent's making, renaming, a description, an
// icon; an ordinary agent's added, edited or deleted object) for AGENT_UNDO_DAYS (plan-agent-edit-delete.md, question 4:
// one number for both kinds).
const SETUP_ASKS = Object.freeze(['add', 'remove', 'moderator']);
// An ordinary agent's delete asks (plan-agent-edit-delete.md, "The contract", 3): at most `waiting` at once and `perDay` in
// 24 hours for each agent, and after a person declines one the same object can't be asked about for `cooldownDays`.
const DELETE_ASK_LIMITS = Object.freeze({ waiting: 10, perDay: 30, cooldownDays: 7 });
const AGENT_ASK_DAYS = 7;
const AGENT_UNDO_DAYS = 7;
// What an ordinary agent may add to the Vault (plan-agent-vault.md, "The contract", step 1), on top of what the Vault holds
// anyone to (its types, their sizes, the space's and the person's quotas): a file of at most `fileBytes`, and at most `perDay`
// files and `bytesPerDay` in a (UTC) day for each agent, counted from its log so a restart keeps them. In code, as the set-up
// agent's day caps are (plan-agent-limits.md, decision 8).
const MB = 1024 * 1024;
const AGENT_FILE_LIMITS = Object.freeze({ fileBytes: 25 * MB, perDay: 20, bytesPerDay: 200 * MB });

// The words a log line keeps for a set-up change (server/agent-log.js `change`): never a name or a description. An ask is
// `ask:<what>`, alone on its line.
const SETUP_CHANGES = Object.freeze(['made', 'renamed', 'described', 'icon']);
const SETUP_ASK_CHANGES = Object.freeze(SETUP_ASKS.map((a) => `ask:${a}`));
// An ordinary agent's delete ask on its log line: never the object, its title or the reason.
const DELETE_ASK_CHANGE = 'ask:delete';

const KINDS = ['agent', 'setup'];
const METHODS = ['get', 'post', 'patch', 'delete'];
const COUNTS = ['read', 'write', 'mcp'];
const PLACES = ['none', 'spaceParam', 'spaceScope', 'spaceQuery', 'linkRef', 'resolveRefs', 'madeParam'];
// The built-in rows each kind's column may tick.
const TICKABLE = Object.freeze({ agent: AGENT_BUILT_IN, setup: SETUP_BUILT_IN });

// What an agent may ask a module for through the action route (plan-agent-access.md, decision 5): a `write`, never local,
// asker-only, destructive, a delete, without an effect, or kept from AI (`ai: false`). A delete action is asked for through
// its own route and waits for a person (isDeleteAction, below), or, with its module's "Delete without asking" row ticked, is
// done at once for an object the agent made itself (agentDeleteDirectRow, below).
const agentMayAsk = (def) => Boolean(def) && !def.local && !def.askerOnly && def.effect === 'write' && def.ai !== false;

// A delete action: declared `effect: "delete"` (server/modules.js holds it to one required pointer to the module's own kind).
const isDeleteAction = (def) => Boolean(def) && def.effect === 'delete';
// The kind a delete action deletes ("ref:travel:plan" -> "plan").
const deleteKindOf = (def) => (isDeleteAction(def) ? String(Object.values(def.input || {})[0] || '').replace(/\?$/, '').split(':')[2] || null : null);
// The module's delete action for `kind`, or null: a kind without one is never deletable by an agent.
const deleteActionFor = (manifest, kind) => (manifest?.actions?.provides || []).find((a) => deleteKindOf(a) === kind && typeof kind === 'string') || null;

// The module rows an agent column may tick for one manifest: those that guard something an agent can reach. Its data's
// read and write guards (access.read, access.write; never personWrite, since an agent reads and asks only in a space), a
// permission named by the `takes` of an action an agent may ask for, and, when the module has such an action, the `need`
// of a guard rule on one of its own objects (a `refs.produces` kind's key: Polls' "poll:{id}" needs `create`), since the
// action writes that object as the agent and the guard refuses it without that row. Never a manager's row (a permission
// the manifest names as a guard's `others.change`, `others.delete` or `clear`: Polls' manage_any), unless it is the
// module's read or write guard itself, and never a library's "See every file" (see_all).
const { MODULE_ID } = require('./issues');
const WRITE_OUT = 'write_out';
// A key pattern with its parts' names left out ("poll:{}"), so "poll:{poll}" and "poll:{id}" name the same keys.
const keyShape = (pattern) => String(pattern || '').replace(/\{[^}]*\}/g, '{}');
// The permissions the manifest names for managing what others added, or clearing everything: never offered to an agent.
function managerKeys(manifest) {
  const out = new Set();
  const guards = manifest.guards && typeof manifest.guards === 'object' ? manifest.guards : {};
  if (typeof guards.clear === 'string') out.add(guards.clear);
  for (const rule of Array.isArray(guards.keys) ? guards.keys : []) {
    for (const k of ['change', 'delete']) if (typeof rule?.others?.[k] === 'string') out.add(rule.others[k]);
  }
  return out;
}
// The rows that only an action's own writes need (the guard `need` of an object the module makes), not its access guards
// or an action's `takes`: these start off in the Agent column, whatever the member default, so nothing an agent does
// changes until an owner ticks one (plan-agent-matrix.md, decision 5).
function agentObjectNeeds(manifest) {
  if (!(manifest.actions?.provides || []).some(agentMayAsk)) return new Set();
  const shapes = new Set((manifest.refs?.produces || []).map((p) => (p && typeof p.key === 'string' ? keyShape(p.key) : null)).filter(Boolean));
  const out = new Set();
  for (const rule of Array.isArray(manifest.guards?.keys) ? manifest.guards.keys : []) {
    if (rule && typeof rule.need === 'string' && rule.need && shapes.has(keyShape(rule.key))) out.add(rule.need);
  }
  return out;
}
// Each module row an agent column may tick, with whether it starts off for an agent (`off`) rather than at its member
// default.
function agentModuleRows(manifest) {
  if (!manifest || typeof manifest !== 'object') return [];
  const guarded = new Set();
  for (const need of ['read', 'write']) {
    const guard = manifest.access?.[need];
    if (typeof guard === 'string' && guard) guarded.add(guard);
  }
  const managers = managerKeys(manifest);
  const own = new Set(guarded);
  for (const def of manifest.actions?.provides || []) {
    if (!agentMayAsk(def)) continue;
    for (const e of def.takes || []) if (e && typeof e.permission === 'string' && e.permission && !managers.has(e.permission)) own.add(e.permission);
  }
  const off = new Set();
  for (const k of agentObjectNeeds(manifest)) {
    if (own.has(k) || managers.has(k)) continue;
    own.add(k);
    off.add(k);
  }
  if (manifest.library) own.delete('see_all');
  // "Change it on GitHub": an agent's setColumn, setDone and updateEntry on pulled work go to the service as a person's do, so the
  // row is the agent's to be given too, off until an owner ticks it (plan-github-two-way.md, sections 10 and 11).
  if (manifest.id === MODULE_ID) own.add(WRITE_OUT);
  const declared = new Set((manifest.permissions || []).map((p) => p.key));
  return [...own].filter((k) => declared.has(k)).map((k) => ({ key: `module.${manifest.id}.${k}`, off: off.has(k) }));
}
const agentModuleKeys = (manifest) => agentModuleRows(manifest).map((r) => r.key);

// "Delete {objects} without asking" (plan-agent-delete-and-roles.md, decisions 1 to 3): one Agent-column row for each module
// that declares a delete action, off until an owner or the admin ticks it. With it, the agent's delete action through the
// action route deletes at once, but only an object the agent made itself (index.js agentMadeRefusal); anything else still
// waits for a person (ask_to_delete). Clear, restore and `destructive` actions are never offered, whatever is ticked. Its
// key is `module.<id>.agentDeleteDirect`: camel case, so it can never be one of a module's own permission keys (those are
// lower case and underscores, server/modules.js PERMISSION_KEY_RE).
const AGENT_DELETE_DIRECT = 'agentDeleteDirect';
const agentDeleteDirectKey = (moduleId) => `module.${moduleId}.${AGENT_DELETE_DIRECT}`;
// "task" -> "tasks", "entry" -> "entries".
const pluralOf = (w) => (/[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/.test(w) ? `${w}es` : `${w}s`);
// The row for one manifest, or null when it has no delete action: { key, label, kinds }. The label names the module's own
// objects when every kind it deletes has a plain name ("Delete tasks without asking", "Delete notes and links without
// asking"), else the environment's word ("Delete {objects} without asking", filled by the store).
function agentDeleteDirectRow(manifest) {
  if (!manifest || typeof manifest !== 'object' || typeof manifest.id !== 'string') return null;
  const kinds = [...new Set((manifest.actions?.provides || []).map(deleteKindOf).filter(Boolean))];
  if (!kinds.length) return null;
  const names = kinds.map((k) => (manifest.refs?.produces || []).find((p) => p && p.kind === k)?.name);
  const plain = names.every((n) => typeof n === 'string' && /^[A-Za-z][A-Za-z -]{0,39}$/.test(n));
  const many = plain ? names.map((n) => pluralOf(n.toLowerCase())) : [];
  const objects = !plain ? '{objects}' : many.length === 1 ? many[0] : `${many.slice(0, -1).join(', ')} and ${many[many.length - 1]}`;
  return { key: agentDeleteDirectKey(manifest.id), label: `Delete ${objects} without asking`, kinds };
}
// The module rows that start off in the Agent column (agentModuleRows' `off`).
const agentModuleOffKeys = (manifest) => agentModuleRows(manifest).filter((r) => r.off).map((r) => r.key);

// The problems with a list, one sentence each (empty when it is sound). Used at start (assertAgentRoutes) and by
// tools/check-agent-matrix.mjs.
function agentRouteProblems(list = AGENT_ROUTES) {
  const problems = [];
  const seen = new Set();
  for (const [i, e] of list.entries()) {
    const name = e && typeof e === 'object' ? `${String(e.method || '?').toUpperCase()} ${e.path || '?'}` : `entry ${i}`;
    if (!e || typeof e !== 'object') { problems.push(`${name} is not an entry`); continue; }
    if (!KINDS.includes(e.kind)) problems.push(`${name} has no kind (agent or setup)`);
    if (!METHODS.includes(e.method)) problems.push(`${name} has a method other than get, post, patch or delete`);
    if (typeof e.path !== 'string' || !e.path.startsWith('/')) problems.push(`${name} has no path`);
    if (!COUNTS.includes(e.counts)) problems.push(`${name} has no counts (read, write or mcp)`);
    if (!PLACES.includes(e.place)) problems.push(`${name} has no place check`);
    if (e.needs === undefined || e.needs === null || e.needs === '') problems.push(`${name} has no needs`);
    else if (e.needs !== 'module' && e.needs !== 'always' && !(TICKABLE[e.kind] || []).includes(e.needs)) problems.push(`${name} needs "${e.needs}", which is not a row the ${e.kind === 'setup' ? 'set-up agent' : 'agent'} column may tick`);
    // The set-up agent reads no module data: a `module` entry is never its own.
    if (e.kind === 'setup' && e.needs === 'module') problems.push(`${name} needs ${JSON.stringify(e.needs)}, which the set-up agent never has`);
    // madeParam is the set-up agent's alone; the ordinary agent sets up nothing.
    if (e.kind !== 'setup' && e.place === 'madeParam') problems.push(`${name} checks for a space the agent made, which only a set-up agent does`);
    const id = `${e.kind} ${e.method} ${e.path}`;
    if (seen.has(id)) problems.push(`${name} is on the list twice`);
    seen.add(id);
  }
  return problems;
}

// Stops the server at start when the list is not sound, saying which entry and why.
function assertAgentRoutes(list = AGENT_ROUTES) {
  const problems = agentRouteProblems(list);
  if (problems.length) throw new Error(`The agents' route list is wrong: ${problems.join('; ')}.`);
}

assertAgentRoutes();

module.exports = { AGENT_ROUTES, AGENT_ONLY_PERMISSIONS, AGENT_BUILT_IN, AGENT_DEFAULTS, SETUP_BUILT_IN, SETUP_DEFAULTS, SETUP_LIMITS, SETUP_CHANGES, SETUP_ASK_CHANGES, SETUP_ASKS, DELETE_ASK_LIMITS, DELETE_ASK_CHANGE, AGENT_ASK_DAYS, AGENT_UNDO_DAYS, AGENT_FILE_LIMITS, agentMayAsk, isDeleteAction, deleteKindOf, deleteActionFor, agentModuleRows, agentModuleKeys, agentModuleOffKeys, AGENT_DELETE_DIRECT, agentDeleteDirectKey, agentDeleteDirectRow, agentRouteProblems, assertAgentRoutes };
