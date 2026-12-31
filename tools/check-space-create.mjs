#!/usr/bin/env node
/*
 * check-space-create.mjs -- who is in a new space, and the Home cards (GitHub #239, #225, #226).
 * The creator becomes a member of the space they make (every path: the store and POST /api/spaces), once, with the
 * members asked for kept. The host admin's stand-in (hostAdmin: true) is the one creator that does
 * not join (#334), and can still be added on purpose. A member may make one too and is then its moderator (Thomas, 2026-11-23).
 * The Home card is one button by role, named for the space, with no
 * pop-out button. The routes run against a throwaway server.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { Store } = require('../server/store.js');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// The page parts (#225, #226).
const html = read('public/space.html');
const js = read('public/space.js');
const css = read('public/style.css');
assert.ok(!/data-join-popout/.test(html + js), 'no pop-out button on a space card (#226)');
assert.ok(!/joinInPopout/.test(js), 'the card pop-out handler is gone (#226)');
// Home's spaces are rows now (plan-today.md, phase 3): the whole row still enters (#225), through its one link (.sdk-open), so a
// row is one stop and Enter on it is the link's own.
assert.ok(/go\.classList\.toggle\('sdk-open', enterable\);\n\s*if \(enterable\) go\.href = `\/#join=\$\{encodeURIComponent\(r\.id\)\}`;/.test(js), 'a space row\'s name is its one link, covering the row (#225)');
assert.ok(/const enterable = !r\.isAside && !joinable;/.test(js), 'an aside row, and a row to Join, has no link to enter (#225)');
// The faces on a card head sit above the link's cover, so a click on them opens the card too (#2039); nothing else does.
assert.ok(/const go = event\.target\.closest\('a\.sdk-open\[data-go\]'\) \|\| \(event\.target\.closest\('\.sdk-dash-card-who'\) && card\.querySelector\('a\.sdk-open\[data-go\]'\)\);[^\n]*\n\s*if \(!go\) return;/.test(js), 'the link tool and the other buttons do not also enter (#225)');
assert.ok(!/\.space-choice\[role="button"\]/.test(js) && /event\.button !== 0 \|\| event\.metaKey \|\| event\.ctrlKey/.test(js.slice(js.indexOf("$('spaces').addEventListener('click'"))), 'Enter on the row\'s link enters; a click meant for a new tab is the browser\'s (#225)');
const sysCss = read('public/sdk/system.css');
assert.ok(/\.space-choice\):is\(:has\(\.sdk-open\), a, button:not\(:disabled\), \[role="button"\][^{]*\):hover/.test(sysCss) && /\.space-choice\):is\(a, button, \[role="button"\][^{]*\):focus-visible/.test(sysCss), 'the card has hover and focus states, the Cards family\'s in system.css (#225)');
assert.ok(/\.space-choice:has\(> \.space-choice-main \.sdk-open\) \{\s*cursor: pointer;/.test(css), 'a space row that enters shows a pointer (#225)');

// The store: the creator is a member, once.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-space-create-'));
  const store = new Store(dir);
  const a = store.addUser({ login: 'ann', displayName: 'Ann', role: 'owner', password: 'memberpass1234' });
  const b = store.addUser({ login: 'bo', displayName: 'Bo', role: 'member', password: 'memberpass1234' });
  assert.deepEqual(store.addSpace({ name: 'One', creator: a.key }).members, [a.key], 'the creator is a member of a new space');
  assert.deepEqual(store.addSpace({ name: 'Two', members: [b.key], creator: a.key }).members, [b.key, a.key], 'the asked-for members are kept, and the creator added');
  assert.deepEqual(store.addSpace({ name: 'Three', members: [a.key, b.key], creator: a.key }).members, [a.key, b.key], 'no duplicate');
  assert.deepEqual(store.addSpace({ name: 'Four', members: [b.key] }).members, [b.key], 'no creator, no change');
  assert.deepEqual(store.addSpace({ name: 'Five', creator: 'nobody' }).members, [], 'an unknown creator is not added');
  // The host admin's stand-in is the one exception (#334): it creates without joining, and can be added on purpose.
  const h = store.addUser({ login: 'boss', displayName: 'boss', role: 'admin', passwordHash: null, hostAdmin: true });
  assert.deepEqual(store.addSpace({ name: 'Six', creator: h.key }).members, [], 'the host admin stand-in does not join a space it creates');
  assert.deepEqual(store.addSpace({ name: 'Seven', members: [b.key], creator: h.key }).members, [b.key], 'the members asked for stay, the stand-in is not added');
  const eight = store.addSpace({ name: 'Eight', members: [h.key], creator: h.key });
  assert.deepEqual(eight.members, [h.key], 'asked for on purpose, the stand-in is a member');
  const nine = store.addSpace({ name: 'Nine', creator: a.key });
  assert.deepEqual(store.updateSpace(nine.id, { members: [a.key, h.key] }).members, [a.key, h.key], 'the stand-in can join explicitly later');
  fs.rmSync(dir, { recursive: true, force: true });
}

// The route.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-space-create-srv-'));
plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ADMIN_PASSWORD: 'testpass1234' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let out = '';
let port = 0;
try {
  port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the server did not start in time:\n${out}`)), 20000);
    const onData = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  const call = async (method, urlPath, { body, token } = {}) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  };
  const signIn = async (login, password) => {
    const r = await call('POST', '/api/login', { body: { login, password } });
    assert.equal(r.status, 200, r.text);
    return r.json.token;
  };
  const admin = await signIn('admin', 'testpass1234');
  const adminKey = (await call('GET', '/api/me', { token: admin })).json.user.key;
  const mk = async (login, role) => {
    const r = await call('POST', '/api/users', { token: admin, body: { login, displayName: login, role, password: 'memberpass1234' } });
    assert.equal(r.status, 201, r.text);
    return r.json.user.key;
  };
  const olive = await mk('olive', 'owner');
  const mia = await mk('mia', 'member');
  const owner = await signIn('olive', 'memberpass1234');

  let r = await call('POST', '/api/spaces', { token: owner, body: { name: 'Trip', members: [] } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.space.members, [olive], 'an owner who adds a space is one of its members');
  r = await call('POST', '/api/spaces', { token: admin, body: { name: 'Admin trip', members: [] } });
  assert.deepEqual(r.json.space.members, [adminKey], 'the admin, in no space, becomes a member of the one they add');
  r = await call('POST', '/api/spaces', { token: owner, body: { name: 'With Mia', members: [mia] } });
  assert.deepEqual(r.json.space.members, [mia, olive], 'the members asked for are kept, plus the creator');
  r = await call('POST', '/api/spaces', { token: owner, body: { name: 'Twice', members: [olive, mia] } });
  assert.deepEqual(r.json.space.members, [olive, mia], 'a creator already listed is not added twice');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'app.json'), 'utf8')).spaces.map((x) => x.name), ['Trip', 'Admin trip', 'With Mia', 'Twice'], 'and only the spaces asked for are made');
  // A member may add one too (Thomas, 2026-11-23), and is its member and its moderator; an owner-only field is refused.
  const miaToken = await signIn('mia', 'memberpass1234');
  r = await call('POST', '/api/spaces', { token: miaToken, body: { name: 'Mine', members: [] } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.space.members, [mia], 'a member who adds a space is one of its members');
  const miaMe = (await call('GET', '/api/me', { token: miaToken })).json.user;
  assert.equal(miaMe.spaces[r.json.space.id].permissions.moderator, true, 'and its moderator');
  r = await call('POST', '/api/spaces', { token: miaToken, body: { name: 'No', starter: false } });
  assert.equal(r.status, 403, 'a member cannot set an owner-only field');
  assert.match(r.json.error, /^Only owners can set that for a new space\.$/);
  console.log('check-space-create: ok');
} finally {
  await new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  fs.rmSync(dataDir, { recursive: true, force: true });
}
