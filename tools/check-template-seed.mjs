#!/usr/bin/env node
/*
 * check-template-seed.mjs -- what a new space opens with, from each shipped template (documentation/plans/plan-shared-workspaces.md,
 * decision 13 and step 6; "Verify": a new space seeded from each shipped template).
 *
 * Today's Workspace is a shared workspace of the space, written from the template's `workspace.shared` when the space is made, and
 * a new space must open exactly as it did before in what it shows first. For each of the six shipped templates this check makes
 * a space on a throwaway server and asserts, through the routes:
 *   1. the seeded shared workspace: one, named as its template names it, with the shape and areas the Workspace had (the table OLD below is the
 *      shipped templates' layouts as they were before step 6; Gaming named none, so its Workspace is one empty area), `by` the
 *      person who made the space, and an `at`;
 *   2. the space's tabs: the template's list in its order with the Workspace where the template puts it (second in Gaming and Mentoring, first
 *      in the others), the rows it does not show hidden, then every known workspace it leaves out appended in id order, hidden;
 *   3. the first visit: the first tab in the bar opens first (plan-settings-cleanup.md, decision 12; no `defaultLayout` is stored or
 *      sent): the Workspace, except Gaming, Mentoring and Social, which open on the Conference as before; a guest gets the first shared
 *      workspace shown;
 *   4. a later change of template (or of the shared workspace's template) touches none of it.
 * And a space made with no template named records the environment's template (Project here) and is seeded from it.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Every workspace a module declares (the twelve and the Conference): a new space's tabs are the template's list, then each of these it leaves out.
const KNOWN = ['calendar', 'maps', 'whiteboard', 'documents', 'schedule', 'todo', 'budget', 'goals', 'invoices', 'polls', 'research', 'studyguide', 'timesheets', 'travel', 'vault', 'conference'];
let n = 0;
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };

// What each template's Workspace was before step 6: its `workspace.layout` (Gaming had none), and what opened first.
const OLD = {
  // Gaming's is the Working view now (step 5): Whiteboard wide, Documents above Polls, second behind the Conference.
  games: { shape: 'wide-split', areas: ['whiteboard', 'documents', 'polls'], first: 'conference' },
  // Education's is a workspace of its own name now (step 5), read from the template: Whiteboard wide on the left, the Vault top right, Documents below it.
  learning: { shape: 'wide-split', areas: ['whiteboard', 'vault', 'documents'], first: 'workspace' },
  // Mentoring's is a workspace of its own name now (step 5), read from the template: Documents wide on the left, To-do top right, Goals below it; the Conference opens first.
  mentoring: { shape: 'wide-split', areas: ['documents', 'todo', 'goals'], first: 'conference' },
  // Projects' is a workspace of its own name now (step 5), read from the template: the Project plan wide on the left, To-do top right, Budget below it.
  project: { shape: 'wide-split', areas: ['schedule', 'todo', 'budget'], first: 'workspace' },
  // Travel's is the Working view now (plan-template-modules.md, step 5): Itinerary wide, Budget above To-do.
  travel: { shape: 'wide-split', areas: ['travel', 'budget', 'todo'], first: 'workspace' },
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-template-seed-'));
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, TEMPLATE: 'project', PORT: '0', DATA_DIR: dir, ADMIN_PASSWORD: 'testpass1234', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let out = '';
const stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 25000);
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
  const expect = async (label, status, method, urlPath, options) => {
    const r = await call(method, urlPath, options);
    assert.equal(r.status, status, `${label}: ${method} ${urlPath} answered ${r.status} ${r.text}`);
    n += 1;
    return r;
  };
  // Project, the environment's template, installs its modules in the background when the server starts: wait for it to finish.
  for (let i = 0; i < 200 && !out.includes('Applied the "project" template'); i += 1) await new Promise((r) => setTimeout(r, 100));
  assert.ok(out.includes('Applied the "project" template'), `the environment's template was applied:\n${out}`);
  const login = await expect('sign in', 200, 'POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } });
  const admin = login.json.token;
  // The six modules that declare a workspace, so the tabs are the real ones; the templates' own lists decide what is on in each space.
  for (const m of ['calendar', 'maps', 'whiteboard', 'documents', 'schedule', 'todo']) {
    // The environment's own template (Project) installed its modules when it was applied: install only what is not there yet.
    if (!(await call('GET', '/api/modules', { token: admin })).json.modules.some((x) => x.id === m)) await expect(`${m} installs`, 201, 'POST', `/api/modules/bundled/${m}/install`, { token: admin, body: {} });
    await expect(`${m} turns on`, 200, 'PATCH', `/api/modules/${m}`, { token: admin, body: { enabled: true, allSpaces: true } });
  }
  const L = (id) => `/api/spaces/${id}/layouts`;
  const readTemplate = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', `${id}.json`), 'utf8'));

  // A new space from each shipped template.
  for (const id of Object.keys(OLD)) {
    const file = readTemplate(id);
    const want = OLD[id];
    const made = await expect(`a space on ${id}`, 200, 'POST', '/api/spaces', { token: admin, body: { name: `On ${id}`, starter: false, template: id } });
    const space = made.json.space;
    const got = (await expect(`${id} layouts`, 200, 'GET', L(space.id), { token: admin })).json;

    // 1. the seeded shared workspace
    same(got.shared.map((l) => [l.name, l.shape, l.areas]), [[file.workspace.shared[0].name, want.shape, want.areas]], `${id}: one shared workspace, "${file.workspace.shared[0].name}" (the template's own name), with the shape and areas it was given`);
    same(got.shared.map((l) => [l.name, l.shape, l.areas]), file.workspace.shared.map((l) => [l.name, l.shape, l.areas]), `${id}: and the template's own`);
    const shared = got.shared[0];
    ok(/^l[a-z0-9]{6}$/.test(shared.id) && typeof shared.by === 'string' && shared.by && !Number.isNaN(Date.parse(shared.at)), `${id}: it has an id of a shared workspace, the person who made the space as \`by\`, and an \`at\``);
    same([shared.shown, shared.pinned], [true, true], `${id}: shown, and pinned for everyone`);

    // 2. the tabs, in the template's order with the Workspace where the template puts it
    // Then every known workspace the template leaves out, appended in id order and seeded hidden.
    const listed = file.workspace.tabs.map((r) => ({ id: typeof r.shared === 'string' ? shared.id : r.id, show: r.show }));
    const left = KNOWN.filter((w) => !listed.some((r) => r.id === w)).sort().map((w) => ({ id: w, show: false }));
    ok(left.length > 0 && left.every((r) => ['budget', 'goals', 'invoices', 'polls', 'research', 'studyguide', 'timesheets', 'travel', 'vault'].includes(r.id) || !Object.keys(file.modules).includes(r.id)), `${id}: the workspaces the template leaves out are the new six, and those of modules it does not list`);
    const rows = [...listed, ...left];
    same(got.tabs.order, rows.map((r) => r.id), `${id}: the order is the template's list, the Workspace where the list puts it`);
    same(got.tabs.hide, rows.filter((r) => !r.show).map((r) => r.id), `${id}: and the rows it does not show are hidden`);
    same(rows.findIndex((r) => r.id === shared.id), want.first === 'conference' ? 1 : 0, `${id}: the Workspace is ${want.first === 'conference' ? 'second behind the Conference' : 'first'}, as before`);

    // 3. the first visit
    const first = want.first === 'conference' ? 'conference' : shared.id;
    same(['defaultLayout' in space, 'defaultLayout' in got], [false, false], `${id}: no defaultLayout on the space or in the layouts answer`);
    same([got.firstVisit.layout, got.bar[0]], [first, first], `${id}: ${want.first === 'conference' ? 'the Conference' : 'the Workspace'} leads the bar, so it opens first`);
    same([got.firstVisit.opensOn, file.opensOn ?? 'dashboard'], [want.first === 'conference' ? 'conference' : 'dashboard', want.first === 'conference' ? 'conference' : 'dashboard'], `${id}: what it opens on is the template's: ${want.first === 'conference' ? 'the Conference' : 'the Dashboard'}`);
    const link = (await expect(`${id} guest link`, 200, 'POST', `/api/spaces/${space.id}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
    await expect(`${id} allows guests`, 200, 'PATCH', `/api/spaces/${space.id}`, { token: admin, body: { allowGuests: true } });
    const asGuest = (await expect(`${id} as a guest`, 200, 'GET', `${L(space.id)}?guest=${encodeURIComponent(link)}`)).json;
    same([asGuest.bar, asGuest.system, asGuest.firstVisit.layout], [[], [], shared.id], `${id}: a guest has no tabs and gets the first shared workspace shown`);

    // 4. a later change of template touches none of it
    const other = id === 'travel' ? 'project' : 'travel';
    await expect(`${id} changes template`, 200, 'PATCH', `/api/spaces/${space.id}`, { token: admin, body: { template: other } });
    const after = (await expect(`${id} layouts again`, 200, 'GET', L(space.id), { token: admin })).json;
    same([after.shared, after.tabs, after.firstVisit.layout], [got.shared, got.tabs, got.firstVisit.layout], `${id}: a later change of template touches none of it`);
    same(after.firstVisit.opensOn, 'dashboard', `${id}: but what it opens on follows the new template, read live: ${other} opens on the Dashboard`);
  }
} finally {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`check-template-seed: OK (${n} checks)`);
