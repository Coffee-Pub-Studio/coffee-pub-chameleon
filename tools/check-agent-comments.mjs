#!/usr/bin/env node
/*
 * check-agent-comments.mjs -- agents' comments (documentation/plans/plan-agent-documents-whiteboard.md, decision 3, decision 5
 * and "The contract", 7; server/comments.js, server/action-effects.js, server/agent-routes.js).
 *
 * On their own (no server):
 *   - the gate's list: the Agent column's `comment` row (tickable, off at first); the read, the reply, the resolve and the edit
 *     on the list, each needing it; no route that starts a thread or deletes anything;
 *   - the runner's answer (server/module-actions.js outcomeOf): one `comment` effect from a module that says `"comments"`; a
 *     list is more than one; one from a module that does not use comments; a writer named by the module, an unknown field, no
 *     words: refused as an answer the server can't use;
 *   - the agents' records: a core comment's `commented` change keeps its thread and comment ids; an issue comment's id is a
 *     number as before; a mix of the two is not kept;
 *   - the harness (tools/module-actions-harness.mjs onRunner) gives a module's own test the effect as the runner checks it.
 * Against a real server (a copy of this one whose modules/ also holds tools/fixtures/agent-comments/fixture-comments, carried
 * by the server's runner), real agent tokens:
 *   - the Roles grid's Agent column has the `comment` row, off; with it off every comment route and the effect are refused;
 *   - with it ticked: an agent starts a thread through its module's action, on a note and on a board's block; it is stored with
 *     `agent: true` and the agent's key from its account; it replies (a writer named in the body is ignored), edits its own
 *     comment, resolves and reopens a thread it started;
 *   - refused with the sentence: editing someone else's comment, resolving someone else's thread, moving a thread's anchor,
 *     starting a thread by the route, deleting a comment or a thread, a space it is not in;
 *   - notices: a mention by an agent tells the person as "<name> (agent) mentioned you"; a reply tells the thread's earlier
 *     writers; an agent is never told (a mention of one is dropped);
 *   - a guest sees no comment at all, the agent's included;
 *   - each new comment is one `commented` line in the space's review list, and its Undo takes the comment out (a thread's
 *     first comment with replies leaves "Comment deleted."); a second Undo is 409;
 *   - the effect refused (an object that is not there; a later notice refused) changes nothing: no thread, no write;
 *   - the daily bound: 50 agent comments in a space in 24 hours (seeded across a restart), then 429 with the sentence, for a
 *     reply and for the effect.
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
const { outcomeOf } = require(path.join(ROOT, 'server', 'module-actions.js'));
const { AgentRecords } = require(path.join(ROOT, 'server', 'agent-records.js'));
const { AGENT_ROUTES, AGENT_BUILT_IN, AGENT_DEFAULTS } = require(path.join(ROOT, 'server', 'agent-routes.js'));
const C = require(path.join(ROOT, 'server', 'comments.js'));
const FIXTURE = path.join(ROOT, 'tools', 'fixtures', 'agent-comments', 'fixture-comments');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const quiet = () => {};
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-comments-'));

// --- on their own ----------------------------------------------------------------------------------------------------------
await test('the gate: the comment row is tickable and off; the read, reply, resolve and edit need it; nothing starts or deletes', () => {
  assert.ok(AGENT_BUILT_IN.includes('comment'), 'the Agent column may tick comment');
  assert.equal(AGENT_DEFAULTS.comment, false, 'off at first');
  const mine = AGENT_ROUTES.filter((r) => r.path.includes('/comments'));
  assert.deepEqual(mine.map((r) => `${r.kind} ${r.method} ${r.path} ${r.counts} ${r.place} ${r.needs}`).sort(), [
    'agent get /api/spaces/:id/comments read spaceParam comment',
    'agent patch /api/spaces/:id/comments/:thread write spaceParam comment',
    'agent patch /api/spaces/:id/comments/:thread/:comment write spaceParam comment',
    'agent post /api/spaces/:id/comments/:thread write spaceParam comment',
  ]);
});

const own = (ref) => ref && ref.module === 'fixture-comments';
const answerOf = (result) => ({ text: JSON.stringify({ result }) });
await test('the runner: one comment from a module that says comments; a list, a module without, a forged writer are refused', () => {
  const one = { comment: { object: 'note:a', text: 'Hi', anchor: { start: 0 }, quote: 'q', where: 'w', mentions: ['abcd1234'] } };
  const out = outcomeOf(answerOf(one), { own, comments: true });
  assert.deepEqual(out.effects.comment, one.comment, 'kept as given');
  assert.deepEqual(outcomeOf(answerOf(one), { own }), { fault: 'commentsOff' }, 'a module that does not use comments');
  assert.deepEqual(outcomeOf(answerOf({ comment: [one.comment] }), { own, comments: true }), { fault: 'comments' }, 'a list is more than one');
  assert.deepEqual(outcomeOf(answerOf({ comment: [one.comment, one.comment] }), { own, comments: true }), { fault: 'comments' });
  for (const odd of [{ object: 'note:a', text: 'x', by: 'abcd1234' }, { object: 'note:a', text: 'x', agent: false }, { object: 'note:a', text: 'x', who: 'Pat' }, { object: 'note:a' }, { text: 'x' }, { object: 'note:a', text: 4 }, { object: 'note:a', text: 'x', mentions: 'abcd1234' }, 'note:a']) {
    assert.deepEqual(outcomeOf(answerOf({ comment: odd }), { own, comments: true }), { fault: 'result' }, JSON.stringify(odd));
  }
  assert.equal(outcomeOf(answerOf({ writes: [] }), { own, comments: true }).effects.comment, undefined, 'none answered, none carried');
});

await test('the records: a core comment keeps its thread and comment ids; an issue comment\'s id stays a number', () => {
  const r = new AgentRecords(path.join(base, 'records'), { log: quiet });
  const object = { module: 'fixture-comments', kind: 'note', id: 'a', scope: 'space', key: 'note:a' };
  const core = r.noteObject({ agent: 'agent001', space: 'camp01', change: 'commented', object, versionAfter: 1, held: false, thread: 't-abcdefghij', comment: 'c-abcdefghij' });
  assert.deepEqual([core.thread, core.comment, core.held], ['t-abcdefghij', 'c-abcdefghij', false]);
  const issue = r.noteObject({ agent: 'agent001', space: 'camp01', change: 'commented', object, versionAfter: 1, held: false, comment: 77 });
  assert.deepEqual([issue.thread, issue.comment], [undefined, 77]);
  assert.equal(r.noteObject({ agent: 'agent001', space: 'camp01', change: 'commented', object, versionAfter: 1, comment: 'c-abcdefghij' }), null, 'a core id with no thread');
  assert.equal(r.noteObject({ agent: 'agent001', space: 'camp01', change: 'commented', object, versionAfter: 1, thread: 't-abcdefghij', comment: 5 }), null, 'a thread with an issue id');
  assert.equal(new AgentRecords(path.join(base, 'records'), { log: quiet }).change(core.id).thread, 't-abcdefghij', 'and read back');
  assert.deepEqual(r.groupOf(core.id).map((c) => c.id), [core.id], 'a comment stands alone');
});

await test('the harness: a module\'s comment action answers the effect as the runner checks it', async () => {
  const { onRunner, useModuleDir } = await import('./module-actions-harness.mjs');
  useModuleDir('fixture-comments', FIXTURE);
  const world = { space: { id: 's1', name: 'Camp' }, rows: { 'note:a': { title: 'A' } } };
  const out = await onRunner('fixture-comments', 'comment', { note: 'a', text: 'Looks good' }, world);
  assert.deepEqual(out.effects.comment, { object: 'note:a', text: 'Looks good', anchor: { start: 0, end: 4 }, quote: 'Note', where: 'Fixture notes' });
  assert.deepEqual(out.writes, [], 'it writes nothing of its own');
  assert.deepEqual(await onRunner('fixture-comments', 'comment', { note: 'nope', text: 'x' }, world), { refused: 'That note is not there.' }, 'the module checks its anchor');
  assert.deepEqual(await onRunner('fixture-comments', 'oddComment', { note: 'a', what: 'two' }, world), { fault: 'comments' });
  assert.deepEqual(await onRunner('fixture-comments', 'oddComment', { note: 'a', what: 'by' }, world), { fault: 'result' });
});

// --- against a real server -------------------------------------------------------------------------------------------------
const app = path.join(base, 'app');
fs.mkdirSync(path.join(app, 'modules'), { recursive: true });
fs.cpSync(path.join(ROOT, 'server'), path.join(app, 'server'), { recursive: true });
for (const name of ['public', 'node_modules', 'package.json', 'templates']) fs.symlinkSync(path.join(ROOT, name), path.join(app, name));
for (const id of fs.readdirSync(path.join(ROOT, 'modules'))) {
  if (fs.existsSync(path.join(ROOT, 'modules', id, 'module.json'))) fs.symlinkSync(path.join(ROOT, 'modules', id), path.join(app, 'modules', id));
}
fs.cpSync(FIXTURE, path.join(app, 'modules', 'fixture-comments'), { recursive: true });

let server = null;
async function startServer(dataDir) {
  plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(app, 'server', 'index.js')], {
    cwd: app,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true',
      // More calls a minute than the defaults, so one agent can walk every case in a minute (server/agent-log.js).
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
function call(method, urlPath, { body, cookie, token } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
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
  assert.equal(r.json && r.json.error, error, what);
};
const AGENT_CANT = "An agent can't do that.";

const dataDir = path.join(base, 'data');
try {
  server = await startServer(dataDir);
  const admin = await signIn('admin', 'admin-password-1');
  ok(await call('PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
  const person = async (login) => (await call('POST', '/api/users', { cookie: admin, body: { login, password: `${login}-password-1`, displayName: login === 'mia' ? 'Mia' : 'Sam', role: 'member' } })).json.user;
  const mia = await person('mia');
  const sam = await person('sam');
  const agentA = (await call('POST', '/api/users', { cookie: admin, body: { agent: true } })).json.user;
  const agentB = (await call('POST', '/api/users', { cookie: admin, body: { agent: true } })).json.user;
  const camp = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [agentA.key, agentB.key, mia.key, sam.key] } })).json.space.id;
  const lodge = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Lodge', members: [mia.key] } })).json.space.id;
  ok(await call('POST', '/api/modules/bundled/fixture-comments/install', { cookie: admin, body: {} }), 'the fixture installs', 201);
  ok(await call('PATCH', '/api/modules/fixture-comments', { cookie: admin, body: { enabled: true, allSpaces: true } }), 'the fixture on');
  ok(await call('PATCH', `/api/spaces/${camp}`, { cookie: admin, body: { allowGuests: true } }), 'guests allowed');
  const guest = `guest=${encodeURIComponent((await call('POST', `/api/spaces/${camp}/guest-link`, { cookie: admin, body: {} })).json.space.guestToken)}`;
  const miaC = await signIn('mia', 'mia-password-1');
  const samC = await signIn('sam', 'sam-password-1');
  const tokenA = (await call('POST', `/api/users/${agentA.key}/token`, { cookie: admin })).json.token;
  const tokenB = (await call('POST', `/api/users/${agentB.key}/token`, { cookie: admin })).json.token;
  const ask = (action, input, token = tokenA) => call('POST', `/api/spaces/${camp}/action`, { token, body: { action: `fixture-comments:${action}`, input } });
  const L = `/api/spaces/${camp}/comments`;
  const Q = '?module=fixture-comments';
  const threadsOn = async (object, cookie = miaC) => (await call('GET', `${L}${Q}&object=${encodeURIComponent(object)}`, { cookie })).json.threads;
  const review = async () => (await call('GET', `/api/spaces/${camp}/agent-review`, { cookie: admin })).json.done;
  const undo = (id) => call('POST', `/api/spaces/${camp}/changes/${id}/undo`, { cookie: admin, body: {} });
  const notices = async (cookie) => (await call('GET', '/api/notifications', { cookie })).json.notifications.filter((x) => x.about?.kind === 'comment');
  const data = async () => Object.fromEntries((await call('GET', `/api/modules/fixture-comments/data?scope=space&space=${camp}`, { cookie: miaC })).json.items.map((i) => [i.key, i.value]));
  // An ordinary agent's name with its person's in front (plan-agent-owners.md, decision 7): the admin made it. `who` is stored so,
  // and the mark is the page's, from `agent`.
  const adminName = (await call('GET', '/api/me', { cookie: admin })).json.user.displayName;
  const agentWho = `${adminName}'s ${agentA.displayName}`;
  const agentName = `${agentWho} (agent)`;

  ok(await ask('addNote', { id: 'n1', title: 'Packing' }), 'a note');
  ok(await ask('addNote', { id: 'n2', title: 'Route' }), 'another');
  ok(await ask('addBlock', { board: 'b1', id: 'k1' }), 'a block on a board');

  await test('the Roles grid: the Agent column has the comment row, off; off, every comment route and the effect are refused', async () => {
    const roles = (await call('GET', '/api/roles', { cookie: admin })).json;
    assert.ok(roles.permissions.some((p) => p.key === 'comment'), 'the row is there');
    assert.equal(roles.roles.agent.comment, false, 'off for agents');
    assert.ok(!roles.never.agent.includes('comment'), 'and an owner may tick it');
    assert.ok(!(await call('GET', '/api/agent/me', { token: tokenA })).json.permissions.includes('comment'), 'me does not list it');
    refused(await call('GET', `${L}${Q}`, { token: tokenA }), 'reading', 403, AGENT_CANT);
    refused(await call('POST', `${L}/t-abcdefghij${Q}`, { token: tokenA, body: { text: 'x' } }), 'replying', 403, AGENT_CANT);
    refused(await call('PATCH', `${L}/t-abcdefghij${Q}`, { token: tokenA, body: { resolved: true } }), 'resolving', 403, AGENT_CANT);
    refused(await call('PATCH', `${L}/t-abcdefghij/c-abcdefghij${Q}`, { token: tokenA, body: { text: 'x', rev: 1 } }), 'editing', 403, AGENT_CANT);
    const r = await ask('comment', { note: 'n1', text: 'Not yet' });
    refused(r, 'the effect', 403, "Nothing was changed: you can't comment here.");
    assert.deepEqual(await threadsOn('note:n1'), [], 'nothing stored');
  });

  ok(await call('PATCH', '/api/roles/agent', { cookie: admin, body: { comment: true } }), 'the owner ticks comment');

  let started = null;
  await test('an agent starts a thread through its module\'s action: agent: true and its key from its account; a mention tells the person', async () => {
    assert.ok((await call('GET', '/api/agent/me', { token: tokenA })).json.permissions.includes('comment'), 'me lists it now');
    const r = await ask('comment', { note: 'n1', text: 'Pack <b>the</b> stove', mentions: `${mia.key},${agentB.key},zzzz9999` });
    ok(r, 'comment');
    assert.equal(r.json.ok, true);
    assert.equal(r.json.note, 'Commented.');
    assert.match(r.json.effects.comment.thread, /^t-[a-z0-9]{10}$/, 'the agent learns the thread');
    const [t] = await threadsOn('note:n1');
    started = t;
    assert.equal(t.id, r.json.effects.comment.thread);
    assert.deepEqual([t.by, t.who, t.quote, t.where], [agentA.key, agentWho, 'Note', 'Fixture notes']);
    assert.deepEqual(t.anchor, { start: 0, end: 4 });
    const c = t.comments[0];
    assert.deepEqual([c.by, c.agent, c.text], [agentA.key, true, 'Pack the stove'], 'from the account; plain text');
    assert.deepEqual(c.mentions, [mia.key], 'an agent and a made-up key are dropped');
    const told = await notices(miaC);
    assert.equal(told.length, 1, 'Mia is told');
    assert.equal(told[0].title, `${agentName} mentioned you`);
    assert.equal(told[0].about.thread, t.id);
    assert.deepEqual(await notices(samC), [], 'Sam was not mentioned');
  });

  await test('on a board\'s block, and refused on one that is not there; a refused effect changes nothing', async () => {
    ok(await ask('comment', { key: 'block:b1:k1', text: 'This step' }), 'on a block');
    assert.equal((await threadsOn('block:b1:k1')).length, 1);
    refused(await ask('comment', { key: 'note:nope', text: 'x', loose: true }), 'an object that is not there', 404, 'Nothing was changed: what this comment is on is not there.');
    refused(await ask('comment', { key: 'block:b1:nope', text: 'x', loose: true }), 'a part that is not there', 404, 'Nothing was changed: what this comment is on is not there.');
    assert.deepEqual(await threadsOn('note:nope'), []);
    const r = await ask('noteAndComment', { id: 'n9', text: 'Rolled back', to: 'zzzz9999' });
    refused(r, 'a notice refused after the thread was stored', 400, "Nothing was changed: a notice from an agent's request goes to this space or to one of its members.");
    assert.equal((await data())['note:n9'], undefined, 'the note was not written');
    assert.deepEqual(await threadsOn('note:n9'), [], 'and no thread stands');
    ok(await ask('noteAndComment', { id: 'n8', text: 'Together' }), 'the same without the notice');
    assert.ok((await data())['note:n8'], 'written');
    assert.equal((await threadsOn('note:n8')).length, 1, 'with its thread');
  });

  await test('shapes: two threads in one request, a writer named by the module, no words: refused, nothing stored', async () => {
    let r = await ask('oddComment', { note: 'n2', what: 'two' });
    refused(r, 'two', 500, 'Fixture comments could not carry that out: it tried to start more than 1 comment thread at once.');
    for (const what of ['by', 'who', 'words', 'number']) {
      r = await ask('oddComment', { note: 'n2', what });
      refused(r, what, 500, "Fixture comments could not carry that out: it answered something the server can't use.");
    }
    assert.deepEqual(await threadsOn('note:n2'), []);
  });

  let miaThread = null;
  await test('it replies (a writer named in the body is ignored) and the earlier writers are told; it edits its own comment', async () => {
    ok(await call('POST', `${L}/${started.id}${Q}`, { cookie: miaC, body: { text: 'Which stove?' } }), 'Mia replies', 201);
    const r = await call('POST', `${L}/${started.id}${Q}`, { token: tokenA, body: { text: 'The small one', by: mia.key, who: 'Mia', agent: false } });
    ok(r, 'the agent replies', 201);
    const reply = r.json.thread.comments[2];
    assert.deepEqual([reply.by, reply.who, reply.agent], [agentA.key, agentWho, true], 'from the account, never the body');
    const told = (await notices(miaC)).find((x) => x.group === started.id);
    assert.ok(told, 'Mia, an earlier writer, is told');
    assert.equal(told.title, `${agentName} replied`);
    const e = await call('PATCH', `${L}/${started.id}/${reply.id}${Q}`, { token: tokenA, body: { text: 'The small blue one', rev: reply.rev } });
    ok(e, 'its own comment edited');
    assert.equal(e.json.thread.comments[2].text, 'The small blue one');
    assert.ok(e.json.thread.comments[2].edited);
    miaThread = (await call('POST', L, { cookie: miaC, body: { module: 'fixture-comments', object: 'note:n2', text: 'Mia\'s own' } })).json.thread;
    assert.ok(miaThread, 'Mia starts a thread');
  });

  await test('refused with the sentence: someone else\'s comment, someone else\'s thread, an anchor, a start by the route, a delete', async () => {
    const miaComment = miaThread.comments[0];
    refused(await call('PATCH', `${L}/${miaThread.id}/${miaComment.id}${Q}`, { token: tokenA, body: { text: 'changed', rev: 1 } }), 'another\'s comment', 403, 'Only its writer can edit a comment.');
    refused(await call('PATCH', `${L}/${started.id}/${started.comments[0].id}${Q}`, { token: tokenB, body: { text: 'changed', rev: 1 } }), 'another agent\'s comment', 403, 'Only its writer can edit a comment.');
    refused(await call('PATCH', `${L}/${miaThread.id}${Q}`, { token: tokenA, body: { resolved: true } }), 'another\'s thread', 403, C.AGENT_SAY.resolve);
    refused(await call('PATCH', `${L}/${started.id}${Q}`, { token: tokenB, body: { resolved: true } }), 'another agent\'s thread', 403, C.AGENT_SAY.resolve);
    refused(await call('PATCH', `${L}/${started.id}${Q}`, { token: tokenA, body: { anchor: { start: 1 }, quote: 'x' } }), 'an anchor', 403, C.AGENT_SAY.anchor);
    refused(await call('POST', L, { token: tokenA, body: { module: 'fixture-comments', object: 'note:n2', text: 'x' } }), 'a start by the route', 403, AGENT_CANT);
    refused(await call('DELETE', `${L}/${started.id}/${started.comments[0].id}${Q}`, { token: tokenA }), 'deleting its own comment', 403, AGENT_CANT);
    refused(await call('DELETE', `${L}/${miaThread.id}/${miaThread.comments[0].id}${Q}`, { token: tokenA }), 'deleting another\'s', 403, AGENT_CANT);
    refused(await call('DELETE', `${L}/${started.id}${Q}`, { token: tokenA }), 'deleting a thread', 403, AGENT_CANT);
    refused(await call('GET', `/api/spaces/${lodge}/comments${Q}`, { token: tokenA }), 'a space it is not in', 404, 'no such space');
    const [t] = (await threadsOn('note:n2')).filter((x) => x.id === miaThread.id);
    assert.deepEqual([t.resolved, t.comments.length, t.comments[0].text], [null, 1, 'Mia\'s own'], 'nothing changed');
    assert.equal((await threadsOn('note:n1'))[0].comments.length, 3, 'nothing deleted');
  });

  await test('it resolves and reopens a thread it started; the resolve tells the earlier writers', async () => {
    const r = await call('PATCH', `${L}/${started.id}${Q}`, { token: tokenA, body: { resolved: true } });
    ok(r, 'resolved');
    assert.deepEqual([r.json.thread.resolved.by, r.json.thread.resolved.agent], [agentA.key, true]);
    const told = (await notices(miaC)).find((x) => x.group === started.id);
    assert.equal(told.title, `${agentName} resolved a thread`);
    ok(await call('PATCH', `${L}/${started.id}${Q}`, { token: tokenA, body: { resolved: false } }), 'reopened');
    assert.equal((await threadsOn('note:n1'))[0].resolved, null);
  });

  await test('the agent reads every thread of the module, and a guest sees none', async () => {
    const all = await call('GET', `${L}${Q}`, { token: tokenA });
    ok(all, 'the summary');
    assert.ok(all.json.threads.some((t) => t.id === miaThread.id) && all.json.threads.some((t) => t.id === started.id));
    const on = await call('GET', `${L}${Q}&object=note:n2`, { token: tokenA });
    ok(on, 'a person\'s thread');
    assert.equal(on.json.threads[0].comments[0].text, 'Mia\'s own');
    refused(await call('GET', `${L}${Q}&object=note:n1&${guest}`), 'a guest', 403, "You can't see comments here.");
    refused(await call('GET', `${L}${Q}&${guest}`), 'a guest\'s summary', 403, "You can't see comments here.");
  });

  await test('MCP: read_comments, reply_comment, resolve_comment and edit_comment wrap the routes, with their refusals', async () => {
    let id = 1;
    const tool = async (name, args) => {
      const r = await call('POST', '/mcp', { token: tokenA, body: { jsonrpc: '2.0', id: id++, method: 'tools/call', params: { name, arguments: args } } });
      ok(r, name);
      const t = r.json.result.content[0].text;
      let json = null;
      try { json = JSON.parse(t); } catch { /* a sentence */ }
      return { isError: r.json.result.isError === true, text: t, json };
    };
    const list = await call('POST', '/mcp', { token: tokenA, body: { jsonrpc: '2.0', id: id++, method: 'tools/list' } });
    const names = list.json.result.tools.map((t) => t.name);
    for (const name of ['read_comments', 'reply_comment', 'resolve_comment', 'edit_comment']) assert.ok(names.includes(name), name);
    const read = await tool('read_comments', { space: camp, module: 'fixture-comments', object: 'note:n1' });
    assert.equal(read.isError, false, read.text);
    assert.equal(read.json.threads[0].id, started.id);
    const reply = await tool('reply_comment', { space: camp, module: 'fixture-comments', thread: started.id, text: 'Through MCP' });
    assert.equal(reply.isError, false, reply.text);
    const mine = reply.json.thread.comments[reply.json.thread.comments.length - 1];
    assert.deepEqual([mine.by, mine.agent, mine.text], [agentA.key, true, 'Through MCP']);
    const edit = await tool('edit_comment', { space: camp, module: 'fixture-comments', thread: started.id, comment: mine.id, text: 'Through MCP, edited', rev: mine.rev });
    assert.equal(edit.isError, false, edit.text);
    const theirs = await tool('resolve_comment', { space: camp, module: 'fixture-comments', thread: miaThread.id, resolved: true });
    assert.deepEqual([theirs.isError, theirs.text], [true, C.AGENT_SAY.resolve]);
    const res = await tool('resolve_comment', { space: camp, module: 'fixture-comments', thread: started.id, resolved: true });
    assert.equal(res.isError, false, res.text);
    ok(await call('PATCH', `${L}/${started.id}${Q}`, { token: tokenA, body: { resolved: false } }), 'reopened again');
    const lines = (await review()).filter((l) => l.change === 'commented');
    const through = lines[0];
    ok(await undo(through.id), 'the MCP reply undone, so the lines below are as before');
  });

  await test('each new comment is one commented line in the review list; Undo takes it out, once', async () => {
    const lines = (await review()).filter((l) => l.change === 'commented' && !l.undone);
    assert.equal(lines.length, 4, `the start, the block's, the one with its note, the reply: ${lines.map((l) => l.text).join(' | ')}`);
    const reply = lines[0];
    assert.match(reply.text, new RegExp(`^${agentName.replace(/[()]/g, '\\$&')} commented on the note "Packing" in Fixture comments$`));
    assert.equal(reply.undoable, true, JSON.stringify(reply));
    const block = lines.find((l) => l.object.kind === 'board');
    assert.equal(block.object.id, 'b1', 'a block\'s comment is on its board');
    ok(await undo(reply.id), 'Undo the reply');
    let t = (await threadsOn('note:n1'))[0];
    assert.equal(t.comments.length, 2, 'the reply went');
    refused(await undo(reply.id), 'a second Undo', 409, 'That was undone already.');
    const first = lines.find((l) => l.object.id === 'n1' && l.id !== reply.id);
    ok(await undo(first.id), 'Undo the thread\'s first comment');
    t = (await threadsOn('note:n1'))[0];
    assert.equal(t.comments[0].deleted !== null, true, 'with Mia\'s reply below it, "Comment deleted." stays');
    assert.equal(t.comments[1].text, 'Which stove?', 'Mia\'s reply stays');
    const n8 = lines.find((l) => l.object.id === 'n8');
    ok(await call('DELETE', `${L}/${(await threadsOn('note:n8'))[0].id}${Q}`, { cookie: admin }), 'the owner deletes that thread', 204);
    const gone = (await review()).find((l) => l.id === n8.id);
    assert.deepEqual([gone.undoable, gone.why], [false, C.AGENT_SAY.gone], 'a comment deleted already');
    refused(await undo(n8.id), 'its Undo', 409, C.AGENT_SAY.gone);
  });

  // The daily bound: 50 agent comments in a space in 24 hours, every agent's together. Seeded in the space's file across a restart.
  await server.stop();
  const file = path.join(dataDir, 'comments', `space-${camp}.json`);
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  const now = Date.now();
  const id = (p, i) => `${p}-seed${String(i).padStart(6, '0')}`;
  const have = Object.values(stored.threads).reduce((k, t) => k + t.comments.filter((c) => c.agent === true && !c.deleted).length, 0);
  stored.threads[id('t', 0)] = {
    id: id('t', 0), module: 'fixture-comments', object: 'note:n2', anchor: null, quote: '', where: '', by: agentB.key, who: agentB.displayName, at: now - 1000, resolved: null, rev: 1, detachedAt: null,
    comments: Array.from({ length: C.LIMITS.agentPerDay - have - 1 }, (_, i) => ({ id: id('c', i), by: agentB.key, who: agentB.displayName, at: now - 1000, text: `seed ${i}`, mentions: [], rev: 1, edited: null, deleted: null, agent: true })),
  };
  fs.writeFileSync(file, JSON.stringify(stored));
  server = await startServer(dataDir);

  await test('the daily bound: the 50th agent comment in a space is taken, the 51st refused with the sentence, by a reply and by the effect', async () => {
    ok(await call('POST', `${L}/${miaThread.id}${Q}`, { token: tokenA, body: { text: 'The fiftieth' } }), 'the 50th', 201);
    const r = await call('POST', `${L}/${miaThread.id}${Q}`, { token: tokenB, body: { text: 'One more' } });
    refused(r, 'the 51st, by another agent', 429, C.agentCapSay());
    assert.ok(Number(r.headers['retry-after']) > 0, 'with Retry-After');
    refused(await ask('comment', { note: 'n2', text: 'One more' }), 'by the effect', 429, `Nothing was changed: ${C.agentCapSay().charAt(0).toLowerCase()}${C.agentCapSay().slice(1)}`);
    ok(await call('POST', `${L}/${miaThread.id}${Q}`, { cookie: miaC, body: { text: 'People are not bounded by it' } }), 'a person still comments', 201);
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
  if (server) console.error(server.out.slice(-4000));
} finally {
  if (server) await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-agent-comments: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-agent-comments: OK (${n} checks)`);
