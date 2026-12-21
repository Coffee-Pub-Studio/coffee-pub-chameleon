#!/usr/bin/env node
/*
 * check-agent-tags.mjs -- agents manage the space's tags (Thomas, 2026-12-20: "Agents need to be able to manage tags. This
 * should be an option in roles."; documentation/plans/plan-tags.md, "API"; server/agent-routes.js, server/mcp.js).
 *
 * On their own (no server):
 *   - the gate's list: the Agent column's `manageTags` row is tickable and off at first, never the set-up agent's; the tags'
 *     list is on the list needing nothing ticked, and making, renaming, recolouring and deleting each need `manageTags`;
 *     no set-up agent's entry reaches a tag;
 *   - the MCP tools: list_tags, add_tag, change_tag and delete_tag are the ordinary agent's, each one route of the list;
 *     none is the set-up agent's.
 * Against a real server (AGENT_TOKENS and AGENT_SETUP on, a throwaway module that opts in to tags, and To-do, which does not):
 *   - the Roles grid: manageTags has a box in the Agent column (not in `never.agent`), off; still never the set-up agent's
 *     or a guest's; the other never rows are still refused with their sentence;
 *   - unticked: the agent reads the list; making, renaming, recolouring and deleting are the gate's 403;
 *   - ticked: it makes a tag (201, then 200 for the same name), renames, recolours and deletes it (204, then 404); the
 *     route's own checks stay (no module or one that does not use tags, a module it may not write in, a taken name, a bad
 *     colour); `me` lists manageTags;
 *   - places: a space it is not in is the gate's 404 for each route; a tag of another of its spaces is not found;
 *   - the log: each call is a line with its route, method and kind (a read, or a write);
 *   - MCP: the four tools list and call; unticked, a write is the gate's 403 as a tool error; the set-up agent is listed none
 *     of them, can't call them and its token is refused on the routes.
 * The owner's log page (public/agent-page.js logLine, run here with its browser imports stood in for): each tag line in words.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { AGENT_ROUTES, AGENT_BUILT_IN, AGENT_DEFAULTS, SETUP_BUILT_IN } = require(path.join(ROOT, 'server', 'agent-routes.js'));
const mcpLib = require(path.join(ROOT, 'server', 'mcp.js'));
const { buildModule } = require(path.join(ROOT, 'server', 'module-build.js'));

const CANT = "An agent can't do that.";
const TAG_TOOLS = ['list_tags', 'add_tag', 'change_tag', 'delete_tag'];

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

// --- read as code ---------------------------------------------------------------------------------------------------------
await test('the gate\'s list: the list needs nothing, the three writes need manageTags; never the set-up agent\'s', () => {
  assert.ok(AGENT_BUILT_IN.includes('manageTags'), 'the Agent column may tick manageTags');
  assert.equal(AGENT_DEFAULTS.manageTags, false, 'off at first');
  assert.ok(!SETUP_BUILT_IN.includes('manageTags'), 'never the set-up agent\'s');
  const mine = AGENT_ROUTES.filter((r) => r.path.startsWith('/api/spaces/:id/tags'));
  assert.deepEqual(mine.map((r) => `${r.kind} ${r.method} ${r.path} ${r.counts} ${r.place} ${r.needs}`).sort(), [
    'agent delete /api/spaces/:id/tags/:tag write spaceParam manageTags',
    'agent get /api/spaces/:id/tags read spaceParam always',
    'agent patch /api/spaces/:id/tags/:tag write spaceParam manageTags',
    'agent post /api/spaces/:id/tags write spaceParam manageTags',
  ]);
  assert.deepEqual(AGENT_ROUTES.filter((r) => r.method === 'delete').map((r) => r.path), ['/api/spaces/:id/tags/:tag'], 'a tag\'s is the only delete an agent reaches');
});

await test('the MCP tools: the ordinary agent\'s four, none the set-up agent\'s', () => {
  const names = mcpLib.TOOLS.map((t) => t.name);
  for (const t of TAG_TOOLS) assert.ok(names.includes(t), `${t} is listed`);
  for (const t of TAG_TOOLS) assert.ok(!mcpLib.SETUP_TOOLS.some((x) => x.name === t), `${t} is not the set-up agent's`);
  const byName = Object.fromEntries(mcpLib.TOOLS.map((t) => [t.name, t]));
  assert.equal(byName.list_tags.annotations.readOnlyHint, true);
  for (const t of ['add_tag', 'change_tag', 'delete_tag']) {
    assert.equal(byName[t].annotations.readOnlyHint, false, `${t} writes`);
    assert.match(byName[t].description, /permissions in me includes manageTags/, `${t} says what it needs`);
  }
  assert.equal(byName.delete_tag.annotations.destructiveHint, true, 'delete_tag is marked destructive');
  assert.match(byName.delete_tag.description, /Nobody is asked first/, 'delete_tag says it is direct');
  assert.deepEqual(byName.add_tag.inputSchema.required, ['space', 'from', 'name']);
  assert.match(byName.me.description, /manageTags: add_tag, change_tag, delete_tag may run/);
});

// --- the owner's log page (public/agent-page.js logLine) ----------------------------------------------------------------------
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-tags-'));
await test('the agent\'s log page words each tag line by its method, and a refused one says so', async () => {
  // The page's own imports are a browser's (absolute paths): each imported name is stood in for, so logLine runs here as written.
  const src = fs.readFileSync(path.join(ROOT, 'public', 'agent-page.js'), 'utf8').replace(/^import \{([^}]*)\} from '[^']+';$/gm, (_m, names) => names.split(',').map((x) => `const ${x.trim().split(/\s+as\s+/).pop()} = undefined;`).join(' '));
  const file = path.join(base, 'agent-page.mjs');
  fs.writeFileSync(file, src);
  const { logLine } = await import(pathToFileURL(file).href);
  const line = (method, route, status) => logLine({ at: new Date().toISOString(), kind: method === 'GET' ? 'read' : 'write', method, route, status, space: 's1' }, { spaceName: () => 'Camp' });
  assert.equal(line('GET', '/api/spaces/:id/tags', 200).text, 'Read the tags in Camp');
  assert.equal(line('POST', '/api/spaces/:id/tags', 201).text, 'Made a tag in Camp');
  const no = line('POST', '/api/spaces/:id/tags', 403);
  assert.deepEqual([no.text, no.detail.endsWith("didn't work (403)")], ['Made a tag in Camp', true], 'a refused make');
  assert.equal(line('PATCH', '/api/spaces/:id/tags/:tag', 200).text, 'Renamed or recoloured a tag in Camp');
  assert.equal(line('DELETE', '/api/spaces/:id/tags/:tag', 204).text, 'Deleted a tag in Camp');
  assert.match(line('PUT', '/api/spaces/:id/tags/:tag', 403).text, /^Refused: PUT /, 'a method the gate does not let');
});

// --- against a real server --------------------------------------------------------------------------------------------------
let server = null;
async function startServer(dataDir) {
  plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', AGENT_SETUP: 'true',
      LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret',
      AGENT_WRITES_PER_MINUTE: '200', AGENT_MAX_WRITES_PER_MINUTE: '200', AGENT_READS_PER_MINUTE: '500', AGENT_MAX_READS_PER_MINUTE: '500' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const s = { child, out: '', port: 0 };
  child.stdout.on('data', (d) => { s.out += d; });
  child.stderr.on('data', (d) => { s.out += d; });
  s.port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${s.out}`)); }, 30000);
    const onData = () => { const m = /listening on :(\d+)/.exec(s.out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${s.out}`)); });
  });
  s.stop = () => new Promise((resolve) => { if (child.exitCode !== null || child.signalCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  return s;
}
function call(method, urlPath, { body, cookie, token, raw, type } = {}) {
  const payload = raw !== undefined ? raw : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = type || 'application/json'; headers['content-length'] = payload.length; }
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
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
async function signIn(login, password) {
  const r = await call('POST', '/api/login', { body: { login, password } });
  assert.equal(r.status, 200, `${login} signs in: ${r.text}`);
  return `app_session=${r.json.token}`;
}
const ok = (r, what, status = 200) => assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 400)}`);
const refused = (r, what, status, error) => {
  assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 400)}`);
  if (error instanceof RegExp) assert.match(r.json?.error || '', error, what);
  else assert.equal(r.json && r.json.error, error, what);
};
let rpcId = 1;
const tool = (token, name, args) => call('POST', '/mcp', { token, body: { jsonrpc: '2.0', id: rpcId++, method: 'tools/call', params: { name, arguments: args } } });
const resultOf = (r, what) => {
  ok(r, what);
  const res = r.json?.result;
  assert.ok(res && Array.isArray(res.content), `${what}: a tool result (${r.text.slice(0, 300)})`);
  return { isError: res.isError === true, text: res.content[0].text };
};

// A throwaway module that opts in to tags, made as tools/check-tags.mjs makes it: Documents' manifest (view and edit) without
// its actions, installed as an uploaded module.
function tagModuleZip(dir) {
  const src = path.join(dir, 'tagnotes');
  fs.mkdirSync(path.join(src, 'src'), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', 'documents', 'module.json'), 'utf8'));
  Object.assign(manifest, { id: 'tagnotes', name: 'Tag notes', version: '1.0.0', tags: true });
  delete manifest.actions;
  for (const kind of manifest.refs?.produces || []) { delete kind.handedOver; delete kind.openWhile; }
  fs.writeFileSync(path.join(src, 'module.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(src, 'src', 'tagnotes.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Tag notes</title><style>/*__CSS__*/</style></head><body><script>/*__JS__*/</script></body></html>');
  fs.writeFileSync(path.join(src, 'src', 'tagnotes.css'), 'body { margin: 0; }');
  fs.writeFileSync(path.join(src, 'src', 'tagnotes.js'), '// nothing: the check uses only the routes');
  return { zip: buildModule(src).zip, write: manifest.access.write };
}

