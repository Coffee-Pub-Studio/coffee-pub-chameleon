#!/usr/bin/env node
/*
 * check-space-dashboard-activity.mjs -- the Dashboard's Activity read and its files (documentation/plans/plan-project-dashboard.md,
 * step 6, "Zone 3 and Activity"): GET /api/spaces/:id/dashboard/activity?before=<cursor>, and `tail.files` in the Dashboard's read.
 *   - the gate is the Dashboard's: signed out 401, the access key 401, a guest 403, an agent 403, a space the person may not enter
 *     404 with one sentence and no name, a bad cursor 400;
 *   - newest first, 20 a page, and the cursor is stable: a change made between two pages is neither repeated nor does it make the
 *     next page skip one; the last page has `next` null; every object appears once;
 *   - what a row says: title, module, kind, ref, who (a name), mine, when, added or changed; never an object's contents, and
 *     nothing of another space;
 *   - role filtering: a module the role cannot read gives no row and no file; an owner outside the member list reads what her
 *     role reads;
 *   - files: the Vault's files, newest first, at most five, as `tail.files` and as Activity rows with their icon and size.
 * Hidden fields (hiddenFor) are kept from guests alone, and a guest has no Dashboard, so there is nothing more to hide here than
 * the role filter and "titles only". No network beyond localhost.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-dash-activity-'));
plainData(dir);
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dir, ADMIN_PASSWORD: 'testpass1234', AGENT_TOKENS: 'true', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const stop = () => new Promise((resolve) => { if (child.exitCode !== null || child.signalCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });

try {
  let out = '';
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  const call = async (method, urlPath, { body, token, raw, type } = {}) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined && !raw) headers['content-type'] = 'application/json';
    if (raw) headers['content-type'] = type;
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  };
  const admin = (await call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).json.token;
  for (const m of ['todo', 'calendar', 'vault']) {
    assert.equal((await call('POST', `/api/modules/bundled/${m}/install`, { token: admin, body: {} })).status, 201, `${m} installs`);
    assert.equal((await call('PATCH', `/api/modules/${m}`, { token: admin, body: { enabled: true, allSpaces: true } })).status, 200, `${m} turns on`);
  }
  const mk = async (login, role = 'member') => {
    const r = await call('POST', '/api/users', { token: admin, body: { login, displayName: login, role, password: 'memberpass1234' } });
    assert.equal(r.status, 201, r.text);
    return { key: r.json.user.key, token: (await call('POST', '/api/login', { body: { login, password: 'memberpass1234' } })).json.token };
  };
  const space = async (name, members) => {
    const r = await call('POST', '/api/spaces', { token: admin, body: { name, members } });
    assert.equal(r.status, 200, r.text);
    await call('PATCH', `/api/spaces/${r.json.space.id}`, { token: admin, body: { members } });
    return r.json.space.id;
  };
  const put = async (moduleId, key, value, spaceId, token = admin) => {
    const r = await call('PUT', `/api/modules/${moduleId}/data/${encodeURIComponent(key)}?scope=space&space=${spaceId}`, { token, body: { value } });
    assert.equal(r.status, 200, `${moduleId} ${key}: ${r.text}`);
  };
  const mia = await mk('mia');
  const otto = await mk('otto');
  const ann = await mk('ann');
  const A = await space('Linden Bakery', [mia.key, otto.key]);
  const C = await space('Otto Only', [otto.key]);
  const task = (id, title, more = {}) => ['todo', `task:${id}`, { id, title, notes: 'SECRET NOTES', done: false, ...more }];
  const upload = async (who, name, text) => {
    const r = await call('POST', `/api/modules/vault/library?space=${A}&name=${encodeURIComponent(name)}`, { token: who.token, body: text, raw: true, type: 'text/markdown' });
    assert.ok(r.status < 300, `upload ${name}: ${r.status} ${r.text}`);
  };
  const feed = (who, id = A, q = '') => call('GET', `/api/spaces/${id}/dashboard/activity${q}`, { token: who.token });

  // 26 tasks by Mia and Otto, one at a time so each has its own time; then an event and a poll-free calendar entry.
  const ids = [];
  for (let i = 1; i <= 26; i += 1) {
    const id = `n${String(i).padStart(2, '0')}`;
    ids.push(id);
    await put(...task(id, `Task ${id}`), A, i % 2 ? mia.token : otto.token);
    await pause(4);
  }
  await put('calendar', 'event:e1', { id: 'e1', title: 'Supplier call', desc: 'SECRET NOTES', start: '2031-01-02', end: '2031-01-02', allDay: true }, A, mia.token);
  await put(...task('c1', 'SECRET other space task'), C);

  await test('activity: who is refused', async () => {
    const out = await call('GET', `/api/spaces/${A}/dashboard/activity`);
    assert.deepEqual([out.status, out.json.error], [401, 'sign in first']);
    const me = (await call('GET', '/api/me', { token: admin })).json;
    const key = await call('GET', `/api/spaces/${A}/dashboard/activity?s=${encodeURIComponent(me.streamKey)}`);
    assert.equal(key.status, 401);
    const link = (await call('POST', `/api/spaces/${A}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
    const guest = await call('GET', `/api/spaces/${A}/dashboard/activity?guest=${encodeURIComponent(link)}`);
    assert.deepEqual([guest.status, guest.json.error], [403, 'Guests have no Dashboard.']);
    assert.equal((await call('PATCH', '/api/settings', { token: admin, body: { agents: true } })).status, 200);
    const agent = (await call('POST', '/api/users', { token: admin, body: { agent: true, displayName: 'Claude' } })).json.user;
    assert.equal((await call('PATCH', `/api/spaces/${A}`, { token: admin, body: { members: [mia.key, otto.key, agent.key] } })).status, 200);
    const agentToken = (await call('POST', `/api/users/${agent.key}/token`, { token: admin })).json.token;
    assert.equal((await feed({ token: agentToken })).status, 403, 'an agent');
    assert.equal((await call('PATCH', `/api/spaces/${A}`, { token: admin, body: { members: [mia.key, otto.key] } })).status, 200);
    for (const [id, why] of [[C, 'not hers'], ['nosuchspace', 'not there'], ['a b', 'not an id']]) {
      const r = await feed(mia, encodeURIComponent(id));
      assert.deepEqual([r.status, r.json?.error], [404, 'There is no such space.'], why);
      assert.doesNotMatch(r.text, /Otto Only|SECRET/, `${why}: no name`);
    }
    assert.equal((await feed(ann)).status, 404, 'a member who is not in it');
    for (const bad of ['?before=zzz', '?before=' + Buffer.from('[1]').toString('base64url'), '?before=' + Buffer.from('{"a":1}').toString('base64url'), '?before=' + 'a'.repeat(500)]) {
      const r = await feed(mia, A, bad);
      assert.deepEqual([r.status, r.json?.error], [400, 'before is the cursor an earlier page gave.'], bad.slice(0, 30));
    }
  });

  let first;
  await test('activity: newest first, twenty a page, rows say who and what and never contents', async () => {
    const r = await feed(mia);
    assert.equal(r.status, 200, r.text);
    first = r.json;
    assert.deepEqual(Object.keys(r.json), ['rows', 'next']);
    assert.equal(r.json.rows.length, 20);
    assert.ok(r.json.next && typeof r.json.next === 'string');
    const times = r.json.rows.map((x) => Date.parse(x.at));
    assert.deepEqual(times, [...times].sort((a, b) => b - a), 'newest first');
    assert.equal(r.json.rows[0].title, 'Supplier call');
    assert.deepEqual([r.json.rows[0].module.id, r.json.rows[0].kind, r.json.rows[0].by, r.json.rows[0].mine, r.json.rows[0].what], ['calendar', 'event', 'mia', true, 'added']);
    assert.deepEqual(r.json.rows[1].title, 'Task n26');
    assert.deepEqual([r.json.rows[1].by, r.json.rows[1].mine], ['otto', false]);
    assert.deepEqual(Object.keys(r.json.rows[1]).sort(), ['at', 'by', 'kind', 'mine', 'module', 'ref', 'title', 'what']);
    assert.equal(r.json.rows[1].ref.space, A);
    assert.doesNotMatch(r.text, /SECRET/, 'titles only, and nothing of another space');
  });

  await test('activity: the cursor is stable while things change, every object once, the end has next null', async () => {
    await put(...task('n99', 'Task n99 (late)'), A, mia.token); // newer than the first page's start
    await put(...task('n01', 'Task n01 renamed', { done: true }), A, otto.token); // an old one changed: it moves to the top
    const second = await feed(mia, A, `?before=${encodeURIComponent(first.next)}`);
    assert.equal(second.status, 200, second.text);
    const seen = [...first.rows, ...second.json.rows].map((x) => x.ref.id);
    const old = seen.filter((id) => id !== 'n99');
    assert.equal(new Set(old).size, old.length, 'no object twice across the two pages');
    assert.ok(!second.json.rows.some((x) => x.ref.id === 'n99' || x.title === 'Task n01 renamed'), 'newer changes are not in the older page');
    assert.equal(second.json.next, null, 'the last page');
    assert.equal(first.rows.length + second.json.rows.length, 26, 'the event and 26 tasks, less the one that changed and moved to the top: none skipped');
    const top = await feed(mia);
    assert.deepEqual(top.json.rows.slice(0, 2).map((x) => [x.title, x.what]), [['Task n01 renamed', 'changed'], ['Task n99 (late)', 'added']]);
  });

  await test('activity: a module the role cannot read gives no row; an owner outside the list reads what her role reads', async () => {
    const role = (body) => call('PATCH', '/api/roles/member', { token: admin, body });
    assert.equal((await role({ 'module.todo.view': false })).status, 200);
    try {
      const r = await feed(mia);
      assert.deepEqual(r.json.rows.map((x) => x.module.id), ['calendar'], 'only the Calendar is left');
      assert.equal(r.json.next, null);
      assert.doesNotMatch(r.text, /Task n/);
      const d = await call('GET', `/api/spaces/${A}/dashboard`, { token: mia.token });
      assert.deepEqual(d.json.tail.files, [], 'no files yet');
    } finally {
      assert.equal((await role({ 'module.todo.view': true })).status, 200);
    }
    assert.equal((await feed(mia)).json.rows.length, 20, 'back again');
    const olga = await mk('olga', 'owner');
    const members = (await call('GET', `/api/spaces/${A}`, { token: admin })).json.space?.members || [];
    assert.ok(!members.includes(olga.key));
    const asOwner = await feed(olga);
    assert.equal(asOwner.status, 200, asOwner.text);
    assert.deepEqual(asOwner.json.rows.map((x) => x.title), (await feed(mia)).json.rows.map((x) => x.title), 'the same rows a member reads');
  });

  await test('files: the Vault\'s files, newest first, five at most, in the Dashboard read and in Activity', async () => {
    for (let i = 1; i <= 6; i += 1) {
      await upload(i % 2 ? mia : otto, `file-${i}.md`, `# file ${i}\n`);
      await pause(4);
    }
    const d = await call('GET', `/api/spaces/${A}/dashboard`, { token: mia.token });
    assert.equal(d.status, 200, d.text);
    const files = d.json.tail.files;
    assert.equal(files.length, 5, 'at most five');
    assert.deepEqual(files.map((f) => f.title), ['file-6.md', 'file-5.md', 'file-4.md', 'file-3.md', 'file-2.md']);
    assert.deepEqual([files[0].module.id, files[0].kind, files[0].by, files[0].mine, files[0].what], ['vault', 'file', 'otto', false, 'added']);
    assert.equal(typeof files[0].icon, 'string');
    assert.equal(typeof files[0].subtitle, 'string');
    assert.ok(files[0].ref && files[0].ref.module === 'vault');
    const a = await feed(mia);
    assert.deepEqual(a.json.rows.slice(0, 3).map((x) => x.title), ['file-6.md', 'file-5.md', 'file-4.md'], 'files are Activity rows too');
    const role = (body) => call('PATCH', '/api/roles/member', { token: admin, body });
    assert.equal((await role({ 'module.vault.view': false })).status, 200);
    try {
      assert.deepEqual((await call('GET', `/api/spaces/${A}/dashboard`, { token: mia.token })).json.tail.files, [], 'a role that cannot read the Vault gets no file');
      assert.ok(!(await feed(mia)).json.rows.some((x) => x.module.id === 'vault'), 'and no row');
    } finally {
      assert.equal((await role({ 'module.vault.view': true })).status, 200);
    }
    assert.doesNotMatch(d.text, /# file|SECRET/, 'no file bytes, no contents');
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-space-dashboard-activity: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-space-dashboard-activity: ${n} passed`);
