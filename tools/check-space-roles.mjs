#!/usr/bin/env node
/*
 * check-space-roles.mjs -- a person's level in one space: moderator, member or visitor (documentation/plans/plan-space-roles.md,
 * step 1). First the store on its own (what a record stored before levels reads as, what ends with a membership, a module that
 * names no write permission), then a real single-environment server on a throwaway DATA_DIR:
 *   1. one account is a member of space A and a visitor in space B, and has each column there; host.people() says so;
 *   2. a visitor reads, posts in Chat, reacts and comments; a picture in Chat and every other write is 403 and changes nothing;
 *   3. a moderator enters a space closed for set up; a visitor and a member do not;
 *   4. the Visitor column's locked rows can't be ticked, and a stored tick of one gives nothing;
 *   5. only owners and the admin set a level; an unknown one is 400; an agent has none; a visitor's agent can't write;
 *   6. a stored moderator tick from before levels still moderates after a start.
 * No network beyond localhost, no LiveKit: whether a visitor is heard on a call is not checked here.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { Store, VISITOR } = require('../server/store.js');
const { permissionDefaults } = require('../server/modules.js');
const { buildModule } = require('../server/module-build.js');
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const dirs = [];
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `check-space-roles-${name}-`)); dirs.push(d); return d; };
const SAY = "Visitors can't change this space.";

// --- the store on its own ---------------------------------------------------------------------------------------------
await test('the store: levels, the old tick, and what ends with a membership', () => {
  const dir = tmp('store');
  plainData(dir);
  const store = new Store(dir);
  const ann = store.addUser({ login: 'ann', displayName: 'Ann', role: 'member' });
  const space = store.addSpace({ name: 'Trip', members: [ann.key] });
  assert.equal(store.spaceLevel(ann.key, space.id), 'member', 'a member until a level is set');
  store.setSpacePrefs(ann.key, space.id, { level: 'visitor' });
  const seen = store.spacePermissions(ann.key, space.id);
  assert.equal(seen[VISITOR], true, 'the set says it is a visitor\'s');
  assert.ok(!JSON.stringify(seen).includes('isitor'), 'and that never leaves as JSON');
  assert.equal(store.spacePermissions(ann.key, null)[VISITOR], undefined, 'outside the space they are a member');
  assert.throws(() => store.setSpacePrefs(ann.key, space.id, { level: 'owner' }), /level must be one of moderator, member, visitor\./);
  store.removeMember(space.id, ann.key);
  store.updateSpace(space.id, { members: [ann.key] });
  assert.equal(store.spaceLevel(ann.key, space.id), 'visitor', 'a visitor added again with no level named is a visitor');
  store.removeMember(space.id, ann.key);
  store.updateSpace(space.id, { members: [ann.key], levels: { [ann.key]: 'moderator' } });
  assert.equal(store.spaceLevel(ann.key, space.id), 'moderator', 'a level named wins');
  store.removeMember(space.id, ann.key);
  store.updateSpace(space.id, { members: [ann.key] });
  assert.equal(store.spaceLevel(ann.key, space.id), 'member', 'a moderator\'s ends with the membership');

  // A file from before levels: the tick is kept as the level, and the next save holds only the level.
  const file = path.join(dir, 'app.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rec = raw.users.find((u) => u.key === ann.key).spaces;
  rec[space.id] = { images: {}, useDefaultImages: true, permissions: { moderator: true } };
  rec.other1 = { images: {}, useDefaultImages: true, permissions: { moderator: false } };
  rec.other2 = { images: {}, useDefaultImages: true, level: 'visitor', permissions: { moderator: true } };
  fs.writeFileSync(file, JSON.stringify(raw));
  const again = new Store(dir);
  assert.equal(again.spaceLevel(ann.key, space.id), 'moderator', 'an old tick reads as moderator');
  assert.equal(again.spaceLevel(ann.key, 'other1'), 'member');
  assert.equal(again.spaceLevel(ann.key, 'other2'), 'visitor', 'a stored level wins over an old tick');
  again.save();
  const kept = JSON.parse(fs.readFileSync(file, 'utf8')).users.find((u) => u.key === ann.key).spaces[space.id];
  assert.deepEqual([kept.level, 'permissions' in kept], ['moderator', false]);
  again.setSpacePrefs(ann.key, space.id, { level: 'member' });
  assert.equal(new Store(dir).spaceLevel(ann.key, space.id), 'member', 'and can be taken away');
});
await test('a manifest that says nothing for a visitor gives them only the permission it reads with', () => {
  assert.equal(permissionDefaults({ member: true }, true).visitor, true);
  assert.equal(permissionDefaults({ member: false }, true).visitor, false, 'not where a member has none');
  assert.equal(permissionDefaults({ member: true, moderator: true, guest: true }).visitor, false, 'nothing else');
  assert.equal(permissionDefaults({ member: true, visitor: false }, true).visitor, false, 'what it says wins');
  assert.equal(permissionDefaults({ member: false, visitor: true }).visitor, true);
});

// --- a real server ----------------------------------------------------------------------------------------------------
const dataDir = tmp('server');
let child = null;
let port = 0;
async function startServer() {
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ADMIN_PASSWORD: 'testpass1234', AGENT_TOKENS: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
}
const stopServer = () => new Promise((resolve) => { if (!child || child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
async function call(method, urlPath, { body, token, raw, type } = {}) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (raw) headers['content-type'] = type;
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text };
}
const ok = (r, what) => { assert.ok(r.status >= 200 && r.status < 300, `${what}: ${r.status} ${r.text.slice(0, 300)}`); return r.json; };
const signIn = async (login, password = 'memberpass1234') => ok(await call('POST', '/api/login', { body: { login, password } }), `${login} signs in`).token;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

try {
  plainData(dataDir);
  await startServer();
  let admin = await signIn('admin', 'testpass1234');
  const as = (token) => (method, url, body) => call(method, url, { token, body });
  const key = {};
  const T = {};
  for (const [login, role] of [['olive', 'owner'], ['mona', 'member'], ['mia', 'member'], ['vera', 'member']]) {
    key[login] = ok(await as(admin)('POST', '/api/users', { login, displayName: login, role, password: 'memberpass1234' }), login).user.key;
    T[login] = await signIn(login);
  }
  for (const id of ['todo', 'documents', 'calendar', 'travel', 'vault', 'assistant', 'polls', 'whiteboard']) {
    const made = ok(await as(admin)('POST', `/api/modules/bundled/${id}/install`, {}), `${id} installs`);
    if (!made.module?.enabled) ok(await as(admin)('PATCH', `/api/modules/${id}`, { enabled: true }), `${id} on`);
  }
  // A module that names no write permission, so anyone who reaches it may write: a visitor still may not.
  const src = path.join(tmp('module'), 'openpad');
  fs.mkdirSync(path.join(src, 'src'), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', 'documents', 'module.json'), 'utf8'));
  for (const k of ['starter', 'actions', 'live', 'guards', 'uploads', 'refs']) delete manifest[k];
  Object.assign(manifest, { id: 'openpad', name: 'Open pad', version: '1.0.0', tags: false, comments: false, access: { read: 'view' } });
  fs.writeFileSync(path.join(src, 'module.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(src, 'src', 'openpad.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Open pad</title><style>/*__CSS__*/</style></head><body><script>/*__JS__*/</script></body></html>');
  fs.writeFileSync(path.join(src, 'src', 'openpad.css'), 'body { margin: 0; }');
  fs.writeFileSync(path.join(src, 'src', 'openpad.js'), '// nothing: the check uses only the routes');
  ok(await call('POST', '/api/modules', { token: admin, raw: buildModule(src).zip, type: 'application/zip' }), 'the open module installs');
  ok(await as(admin)('PATCH', '/api/modules/openpad', { enabled: true }), 'and is on');
  const make = async (name) => ok(await as(admin)('POST', '/api/spaces', { name, members: [key.mona, key.mia, key.vera] }), name).space.id;
  const A = await make('Alpha');
  const B = await make('Beta');
  const level = (who, space, value, token = admin) => as(token)('PATCH', `/api/users/${key[who]}/spaces/${space}`, { level: value });
  for (const id of [A, B]) ok(await level('mona', id, 'moderator'), 'mona moderates');
  const said = ok(await level('vera', B, 'visitor'), 'vera is a visitor in B');
  const vera = as(T.vera);
  const data = (id, k, space) => `/api/modules/${id}/data/${encodeURIComponent(k)}?scope=space&space=${space}`;
  const docKey = 'doc:abc1';

  await test('1. one account, a member in A and a visitor in B, has each column', async () => {
    assert.equal(said.user.spaces[B].level, 'visitor');
    assert.equal('permissions' in said.user.spaces[B], false, 'the old tick is gone from the answer');
    const me = ok(await vera('GET', '/api/me'), 'me').user;
    assert.deepEqual([me.spaces[A].level, me.spaces[B].level], ['member', 'visitor']);
    const { roles } = ok(await as(admin)('GET', '/api/roles'), 'roles');
    assert.deepEqual(me.spaces[A].effective, roles.member, 'the member column in A');
    assert.deepEqual(me.spaces[B].effective, roles.visitor, 'the visitor column alone in B');
    const on = Object.keys(roles.visitor).filter((k) => roles.visitor[k] && !k.startsWith('module.')).sort();
    assert.deepEqual(on, ['chat', 'chatRead', 'comment', 'conference', 'image_background', 'image_profile', 'react'], 'the built-in rows on');
    const mods = Object.keys(roles.visitor).filter((k) => roles.visitor[k] && k.startsWith('module.')).sort();
    assert.deepEqual(mods, ['module.calendar.view', 'module.documents.view', 'module.openpad.view', 'module.polls.view', 'module.todo.view', 'module.travel.view', 'module.whiteboard.view'], 'and only what a module reads with; the Vault and the Assistant are closed');
  });

  await test('1. host.people() gives each person\'s level in the space (the page host\'s own code, over the real presence answer)', async () => {
    const host = fs.readFileSync(path.join(ROOT, 'public', 'module-host.js'), 'utf8');
    const found = /\n {4}async people\(\) \{\n([\s\S]*?)\n {4}\},\n/.exec(host);
    assert.ok(found, 'people() is in public/module-host.js');
    const people = new Function('scope', 'spaceId', 'guestToken', 'api', `return (async () => {${found[1]}})();`);
    const asked = async (method, url) => ok(await vera(method, url), url);
    const levels = async (id) => Object.fromEntries((await people('space', id, null, asked)).map((p) => [p.name, p.level]));
    assert.deepEqual(await levels(A), { admin: 'moderator', mona: 'moderator', mia: 'member', vera: 'member' });
    assert.deepEqual(await levels(B), { admin: 'moderator', mona: 'moderator', mia: 'member', vera: 'visitor' });
  });

  await test('2. a visitor reads, and posts, reacts and comments', async () => {
    ok(await as(T.mia)('PUT', data('documents', docKey, B), { value: { title: 'Plan' } }), 'a member writes in B');
    ok(await vera('PUT', data('documents', docKey, A), { value: { title: 'Mine' } }), 'vera writes in A, where she is a member');
    assert.equal(ok(await vera('GET', data('documents', docKey, B)), 'reads').item.value.title, 'Plan');
    const posted = ok(await vera('POST', `/api/spaces/${B}/chat`, { text: 'hello' }), 'a Chat post');
    ok(await vera('PUT', `/api/spaces/${B}/chat/${posted.message.id}/reaction`, { glyph: '👍', on: true }), 'a reaction');
    const thread = ok(await vera('POST', `/api/spaces/${B}/comments`, { module: 'documents', object: docKey, text: 'Nice' }), 'a comment').thread;
    ok(await as(T.mia)('POST', `/api/spaces/${B}/comments/${thread.id}?module=documents`, { text: 'Thanks' }), 'a reply');
    ok(await vera('POST', `/api/spaces/${B}/comments/${thread.id}?module=documents`, { text: 'Sure' }), 'and hers');
  });

  await test('2. a visitor writes nowhere else, and is told so', async () => {
    const pic = await call('POST', `/api/spaces/${B}/chat/pictures?file=a.png`, { token: T.vera, raw: PNG, type: 'image/png' });
    assert.equal(pic.status, 403, `a picture in Chat: ${pic.text}`);
    const tag = ok(await as(T.mia)('POST', `/api/spaces/${B}/tags`, { from: 'documents', name: 'food' }), 'a tag').tag;
    const ref = { module: 'documents', kind: 'document', id: 'abc1', scope: 'space', space: B };
    const where = `scope=space&space=${B}`;
    ok(await as(T.mia)('PUT', data('openpad', 'pad:a1', B), { value: 1 }), 'a member writes in a module with no write permission');
    const before = ok(await as(admin)('GET', `/api/modules/documents/data?${where}`), 'data');
    const spaceBefore = ok(await as(admin)('GET', `/api/spaces/${B}`), 'space').space;
    const tagsBefore = ok(await as(admin)('GET', `/api/spaces/${B}/tags`), 'tags');
    const tries = [ // [method, route, body, says the visitor sentence]
      ['PUT', data('documents', docKey, B), { value: { title: 'x' } }, true],
      ['PUT', data('documents', 'doc:new1', B), { value: { title: 'x' } }, true],
      ['DELETE', data('documents', docKey, B), undefined, true],
      ['DELETE', `/api/modules/documents/data?${where}`, undefined, true],
      ['POST', `/api/modules/documents/data/restore?${where}`, { id: 'x' }, true],
      ['PUT', data('todo', 'task:a1', B), { value: { title: 'x' } }, true],
      ['PUT', data('polls', 'poll:a1', B), { value: { title: 'x' } }, true],
      ['PUT', data('openpad', 'pad:a1', B), { value: 1 }, true],
      ['POST', `/api/modules/calendar/schedule?${where}`, {}, true],
      ['POST', `/api/modules/calendar/notify?${where}`, { title: 'x' }, true],
      ['POST', `/api/spaces/${B}/tags`, { from: 'documents', name: 'new' }, true],
      ['PATCH', `/api/spaces/${B}/tags/${tag.id}`, { name: 'y' }, true],
      ['DELETE', `/api/spaces/${B}/tags/${tag.id}`, undefined, true],
      ['PUT', `/api/spaces/${B}/attention/todo`, { count: 1 }, true],
      ['PUT', `/api/spaces/${B}/facts/todo`, {}, true],
      ['POST', `/api/spaces/${B}/phases/cover`, { day: '2030-01-01' }, true],
      ['POST', '/api/objects/links', { module: 'documents', from: ref, links: [] }, true],
      ['POST', '/api/bus/publish', { module: 'todo', name: 'x', scope: 'space', space: B }, true],
      ['POST', `/api/modules/vault/library?space=${B}&name=a.txt`, undefined, false],
      ['GET', `/api/modules/vault/library?space=${B}`, undefined, false],
      ['POST', `/api/modules/documents/live?space=${B}`, { topic: 'x', data: {}, stream: 'x' }, false],
      ['PATCH', `/api/spaces/${B}`, { tabs: {} }, false],
      ['PATCH', `/api/spaces/${B}`, { name: 'Mine' }, false],
      ['POST', `/api/spaces/${B}/layouts`, { shared: true, name: 'x' }, false],
      ['POST', `/api/spaces/${B}/guest-link`, {}, false],
      ['POST', `/api/spaces/${B}/bring-everyone`, {}, false],
      ['POST', `/api/spaces/${B}/ai`, { question: 'x' }, false],
      ['PUT', `/api/modules/todo/settings/space?space=${B}`, {}, false],
      ['DELETE', `/api/spaces/${B}/chat`, undefined, false],
    ];
    for (const [method, url, body, named] of tries) {
      const r = await vera(method, url, body);
      assert.equal(r.status, 403, `${method} ${url}: ${r.status} ${r.text.slice(0, 200)}`);
      if (named) assert.equal(r.json.error, SAY, `${method} ${url}`);
    }
    // One module asks another for a change: the provider's write permission is asked for, whoever asks.
    const { actions } = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', 'todo', 'module.json'), 'utf8'));
    for (const a of actions.provides.filter((x) => !x.local && x.effect !== 'delete')) {
      const r = await vera('POST', `/api/spaces/${B}/action`, { action: `todo:${a.name}`, input: { title: 'x' } });
      assert.equal(r.status, 403, `todo:${a.name}: ${r.status} ${r.text.slice(0, 200)}`);
    }
    assert.deepEqual(ok(await as(admin)('GET', `/api/modules/documents/data?${where}`), 'data'), before, 'no data changed');
    assert.deepEqual(ok(await as(admin)('GET', `/api/spaces/${B}`), 'space').space, spaceBefore, 'nor the space');
    assert.deepEqual(ok(await as(admin)('GET', `/api/spaces/${B}/tags`), 'tags'), tagsBefore, 'nor its tags');
  });

  await test('3. a space closed for set up: its moderator enters, a visitor and a member do not', async () => {
    ok(await as(T.mona)('PATCH', `/api/spaces/${B}`, { closed: true }), 'mona closes it');
    ok(await as(T.mona)('GET', `/api/spaces/${B}/chat`), 'and still enters');
    for (const who of ['vera', 'mia']) assert.ok((await as(T[who])('GET', `/api/spaces/${B}/chat`)).status >= 400, `${who} is refused`);
    ok(await as(T.mona)('PATCH', `/api/spaces/${B}`, { closed: false }), 'open again');
    ok(await vera('GET', `/api/spaces/${B}/chat`), 'the visitor is back');
  });

  await test('4. the locked rows can\'t be ticked for visitors; the others can', async () => {
    const grid = ok(await as(admin)('GET', '/api/roles'), 'roles');
    assert.deepEqual(grid.columns.slice(0, 5), ['owner', 'moderator', 'member', 'visitor', 'guest']);
    const locked = ['manageTags', 'module.assistant.use', 'module.calendar.booking', 'module.calendar.edit', 'module.documents.edit', 'module.polls.vote', 'module.todo.edit', 'module.travel.edit', 'module.travel.share', 'module.vault.add', 'module.vault.download', 'module.vault.see_all', 'module.vault.share', 'module.vault.view', 'module.whiteboard.edit'];
    assert.deepEqual([...grid.never.visitor].sort(), locked);
    for (const k of locked) {
      const r = await as(admin)('PATCH', '/api/roles/visitor', { [k]: true });
      assert.equal(r.status, 400, k);
      assert.match(r.json.error, /^Visitors can never have "/);
    }
    for (const k of ['chat', 'comment', 'sendPictures']) assert.ok(!locked.includes(k));
    ok(await as(admin)('PATCH', '/api/roles/visitor', { sendPictures: true, chat: false }), 'the others');
    assert.equal((await vera('POST', `/api/spaces/${B}/chat`, { text: 'x' })).status, 403, 'an owner may take Chat away');
    ok(await vera('POST', `/api/spaces/${A}/chat`, { text: 'x' }), 'which changes nothing where she is a member');
    ok(await as(admin)('PATCH', '/api/roles/visitor', { sendPictures: false, chat: true }), 'back');
  });

  await test('5. who sets a level, and what a level may be', async () => {
    for (const who of ['mona', 'mia', 'vera']) assert.equal((await level('vera', B, 'member', T[who])).status, 403, `${who} can't`);
    const bad = await level('vera', B, 'owner');
    assert.deepEqual([bad.status, bad.json.error], [400, 'level must be one of moderator, member, visitor.']);
    // A body that names nothing this route changes is refused, the old tick among them, never a 200 that did nothing.
    for (const body of [{}, { permissions: { moderator: true } }, { levle: 'visitor' }]) {
      const none = await as(admin)('PATCH', `/api/users/${key.ann}/spaces/${A}`, body);
      assert.deepEqual([none.status, none.json.error], [400, 'Send a level or useDefaultImages: there is nothing to change.'], JSON.stringify(body));
    }
    ok(await level('vera', B, 'member', T.olive), 'an owner can');
    ok(await vera('PUT', data('todo', 'task:v1', B), { value: { title: 'mine' } }), 'a member again, she writes');
    ok(await level('vera', B, 'visitor', T.olive), 'and back');
    assert.equal((await vera('DELETE', data('todo', 'task:v1', B))).status, 403, 'not even what she added as a member');
  });

  await test('5. an agent has no level, and a visitor\'s agent can\'t write', async () => {
    ok(await as(admin)('PATCH', '/api/settings', { agents: true }), 'agents on');
    const agent = ok(await vera('POST', '/api/users', { agent: true }), 'vera\'s agent').user;
    for (const id of [A, B]) ok(await vera('PATCH', `/api/users/${agent.key}/spaces/${id}`, { member: true }), 'works in both');
    for (const l of ['moderator', 'visitor']) assert.equal((await as(admin)('PATCH', `/api/users/${agent.key}/spaces/${B}`, { level: l })).status, 400, l);
    const spaces = ok(await as(admin)('GET', `/api/users/${agent.key}`), 'the agent').user.spaces;
    assert.equal(spaces[A].effective['module.todo.edit'], true, 'it may write where she may');
    assert.equal(spaces[B].effective['module.todo.edit'], false, 'and not where she is a visitor');
    assert.equal(spaces[B].effective['module.todo.view'], true, 'though it reads there');
  });

  await test('6. a moderator tick stored before levels still moderates, and a stored tick of a locked row gives nothing', async () => {
    await stopServer();
    const file = path.join(dataDir, 'app.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const rec = raw.users.find((u) => u.key === key.mona).spaces[A];
    delete rec.level;
    rec.permissions = { moderator: true };
    (raw.settings.roles.visitor ??= {})['module.todo.edit'] = true;
    fs.writeFileSync(file, JSON.stringify(raw));
    await startServer();
    admin = await signIn('admin', 'testpass1234');
    T.mona = await signIn('mona');
    T.vera = await signIn('vera');
    assert.equal(ok(await as(T.mona)('GET', '/api/me'), 'me').user.spaces[A].level, 'moderator');
    ok(await as(T.mona)('PATCH', `/api/spaces/${A}`, { closed: true }), 'and closes the space');
    assert.equal((await as(T.vera)('PUT', data('todo', 'task:z1', B), { value: { title: 'x' } })).status, 403);
    assert.equal(ok(await as(admin)('GET', '/api/roles'), 'roles').roles.visitor['module.todo.edit'], false);
  });
} catch (err) {
  failed += 1;
  console.error(`FAIL setting up\n${err.stack || err}`);
} finally {
  await stopServer();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
}
if (failed) { console.error(`check-space-roles: ${failed} failed, ${n} passed.`); process.exit(1); }
console.log(`check-space-roles: ${n} checks passed.`);
