#!/usr/bin/env node
/*
 * check-agent-matrix.mjs -- the gate's one list and the Roles grid's Agent column (documentation/plans/plan-agent-matrix.md,
 * "Verify").
 *
 * Without a server (the list, server/agent-routes.js, read as code):
 *   - every entry has a kind (agent, or setup for the set-up agent of plan-admin-agent.md), a method, a path, counts, a
 *     place check and a `needs` of a permission key of its kind's column, `module` (never the set-up agent's) or `always`;
 *     a list with an entry missing `needs`, or crossing the kinds, is refused, naming the entry (the server stops at start);
 *   - every key an entry needs is a row its kind's column may tick, and every built-in row that column may tick is needed by
 *     some entry (module rows by a `module` entry);
 *   - every entry's method and path is in tools/route-table.json, and none is a sign-in route (server/oauth.js);
 *   - the agent's page's own copy of the list (ROUTE_METHODS and READS in public/agent-page.js) agrees with it.
 *   - the module rows an agent may be given (agentModuleRows): every bundled module's are its own declared permissions and
 *     never a manager's (a guard's others.change, others.delete or clear); Polls' "create" is one, starting off; an object's
 *     `need` is offered only for an object the module makes (refs.produces) and only beside an action an agent may ask for.
 *   - "Delete {objects} without asking" (plan-agent-delete-and-roles.md, step 1): one row exactly for each bundled module with
 *     a delete action, in its own words, and none for a module without one or with only a `destructive` action; its key can
 *     never be a module's own permission key.
 * Live, on throwaway servers:
 *   - with AGENT_TOKENS on, GET /api/roles has `columns` (the five, then agent), `never` (visitor, guest, agent) and the "Agents"
 *     rows with agentOnly; the Agent column's defaults are today's (read Chat and see members on, Send chat messages off,
 *     module rows at their member default, every never row off); a never row on PATCH is 400 with its sentence; an
 *     agent-only row on a person's column is 400;
 *   - the defaults give today's behaviour; unticking chat makes a post 403 and leaves actions working; unticking chatRead
 *     makes a Chat read 403; unticking a module's read row hides its data and its actions; unticking agentMembers makes the
 *     members read 403; `me`'s `permissions` follows the column; the member column changing no longer changes the agent's;
 *   - Polls' createPoll from an agent is refused with the guard's sentence until an owner ticks "create", then goes, and is
 *     refused again once unticked; manage_any can't be ticked;
 *   - the "Delete without asking" rows: in the Agent column only (agentOnly, column agent, in the module's group after its own
 *     rows), off by default, on no person's column (400 "Only an agent can have ..."), ticked and unticked by an owner through
 *     PATCH /api/roles/agent and listed in `me`'s permissions while ticked; an agent's token can't tick it (403);
 *   - with AGENT_TOKENS off, the answer is as before plus `columns` and `never`, with no agent column and no agent rows,
 *     and PATCH /api/roles/agent is 404.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const routes = require(path.join(ROOT, 'server', 'agent-routes.js'));
const { AGENT_ROUTES, AGENT_BUILT_IN, SETUP_BUILT_IN, AGENT_ONLY_PERMISSIONS, agentRouteProblems, assertAgentRoutes } = routes;
// The built-in rows each kind's column may tick (the set-up agent's: plan-admin-agent.md; its live cases are in
// tools/check-agent-setup.mjs).
const TICKABLE = { agent: AGENT_BUILT_IN, setup: SETUP_BUILT_IN };

const CANT = "An agent can't do that.";

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    n += 1;
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}\n${err.stack || err}`);
  }
};

// --- the list, read as code --------------------------------------------------------------------------------------------
await test('every entry has a kind, counts, a place and a needs of a key, module or always', () => {
  assert.deepEqual(agentRouteProblems(), [], 'the list is sound');
  for (const e of AGENT_ROUTES) {
    assert.ok(['agent', 'setup'].includes(e.kind), `${e.method} ${e.path}: kind`);
    assert.ok(['read', 'write', 'mcp'].includes(e.counts), `${e.method} ${e.path}: counts`);
    assert.ok(typeof e.place === 'string' && e.place, `${e.method} ${e.path}: place`);
    assert.ok(e.needs === 'module' || e.needs === 'always' || TICKABLE[e.kind].includes(e.needs), `${e.method} ${e.path}: needs "${e.needs}"`);
    if (e.kind === 'setup') assert.notEqual(e.needs, 'module', `${e.method} ${e.path}: a set-up agent reads no module`);
  }
});

await test('an entry without needs, or needing a row the column can never tick, is refused at start, by name', () => {
  const bad = [...AGENT_ROUTES, { kind: 'agent', method: 'get', path: '/api/spaces/:id/whatever', counts: 'read', place: 'spaceParam' }];
  assert.throws(() => assertAgentRoutes(bad), /GET \/api\/spaces\/:id\/whatever has no needs/);
  const never = [...AGENT_ROUTES, { kind: 'agent', method: 'get', path: '/api/x', counts: 'read', place: 'none', needs: 'conference' }];
  assert.throws(() => assertAgentRoutes(never), /needs "conference", which is not a row the agent column may tick/);
  const twice = [...AGENT_ROUTES, AGENT_ROUTES[0]];
  assert.throws(() => assertAgentRoutes(twice), /on the list twice/);
  // A kind's key on the other kind's entry, a module read for the set-up agent, a made-space check for the ordinary agent.
  const crossed = [...AGENT_ROUTES, { kind: 'agent', method: 'post', path: '/api/x', counts: 'write', place: 'none', needs: 'agentMakeSpaces' }];
  assert.throws(() => assertAgentRoutes(crossed), /needs "agentMakeSpaces", which is not a row the agent column may tick/);
  const setupReads = [...AGENT_ROUTES, { kind: 'setup', method: 'get', path: '/api/modules/:id/data', counts: 'read', place: 'spaceScope', needs: 'module' }];
  assert.throws(() => assertAgentRoutes(setupReads), /which the set-up agent never has/);
  const setupChat = [...AGENT_ROUTES, { kind: 'setup', method: 'get', path: '/api/spaces/:id/chat', counts: 'read', place: 'spaceParam', needs: 'chatRead' }];
  assert.throws(() => assertAgentRoutes(setupChat), /needs "chatRead", which is not a row the set-up agent column may tick/);
  const made = [...AGENT_ROUTES, { kind: 'agent', method: 'get', path: '/api/y/:id', counts: 'read', place: 'madeParam', needs: 'always' }];
  assert.throws(() => assertAgentRoutes(made), /only a set-up agent does/);
});

await test('every row an agent column may tick is needed by some entry of its kind; module rows by a module entry', () => {
  for (const kind of ['agent', 'setup']) {
    const needed = new Set(AGENT_ROUTES.filter((e) => e.kind === kind).map((e) => e.needs));
    for (const key of TICKABLE[kind]) assert.ok(needed.has(key), `${key} is tickable in the ${kind} column but no route of that kind needs it`);
  }
  assert.ok(AGENT_ROUTES.some((e) => e.kind === 'agent' && e.needs === 'module'), 'no entry leaves a module\'s own row to the route');
  for (const p of AGENT_ONLY_PERMISSIONS) {
    assert.ok(p.agentOnly === true && ['agent', 'setup'].includes(p.column), `${p.key}: an agent-only row naming its column`);
    assert.ok(TICKABLE[p.column].includes(p.key), `${p.key}: a row its column may tick`);
  }
  assert.deepEqual(AGENT_BUILT_IN.filter((k) => SETUP_BUILT_IN.includes(k)), [], 'the two kinds share no tickable row (plan-agent-matrix.md, decision 3)');
});

await test('"Change it on GitHub" is a row the Agent column may tick, off to start with, and only Projects\' (plan-github-two-way.md, section 11)', () => {
  const manifest = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', id, 'module.json'), 'utf8'));
  const schedule = manifest('schedule');
  assert.ok(routes.agentModuleKeys(schedule).includes('module.schedule.write_out'), 'tickable by the Agent column');
  const row = schedule.permissions.find((p) => p.key === 'write_out');
  assert.deepEqual([row.default.member, row.default.guest], [false, false], 'off at the member default, which the Agent column starts at');
  for (const id of fs.readdirSync(path.join(ROOT, 'modules')).filter((d) => d !== 'schedule' && fs.existsSync(path.join(ROOT, 'modules', d, 'module.json')))) {
    assert.ok(!routes.agentModuleKeys(manifest(id)).some((k) => /write_out$/.test(k)), `${id} has no such row for an agent`);
  }
  const src = fs.readFileSync(path.join(ROOT, 'server', 'index.js'), 'utf8');
  assert.ok(/const noRight = ctx\.who && ctx\.who\.user && ctx\.who\.user\.agent \? \{ status: 403, error: issuesLib\.SAY\.noWriteOut\(name\) \} : fromService;/.test(src) && /if \(!mayWriteOut && !\(d\.own && !sends && !d\.foreign\.length\)\) return noRight;/.test(src), 'an agent without it is refused with the plan\'s sentence (the space\'s own fields need only edit)');
  assert.ok(/who\.user\.agent \|\| !hasOwnerRights\(who\.user\)\) return res\.status\(403\)/.test(src), 'an agent never turns writing on');
});

// The rows an agent may be given in each module (server/agent-routes.js, agentModuleRows): its access guards, an askable
// action's `takes`, and the guard `need` of an object the module makes (refs.produces), worked out from the manifest alone.
const bundled = () => fs.readdirSync(path.join(ROOT, 'modules')).filter((d) => fs.existsSync(path.join(ROOT, 'modules', d, 'module.json')))
  .map((id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', id, 'module.json'), 'utf8')));
await test('Polls\' "create" is an Agent row, starting off; its manage_any is never one', () => {
  const polls = bundled().find((m) => m.id === 'polls');
  const keys = routes.agentModuleKeys(polls);
  assert.ok(keys.includes('module.polls.create'), 'the poll object\'s own need is offered');
  assert.ok(!keys.includes('module.polls.manage_any'), 'changing or deleting others\' polls is never an agent\'s');
  assert.deepEqual(routes.agentModuleOffKeys(polls), ['module.polls.create'], 'starts off for an agent, whatever the member default');
  assert.equal(polls.permissions.find((p) => p.key === 'create').default.member, true, 'members still start with it');
});

await test('every bundled module\'s offered rows are its own declared permissions, never a manager\'s or a clear', () => {
  for (const m of bundled()) {
    const declared = new Set((m.permissions || []).map((p) => `module.${m.id}.${p.key}`));
    const guards = m.guards || {};
    const managers = new Set([guards.clear, ...(guards.keys || []).flatMap((r) => [r.others?.change, r.others?.delete])].filter((k) => typeof k === 'string').map((k) => `module.${m.id}.${k}`));
    const access = new Set([m.access?.read, m.access?.write].filter(Boolean).map((k) => `module.${m.id}.${k}`));
    for (const k of routes.agentModuleKeys(m)) {
      assert.ok(declared.has(k), `${m.id}: ${k} is not a permission it declares`);
      assert.ok(!managers.has(k) || access.has(k), `${m.id}: ${k} manages others' objects or clears, and is offered`);
    }
    for (const k of routes.agentModuleOffKeys(m)) assert.ok(routes.agentModuleKeys(m).includes(k), `${m.id}: ${k} starts off but is not offered`);
  }
});

await test('"Delete {objects} without asking": one row for each module with a delete action, in its own words; never for Clear or destructive', () => {
  const labels = {};
  for (const m of bundled()) {
    const row = routes.agentDeleteDirectRow(m);
    const deletes = (m.actions?.provides || []).filter((a) => a.effect === 'delete');
    if (!deletes.length) { assert.equal(row, null, `${m.id} has no delete action, so no row`); continue; }
    assert.equal(row.key, `module.${m.id}.agentDeleteDirect`);
    assert.equal(row.key, routes.agentDeleteDirectKey(m.id));
    assert.deepEqual(row.kinds, [...new Set(deletes.map((a) => routes.deleteKindOf(a)))], `${m.id}: the kinds its delete actions take`);
    assert.ok(!(m.permissions || []).some((p) => `module.${m.id}.${p.key}` === row.key), `${m.id}: never one of its own permissions`);
    assert.ok(!routes.agentModuleKeys(m).includes(row.key), `${m.id}: not a module row (agentModuleRows offers only declared permissions)`);
    assert.match(row.label, /^Delete .+ without asking$/);
    labels[m.id] = row.label;
  }
  assert.deepEqual(labels, {
    budget: 'Delete costs without asking', calendar: 'Delete events without asking', documents: 'Delete documents without asking',
    goals: 'Delete {objects} without asking', maps: 'Delete places without asking', polls: 'Delete polls without asking',
    research: 'Delete notes and links without asking', schedule: 'Delete {objects} without asking', timesheets: 'Delete time entries without asking', todo: 'Delete tasks without asking',
    travel: 'Delete {objects} without asking',
  }, 'a kind named "{name}" (its objects name themselves) takes the environment\'s word');
  // A module's own permission keys are lower case and underscores, so the row's key can never be one.
  assert.ok(!/^[a-z][a-z0-9_]{0,23}$/.test(routes.AGENT_DELETE_DIRECT));
  // Clear and restore are routes, never actions; a destructive action, or any other effect, gives no row.
  const demo = { id: 'demo', refs: { produces: [{ kind: 'thing', key: 'thing:{id}', name: 'Thing' }] } };
  for (const effect of ['destructive', 'write']) assert.equal(routes.agentDeleteDirectRow({ ...demo, actions: { provides: [{ name: 'x', effect, input: { thing: 'ref:demo:thing' } }] } }), null, `${effect}: no row`);
  assert.equal(routes.agentDeleteDirectRow({ ...demo, actions: { provides: [{ name: 'x', effect: 'delete', input: { thing: 'ref:demo:thing' } }] } }).label, 'Delete things without asking');
  // The only delete an agent reaches is a tag's (Thomas, 2026-12-20; tools/check-agent-tags.mjs), never a module's data.
  assert.ok(!AGENT_ROUTES.some((e) => e.kind === 'agent' && ((e.method === 'delete' && e.path !== '/api/spaces/:id/tags/:tag') || /\/data\/restore$/.test(e.path))), 'Clear and restore are no agent route');
});

await test('an object need is offered only for an object the module makes, with an action an agent may ask for', () => {
  const base = {
    id: 'demo',
    permissions: [{ key: 'view' }, { key: 'edit' }, { key: 'make' }, { key: 'boss' }, { key: 'layout' }],
    access: { read: 'view', write: 'edit' },
    refs: { produces: [{ kind: 'thing', key: 'thing:{id}' }] },
    guards: { clear: 'boss', keys: [
      { key: 'thing:{thing}', owner: 'by', need: 'make', others: { change: 'boss', delete: 'boss' } },
      { key: 'layout:{id}', need: 'layout' },
    ] },
    actions: { provides: [{ name: 'addThing', effect: 'write', input: { title: 'string' } }] },
  };
  assert.deepEqual(routes.agentModuleRows(base), [
    { key: 'module.demo.view', off: false }, { key: 'module.demo.edit', off: false }, { key: 'module.demo.make', off: true },
  ], 'make (the object it makes, keys matched by shape), not layout (no object), not boss (a manager\'s)');
  const managed = { ...base, guards: { ...base.guards, keys: [{ key: 'thing:{id}', owner: 'by', need: 'boss', others: { change: 'boss' } }] } };
  assert.deepEqual(routes.agentModuleKeys(managed), ['module.demo.view', 'module.demo.edit'], 'a need that is also a manager\'s row is not offered');
  for (const def of [{ name: 'a', effect: 'write', local: true }, { name: 'a', effect: 'write', askerOnly: true }, { name: 'a', effect: 'write', ai: false }, { name: 'a', effect: 'delete', input: { thing: 'ref:demo:thing' } }, { name: 'a', input: {} }]) {
    assert.deepEqual(routes.agentModuleKeys({ ...base, actions: { provides: [def] } }), ['module.demo.view', 'module.demo.edit'], `no askable action (${JSON.stringify(def)}), no object row`);
  }
});

await test('addComment is the agent\'s way to comment on an issue: an action it may ask for, under write_out, and no comment route on the list (plan-github-full-sync.md, section 8)', () => {
  const schedule = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', 'schedule', 'module.json'), 'utf8'));
  const def = schedule.actions.provides.find((a) => a.name === 'addComment');
  assert.ok(def && routes.agentMayAsk(def), 'an action an agent may ask for (a write, not local, asker-only or kept from AI)');
  assert.deepEqual(def.input, { ref: 'ref:schedule:plan', text: 'text' });
  const update = schedule.actions.provides.find((a) => a.name === 'updateEntry');
  assert.ok(routes.agentMayAsk(update) && update.input.description === 'text?' && update.input.parent === 'string?', 'updateEntry takes the description and the milestone');
  assert.ok(routes.agentModuleKeys(schedule).includes('module.schedule.write_out'), 'its row is the Agent column\'s to tick');
  // It reaches GitHub only through the action route: the issue view's routes (the text, the comments) are a person's, never on the list.
  assert.ok(AGENT_ROUTES.some((e) => e.kind === 'agent' && e.method === 'post' && e.path === '/api/spaces/:id/action' && e.needs === 'module'), 'the action route');
  assert.deepEqual(AGENT_ROUTES.filter((e) => /\/issues/.test(e.path)).map((e) => `${e.method} ${e.path}`), [], 'no issue route on the list');
  const src = fs.readFileSync(path.join(ROOT, 'server', 'index.js'), 'utf8');
  const f = src.slice(src.indexOf('async function agentIssueComment('), src.indexOf('\nfunction agentThrough('));
  assert.ok(/issueWriteGate\(\{ rec, adapter, ctx, found \}, \['addComment'\]\)/.test(f), 'write_out and writing on, as a person\'s comment');
  const gate = src.slice(src.indexOf('function issueWriteGate('), src.indexOf('\n}\n', src.indexOf('function issueWriteGate(')));
  assert.ok(/if \(!ctx\.perms\[`module\.\$\{found\.manifest\.id\}\.write_out`\]\) return \{ status: 403, error: issuesLib\.SAY\.noWriteOut\(adapter\.name\) \};/.test(gate), 'the gate asks for write_out');
  // Its Undo deletes it, only by an owner (the agent made it; decision 8), never by the agent: the review routes refuse a token.
  const why = src.slice(src.indexOf('function issueCommentUndoWhy('), src.indexOf('\n}\n', src.indexOf('function issueCommentUndoWhy(')));
  assert.ok(/!user \|\| !hasOwnerRights\(user\)/.test(why) && /at\.ctx\.who\.user && !at\.ctx\.who\.user\.agent/.test(why), 'only a person who is an owner');
  assert.ok(!AGENT_ROUTES.some((e) => /changes|agent-review/.test(e.path)), 'an agent never undoes or reviews');
});

await test('the set-up column is plan-agent-matrix.md\'s: three rows, all off, and what each set-up route needs', () => {
  assert.deepEqual([...SETUP_BUILT_IN], ['agentMakeSpaces', 'agentChangeSpaces', 'agentAskPeople']);
  assert.deepEqual({ ...routes.SETUP_DEFAULTS }, { agentMakeSpaces: false, agentChangeSpaces: false, agentAskPeople: false }, 'nothing until an owner ticks it (decision 5)');
  assert.equal(AGENT_ONLY_PERMISSIONS.find((p) => p.key === 'agentAskPeople')?.label, 'Ask to add people');
  const needs = Object.fromEntries(AGENT_ROUTES.filter((e) => e.kind === 'setup').map((e) => [`${e.method.toUpperCase()} ${e.path}`, e.needs]));
  assert.deepEqual(needs, {
    'GET /api/agent/me': 'always', 'GET /api/agent/templates': 'always', 'GET /api/agent/icons': 'always', 'GET /api/agent/asks/:id': 'always',
    'POST /api/agent/spaces': 'agentMakeSpaces', 'PATCH /api/agent/spaces/:id': 'agentChangeSpaces',
    'GET /api/agent/people': 'agentAskPeople', 'POST /api/agent/spaces/:id/asks': 'agentAskPeople',
    // The MCP door (plan-admin-agent.md, step 3): its tool calls come back as the routes above and need what they need.
    'POST /mcp': 'always', 'GET /mcp': 'always',
  });
  // An ask names a space it made (the gate's madeParam), as a change does.
  assert.equal(AGENT_ROUTES.find((e) => e.kind === 'setup' && e.path === '/api/agent/spaces/:id/asks').place, 'madeParam');
});

await test('every entry is a route the app registers (tools/route-table.json)', () => {
  const mounted = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'route-table.json'), 'utf8'));
  const registered = new Set(mounted.rows.filter((r) => r.kind === 'route').map((r) => `${r.method} ${r.path}`));
  for (const e of AGENT_ROUTES) assert.ok(registered.has(`${e.method.toUpperCase()} ${e.path}`), `${e.method.toUpperCase()} ${e.path} is not in the route table`);
});

// The sign-in server's routes (server/oauth.js, plan-mcp-oauth.md) are never an agent's: an app gets its token there, and the
// approval page is a person's. An access token reaches only /mcp and the routes its tool calls wrap (tools/check-oauth.mjs).
await test('no sign-in route is on the list', () => {
  for (const e of AGENT_ROUTES) assert.ok(!/^\/(oauth|\.well-known|api\/oauth)(\/|$)/.test(e.path), `${e.method.toUpperCase()} ${e.path} is a sign-in route`);
});

await test('the agent page\'s ROUTE_METHODS and READS agree with the list', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'agent-page.js'), 'utf8');
  const chatRoute = /const CHAT_ROUTE = '([^']+)';/.exec(src)?.[1];
  assert.equal(chatRoute, '/api/spaces/:id/chat', 'CHAT_ROUTE');
  const readsAt = src.indexOf('const READS = {');
  assert.ok(readsAt >= 0, 'READS is in the page');
  const readsBody = src.slice(readsAt, src.indexOf('\n};', readsAt));
  const reads = new Set([...readsBody.matchAll(/^\s*'([^']+)':/gm)].map((m) => m[1]));
  const methodsLine = /const ROUTE_METHODS = (\{[^\n]*\});/.exec(src)?.[1];
  assert.ok(methodsLine, 'ROUTE_METHODS is in the page');
  const routeMethods = new Function('CHAT_ROUTE', `return (${methodsLine});`)(chatRoute);
  const listed = new Map();
  for (const e of AGENT_ROUTES) {
    if (!listed.has(e.path)) listed.set(e.path, new Set());
    listed.get(e.path).add(e.method.toUpperCase());
  }
  for (const [p, methods] of listed) {
    const page = new Set((routeMethods[p] || ['GET', 'HEAD']).filter((m) => m !== 'HEAD'));
    assert.deepEqual([...page].sort(), [...methods].sort(), `${p}: the page lets ${[...page].join(',')} but the list ${[...methods].join(',')}`);
    // Every route but the chat (worded by method) and the action route (worded by its action) reads as a line of READS.
    if (p !== chatRoute && p !== '/api/spaces/:id/action') assert.ok(reads.has(p), `${p} has no line in READS`);
  }
  for (const p of Object.keys(routeMethods)) assert.ok(listed.has(p), `ROUTE_METHODS names ${p}, which is not on the list`);
  for (const p of reads) assert.ok(listed.has(p), `READS names ${p}, which is not on the list`);
});

// --- live ----------------------------------------------------------------------------------------------------------------
const servers = [];
async function startServer(dataDir, env = {}) {
  plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const server = { child, out: '', port: 0 };
  child.stdout.on('data', (d) => { server.out += d; });
  child.stderr.on('data', (d) => { server.out += d; });
  server.port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${server.out}`)); }, 25000);
    const onData = () => { const m = /listening on :(\d+)/.exec(server.out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${server.out}`)); });
  });
  server.stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  servers.push(server);
  return server;
}
function call(server, method, urlPath, { body, cookie, token, raw, headers: extra } = {}) {
  const payload = raw !== undefined ? raw : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `127.0.0.1:${server.port}`, accept: 'application/json', ...(extra || {}) };
  if (payload) { headers['content-type'] = headers['content-type'] || 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const cookieOf = (res) => [].concat(res.headers?.['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
async function signIn(server, login, password) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(JSON.stringify({ login, password }));
    const req = http.request({ host: '127.0.0.1', port: server.port, method: 'POST', path: '/api/login', headers: { host: `127.0.0.1:${server.port}`, 'content-type': 'application/json', 'content-length': payload.length } }, (res) => {
      res.resume();
      res.on('end', () => (res.statusCode === 200 ? resolve(cookieOf(res)) : reject(new Error(`${login} could not sign in: ${res.statusCode}`))));
    });
    req.on('error', reject);
    req.end(payload);
  });
}
const ok = (r, what, status = 200) => assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
const refused = (r, status, error, what) => {
  assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
  if (error) assert.equal(r.json?.error, error, `${what}: the sentence`);
};

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-matrix-'));
try {
  // AGENT_TOKENS on.
  let server = await startServer(path.join(base, 'on'), { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true' });
  const admin = await signIn(server, 'admin', 'admin-password-1');
  ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
  for (const id of ['todo', 'vault', 'polls']) {
    ok(await call(server, 'POST', `/api/modules/bundled/${id}/install`, { cookie: admin, body: {} }), `${id} installs`, 201);
    ok(await call(server, 'PATCH', `/api/modules/${id}`, { cookie: admin, body: { enabled: true } }), `${id} is on`);
  }
  const mia = (await call(server, 'POST', '/api/users', { cookie: admin, body: { login: 'mia', displayName: 'Mia', password: 'mia-password-1', role: 'member' } })).json.user;
  const agent = (await call(server, 'POST', '/api/users', { cookie: admin, body: { agent: true } })).json.user;
  const S1 = (await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [agent.key, mia.key] } })).json.space.id;
  const A = { token: (await call(server, 'POST', `/api/users/${agent.key}/token`, { cookie: admin })).json.token };
  const miaC = await signIn(server, 'mia', 'mia-password-1');
  const column = (body) => call(server, 'PATCH', '/api/roles/agent', { cookie: admin, body });
  const chat = `/api/spaces/${S1}/chat`;
  const todoData = `/api/modules/todo/data?scope=space&space=${S1}`;
  const todoActions = async () => ((await call(server, 'GET', `/api/spaces/${S1}/actions`, A)).json?.actions || []).filter((a) => a.module === 'todo');

  let roles = null;
  await test('GET /api/roles: columns, never and the Agents rows', async () => {
    const r = await call(server, 'GET', '/api/roles', { cookie: admin });
    ok(r, 'roles');
    roles = r.json;
    assert.deepEqual(roles.columns, ['owner', 'moderator', 'member', 'visitor', 'guest', 'agent']);
    assert.deepEqual(Object.keys(roles.roles), roles.columns);
    assert.deepEqual(Object.keys(roles.never).sort(), ['agent', 'guest', 'visitor']);
    const keys = roles.permissions.map((p) => p.key);
    for (const k of roles.never.agent) assert.ok(keys.includes(k), `never names ${k}, which is no row`);
    for (const k of ['conference', 'sendPictures', 'react', 'shareScreen', 'privateCall', 'startAside', 'canMute', 'canKick', 'canInvite', 'manageComments', 'useAi', 'image_profile', 'module.vault.see_all', 'module.todo.clear']) {
      if (keys.includes(k)) assert.ok(roles.never.agent.includes(k), `${k} is never an agent's`);
    }
    for (const k of ['chatRead', 'chat', 'agentMembers', 'manageTags', 'module.todo.view', 'module.todo.edit', 'module.vault.view']) assert.ok(!roles.never.agent.includes(k), `${k} is tickable for an agent`);
    // Managing tags (Thomas, 2026-12-20): a box in the Agent column, off to start with; tools/check-agent-tags.mjs checks the routes.
    assert.equal(roles.roles.agent.manageTags, false, 'manageTags is off for an agent to start with');
    assert.ok(roles.never.guest.includes('module.vault.see_all') && roles.never.guest.includes('manageTags'), 'the guest\'s locked rows');
    const members = roles.permissions.find((p) => p.key === 'agentMembers');
    assert.ok(members && members.agentOnly === true && members.group === 'Agents', 'the Agents row');
    assert.match(members.label, /^See who is in /);
    // Ask to delete (plan-agent-edit-delete.md, decision 2): an Agent-column row, off by default, no box for the set-up agent.
    const del = roles.permissions.find((p) => p.key === 'agentDelete');
    assert.ok(del && del.agentOnly === true && del.group === 'Agents', 'the Ask to delete row');
    assert.match(del.label, /^Ask to delete /);
    assert.equal(roles.roles.agent.agentDelete, false, 'off by default');
    assert.ok(!roles.never.agent.includes('agentDelete'), 'tickable for an agent');
    if (roles.never.setup) assert.ok(roles.never.setup.includes('agentDelete'), 'never the set-up agent\'s');
    // Add files to the Vault (plan-agent-vault.md, step 1): an Agent-column row, off by default, no box for the set-up agent.
    const files = roles.permissions.find((p) => p.key === 'agentFiles');
    assert.ok(files && files.agentOnly === true && files.group === 'Agents' && files.label === 'Add files to the Vault', 'the Add files row');
    assert.equal(roles.roles.agent.agentFiles, false, 'off by default');
    assert.ok(!roles.never.agent.includes('agentFiles'), 'tickable for an agent');
    if (roles.never.setup) assert.ok(roles.never.setup.includes('agentFiles'), 'never the set-up agent\'s');
    const direct = (k) => /^module\.[a-z0-9-]+\.agentDeleteDirect$/.test(k);
    for (const p of roles.permissions.filter((x) => !['agentMembers', 'agentDelete', 'agentFiles'].includes(x.key) && !direct(x.key))) assert.ok(!p.agentOnly, `${p.key} is not agent-only`);
  });

  await test('the Agent column starts as agents work today', async () => {
    const a = roles.roles.agent;
    const m = roles.roles.member;
    assert.deepEqual([a.chatRead, a.chat, a.agentMembers], [true, false, true]);
    for (const k of ['module.todo.view', 'module.todo.edit', 'module.vault.view', 'module.vault.add']) assert.equal(a[k], m[k], `${k} at the member default`);
    for (const k of roles.never.agent) assert.equal(a[k], false, `${k} is off`);
    assert.ok(!('agentMembers' in m), 'a person\'s column has no agent row');
    const me = await call(server, 'GET', '/api/agent/me', A);
    assert.deepEqual(me.json.permissions, ['agentMembers', 'chatRead']);
    ok(await call(server, 'GET', chat, A), 'reads Chat');
    refused(await call(server, 'POST', chat, { ...A, body: { text: 'hi' } }), 403, CANT, 'no post');
    ok(await call(server, 'GET', `/api/spaces/${S1}/members`, A), 'reads the members');
    ok(await call(server, 'GET', todoData, A), 'reads the To-do');
    assert.ok((await todoActions()).length > 0, 'lists the To-do\'s actions');
    ok(await call(server, 'POST', `/api/spaces/${S1}/action`, { ...A, body: { action: 'todo:createTask', input: { title: 'A task' } } }), 'asks for a change');
  });

  await test('a never row on PATCH is 400; an agent-only row on a person\'s column is 400; nothing is stored', async () => {
    refused(await column({ conference: true }), 400, 'An agent can never have "See and join the conference".', 'the call');
    refused(await column({ useAi: false }), 400, 'An agent can never have "Use AI (needs an AI service set up)".', 'AI, even off');
    refused(await column({ 'module.vault.see_all': true }), 400, null, 'a library\'s see every file');
    refused(await column({ chat: true, canKick: true }), 400, 'An agent can never have "Kick other people".', 'one never row among good ones');
    refused(await call(server, 'PATCH', '/api/roles/member', { cookie: admin, body: { agentMembers: false } }), 400, null, 'agentMembers on the member column');
    assert.match((await call(server, 'PATCH', '/api/roles/guest', { cookie: admin, body: { agentMembers: true } })).json.error, /^Only an agent can have "See who is in .+"\.$/);
    refused(await call(server, 'PATCH', '/api/roles/agent', { cookie: miaC, body: { chat: true } }), 403, null, 'a member');
    const after = (await call(server, 'GET', '/api/roles', { cookie: admin })).json.roles;
    assert.equal(after.agent.chat, false, 'the refused patch changed nothing');
    assert.ok(!('agentMembers' in after.member) && !('agentMembers' in after.guest));
  });

  await test('unticking chat stops posting and leaves actions; unticking chatRead stops reading Chat', async () => {
    ok(await column({ chat: true }), 'chat on');
    ok(await call(server, 'POST', chat, { ...A, body: { text: 'hello' } }), 'a post');
    ok(await column({ chat: false }), 'chat off');
    refused(await call(server, 'POST', chat, { ...A, body: { text: 'hello' } }), 403, CANT, 'a post');
    ok(await call(server, 'POST', `/api/spaces/${S1}/action`, { ...A, body: { action: 'todo:createTask', input: { title: 'Still' } } }), 'an action');
    ok(await column({ chatRead: false }), 'chatRead off');
    refused(await call(server, 'GET', chat, A), 403, CANT, 'a read');
    assert.ok((await todoActions()).length > 0, 'the actions list still goes');
    assert.deepEqual((await call(server, 'GET', '/api/agent/me', A)).json.permissions, ['agentMembers']);
    ok(await column({ chatRead: true }), 'back');
  });

  await test('unticking a module\'s read row hides its data and its actions', async () => {
    ok(await column({ 'module.todo.view': false }), 'todo view off');
    assert.equal((await call(server, 'GET', todoData, A)).status, 403, 'its data');
    assert.equal((await todoActions()).length, 0, 'its actions');
    assert.equal((await call(server, 'POST', `/api/spaces/${S1}/action`, { ...A, body: { action: 'todo:createTask', input: { title: 'No' } } })).status, 403, 'asking');
    ok(await column({ 'module.todo.view': true }), 'back');
    ok(await call(server, 'GET', todoData, A), 'its data again');
  });

  await test('Polls: an agent starts a poll only once an owner ticks "create"; manage_any is never its', async () => {
    const createPoll = () => call(server, 'POST', `/api/spaces/${S1}/action`, { ...A, body: { action: 'polls:createPoll', input: { question: 'Lunch?', options: 'Soup, Salad' } } });
    assert.ok(!roles.never.agent.includes('module.polls.create'), 'an Agent row');
    assert.ok(roles.never.agent.includes('module.polls.manage_any'), 'never: others\' polls');
    assert.deepEqual([roles.roles.agent['module.polls.create'], roles.roles.member['module.polls.create']], [false, true], 'off for the agent, on for members');
    refused(await createPoll(), 403, "Your role can't do that in this module.", 'unticked: the guard\'s sentence, as before');
    refused(await column({ 'module.polls.manage_any': true }), 400, null, 'manage_any can\'t be ticked');
    ok(await column({ 'module.polls.create': true }), 'an owner ticks it');
    const made = await createPoll();
    ok(made, 'ticked: the poll is started');
    assert.equal(made.json.ok, true, `done: ${made.text.slice(0, 300)}`);
    ok(await column({ 'module.polls.create': false }), 'and unticks it');
    refused(await createPoll(), 403, "Your role can't do that in this module.", 'unticked again');
  });

  await test('"Delete without asking": Agent column only, off by default, ticked by an owner, never by the agent', async () => {
    const r = (await call(server, 'GET', '/api/roles', { cookie: admin })).json;
    const keys = r.permissions.map((p) => p.key);
    for (const id of ['todo', 'polls']) {
      const key = `module.${id}.agentDeleteDirect`;
      const row = r.permissions.find((p) => p.key === key);
      assert.ok(row && row.agentOnly === true && row.column === 'agent', `${id}: an Agent-column row`);
      const group = r.permissions.filter((p) => p.group === row.group).map((p) => p.key);
      assert.equal(group.at(-1), key, `${id}: last in its module's group`);
      assert.ok(group.length > 1 && !group.slice(0, -1).some((k) => k.endsWith('.agentDeleteDirect')), `${id}: after the module's own rows`);
      assert.equal(r.roles.agent[key], false, `${id}: off by default`);
      assert.ok(!r.never.agent.includes(key), `${id}: tickable for an agent`);
      for (const col of ['moderator', 'member', 'visitor', 'guest']) assert.ok(!r.roles[col][key], `${id}: no ${col} has it`);
    }
    assert.equal(r.permissions.find((p) => p.key === 'module.todo.agentDeleteDirect').label, 'Delete tasks without asking');
    assert.ok(!keys.includes('module.vault.agentDeleteDirect'), 'a module without a delete action has no row');
    assert.match((await call(server, 'PATCH', '/api/roles/member', { cookie: admin, body: { 'module.todo.agentDeleteDirect': true } })).json.error, /^Only an agent can have "Delete tasks without asking"\.$/);
    refused(await call(server, 'PATCH', '/api/roles/agent', { ...A, body: { 'module.todo.agentDeleteDirect': true } }), 403, CANT, 'the agent ticks its own row');
    refused(await call(server, 'PATCH', '/api/roles/agent', { cookie: miaC, body: { 'module.todo.agentDeleteDirect': true } }), 403, null, 'a member');
    assert.equal((await call(server, 'GET', '/api/roles', { cookie: admin })).json.roles.agent['module.todo.agentDeleteDirect'], false, 'still off');
    ok(await column({ 'module.todo.agentDeleteDirect': true }), 'an owner ticks it');
    assert.ok((await call(server, 'GET', '/api/agent/me', A)).json.permissions.includes('module.todo.agentDeleteDirect'), 'me lists it');
    const del = (await todoActions()).find((a) => a.effect === 'delete');
    assert.deepEqual([del.approval, del.may], ['none', true], 'list_actions: approval none');
    // Polls names who added a poll (its guard's owner, byKey): the agent's own poll goes, a person's never does.
    ok(await column({ 'module.polls.create': true, 'module.polls.agentDeleteDirect': true }), 'create and Delete polls without asking');
    const made = await call(server, 'POST', `/api/spaces/${S1}/action`, { ...A, body: { action: 'polls:createPoll', input: { question: 'Tea?', options: 'Yes, No' } } });
    ok(made, 'the agent starts a poll');
    const poll = made.json.ref;
    ok(await call(server, 'PUT', `/api/modules/polls/data/poll%3Amia1?scope=space&space=${S1}`, { cookie: miaC, body: { value: { id: 'mia1', question: 'Coffee?', options: [{ id: 'a', label: 'Yes' }, { id: 'b', label: 'No' }], multi: false, addable: false, closed: false, closesAt: null } } }), 'Mia starts one');
    const delPoll = (id) => call(server, 'POST', `/api/spaces/${S1}/action`, { ...A, body: { action: 'polls:deletePoll', input: { poll: { module: 'polls', kind: 'poll', id, scope: 'space', space: S1 } } } });
    refused(await delPoll('mia1'), 403, 'An agent deletes without asking only what it made itself; ask with ask_to_delete for this one.', 'Mia\'s poll');
    ok(await delPoll(poll.id), 'its own poll goes');
    const polls = (await call(server, 'GET', `/api/modules/polls/data?scope=space&space=${S1}`, { cookie: admin })).json.items.map((i) => i.key);
    assert.ok(!polls.includes(`poll:${poll.id}`) && polls.includes('poll:mia1'), 'only its own');
    ok(await column({ 'module.polls.create': false, 'module.polls.agentDeleteDirect': false }), 'both off');
    ok(await column({ 'module.todo.agentDeleteDirect': false }), 'and unticks it');
    assert.ok(!(await call(server, 'GET', '/api/agent/me', A)).json.permissions.includes('module.todo.agentDeleteDirect'), 'me no longer lists it');
    assert.equal((await todoActions()).find((a) => a.effect === 'delete').approval, 'each', 'list_actions: approval each again');
  });

  await test('unticking agentMembers makes the members read 403', async () => {
    ok(await column({ agentMembers: false }), 'off');
    refused(await call(server, 'GET', `/api/spaces/${S1}/members`, A), 403, CANT, 'members');
    ok(await column({ agentMembers: true }), 'back');
  });

  await test('the member column changing no longer changes the agent\'s', async () => {
    ok(await call(server, 'PATCH', '/api/roles/member', { cookie: admin, body: { chatRead: false, 'module.todo.view': false } }), 'members lose Chat and the To-do');
    ok(await call(server, 'GET', chat, A), 'the agent still reads Chat');
    ok(await call(server, 'GET', todoData, A), 'and the To-do');
    assert.equal((await call(server, 'GET', todoData, { cookie: miaC })).status, 403, 'a member does not');
    ok(await call(server, 'PATCH', '/api/roles/member', { cookie: admin, body: { chatRead: true, 'module.todo.view': true } }), 'members back');
  });
  await server.stop();

  // AGENT_TOKENS off.
  server = await startServer(path.join(base, 'off'), { ADMIN_PASSWORD: 'admin-password-1' });
  const admin2 = await signIn(server, 'admin', 'admin-password-1');
  await test('with AGENT_TOKENS off: no agent column, no agent rows, and PATCH /api/roles/agent is 404', async () => {
    const r = await call(server, 'GET', '/api/roles', { cookie: admin2 });
    ok(r, 'roles');
    assert.deepEqual(Object.keys(r.json).sort(), ['columns', 'never', 'permissions', 'roles']);
    assert.deepEqual(r.json.columns, ['owner', 'moderator', 'member', 'visitor', 'guest']);
    assert.deepEqual(Object.keys(r.json.roles), r.json.columns);
    assert.deepEqual(Object.keys(r.json.never), ['visitor', 'guest']);
    assert.ok(!r.json.permissions.some((p) => p.agentOnly || p.key === 'agentMembers'), 'no agent rows');
    refused(await call(server, 'PATCH', '/api/roles/agent', { cookie: admin2, body: { chat: true } }), 404, 'no such role', 'the agent column');
    ok(await call(server, 'PATCH', '/api/roles/member', { cookie: admin2, body: { chat: false } }), 'a person\'s column as before');
  });
  await server.stop();
} catch (err) {
  failed += 1;
  console.error(`FAIL setting up\n${err.stack || err}`);
} finally {
  for (const s of servers) await s.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-agent-matrix: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-agent-matrix: ${n} passed`);