try {
  server = await startServer(path.join(base, 'data'));
  const admin = await signIn('admin', 'admin-password-1');
  ok(await call('PATCH', '/api/settings', { cookie: admin, body: { agents: true, setupAgents: true } }), 'Agents and set-up agents on');
  const { zip, write } = tagModuleZip(base);
  ok(await call('POST', '/api/modules', { cookie: admin, raw: zip, type: 'application/zip' }), 'the tag module installs', 201);
  ok(await call('PATCH', '/api/modules/tagnotes', { cookie: admin, body: { enabled: true } }), 'and turns on');
  const todo = await call('POST', '/api/modules/bundled/todo/install', { cookie: admin });
  assert.ok([200, 201].includes(todo.status), todo.text);
  if (!todo.json.module?.enabled) ok(await call('PATCH', '/api/modules/todo', { cookie: admin, body: { enabled: true } }), 'To-do on');
  const mia = (await call('POST', '/api/users', { cookie: admin, body: { login: 'mia', password: 'mia-password-1', displayName: 'Mia', role: 'member' } })).json.user;
  const agent = (await call('POST', '/api/users', { cookie: admin, body: { agent: true } })).json.user;
  const setup = (await call('POST', '/api/users', { cookie: admin, body: { agent: true, kind: 'setup' } })).json.user;
  const camp = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [agent.key, mia.key] } })).json.space.id;
  const lodge = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Lodge', members: [agent.key, mia.key] } })).json.space.id;
  const away = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Away', members: [mia.key] } })).json.space.id;
  const miaC = await signIn('mia', 'mia-password-1');
  const A = (await call('POST', `/api/users/${agent.key}/token`, { cookie: admin })).json.token;
  const SET = (await call('POST', `/api/users/${setup.key}/token`, { cookie: admin })).json.token;
  const L = (space) => `/api/spaces/${space}/tags`;
  const column = (body) => call('PATCH', '/api/roles/agent', { cookie: admin, body });

  // A tag a person made in each space, and one in the space the agent is not in.
  const miaTag = (await call('POST', L(camp), { cookie: miaC, body: { name: 'beach', from: 'tagnotes' } })).json.tag;
  const lodgeTag = (await call('POST', L(lodge), { cookie: miaC, body: { name: 'fire', from: 'tagnotes' } })).json.tag;
  const awayTag = (await call('POST', L(away), { cookie: miaC, body: { name: 'far', from: 'tagnotes' } })).json.tag;
  assert.ok(miaTag?.id && lodgeTag?.id && awayTag?.id, 'a person makes the tags');

  await test('the Roles grid: a box in the Agent column, off; never the set-up agent\'s or a guest\'s; other never rows still refused', async () => {
    const roles = (await call('GET', '/api/roles', { cookie: admin })).json;
    assert.ok(roles.permissions.some((p) => p.key === 'manageTags'), 'the row');
    assert.ok(!roles.never.agent.includes('manageTags'), 'tickable in the Agent column');
    assert.ok(roles.never.setup.includes('manageTags'), 'never the set-up agent\'s');
    assert.ok(roles.never.guest.includes('manageTags'), 'never a guest\'s');
    assert.equal(roles.roles.agent.manageTags, false, 'off to start with');
    assert.equal(roles.roles.setup.manageTags, false);
    refused(await column({ canKick: true }), 'kick, still', 400, 'An agent can never have "Kick other people".');
    refused(await column({ manageTags: true, manageComments: true }), 'a never row beside it', 400, 'An agent can never have "Delete other people\'s comments".');
    assert.equal((await call('GET', '/api/roles', { cookie: admin })).json.roles.agent.manageTags, false, 'a refused patch ticks nothing');
    refused(await call('PATCH', '/api/roles/setup', { cookie: admin, body: { manageTags: true } }), 'the set-up agent', 400, /^A set-up agent can never have "Rename, recolour and delete .*tags"\.$/);
    refused(await call('PATCH', '/api/roles/agent', { cookie: miaC, body: { manageTags: true } }), 'a member', 403, /./);
  });

  await test('unticked: the agent reads the list; making, renaming, recolouring and deleting are the gate\'s 403', async () => {
    const list = await call('GET', L(camp), { token: A });
    ok(list, 'the list');
    assert.deepEqual(list.json.tags.map((t) => t.name), ['beach']);
    ok(await call('GET', `${L(camp)}?from=tagnotes`, { token: A }), 'the list, from a module');
    refused(await call('POST', L(camp), { token: A, body: { name: 'sea', from: 'tagnotes' } }), 'make', 403, CANT);
    refused(await call('PATCH', `${L(camp)}/${miaTag.id}`, { token: A, body: { name: 'shore' } }), 'rename', 403, CANT);
    refused(await call('PATCH', `${L(camp)}/${miaTag.id}`, { token: A, body: { color: '#336699' } }), 'recolour', 403, CANT);
    refused(await call('DELETE', `${L(camp)}/${miaTag.id}`, { token: A }), 'delete', 403, CANT);
    const me = (await call('GET', '/api/agent/me', { token: A })).json;
    assert.ok(!me.permissions.includes('manageTags'), 'me does not list it');
    assert.deepEqual((await call('GET', L(camp), { cookie: miaC })).json.tags.map((t) => t.name), ['beach'], 'nothing changed');
  });

  let made = null;
  await test('ticked: it makes, renames, recolours and deletes; the routes\' own checks stay', async () => {
    ok(await column({ manageTags: true }), 'the owner ticks it');
    assert.ok((await call('GET', '/api/agent/me', { token: A })).json.permissions.includes('manageTags'), 'me lists it');
    const first = await call('POST', L(camp), { token: A, body: { name: 'Sea View', from: 'tagnotes' } });
    ok(first, 'made', 201);
    made = first.json.tag;
    assert.equal(made.name, 'sea-view');
    const again = await call('POST', L(camp), { token: A, body: { name: 'sea-view', from: 'tagnotes' } });
    ok(again, 'the same name answers the tag');
    assert.equal(again.json.tag.id, made.id);
    refused(await call('POST', L(camp), { token: A, body: { name: 'x' } }), 'no module', 404, 'There is no such module.');
    refused(await call('POST', L(camp), { token: A, body: { name: 'x', from: 'todo' } }), 'a module without tags', 403, 'That module does not use tags.');
    refused(await call('POST', L(camp), { token: A, body: { name: 'a b c d e f g h i j k l m n', from: 'tagnotes' } }), 'too long', 400, 'A tag can be at most 24 characters.');
    const renamed = await call('PATCH', `${L(camp)}/${made.id}`, { token: A, body: { name: 'Seaside' } });
    ok(renamed, 'renamed');
    assert.equal(renamed.json.tag.name, 'seaside');
    const coloured = await call('PATCH', `${L(camp)}/${made.id}?from=tagnotes`, { token: A, body: { color: '#336699' } });
    ok(coloured, 'recoloured');
    assert.deepEqual([coloured.json.tag.name, coloured.json.tag.color], ['seaside', '#336699']);
    refused(await call('PATCH', `${L(camp)}/${made.id}`, { token: A, body: { color: 'blue' } }), 'a bad colour', 400, "A tag's colour must be a colour (#rrggbb), or none.");
    refused(await call('PATCH', `${L(camp)}/${made.id}`, { token: A, body: { name: 'beach' } }), 'a taken name', 409, 'Another tag already has that name.');
    refused(await call('PATCH', `${L(camp)}/${made.id}`, { token: A, body: {} }), 'nothing to change', 400, 'Send a new name or a new colour.');
    ok(await call('DELETE', `${L(camp)}/${miaTag.id}`, { token: A }), 'deleted at once, a person\'s tag too', 204);
    refused(await call('DELETE', `${L(camp)}/${miaTag.id}`, { token: A }), 'gone', 404, 'There is no such tag.');
    assert.deepEqual((await call('GET', L(camp), { cookie: miaC })).json.tags.map((t) => [t.name, t.color]), [['seaside', '#336699']], 'a person sees what it did');
    // Its column without the module's write: making a tag is refused as the route refuses anyone; managing is not about a module.
    ok(await column({ [`module.tagnotes.${write}`]: false }), 'the module\'s write off for agents');
    refused(await call('POST', L(camp), { token: A, body: { name: 'dunes', from: 'tagnotes' } }), 'no write in the module', 403, "Your role can't do that in this module.");
    ok(await call('PATCH', `${L(camp)}/${made.id}`, { token: A, body: { color: '' } }), 'a recolour needs no module');
    ok(await column({ [`module.tagnotes.${write}`]: true }), 'and back on');
  });

  await test('places: a space it is not in is the gate\'s 404; a tag of its other space is not found here', async () => {
    refused(await call('GET', L(away), { token: A }), 'read', 404, 'no such space');
    refused(await call('POST', L(away), { token: A, body: { name: 'x', from: 'tagnotes' } }), 'make', 404, 'no such space');
    refused(await call('PATCH', `${L(away)}/${awayTag.id}`, { token: A, body: { name: 'y' } }), 'rename', 404, 'no such space');
    refused(await call('DELETE', `${L(away)}/${awayTag.id}`, { token: A }), 'delete', 404, 'no such space');
    refused(await call('GET', L('nosuchspace'), { token: A }), 'no space at all', 404, 'no such space');
    refused(await call('PATCH', `${L(camp)}/${lodgeTag.id}`, { token: A, body: { name: 'y' } }), 'another space\'s tag, by id', 404, 'There is no such tag.');
    refused(await call('DELETE', `${L(camp)}/${awayTag.id}`, { token: A }), 'a far space\'s tag, by id', 404, 'There is no such tag.');
    assert.deepEqual((await call('GET', L(away), { cookie: miaC })).json.tags.map((t) => t.name), ['far'], 'the far space is as it was');
    assert.deepEqual((await call('GET', L(lodge), { cookie: miaC })).json.tags.map((t) => t.name), ['fire'], 'and its other space');
  });

  await test('the log: each call a line with its route, method and kind', async () => {
    const entries = (await call('GET', `/api/users/${agent.key}/agent-log`, { cookie: admin })).json.entries;
    const has = (method, route, kind, status) => entries.some((e) => e.method === method && e.route === route && e.kind === kind && e.status === status && (status === 404 || e.space === camp));
    assert.ok(has('GET', '/api/spaces/:id/tags', 'read', 200), 'the list, a read');
    assert.ok(has('POST', '/api/spaces/:id/tags', 'write', 201), 'made, a write');
    assert.ok(has('POST', '/api/spaces/:id/tags', 'write', 403), 'refused, still counted');
    assert.ok(has('PATCH', '/api/spaces/:id/tags/:tag', 'write', 200), 'renamed');
    assert.ok(has('DELETE', '/api/spaces/:id/tags/:tag', 'write', 204), 'deleted');
    assert.ok(has('DELETE', '/api/spaces/:id/tags/:tag', 'write', 404), 'not here');
  });

  await test('MCP: the four tools list and call; unticked, a write is the gate\'s 403 as a tool error', async () => {
    const listed = (await call('POST', '/mcp', { token: A, body: { jsonrpc: '2.0', id: rpcId++, method: 'tools/list' } })).json.result.tools.map((t) => t.name);
    for (const t of TAG_TOOLS) assert.ok(listed.includes(t), `${t} listed`);
    const list = resultOf(await tool(A, 'list_tags', { space: camp }), 'list_tags');
    assert.deepEqual([list.isError, JSON.parse(list.text).tags.map((t) => t.name)], [false, ['seaside']]);
    const add = resultOf(await tool(A, 'add_tag', { space: camp, from: 'tagnotes', name: 'Pier', color: '#aa3300' }), 'add_tag');
    assert.equal(add.isError, false, add.text);
    const pier = JSON.parse(add.text).tag;
    assert.deepEqual([pier.name, pier.color], ['pier', '#aa3300']);
    const bad = resultOf(await tool(A, 'add_tag', { space: camp, from: 'tagnotes', name: '<b>' }), 'add_tag, a bad name');
    assert.deepEqual([bad.isError, bad.text], [true, 'A tag can hold letters, digits and dashes only.'], 'the route\'s sentence');
    const missing = resultOf(await tool(A, 'add_tag', { space: camp, name: 'x' }), 'add_tag without from');
    assert.deepEqual([missing.isError, missing.text], [true, 'from is needed.']);
    const change = resultOf(await tool(A, 'change_tag', { space: camp, tag: pier.id, name: 'jetty' }), 'change_tag');
    assert.deepEqual([change.isError, JSON.parse(change.text).tag.name], [false, 'jetty']);
    const del = resultOf(await tool(A, 'delete_tag', { space: camp, tag: pier.id }), 'delete_tag');
    assert.deepEqual([del.isError, del.text], [false, 'Done.']);
    const gone = resultOf(await tool(A, 'delete_tag', { space: camp, tag: pier.id }), 'delete_tag again');
    assert.deepEqual([gone.isError, gone.text], [true, 'There is no such tag.']);
    const far = resultOf(await tool(A, 'list_tags', { space: away }), 'list_tags elsewhere');
    assert.deepEqual([far.isError, far.text], [true, 'no such space']);
    ok(await column({ manageTags: false }), 'the owner unticks it');
    const off = resultOf(await tool(A, 'add_tag', { space: camp, from: 'tagnotes', name: 'nope' }), 'add_tag unticked');
    assert.deepEqual([off.isError, off.text], [true, CANT]);
    const offDel = resultOf(await tool(A, 'delete_tag', { space: camp, tag: made.id }), 'delete_tag unticked');
    assert.deepEqual([offDel.isError, offDel.text], [true, CANT]);
    assert.equal(resultOf(await tool(A, 'list_tags', { space: camp }), 'list_tags unticked').isError, false, 'reading needs nothing');
  });

  await test('the set-up agent: listed none, can\'t call them, refused on the routes', async () => {
    const listed = (await call('POST', '/mcp', { token: SET, body: { jsonrpc: '2.0', id: rpcId++, method: 'tools/list' } })).json.result.tools.map((t) => t.name);
    for (const t of TAG_TOOLS) assert.ok(!listed.includes(t), `${t} is not listed`);
    const r = await tool(SET, 'list_tags', { space: camp });
    ok(r, 'an answer');
    assert.equal(r.json.error?.message, 'There is no tool named list_tags.');
    refused(await call('GET', L(camp), { token: SET }), 'the list', 403, CANT);
    refused(await call('POST', L(camp), { token: SET, body: { name: 'x', from: 'tagnotes' } }), 'make', 403, CANT);
    refused(await call('DELETE', `${L(camp)}/${made.id}`, { token: SET }), 'delete', 403, CANT);
  });
} catch (err) {
  failed += 1;
  console.error(`FAIL the server run\n${err.stack || err}${server ? `\n${server.out.slice(-3000)}` : ''}`);
} finally {
  if (server) await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-agent-tags: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-agent-tags: ${n} checks passed`);
