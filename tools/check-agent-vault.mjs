#!/usr/bin/env node
/*
 * check-agent-vault.mjs -- an agent adds one file to a space's Vault (documentation/plans/plan-agent-vault.md, step 1), against
 * a real server on a throwaway DATA_DIR and VAULT_DIR, through real HTTP, and the agent log's day count on its own:
 *   - the gate: POST /api/modules/:id/library is on the list with place spaceQuery and needs agentFiles, the Agents group's
 *     "Add files to the Vault" row, off by default; unticked, REST and add_file are 403 "An agent can't do that." and nothing is
 *     kept; ticked with the Vault's own `add` row unticked in the Agent column, the route's own 403;
 *   - a PNG lands: 201 with the file and its pointer, `by` the agent, everyone in the space sees it when no visibility is given;
 *     only-me and chosen people work as for a person; where a picture was taken is removed even when keepPosition=1 is sent;
 *   - refused: over 25 MB (413, the agent's sentence, before the body is read), SVG (named .svg, or SVG bytes named .png), HTML
 *     named .png, a double extension, a program named .png (400); path tricks in the name are cleaned and the bytes stay in the
 *     space's folder; a space not the agent's, a closed space and a space sent twice are 404; a module that is not a
 *     library is 404; the 21st file of a day and a file past 200 MB of the day are 429 with Retry-After, counted from the log
 *     after a restart;
 *   - a guest pass and a person outside the space are refused as before; a person's own upload is as before (no pointer,
 *     keepPosition=1 keeps where it was taken);
 *   - the agent still can't list, read, download, rename, remove, re-share, give a thumbnail or make a share link (403);
 *   - the log line has the file's id and size and never its name; a call is one write; me tells the day's file counts;
 *   - Undo: the review line names the file, for an approver who may see it; a member's review and the agent's token are 403;
 *     the moderator's Undo removes the file (bytes too), a second is 409; a file hidden from the moderator is not listed for them
 *     and its Undo is 404; an owner undoes it;
 *   - MCP add_file: listed; text (Markdown) and data (base64) land the same file; exactly one of them; text needs .md; data must
 *     be base64; a ~1 MB add_file message is taken, one over 3 MB is 413 "The message is over 3 MB.", any other message over
 *     64 KB is still 413 "The message is over 64 KB."; unticked it is the gate's 403 as a tool error; it counts as one write.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { AGENT_ROUTES, AGENT_ONLY_PERMISSIONS, AGENT_DEFAULTS, AGENT_BUILT_IN, AGENT_FILE_LIMITS } = require(path.join(ROOT, 'server', 'agent-routes.js'));
const { AgentLog } = require(path.join(ROOT, 'server', 'agent-log.js'));
const { TOOLS } = require(path.join(ROOT, 'server', 'mcp.js'));

const CANT = "An agent can't do that.";
const TOO_BIG = 'An agent can add files of at most 25 MB.';
const DAY_FULL = 'The agent has added as many files as it may today.';
const KIND = "That kind of file can't be added here. It takes pictures (JPEG, PNG, WebP, GIF), audio (MP3, OGG, WAV, M4A), video (MP4, WebM, MOV), PDF and Markdown.";
const MISMATCH = "That file's name or type doesn't match what is in it.";
const NO_SPACE = 'no such space';
const UNDONE = 'That was undone already.';
const MB = 1024 * 1024;
const LIVEKIT = { LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' };

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

// --- on their own --------------------------------------------------------------------------------------------------------
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-vault-'));

await test('the gate entry, the row and the limits are as the plan says', () => {
  const e = AGENT_ROUTES.filter((r) => r.path === '/api/modules/:id/library');
  assert.deepEqual(e.map((r) => ({ ...r })), [{ kind: 'agent', method: 'post', path: '/api/modules/:id/library', counts: 'write', place: 'spaceQuery', needs: 'agentFiles' }], 'one entry, POST only, the ordinary agent only');
  assert.ok(!AGENT_ROUTES.some((r) => /\/library\//.test(r.path)), 'no route about one file (content, thumb, rename, remove, uses) is on the list');
  assert.ok(!AGENT_ROUTES.some((r) => /share/.test(r.path)), 'no share-link route is on the list');
  const row = AGENT_ONLY_PERMISSIONS.find((p) => p.key === 'agentFiles');
  assert.deepEqual({ ...row }, { key: 'agentFiles', label: 'Add files to the Vault', group: 'Agents', agentOnly: true, column: 'agent' });
  assert.ok(AGENT_BUILT_IN.includes('agentFiles'));
  assert.equal(AGENT_DEFAULTS.agentFiles, false, 'off by default');
  assert.deepEqual({ ...AGENT_FILE_LIMITS }, { fileBytes: 25 * MB, perDay: 20, bytesPerDay: 200 * MB });
  const t = TOOLS.find((x) => x.name === 'add_file');
  assert.ok(t && t.inputSchema.type === 'object' && t.annotations.readOnlyHint === false, 'add_file is listed as a write');
  assert.deepEqual(t.inputSchema.required, ['space', 'name']);
  assert.equal(t.check, undefined, 'tools/list shows no code');
});

await test('the agent log counts files and bytes a day, holds a place while one arrives, and reads them back', () => {
  const dir = path.join(base, 'log');
  const log = new AgentLog(dir);
  const L = { perDay: 3, bytesPerDay: 100 };
  const a = log.takeFile('agent001', 40, L);
  const b = log.takeFile('agent001', 40, L);
  assert.ok(a.ok && b.ok);
  assert.equal(log.takeFile('agent001', 30, L).ok, false, 'the bytes held by two arriving count');
  b.done(null); // not kept: its place goes back
  const c = log.takeFile('agent001', 30, L);
  assert.ok(c.ok, 'a refused one gave its place back');
  a.done(10); // kept smaller than declared (a picture cleaned)
  c.done(30);
  assert.deepEqual([log.usedToday('agent001').files, log.usedToday('agent001').fileBytes], [2, 40]);
  const d = log.takeFile('agent001', 60, L);
  assert.ok(d.ok);
  d.done(60);
  const e = log.takeFile('agent001', 1, L);
  assert.equal(e.ok, false, 'the fourth file of three a day');
  assert.ok(e.retrySeconds >= 1 && e.retrySeconds <= 86400);
  // Written lines are what a restart counts: only status 201 with a file id and a size.
  for (const [file, size, status] of [['a'.repeat(24), 10, 201], ['b'.repeat(24), 20, 201], ['c'.repeat(24), 99, 400], ['not-an-id', 99, 201]]) {
    log.write({ agent: 'agent002', token: 't', method: 'POST', route: '/api/modules/:id/library', file, size, status, kind: 'write' });
  }
  const again = new AgentLog(dir);
  assert.deepEqual([again.usedToday('agent002').files, again.usedToday('agent002').fileBytes], [2, 30]);
  const line = fs.readFileSync(path.join(dir, 'agent-log', 'agent002', `${new Date().toISOString().slice(0, 10)}.jsonl`), 'utf8').split('\n')[0];
  assert.deepEqual(Object.keys(JSON.parse(line)).slice(-2), ['file', 'size'], 'the file and its size, on its own line');
  log.write({ agent: 'agent003', token: 't', method: 'GET', route: '/x', status: 200, kind: 'read' });
  const other = JSON.parse(fs.readFileSync(path.join(dir, 'agent-log', 'agent003', `${new Date().toISOString().slice(0, 10)}.jsonl`), 'utf8'));
  assert.ok(!('file' in other) && !('size' in other), 'no other line carries them');
});

// --- a server ------------------------------------------------------------------------------------------------------------
async function startServer(dataDir, vaultDir, env = {}) {
  plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, VAULT_DIR: vaultDir, TZ: 'UTC', ...LIVEKIT, ...env },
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
  return server;
}

function call(server, method, urlPath, { body, raw, type, cookie, token, headers: extra, declare } = {}) {
  const payload = raw !== undefined ? raw : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `127.0.0.1:${server.port}`, accept: 'application/json, text/event-stream', ...(extra || {}) };
  if (payload) { headers['content-type'] = type || 'application/json'; headers['content-length'] = payload.length; }
  if (declare !== undefined) { headers['content-type'] = type || 'application/octet-stream'; headers['content-length'] = declare; }
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        const text = bytes.toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        if (declare !== undefined) req.destroy();
        resolve({ status: res.statusCode, json, text, bytes, headers: res.headers });
      });
    });
    req.on('error', (err) => { if (declare === undefined) reject(err); });
    if (payload) req.write(payload);
    // A size declared only (declare): the head is sent and the body never is; the answer must come before any of it.
    if (declare === undefined) req.end(); else req.flushHeaders();
  });
}
const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
const ok = (r, what, status = 200) => assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
const refused = (r, status, error, what) => {
  assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
  if (error !== null) assert.equal(r.json?.error, error, `${what}: the sentence`);
};
const today = () => new Date().toISOString().slice(0, 10);
const logLines = (dir, key) => {
  const file = path.join(dir, 'agent-log', key, `${today()}.jsonl`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
};

// The pictures and files sent.
const fixture = (name) => fs.readFileSync(path.join(ROOT, 'tools', 'fixtures', 'vault', name));
const png = fixture('pic.png');
const gifOf = (blocks) => {
  const screen = Buffer.alloc(13); screen.write('GIF89a', 0, 'latin1'); screen.writeUInt16LE(2, 6); screen.writeUInt16LE(2, 8); screen[10] = 0x80;
  const frame = Buffer.alloc(10); frame[0] = 0x2c; frame.writeUInt16LE(2, 5); frame.writeUInt16LE(2, 7);
  return Buffer.concat([screen, Buffer.from([255, 255, 255, 0, 0, 0]), ...blocks, frame, Buffer.from([2, 2, 0x44, 0x01, 0]), Buffer.from([0x3b])]);
};
// XMP as Adobe writes it in a GIF, naming where the picture was taken.
const gifXmp = Buffer.concat([Buffer.from([0x21, 0xff, 11]), Buffer.from('XMP DataXMP', 'latin1'),
  Buffer.from('<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description exif:GPSLatitude="52,30.0N" exif:GPSLongitude="13,24.0E"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>', 'latin1'),
  Buffer.from([1, ...Array.from({ length: 256 }, (_, k) => 255 - k), 0])]);
const placedGif = gifOf([gifXmp]);
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const html = Buffer.from('<!DOCTYPE html><html><body><script>alert(document.cookie)</script></body></html>');
const program = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 0x90)]);
const elf = Buffer.concat([Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]), Buffer.alloc(200)]);
const md = (words) => Buffer.from(`# ${words}\n\nA note.\n`);

const dataDir = path.join(base, 'data');
const vaultDir = path.join(base, 'vault');
const env = { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', AGENT_WRITES_PER_MINUTE: '100', AGENT_MAX_WRITES_PER_MINUTE: '100', AGENT_READS_PER_MINUTE: '300', AGENT_MAX_READS_PER_MINUTE: '300' };
let server = await startServer(dataDir, vaultDir, env);
try {
  const login = async (who, password) => { const r = await call(server, 'POST', '/api/login', { body: { login: who, password } }); ok(r, `${who} signs in`); return cookieOf(r); };
  let admin = await login('admin', 'admin-password-1');
  ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
  ok(await call(server, 'POST', '/api/modules/bundled/vault/install', { cookie: admin, body: {} }), 'the Vault installs', 201);
  ok(await call(server, 'PATCH', '/api/modules/vault', { cookie: admin, body: { enabled: true, allSpaces: true } }), 'the Vault is on');
  ok(await call(server, 'POST', '/api/modules/bundled/todo/install', { cookie: admin, body: {} }), 'the To-do installs', 201);
  ok(await call(server, 'PATCH', '/api/modules/todo', { cookie: admin, body: { enabled: true, allSpaces: true } }), 'the To-do is on');
  const people = {};
  for (const [who, role] of [['olga', 'owner'], ['mia', 'member'], ['lis', 'member'], ['mod', 'member'], ['out', 'member']]) {
    const r = await call(server, 'POST', '/api/users', { cookie: admin, body: { login: who, displayName: who, role, password: 'member-password-1' } });
    ok(r, `make ${who}`, 201);
    people[who] = { key: r.json.user.key, cookie: await login(who, 'member-password-1') };
  }
  const K = (w) => people[w].key;
  const space = async (name, members) => (await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name, members } })).json.space.id;
  const S1 = await space('Bug Squash', [K('mia'), K('lis'), K('mod')]);
  const S2 = await space('Elsewhere', [K('out')]);
  const S3 = await space('Shut', [K('mia')]);
  ok(await call(server, 'PATCH', `/api/users/${K('mod')}/spaces/${S1}`, { cookie: admin, body: { permissions: { moderator: true } } }), 'mod moderates Bug Squash');
  const makeAgent = async (name, spaces) => {
    // Each agent is one person's: a person's agents share their limits.
    const mine = `of${name.toLowerCase()}`;
    const of = (await call(server, 'POST', '/api/users', { cookie: admin, body: { login: mine, password: 'member-password-1', role: 'member' } })).json.user.key;
    const cookie = await login(mine, 'member-password-1');
    const agent = (await call(server, 'POST', '/api/users', { cookie, body: { agent: true, displayName: name } })).json.user;
    for (const id of spaces) {
      const sp = (await call(server, 'GET', `/api/spaces/${id}`, { cookie: admin })).json.space;
      ok(await call(server, 'PATCH', `/api/spaces/${id}`, { cookie: admin, body: { members: [...sp.members, of] } }), `${name}'s person joins`);
      ok(await call(server, 'PATCH', `/api/users/${agent.key}/spaces/${id}`, { cookie, body: { member: true } }), `${name} joins`);
    }
    const token = (await call(server, 'POST', `/api/users/${agent.key}/token`, { cookie })).json.token;
    return { key: agent.key, token };
  };
  const A = await makeAgent('Claude', [S1, S3]);
  const D = await makeAgent('Counter', [S1]);
  const E = await makeAgent('Bytes', [S1]);
  ok(await call(server, 'PATCH', `/api/spaces/${S3}`, { cookie: admin, body: { closed: true } }), 'Shut is closed for set up');
  const lib = (sp, name, q = '') => `/api/modules/vault/library?space=${sp}&name=${encodeURIComponent(name)}${q}`;
  const add = (who, sp, name, bytes, type, q) => call(server, 'POST', lib(sp, name, q), { token: who.token, raw: bytes, type });
  const listOf = async (cookie, sp = S1) => (await call(server, 'GET', `/api/modules/vault/library?space=${sp}`, { cookie })).json.files;
  const filesOnDisk = () => (fs.existsSync(vaultDir) ? fs.readdirSync(vaultDir, { recursive: true }).map(String) : []);
  let nextId = 1;
  const tool = (who, name, args) => call(server, 'POST', '/mcp', { token: who.token, body: { jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } } });
  const result = (r, what) => {
    ok(r, what);
    const c = r.json?.result?.content;
    assert.ok(Array.isArray(c) && c[0]?.type === 'text', `${what}: a tool result: ${r.text.slice(0, 300)}`);
    let json = null;
    try { json = JSON.parse(c[0].text); } catch { /* a sentence */ }
    return { isError: r.json.result.isError === true, text: c[0].text, json };
  };
  const me = async (who) => (await call(server, 'GET', '/api/agent/me', { token: who.token })).json;

  await test('unticked, the agent cannot add a file: REST and add_file are 403 and nothing is kept', async () => {
    assert.ok(!(await me(A)).permissions.includes('agentFiles'), 'me does not list agentFiles');
    refused(await add(A, S1, 'pic.png', png, 'image/png'), 403, CANT, 'REST');
    const t = result(await tool(A, 'add_file', { space: S1, name: 'pic.png', data: png.toString('base64') }), 'add_file');
    assert.deepEqual([t.isError, t.text], [true, CANT]);
    assert.deepEqual(await listOf(admin), [], 'nothing kept');
  });

  ok(await call(server, 'PATCH', '/api/roles/agent', { cookie: admin, body: { agentFiles: true } }), 'tick Add files to the Vault');

  await test("ticked, the Vault's own add row still decides", async () => {
    assert.ok((await me(A)).permissions.includes('agentFiles'), 'me lists agentFiles');
    ok(await call(server, 'PATCH', '/api/roles/agent', { cookie: admin, body: { 'module.vault.add': false } }), 'untick the Vault\'s add for agents');
    refused(await add(A, S1, 'pic.png', png, 'image/png'), 403, "Your role can't do that in Vault.", 'the Vault\'s add unticked');
    ok(await call(server, 'PATCH', '/api/roles/agent', { cookie: admin, body: { 'module.vault.add': true } }), 'tick it again');
    const roles = (await call(server, 'PATCH', '/api/roles/member', { cookie: admin, body: { agentFiles: true } }));
    refused(roles, 400, 'Only an agent can have "Add files to the Vault".', 'a person\'s column can\'t have the row');
  });

  let first = null;
  await test('a PNG lands: 201 with its pointer, by the agent, seen by everyone in the space, logged by id and size only', async () => {
    const before = (await me(A)).limits;
    const r = await add(A, S1, 'sketch.png', png, 'image/png');
    ok(r, 'added', 201);
    first = r.json.file;
    assert.deepEqual(Object.keys(r.json).sort(), ['file', 'pointer']);
    assert.deepEqual(r.json.pointer, { module: 'vault', kind: 'file', id: first.id, scope: 'space', space: S1 });
    assert.deepEqual([first.name, first.type, first.group, first.by, first.visibility, first.hasThumb], ['sketch.png', 'image/png', 'image', A.key, 'everyone', false]);
    assert.ok(first.size > 0 && first.size <= png.length, 'its size as kept (a picture loses what rides along)');
    for (const who of ['mia', 'lis', 'mod']) assert.ok((await listOf(people[who].cookie)).some((f) => f.id === first.id && f.by === A.key), `${who} sees it`);
    const after = (await me(A)).limits;
    assert.equal(after.writes.usedToday - before.writes.usedToday, 1, 'one write');
    assert.deepEqual([after.files.usedToday, after.files.bytesToday, after.files.perDay, after.files.bytesPerDay, after.files.fileBytes], [1, first.size, 20, 200 * MB, 25 * MB]);
    // The owner's page reads the same numbers from the log's first page (it cannot read the agent's me): an ordinary agent's usedToday carries them.
    const logged = (await call(server, 'GET', `/api/users/${A.key}/agent-log`, { cookie: admin })).json.usedToday;
    assert.deepEqual(logged.files, after.files, 'the log\'s usedToday.files is the me answer\'s limits.files');
    const line = logLines(dataDir, A.key).find((l) => l.file === first.id);
    assert.ok(line, 'a log line names the file');
    assert.deepEqual([line.route, line.method, line.space, line.module, line.status, line.kind, line.size], ['/api/modules/:id/library', 'POST', S1, 'vault', 201, 'write', first.size]);
    assert.ok(!fs.readFileSync(path.join(dataDir, 'agent-log', A.key, `${today()}.jsonl`), 'utf8').includes('sketch'), 'never the name');
    const recs = JSON.parse(fs.readFileSync(path.join(dataDir, 'agent-records.json'), 'utf8')).changes.filter((c) => c.object?.id === first.id);
    assert.deepEqual(recs.map((c) => [c.change, c.agent, c.space, c.library, c.object.kind, c.object.key]), [['added', A.key, S1, true, 'file', `file:${first.id}`]], 'kept for an Undo');
  });

  await test('where a picture was taken is removed even when the agent sends keepPosition=1; a person keeps it as before', async () => {
    const r = await add(A, S1, 'walk.gif', placedGif, 'image/gif', '&keepPosition=1');
    ok(r, 'the agent\'s GIF', 201);
    const stored = fs.readFileSync(path.join(vaultDir, '_default', `space-${S1}`, `${r.json.file.id}.bin`));
    assert.ok(!stored.includes(Buffer.from('GPSLatitude')), 'no position');
    const p = await call(server, 'POST', lib(S1, 'walk.gif', '&keepPosition=1'), { cookie: people.mia.cookie, raw: placedGif, type: 'image/gif' });
    ok(p, 'the person\'s GIF', 201);
    assert.deepEqual(Object.keys(p.json), ['file'], 'a person\'s answer is as before: no pointer');
    assert.ok(fs.readFileSync(path.join(vaultDir, '_default', `space-${S1}`, `${p.json.file.id}.bin`)).includes(Buffer.from('GPSLatitude')), 'a person may keep it');
    assert.ok(!logLines(dataDir, A.key).some((l) => l.file === p.json.file.id), 'a person\'s file is in no agent\'s log');
    const recs = JSON.parse(fs.readFileSync(path.join(dataDir, 'agent-records.json'), 'utf8')).changes;
    assert.ok(!recs.some((c) => c.object?.id === p.json.file.id), 'nor in the agents\' records');
  });

  let hidden = null;
  await test('only-me and chosen people work as for a person', async () => {
    const o = await add(A, S1, 'private.md', md('Only me'), 'text/markdown', '&visibility=only-me');
    ok(o, 'only-me', 201);
    hidden = o.json.file;
    for (const who of ['mia', 'mod']) assert.ok(!(await listOf(people[who].cookie)).some((f) => f.id === hidden.id), `${who} does not see it`);
    assert.ok((await listOf(people.olga.cookie)).some((f) => f.id === hidden.id), 'an owner sees it');
    const c = await add(A, S1, 'chosen.md', md('For Mia'), 'text/markdown', `&visibility=people&people=${K('mia')}`);
    ok(c, 'chosen people', 201);
    assert.ok((await listOf(people.mia.cookie)).some((f) => f.id === c.json.file.id), 'Mia sees it');
    assert.ok(!(await listOf(people.lis.cookie)).some((f) => f.id === c.json.file.id), 'Lis does not');
    refused(await add(A, S1, 'x.md', md('x'), 'text/markdown', `&visibility=people&people=${K('out')}`), 400, 'Everyone chosen must be in this space.', 'someone outside');
    refused(await add(A, S1, 'x.md', md('x'), 'text/markdown', '&visibility=public'), 400, 'Who can see a file is everyone, only-me or people.', 'a bad visibility');
  });

  await test('refused: too big, SVG, HTML, programs, double extensions; path tricks in the name are cleaned', async () => {
    const big = await call(server, 'POST', lib(S1, 'huge.png'), { token: A.token, declare: 25 * MB + 1, type: 'image/png' });
    refused(big, 413, TOO_BIG, 'over 25 MB, answered before the body');
    const bigVideo = await call(server, 'POST', lib(S1, 'clip.mp4'), { token: A.token, declare: 26 * MB, type: 'video/mp4' });
    refused(bigVideo, 413, TOO_BIG, 'a video a person could add is over the agent\'s 25 MB');
    refused(await add(A, S1, 'x.svg', svg, 'image/svg+xml'), 400, KIND, 'SVG');
    refused(await add(A, S1, 'x.png', svg, 'image/png'), 400, null, 'SVG with script named .png');
    refused(await add(A, S1, 'x.png', html, 'image/png'), 400, null, 'HTML named .png');
    refused(await add(A, S1, 'x.png', html, 'application/octet-stream'), 400, null, 'HTML named .png, sent as nothing');
    refused(await add(A, S1, 'x.html', html, 'text/html'), 400, KIND, 'HTML');
    refused(await add(A, S1, 'pic.png.html', png, 'application/octet-stream'), 400, KIND, 'a double extension ending .html');
    refused(await add(A, S1, 'page.html.png', html, 'image/png'), 400, null, 'HTML with a double extension ending .png');
    refused(await add(A, S1, 'run.exe', program, 'application/octet-stream'), 400, KIND, 'a program');
    refused(await add(A, S1, 'run.png', program, 'image/png'), 400, null, 'a program named .png');
    refused(await add(A, S1, 'elf.png', elf, 'image/png'), 400, null, 'an ELF named .png');
    refused(await add(A, S1, 'pic.jpg', png, 'image/jpeg'), 400, MISMATCH, 'a PNG named .jpg');
    refused(await add(A, S1, '', png, 'image/png'), 400, 'Name the file in ?name=.', 'no name');
    refused(await add(A, S1, 'empty.png', Buffer.alloc(0), 'image/png'), 400, 'There is no file in that.', 'no bytes');
    const before = filesOnDisk().length;
    for (const trick of ['../../../etc/passwd.png', '..\\..\\x.png', '/abs/olute.png', '.hidden.png', 'a\u0000b.png', '%2e%2e%2fx.png']) {
      const r = await add(A, S1, trick, png, 'image/png');
      ok(r, `the name ${JSON.stringify(trick)}`, 201);
      assert.ok(!/[/\\\u0000]/.test(r.json.file.name) && !r.json.file.name.startsWith('.'), `cleaned: ${r.json.file.name}`);
      assert.ok(fs.existsSync(path.join(vaultDir, '_default', `space-${S1}`, `${r.json.file.id}.bin`)), 'kept by its id in the space\'s folder');
    }
    assert.equal(filesOnDisk().length, before + 6, 'nothing else was written');
    assert.ok(!fs.existsSync(path.join(vaultDir, '..', 'etc')) && !fs.existsSync('/abs'), 'nothing outside');
  });

  await test('only the agent\'s own spaces: another, a closed one, one sent twice; only a library module', async () => {
    refused(await add(A, S2, 'pic.png', png, 'image/png'), 404, NO_SPACE, 'a space not the agent\'s');
    refused(await add(A, S3, 'pic.png', png, 'image/png'), 404, NO_SPACE, 'a space closed for set up');
    refused(await add(A, 'nosuchsp', 'pic.png', png, 'image/png'), 404, NO_SPACE, 'no such space');
    refused(await call(server, 'POST', `/api/modules/vault/library?space=${S1}&space=${S2}&name=pic.png`, { token: A.token, raw: png, type: 'image/png' }), 404, NO_SPACE, 'a space sent twice');
    refused(await call(server, 'POST', `/api/modules/vault/library?name=pic.png`, { token: A.token, raw: png, type: 'image/png' }), 404, NO_SPACE, 'no space');
    refused(await call(server, 'POST', `/api/modules/todo/library?space=${S1}&name=pic.png`, { token: A.token, raw: png, type: 'image/png' }), 404, 'There is no such module.', 'a module that is not a library');
    assert.ok(!(await listOf(people.out.cookie, S2)).length, 'nothing in Elsewhere');
  });

  await test('a guest pass and a person outside the space are refused as before', async () => {
    const guestToken = (await call(server, 'POST', `/api/spaces/${S1}/guest-link`, { cookie: admin, body: {} })).json.space.guestToken;
    refused(await call(server, 'POST', `${lib(S1, 'g.png')}&guest=${guestToken}`, { raw: png, type: 'image/png' }), 403, 'Guests can\'t use Vault.', 'a guest');
    refused(await call(server, 'POST', lib(S1, 'o.png'), { cookie: people.out.cookie, raw: png, type: 'image/png' }), 404, 'There is no such space.', 'a person outside');
    refused(await call(server, 'POST', lib(S1, 'n.png'), { raw: png, type: 'image/png' }), 401, 'Sign in first.', 'nobody');
  });

  await test('the agent still cannot list, read, download, rename, remove, re-share, give a thumbnail or make a share link', async () => {
    const T = { token: A.token };
    refused(await call(server, 'GET', `/api/modules/vault/library?space=${S1}`, T), 403, CANT, 'list');
    refused(await call(server, 'GET', `/api/modules/vault/library/${first.id}/content?space=${S1}`, T), 403, CANT, 'read bytes');
    refused(await call(server, 'GET', `/api/modules/vault/library/${first.id}/content?space=${S1}&download=1`, T), 403, CANT, 'download');
    refused(await call(server, 'PATCH', `/api/modules/vault/library/${first.id}?space=${S1}`, { ...T, body: { name: 'x.png' } }), 403, CANT, 'rename');
    refused(await call(server, 'PATCH', `/api/modules/vault/library/${first.id}?space=${S1}`, { ...T, body: { visibility: 'only-me' } }), 403, CANT, 'change who sees it');
    refused(await call(server, 'DELETE', `/api/modules/vault/library/${first.id}?space=${S1}`, T), 403, CANT, 'remove');
    refused(await call(server, 'POST', `/api/modules/vault/library/${first.id}/check?space=${S1}`, T), 403, CANT, 'check again');
    refused(await call(server, 'PUT', `/api/modules/vault/library/${first.id}/thumb?space=${S1}`, { ...T, raw: png, type: 'image/png' }), 403, CANT, 'thumbnail');
    refused(await call(server, 'POST', `/api/modules/vault/shares?space=${S1}`, { ...T, body: { files: [first.id], days: 7 } }), 403, CANT, 'a share link');
    refused(await call(server, 'POST', `/api/modules/vault/library?scope=person&name=p.png`, { ...T, raw: png, type: 'image/png' }), 404, NO_SPACE, 'a person\'s own files');
  });

  await test('Undo: the line for approvers who may see the file; the moderator removes it; once; a hidden file is not theirs', async () => {
    refused(await call(server, 'GET', `/api/spaces/${S1}/agent-review`, { cookie: people.mia.cookie }), 403, null, 'a member does not review');
    refused(await call(server, 'GET', `/api/spaces/${S1}/agent-review`, { token: A.token }), 403, null, 'nor the agent');
    const review = (await call(server, 'GET', `/api/spaces/${S1}/agent-review`, { cookie: people.mod.cookie })).json;
    const line = review.done.find((l) => l.object.id === first.id);
    assert.ok(line, 'the moderator sees the line');
    assert.deepEqual([line.change, line.title, line.moduleName, line.undoable, line.agent.key], ['added', 'sketch.png', 'Vault', true, A.key]);
    assert.equal(line.text, `Claude (ofclaude's agent) added a file "sketch.png" in Vault`);
    assert.ok(!review.done.some((l) => l.object.id === hidden.id), 'a file hidden from the moderator is not listed for them');
    const hiddenLine = (await call(server, 'GET', `/api/spaces/${S1}/agent-review`, { cookie: people.olga.cookie })).json.done.find((l) => l.object.id === hidden.id);
    assert.ok(hiddenLine && hiddenLine.undoable, 'an owner sees it');
    refused(await call(server, 'POST', `/api/spaces/${S1}/changes/${hiddenLine.id}/undo`, { cookie: people.mod.cookie, body: {} }), 404, null, 'and the moderator can\'t undo it');
    refused(await call(server, 'POST', `/api/spaces/${S1}/changes/${line.id}/undo`, { cookie: people.mia.cookie, body: {} }), 403, null, 'a member can\'t undo');
    refused(await call(server, 'POST', `/api/spaces/${S1}/changes/${line.id}/undo`, { token: A.token, body: {} }), 403, CANT, 'the agent can\'t undo');
    const u = await call(server, 'POST', `/api/spaces/${S1}/changes/${line.id}/undo`, { cookie: people.mod.cookie, body: {} });
    ok(u, 'the moderator undoes it');
    assert.deepEqual(u.json, { ok: true, change: 'added', object: { module: 'vault', kind: 'file', id: first.id, scope: 'space', space: S1 } });
    assert.ok(!(await listOf(people.mia.cookie)).some((f) => f.id === first.id), 'the file is gone');
    assert.ok(!fs.existsSync(path.join(vaultDir, '_default', `space-${S1}`, `${first.id}.bin`)), 'and its bytes');
    refused(await call(server, 'POST', `/api/spaces/${S1}/changes/${line.id}/undo`, { cookie: people.mod.cookie, body: {} }), 409, UNDONE, 'a second Undo');
    const after = (await call(server, 'GET', `/api/spaces/${S1}/agent-review`, { cookie: people.mod.cookie })).json.done.find((l) => l.id === line.id);
    assert.deepEqual([after.undone, after.undoable, after.why], [true, false, UNDONE]);
    ok(await call(server, 'POST', `/api/users/${A.key}/changes/${hiddenLine.id}/undo`, { cookie: people.olga.cookie, body: {} }), 'an owner undoes the hidden one from the agent\'s page');
    assert.ok(!(await listOf(people.olga.cookie)).some((f) => f.id === hidden.id), 'gone');
  });

  await test('a file a person removed first: its Undo says it is gone', async () => {
    const r = await add(A, S1, 'gone.png', png, 'image/png');
    ok(r, 'added', 201);
    ok(await call(server, 'DELETE', `/api/modules/vault/library/${r.json.file.id}?space=${S1}`, { cookie: people.mod.cookie }), 'the moderator removes it from the Vault');
    const line = (await call(server, 'GET', `/api/spaces/${S1}/agent-review`, { cookie: people.mod.cookie })).json.done.find((l) => l.object.id === r.json.file.id);
    assert.deepEqual([line.undoable, line.why, line.title], [false, 'That is gone.', '']);
    refused(await call(server, 'POST', `/api/spaces/${S1}/changes/${line.id}/undo`, { cookie: people.mod.cookie, body: {} }), 409, 'That is gone.', 'its Undo');
  });

  await test('MCP add_file: text and base64 land the same file; its own refusals; the message sizes', async () => {
    const listed = (await call(server, 'POST', '/mcp', { token: A.token, body: { jsonrpc: '2.0', id: nextId++, method: 'tools/list' } })).json.result.tools;
    assert.ok(listed.some((t) => t.name === 'add_file'), 'listed');
    const note = '# Bug 12\n\nSteps to see it.\n';
    const a = result(await tool(A, 'add_file', { space: S1, name: 'bug-12.md', text: note }), 'text');
    const b = result(await tool(A, 'add_file', { space: S1, name: 'bug-12b.md', data: Buffer.from(note).toString('base64') }), 'base64');
    assert.ok(!a.isError && !b.isError, `${a.text} / ${b.text}`);
    assert.deepEqual([a.json.file.type, a.json.file.size, a.json.pointer.kind], ['text/markdown', Buffer.byteLength(note), 'file']);
    const read = (f) => fs.readFileSync(path.join(vaultDir, '_default', `space-${S1}`, `${f.id}.bin`));
    assert.deepEqual(read(a.json.file), read(b.json.file), 'the same bytes either way');
    const p = result(await tool(A, 'add_file', { space: S1, name: 'pic.png', data: png.toString('base64'), visibility: 'people', people: [K('mia')] }), 'a picture for Mia');
    assert.deepEqual([p.isError, p.json.file.visibility, p.json.file.people], [false, 'people', [K('mia')]]);
    const err = async (args, sentence, what) => { const t = result(await tool(A, 'add_file', args), what); assert.deepEqual([t.isError, t.text], [true, sentence], what); };
    await err({ space: S1, name: 'x.md' }, 'Send exactly one of text or data.', 'neither');
    await err({ space: S1, name: 'x.md', text: 'a', data: 'YQ==' }, 'Send exactly one of text or data.', 'both');
    await err({ space: S1, name: 'x.png', text: '# a' }, 'With text, the name ends in .md.', 'text not .md');
    await err({ space: S1, name: 'x.png', data: 'not base64!!' }, 'data is not base64.', 'garbage');
    await err({ space: S1, name: 'x.png', data: 'YQ=' }, 'data is not base64.', 'cut short');
    await err({ space: S1, name: 'x.png', data: 'YQ==YQ==' }, 'data is not base64.', 'padding inside');
    await err({ space: S1, name: 'x.png', data: png.toString('base64'), people: ['../x'] }, "Each of people is a person's key.", 'a bad key');
    await err({ space: S1, name: 'x.png', data: png.toString('base64'), extra: 1 }, 'extra is not an argument of this tool.', 'an unknown argument');
    await err({ space: S2, name: 'x.png', data: png.toString('base64') }, NO_SPACE, 'a space not the agent\'s');
    const s = result(await tool(A, 'add_file', { space: S1, name: 'x.png', data: svg.toString('base64') }), 'SVG as base64');
    assert.equal(s.isError, true, 'SVG bytes are refused through the tool too');
    const h = result(await tool(A, 'add_file', { space: S1, name: 'x.png', data: html.toString('base64') }), 'HTML as base64');
    assert.equal(h.isError, true, 'HTML too');
    // ~900 KB of Markdown: a message well over 64 KB, taken for add_file.
    const long = `# Long\n\n${'word '.repeat(180000)}\n`;
    const l = result(await tool(A, 'add_file', { space: S1, name: 'long.md', data: Buffer.from(long).toString('base64') }), 'a 1.2 MB message');
    assert.equal(l.isError, false, l.text);
    // Over 3 MB, even for add_file.
    const over = await tool(A, 'add_file', { space: S1, name: 'huge.png', data: 'A'.repeat(3 * MB + 100) });
    assert.equal(over.status, 413, `over 3 MB: ${over.status}`);
    assert.equal(over.json?.error?.message, 'The message is over 3 MB.');
    // Any other message over 64 KB, as before.
    const chat = await tool(A, 'post_chat', { space: S1, text: 'x'.repeat(100 * 1024) });
    assert.equal(chat.status, 413);
    assert.equal(chat.json?.error?.message, 'The message is over 64 KB.');
    const unknown = await call(server, 'POST', '/mcp', { token: A.token, body: { jsonrpc: '2.0', id: nextId++, method: 'tools/list', params: { pad: 'x'.repeat(100 * 1024) } } });
    assert.equal(unknown.status, 413, 'tools/list over 64 KB');
    const nobody = await call(server, 'POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'add_file', arguments: { data: 'A'.repeat(100 * 1024) } } } });
    assert.equal(nobody.status, 413, 'without an agent\'s token, 64 KB as before');
    // #1755: a made-up token with a 3 MB add_file body is the 401 from the headers alone; the body is never waited for.
    const fake = await Promise.race([
      call(server, 'POST', '/mcp', { token: 'agt_madeUpMadeUpMadeUpMadeUp', type: 'application/json', declare: 3 * MB }),
      new Promise((_resolve, reject) => { setTimeout(() => reject(new Error('a made-up token: the server waited for the 3 MB body')), 5000).unref(); }),
    ]);
    refused(fake, 401, 'That agent token is not valid.', 'a made-up token with a 3 MB body');
    const used = (await me(A)).limits.writes.usedToday;
    result(await tool(A, 'add_file', { space: S1, name: 'one.md', text: '# One\n' }), 'one more');
    assert.equal((await me(A)).limits.writes.usedToday, used + 1, 'a tool call is one write');
    const mcpLines = logLines(dataDir, A.key).filter((l) => l.file);
    assert.ok(mcpLines.every((l) => l.route === '/api/modules/:id/library' && l.kind === 'write'), 'logged as the route it wraps');
  });

  await test('add_file unticked is the gate\'s 403 as a tool error', async () => {
    ok(await call(server, 'PATCH', '/api/roles/agent', { cookie: admin, body: { agentFiles: false } }), 'untick');
    const t = result(await tool(A, 'add_file', { space: S1, name: 'x.md', text: '# x' }), 'unticked');
    assert.deepEqual([t.isError, t.text], [true, CANT]);
    ok(await call(server, 'PATCH', '/api/roles/agent', { cookie: admin, body: { agentFiles: true } }), 'tick again');
  });

  await test('at most 20 files a day: the 21st is 429 with Retry-After, and nothing is kept', async () => {
    for (let i = 1; i <= 20; i += 1) ok(await add(D, S1, `n${i}.md`, md(`Note ${i}`), 'text/markdown'), `file ${i}`, 201);
    const r = await add(D, S1, 'n21.md', md('Note 21'), 'text/markdown');
    refused(r, 429, DAY_FULL, 'the 21st');
    assert.ok(Number(r.headers['retry-after']) >= 1, 'Retry-After');
    assert.equal((await listOf(admin)).filter((f) => f.by === D.key).length, 20);
    const t = result(await tool(D, 'add_file', { space: S1, name: 'n22.md', text: '# 22' }), 'through MCP');
    assert.deepEqual([t.isError, t.text.startsWith(DAY_FULL)], [true, true]);
  });

  // The day's bytes, counted from the log after a restart: 19 files and 200 MB less 600 KB written as kept today.
  await server.stop();
  {
    const dir = path.join(dataDir, 'agent-log', E.key);
    fs.mkdirSync(dir, { recursive: true });
    const each = Math.floor((200 * MB - 600 * 1024) / 19);
    const lines = Array.from({ length: 19 }, () => JSON.stringify({ at: new Date().toISOString(), agent: E.key, token: 'x', method: 'POST', route: '/api/modules/:id/library', space: S1, module: 'vault', action: null, request: null, message: null, status: 201, address: null, kind: 'write', change: null, file: crypto.randomBytes(12).toString('hex'), size: each }));
    fs.appendFileSync(path.join(dir, `${today()}.jsonl`), `${lines.join('\n')}\n`);
  }
  server = await startServer(dataDir, vaultDir, env);
  admin = await login('admin', 'admin-password-1');

  await test('at most 200 MB a day, counted from the log after a restart', async () => {
    const f = (await me(E)).limits.files;
    assert.equal(f.usedToday, 19, 'read back from the log');
    refused(await add(E, S1, 'big.md', Buffer.alloc(700 * 1024, 0x61), 'text/markdown'), 429, DAY_FULL, 'past 200 MB');
    ok(await add(E, S1, 'small.md', md('Small'), 'text/markdown'), 'a small one fits', 201);
    refused(await add(E, S1, 'more.md', md('More'), 'text/markdown'), 429, DAY_FULL, 'and then the 21st');
  });
} finally {
  await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

console.log(failed ? `check-agent-vault: ${failed} failed, ${n} passed` : `check-agent-vault: all ${n} passed`);
process.exit(failed ? 1 : 0);
