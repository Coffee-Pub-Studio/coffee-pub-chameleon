#!/usr/bin/env node
/*
 * check-space-roles.mjs -- a person's level in one space: moderator, member or visitor (documentation/plans/plan-space-roles.md,
 * step 1). First the store on its own (what a record stored before levels reads as, what ends with a membership, a module that
 * names no write permission), then a real single-environment server on a throwaway DATA_DIR:
 *   1. one account is a member of space A and a visitor in space B, and has each column there; host.people() says so;
 *   2. a visitor reads, posts in Chat, reacts and comments; a picture in Chat and every other write is 403 and changes nothing;
 *      and the Vault's files open and download for them, each file's own sight rule kept, and nothing there changes, a file
 *      they added as a member included; a guest still gets none of it;
 *   3. a moderator enters a space closed for set up; a visitor and a member do not;
 *   4. the Visitor column's locked rows can't be ticked, and a stored tick of one gives nothing;
 *   5. only owners and the admin set a level; an unknown one is 400; an agent has none; a visitor's agent can't write;
 *   6. a stored moderator tick from before levels still moderates after a start;
 *   8. the levels' words are the space's template's (step 4): in a trip, on a refusal and on a notice; outside one an account is a
 *      "member" even where Travel is the environment's template; an invite link puts a person in at each space's "New people join as";
 *   7. flags (step 5): what a template may declare; everyone who joins has an `on: "joining"` flag until unticked, a visitor only once ticked and an agent never;
 *      owners and that space's moderators tick them, nobody else; they change no right; a template switch hides and restores them.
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
const templates = require('../server/templates.js');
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
  store.setSpacePrefs(ann.key, space.id, { level: 'visitor' });
  store.removeMember(space.id, ann.key);
  store.joinSpace(ann.key, space.id, 'invite');
  assert.deepEqual([store.spaceLevel(ann.key, space.id), store.joinedOf(ann.key, space.id)], ['visitor', null], 'by an invite link: still a visitor');
  store.setSpacePrefs(ann.key, space.id, { level: 'moderator' });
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

await test('7. the flags a template may declare', () => {
  const travel = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'travel.json'), 'utf8'));
  const one = { key: 'traveler', one: 'traveler', many: 'travelers', on: 'joining' };
  const wrong = (flags) => templates.problemsOf({ ...travel, flags });
  assert.deepEqual(templates.get('travel').flags, [one], 'travel declares the traveler');
  assert.deepEqual(wrong([one, { ...one, key: 'payer', on: 'none' }]), []);
  assert.equal('flags' in templates.cleanTemplate({ ...travel, flags: [] }), false, 'an empty list is none');
  assert.deepEqual(wrong({}), ['"flags" must be a list of at most 8 flags.']);
  assert.deepEqual(wrong(Array.from({ length: 9 }, (_, i) => ({ ...one, key: `f${i}` }))), ['"flags" must be a list of at most 8 flags.']);
  assert.deepEqual(wrong([one, one]), ['flags[1]: the key "traveler" is listed twice.']);
  assert.deepEqual(wrong([{ ...one, rights: true }]), ['flags[0]: a flag takes only key, one, many and on.']);
  for (const key of ['Traveler', '1st', 'constructor', 'a'.repeat(25), undefined]) assert.match(wrong([{ ...one, key }]).join(), /^flags\[0\]: a key is 1 to 24 lowercase/, String(key));
  assert.deepEqual(wrong([{ ...one, on: undefined }]), ['flags[0]: on must be joining or none.']);
  assert.deepEqual(wrong([{ ...one, many: '' }]), ['flags[0]: The word for traveler needs both its singular and its plural.']);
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
const ok2 = (r, what) => { ok(r, what); return r; };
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
    assert.deepEqual(mods, ['module.calendar.view', 'module.documents.view', 'module.openpad.view', 'module.polls.view', 'module.todo.view', 'module.travel.view', 'module.vault.download', 'module.vault.view', 'module.whiteboard.view'], 'and only what a module reads with, and downloading from the Vault; the Assistant is closed');
  });

  // Configuration's People, New people join as and Join as, and a person's page, all send to these three routes. Only an owner and the
  // admin may: the pages hide the switches from everyone else, and this is what holds when a request is made by hand.
  await test('1. nobody but an owner and the admin sets a level, by any route the pages use', async () => {
    const levelsNow = async () => Object.fromEntries(await Promise.all(['mona', 'mia', 'vera'].map(async (w) => [w, ok(await as(admin)('GET', `/api/users/${key[w]}`), w).user.spaces[B].level])));
    const spaceNow = async () => { const s = ok(await as(admin)('GET', `/api/spaces/${B}`), 'B').space; return [s.joinAs, [...s.members].sort()]; };
    assert.deepEqual(await levelsNow(), { mona: 'moderator', mia: 'member', vera: 'visitor' });
    const added = ok(await as(admin)('POST', '/api/users', { login: 'nina', displayName: 'nina', role: 'member', password: 'memberpass1234' }), 'nina').user.key;
    const asker = await signIn('nina');
    ok(await as(admin)('PATCH', `/api/spaces/${B}`, { requestAccess: true }), 'B may be asked for');
    ok(await as(asker)('POST', `/api/spaces/${B}/request`), 'nina asks');
    const [request] = ok(await as(admin)('GET', `/api/spaces/${B}/access-requests`), 'who waits').requests;
    assert.equal(request.kind, 'account');
    const before = await spaceNow();
    for (const who of ['mona', 'mia', 'vera', null]) { // the space's moderator, a member, a visitor, and nobody signed in
      const send = as(who ? T[who] : undefined);
      const refused = who ? [403] : [401, 403];
      const no = async (method, url, body) => { const r = await send(method, url, body); assert.ok(refused.includes(r.status), `${who} ${method} ${url} ${JSON.stringify(body)}: ${r.status} ${r.text.slice(0, 160)}`); };
      for (const whose of ['mona', 'mia', 'vera']) for (const value of ['moderator', 'member', 'visitor']) await no('PATCH', `/api/users/${key[whose]}/spaces/${B}`, { level: value });
      await no('PATCH', `/api/users/${key.mia}/spaces/${B}`, { level: 'moderator', flags: {} });
      for (const value of ['member', 'visitor']) await no('PATCH', `/api/spaces/${B}`, { joinAs: value });
      await no('PATCH', `/api/spaces/${B}`, { members: [...before[1], added], levels: { [added]: 'moderator' } });
      await no('GET', `/api/spaces/${B}/access-requests`);
      await no('POST', `/api/spaces/${B}/access-requests/${request.id}`, { decision: 'approve', level: 'member' });
    }
    // A person's own preferences are theirs to change; a level sent along is never taken.
    await as(T.vera)('PATCH', `/api/me/spaces/${B}`, { level: 'moderator', useDefaultImages: true });
    assert.deepEqual([await levelsNow(), await spaceNow()], [{ mona: 'moderator', mia: 'member', vera: 'visitor' }, before], 'nothing changed');
    // And an owner (not only the admin) may, by each.
    const olive = as(T.olive);
    ok(await olive('PATCH', `/api/users/${key.mia}/spaces/${B}`, { level: 'visitor' }), 'an owner sets a level');
    ok(await olive('PATCH', `/api/users/${key.mia}/spaces/${B}`, { level: 'member' }), 'and puts it back');
    ok(await olive('PATCH', `/api/spaces/${B}`, { joinAs: 'visitor' }), 'and what new people join as');
    ok(await olive('POST', `/api/spaces/${B}/access-requests/${request.id}`, { decision: 'approve', level: 'member' }), 'and approves at a level');
    assert.equal(ok(await as(admin)('GET', `/api/users/${added}`), 'nina').user.spaces[B].level, 'member', 'the level picked, not the usual one');
    ok(await olive('PATCH', `/api/spaces/${B}`, { joinAs: 'member', requestAccess: false }), 'as it was');
    ok(await as(admin)('DELETE', `/api/users/${added}`), 'nina goes');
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

  await test('2. a visitor opens and downloads the Vault\'s files, and changes nothing there', async () => {
    const lib = (rest = '', q = '', space = B) => `/api/modules/vault/library${rest}?space=${space}${q}`;
    const add = async (who, name, q = '') => ok(await call('POST', lib('', `&name=${name}${q}`), { token: T[who], raw: Buffer.from(`# ${name}\n`), type: 'text/markdown' }), name).file;
    // Two files she added while a member of B, one of them hers alone.
    ok(await level('vera', B, 'member'), 'a member for a moment');
    const own = await add('vera', 'own.md');
    const ownShared = await add('vera', 'picked.md', `&visibility=people&people=${key.mia}`);
    ok(await level('vera', B, 'visitor'), 'and a visitor again');
    const open = await add('mia', 'open.md');
    const hers = await add('mia', 'hers.md', `&visibility=people&people=${key.vera}`);
    const hidden = await add('mia', 'hidden.md', '&visibility=only-me');
    const list = ok(await vera('GET', lib()), 'the list').files;
    assert.deepEqual(list.map((f) => f.name).sort(), ['hers.md', 'open.md', 'own.md', 'picked.md'], 'each file\'s own rule still holds');
    assert.ok(list.every((f) => !('shared' in f)), 'nothing said of share links');
    assert.deepEqual(list.filter((f) => 'visibility' in f).map((f) => f.name).sort(), ['own.md', 'picked.md'], 'who sees a file is said of her own alone');
    for (const f of [open, hers]) {
      assert.equal(ok2(await vera('GET', lib(`/${f.id}/content`)), 'opens').text, `# ${f.name}\n`);
      assert.equal(ok2(await vera('GET', lib(`/${f.id}/content`, '&download=1')), 'downloads').text, `# ${f.name}\n`);
      ok(await vera('GET', lib(`/${f.id}/uses`)), 'where it is used');
    }
    for (const rest of ['/content', '/uses']) assert.equal((await vera('GET', lib(`/${hidden.id}${rest}`))).status, 404, 'a hidden file is not there');
    const before = ok(await as(admin)('GET', lib()), 'the admin\'s list').files;
    for (const f of [open, own, ownShared]) {
      for (const [method, body] of [['PATCH', { name: 'x.md' }], ['PATCH', { visibility: 'only-me' }], ['DELETE', undefined]]) {
        const r = await vera(method, lib(`/${f.id}`), body);
        assert.deepEqual([r.status, r.json.error], [403, SAY], `${method} ${f.name} ${JSON.stringify(body)}`);
      }
      assert.equal((await vera('POST', lib(`/${f.id}/check`))).status, 403, 'check again');
      assert.equal((await call('PUT', lib(`/${f.id}/thumb`), { token: T.vera, raw: PNG, type: 'image/png' })).status, 404, 'a small picture');
    }
    assert.equal((await vera('DELETE', lib(`/${hidden.id}`))).status, 404, 'nor is a hidden file given away');
    assert.equal((await call('POST', lib('', '&name=a.md'), { token: T.vera, raw: Buffer.from('a'), type: 'text/markdown' })).status, 403, 'adding');
    assert.equal((await vera('GET', lib('/shares'))).status, 403, 'the share links');
    assert.equal((await vera('POST', lib('/shares'), { name: 'x', files: [open.id], days: 1 })).status, 403, 'making one');
    assert.equal((await vera('PUT', data('vault', 'durations', B), { value: {} })).status, 403, 'the Vault\'s own data');
    assert.deepEqual(ok(await as(admin)('GET', lib()), 'the admin\'s list').files, before, 'nothing changed');
    const { roles } = ok(await as(admin)('GET', '/api/roles'), 'roles');
    for (const k of ['view', 'add', 'download', 'share', 'see_all', 'remove_any']) assert.equal(roles.guest[`module.vault.${k}`], false, `a guest still has no ${k}`);
    // An owner may take the download away, and the seeing.
    ok(await as(admin)('PATCH', '/api/roles/visitor', { 'module.vault.download': false }), 'download off');
    assert.equal((await vera('GET', lib(`/${open.id}/content`, '&download=1'))).status, 404);
    ok2(await vera('GET', lib(`/${open.id}/content`)), 'still opens');
    ok(await as(admin)('PATCH', '/api/roles/visitor', { 'module.vault.view': false, 'module.vault.download': true }), 'seeing off');
    assert.equal((await vera('GET', lib())).status, 403);
    ok(await as(admin)('PATCH', '/api/roles/visitor', { 'module.vault.view': true }), 'and back');
    ok(await level('vera', B, 'member'), 'a member again');
    ok(await vera('DELETE', lib(`/${own.id}`)), 'she removes her own');
    ok(await level('vera', B, 'visitor'), 'and a visitor');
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
    const locked = ['manageTags', 'module.assistant.use', 'module.calendar.booking', 'module.calendar.edit', 'module.documents.edit', 'module.polls.vote', 'module.todo.edit', 'module.travel.edit', 'module.travel.share', 'module.vault.add', 'module.vault.remove_any', 'module.vault.see_all', 'module.vault.share', 'module.whiteboard.edit'];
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
      assert.deepEqual([none.status, none.json.error], [400, 'Send a level, flags or useDefaultImages: there is nothing to change.'], JSON.stringify(body));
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

  await test('7. flags: who has one, who may tick it, and what it changes', async () => {
    const made = async (name, template) => ok(await as(admin)('POST', '/api/spaces', { name, members: [key.mona, key.mia], template }), name).space.id;
    const C = await made('Lisbon', 'travel');
    const D = await made('Plain', 'games');
    ok(await level('mona', C, 'moderator'), 'mona moderates the trip');
    const tick = (who, flags, token, space = C) => as(token)('PATCH', `/api/users/${key[who]}/spaces/${space}`, { flags });
    const host = fs.readFileSync(path.join(ROOT, 'public', 'module-host.js'), 'utf8');
    const people = new Function('scope', 'spaceId', 'guestToken', 'api', `return (async () => {${/\n {4}async people\(\) \{\n([\s\S]*?)\n {4}\},\n/.exec(host)[1]}})();`);
    const flagsOf = async (id, token = T.mia) => Object.fromEntries((await people('space', id, null, async (m, url) => ok(await as(token)(m, url), url))).map((p) => [p.name, p.flags]));
    const T1 = ['traveler'];

    ok(await as(admin)('PATCH', `/api/spaces/${C}`, { members: [key.admin, key.mona, key.mia, key.vera].filter(Boolean), levels: { [key.vera]: 'visitor' } }), 'vera is added as a visitor');
    const agent = ok(await as(T.mia)('POST', '/api/users', { agent: true }), 'mia\'s agent').user;
    ok(await as(T.mia)('PATCH', `/api/users/${agent.key}/spaces/${C}`, { member: true }), 'works in the trip');
    const start = await flagsOf(C);
    const agentName = Object.keys(start).find((name) => !['admin', 'mona', 'mia', 'vera'].includes(name));
    for (const name of ['mona', 'mia']) assert.deepEqual(start[name], T1, `${name} travels until unticked`);
    assert.deepEqual(start.vera, [], 'a visitor only looks, so she does not travel until ticked');
    ok(await level('vera', C, 'member'), 'vera made a member');
    assert.deepEqual((await flagsOf(C)).vera, T1, 'travels');
    ok(await level('vera', C, 'visitor'), 'and a visitor again');
    assert.deepEqual((await flagsOf(C)).vera, [], 'does not');
    ok(await tick('vera', { traveler: true }, T.mona), 'a moderator ticks her');
    assert.deepEqual((await flagsOf(C)).vera, T1, 'a ticked visitor travels');
    assert.ok(agentName, 'the agent is among the people');
    assert.deepEqual(start[agentName], [], 'and never travels');
    assert.deepEqual(Object.values(await flagsOf(D)).flat(), [], 'a template with no flags gives nobody one');

    const words = [{ key: 'traveler', one: 'traveler', many: 'travelers' }];
    const context = async (id) => ok(await as(T.mia)('GET', `/api/modules/todo/context?scope=space&space=${id}`), 'context').space.flags;
    assert.deepEqual([await context(C), await context(D)], [words, []], 'host.space().flags');
    assert.deepEqual(ok(await as(T.mia)('GET', `/api/spaces/${C}/look`), 'look').look.flags, words, 'and the pages read them in the look');

    // host.people({ flag }): only those who have it on, and everyone where the template does not declare it
    const sdk = fs.readFileSync(path.join(ROOT, 'public', 'sdk', 'host.js'), 'utf8');
    const ask = new Function('call', 'info', `return ${/\n {4}people: (async \(o\) => \{\n[\s\S]*?\n {4}\}),\n/.exec(sdk)[1]};`);
    const two = [{ key: 'a', flags: T1 }, { key: 'b', flags: [] }];
    const asked = async (flags, o) => (await ask(async () => two, { space: { flags } })(o)).map((p) => p.key).join();
    assert.deepEqual([await asked(words), await asked(words, { flag: 'traveler' }), await asked([], { flag: 'traveler' })], ['a,b', 'a', 'a,b'], 'host.people');

    const rights = async () => ok(await as(T.vera)('GET', '/api/me'), 'me').user.spaces[C].effective;
    const before = await rights();
    const un = ok(await tick('vera', { traveler: false }, T.mona), 'a moderator unticks');
    assert.deepEqual(un, { user: { key: key.vera, spaces: { [C]: { flags: [] } } } }, 'and is told nothing else of her');
    assert.deepEqual((await flagsOf(C)).vera, []);
    assert.deepEqual(await rights(), before, 'no right changed');
    assert.deepEqual(ok(await tick('mia', { traveler: false }, T.olive), 'an owner too').user.spaces[C].flags, []);
    ok(await tick('mia', { traveler: true }, T.mona), 'and back on');

    for (const who of ['mia', 'vera']) assert.equal((await tick(who, { traveler: true }, T[who])).status, 403, `${who} can't, not even their own`);
    assert.equal((await tick('mia', { traveler: false }, T.mona, B)).status, 400, 'she moderates B, which declares none');
    assert.equal((await tick('mia', { traveler: false }, T.mona, D)).status, 403, 'nor in a space she does not moderate');
    assert.equal((await as(T.mona)('PATCH', `/api/users/${key.vera}/spaces/${C}`, { flags: { traveler: true }, level: 'member' })).status, 403, 'a moderator sends no level beside them');
    assert.deepEqual((await flagsOf(C)).vera, [], 'and nothing of it is kept');
    const outside = [(await tick('olive', { traveler: false }, T.mona)), (await as(T.mona)('PATCH', `/api/users/nobody99/spaces/${C}`, { flags: { traveler: false } }))];
    for (const r of outside) assert.deepEqual([r.status, r.json.error], [404, 'no such user'], 'someone not in the space reads as nobody');
    for (const token of [T.mona, T.olive]) {
      const said = async (flags, url = `/api/users/${key.mia}/spaces/${C}`) => { const r = await as(token)('PATCH', url, { flags }); return [r.status, r.json.error]; };
      assert.deepEqual(await said({ payer: true }), [400, 'There is no flag called "payer" in this space.']);
      for (const bad of [{}, [], null, 'traveler', { traveler: 'yes' }]) assert.deepEqual(await said(bad), [400, 'flags must be an object of flag keys, each true or false.'], JSON.stringify(bad));
      assert.deepEqual(await said({ traveler: true }, `/api/users/${agent.key}/spaces/${C}`), [400, 'An agent has no flags.']);
    }

    ok(await as(admin)('PATCH', `/api/spaces/${C}`, { template: 'games' }), 'another template');
    assert.deepEqual(Object.values(await flagsOf(C)).flat(), [], 'hides them');
    ok(await as(admin)('PATCH', `/api/spaces/${C}`, { template: 'travel' }), 'and back');
    const again = await flagsOf(C);
    assert.deepEqual([again.mia, again.vera], [T1, []], 'as they were');
    ok(await as(admin)('DELETE', `/api/spaces/${C}/members/${key.vera}`), 'vera is taken off');
    const now = ok(await as(admin)('GET', `/api/spaces/${C}`), 'space').space.members;
    ok(await as(admin)('PATCH', `/api/spaces/${C}`, { members: [...now, key.vera] }), 'and added again');
    assert.deepEqual((await flagsOf(C)).vera, [], 'a visitor who comes back is one still, so she does not travel');
    ok(await level('vera', C, 'member'), 'until an owner makes her a member');
    assert.deepEqual((await flagsOf(C)).vera, T1, 'and the old untick is gone');
  });

  await test('8. an invite link puts a new person in at each space\'s "New people join as", and not as having joined on their own', async () => {
    ok(await as(admin)('PATCH', `/api/spaces/${B}`, { joinAs: 'visitor' }), 'B takes new people as visitors');
    const { token } = ok(await as(T.olive)('POST', '/api/invites', { spaces: [A, B] }), 'an invite').invite;
    ok(await call('POST', `/api/invites/${token}/accept`, { body: { login: 'ivy', displayName: 'ivy', password: 'memberpass1234' } }), 'ivy comes in');
    const ivy = ok(await as(admin)('GET', '/api/users'), 'the accounts').users.find((u) => u.login === 'ivy');
    assert.deepEqual([ivy.spaces[A].level, ivy.spaces[B].level], ['member', 'visitor']);
    assert.deepEqual([ivy.spaces[A].joined, ivy.spaces[B].joined], [undefined, undefined], 'an owner brought them in');
    assert.equal((await as(await signIn('ivy'))('PUT', data('todo', 'task:i1', B), { value: { title: 'x' } })).status, 403);
    ok(await as(admin)('PATCH', `/api/spaces/${B}`, { joinAs: 'member' }), 'and back');
  });

  await test('8. a level reads in the space\'s template\'s word; an account outside one stays a member', async () => {
    const three = (w) => [w.moderator.one, w.member.one, w.visitor.one];
    const wordsIn = async (id) => three(ok(await vera('GET', `/api/spaces/${id}/look`), 'the look').look.words);
    const refused = async () => (await vera('PUT', data('todo', 'task:w1', B), { value: { title: 'x' } })).json.error;
    const before = ok(await as(admin)('GET', `/api/spaces/${B}`), 'B').space.template;
    ok(await as(admin)('PATCH', `/api/spaces/${B}`, { template: 'travel' }), 'B is a trip');
    assert.deepEqual([await wordsIn(B), await wordsIn(A)], [['trip leader', 'planner', 'viewer'], ['moderator', 'member', 'visitor']]);
    assert.equal(await refused(), "Viewers can't change this trip.", 'a route outside /api/spaces/:id, on another environment template');
    // The newest notice of a level stands for the ones before it, so each is read after its change.
    for (const [value, said] of [['visitor', 'You are now a viewer in Beta'], ['moderator', 'You are now a trip leader in Beta']]) {
      ok(await level('mia', B, value), value);
      const titles = ok(await as(T.mia)('GET', '/api/notifications'), 'mia\'s notices').notifications.map((x) => x.title);
      assert.ok(titles.includes(said), `${said}: ${JSON.stringify(titles)}`);
    }
    ok(await level('mia', B, 'member'), 'and back');
    ok(await as(admin)('PATCH', '/api/settings', { template: 'travel' }), 'Travel is the environment\'s');
    assert.deepEqual(three(ok(await as(admin)('GET', '/api/branding'), 'branding').words), ['trip leader', 'member', 'viewer'], 'an account is a member');
    assert.equal((await wordsIn(B))[1], 'planner', 'and a planner in the trip');
    if (before) ok(await as(admin)('PATCH', `/api/spaces/${B}`, { template: before }), 'B as it was');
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
