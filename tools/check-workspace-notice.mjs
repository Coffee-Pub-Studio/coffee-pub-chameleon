#!/usr/bin/env node
/*
 * check-workspace-notice.mjs -- the notice (documentation/plans/plan-shared-workspaces.md, decision 6, step 5): after a write
 * that changes what everyone sees, the others with a live stream open get `workspace-changed`.
 *   - the page's pure decisions (space-live.js): workspaceAction (refresh, or ignore: another space, an aside, a guest's page,
 *     a malformed message) and workspaceWords (the toast's plain, short sentences)
 *   - the routes, against a throwaway server: POST, PUT and DELETE /api/spaces/:id/layouts[/:id] and PATCH /api/spaces/:id with
 *     `tabs` or `defaultLayout` send { type, spaceId, layout, change, by, at } (change: added, saved, removed, tabs, default) to
 *     every other stream open in that space; never to the editor's own stream, a guest, an agent, another space or a stream
 *     that was not open (nothing is held); nothing is sent for a refused write, a PATCH that changes neither the tabs nor the
 *     first visit, or one that sets what is already set
 *   - the page's wiring, read as code: space-live.js hands it to onWorkspace, space.js reads the layouts again, places the saved
 *     workspace again for a person on it, and offers the editor Undo (brand.js's undoToast) for 10 seconds
 * The page itself (the toast, the re-place, Undo) is exercised in a browser by hand; this check does not open one.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, startServer, client, seedSpace, quiet } from './presence-harness.mjs';

let n = 0;
let failed = 0;
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };

// --- the page's pure decisions -------------------------------------------------------------------------------------------
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-workspace-notice-'));
  fs.copyFileSync(path.join(ROOT, 'public/space-live.js'), path.join(dir, 'space-live.mjs'));
  const { workspaceAction, workspaceWords, WORKSPACE_CHANGES } = await import(pathToFileURL(path.join(dir, 'space-live.mjs')).href);
  fs.rmSync(dir, { recursive: true, force: true });
  same(WORKSPACE_CHANGES, ['saved', 'added', 'removed', 'tabs', 'default'], 'the five changes');
  const data = { type: 'workspace-changed', spaceId: 's1', layout: 'l1', change: 'saved', by: 'Mona', at: '2026-12-03T10:00:00.000Z' };
  const base = { data, spaceId: 's1', aside: false, guest: false };
  same(workspaceAction(base), 'refresh', 'a change in this space: refresh');
  same(workspaceAction({ ...base, data: { ...data, layout: null, change: 'tabs' } }), 'refresh', 'a change to the bar alone (no layout): refresh');
  for (const [label, args] of [
    ['another space', { ...base, spaceId: 's2' }], ['an aside', { ...base, aside: true }], ['a guest\'s page', { ...base, guest: true }],
    ['no space', { ...base, spaceId: null }], ['nothing', {}], ['another type', { ...base, data: { ...data, type: 'layout-bring' } }],
    ['an unknown change', { ...base, data: { ...data, change: 'exploded' } }], ['a layout that is not an id', { ...base, data: { ...data, layout: 7 } }],
  ]) same(workspaceAction(args), 'ignore', `${label}: ignore`);
  same(workspaceWords({ change: 'saved', by: 'Mona', name: 'Plan' }), { title: 'Mona updated Plan.', text: '' }, 'saved');
  same(workspaceWords({ change: 'added', by: 'Mona', name: 'Plan' }), { title: 'Mona added Plan.', text: '' }, 'added');
  same(workspaceWords({ change: 'removed', by: 'Mona', name: 'Plan' }), { title: 'Mona removed Plan.', text: '' }, 'removed, not on it');
  same(workspaceWords({ change: 'removed', by: 'Mona', name: 'Plan', wasOn: true, now: 'Overview' }), { title: 'Mona removed Plan.', text: 'You are on Overview now.' }, 'removed while on it');
  same(workspaceWords({ change: 'tabs', by: 'Mona' }), { title: 'Mona changed the workspaces.', text: '' }, 'tabs');
  same(workspaceWords({ change: 'default', by: 'Mona' }), { title: 'Mona changed the workspaces.', text: '' }, 'default');
  same(workspaceWords({ change: 'saved' }), { title: 'Someone updated a workspace.', text: '' }, 'no name, no editor: still a sentence');
}

// --- the page's wiring, read as code ---------------------------------------------------------------------------------------
{
  const live = fs.readFileSync(path.join(ROOT, 'public/space-live.js'), 'utf8');
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  ok(/data\.type === 'workspace-changed'[\s\S]{0,200}onWorkspace\(data\)/.test(live), 'the live stream hands workspace-changed to onWorkspace');
  ok(/onWorkspace: workspaceNudge,/.test(space), 'the page passes workspaceNudge');
  const nudge = /async function workspaceNudge\(data\) \{[\s\S]*?\n\}\n/.exec(space)?.[0] || '';
  ok(/workspaceAction\(/.test(nudge) && /await refreshLayouts\(\)/.test(nudge), 'it reads the layouts again');
  ok(/pressLayoutTab\(id, null, \{ remember: false, fresh: true \}\)/.test(nudge), 'a person on the saved workspace has it placed again, and nothing is written as their last tab');
  ok(/canvas\.forgetWorkspace\(id\)/.test(nudge), 'one they are not on is forgotten here, so it opens from the saved version');
  ok(/actionToast\(/.test(nudge), 'one toast through actionToast');
  ok(/const UNDO_SECONDS = 10;/.test(space) && /undoToast\('Saved for everyone\.'/.test(space) && /until: Date\.now\(\) \+ UNDO_SECONDS \* 1000/.test(space), 'the editor: "Saved for everyone." with Undo for 10 seconds');
  ok((space.match(/savedForEveryone\(/g) || []).length >= 5, 'Undo is offered after an edit, an add, a rename and an icon change');
}

// --- the routes, against a throwaway server --------------------------------------------------------------------------------
const server = await startServer('check-workspace-notice');
const open = [];
try {
  const { call, openStream } = client(server.port);
  const { T, keys, A, B, link, pass, expect } = await seedSpace(call, () => { n += 1; });
  const live = async (who, id = A) => { const s = await openStream(`/api/live?space=${id}`, who); open.push(s); return s; };
  const isNotice = (e) => e.type === 'workspace-changed';
  const notices = (s) => s.events.filter(isNotice);
  const L = (id = '') => `/api/spaces/${A}/layouts${id ? `/${id}` : ''}`;
  const shape = (name) => ({ name, shape: 'one', areas: [null], shared: true });

  const s = { mod: await live(T.mod), member: await live(T.member), member2: await live(T.member2), owner: await live(T.owner) };
  const guest = await openStream(`/api/live?space=${A}&guest=${encodeURIComponent(link)}&pass=${encodeURIComponent(pass)}`, null);
  open.push(guest);
  const agent = await live(T.agent);
  const elsewhere = await live(T.modB, B);
  ok(guest.status === 200, 'the guest\'s stream is open');
  same(agent.status, 403, 'an agent can\'t open a live stream at all, so none is told (the server leaves agents out as well)');
  const others = ['member', 'member2', 'owner'];
  const clear = () => { for (const x of [...Object.values(s), guest, agent, elsewhere]) x.events.length = 0; };
  // Every write below: the others are told once, the editor, the guest, the agent and another space not at all.
  const told = async (label, expectLayout, change, by, editor = 'mod') => {
    const heard = ['mod', ...others].filter((x) => x !== editor);
    for (const who of heard) {
      const e = await s[who].until((x) => isNotice(x) && x.change === change);
      same([e.type, e.spaceId, e.layout, e.change, e.by], ['workspace-changed', A, expectLayout, change, by], `${label}: ${who} is told`);
      same(Object.keys(e).sort(), ['at', 'by', 'change', 'layout', 'spaceId', 'type'], `${label}: { type, spaceId, layout, change, by, at }`);
      ok(!Number.isNaN(Date.parse(e.at)), `${label}: at is a time`);
    }
    await quiet(300);
    for (const who of heard) same(notices(s[who]).length, 1, `${label}: ${who} is told once`);
  };
  const nobodyElse = (label, editor = 'mod') => {
    same(notices(s[editor]).length, 0, `${label}: not the editor's own stream`);
    same(notices(guest).length, 0, `${label}: not a guest`);
    same(notices(agent).length, 0, `${label}: not an agent`);
    same(notices(elsewhere).length, 0, `${label}: not another space`);
  };

  // A shared workspace added.
  clear();
  const made = (await expect('the moderator adds one', 201, 'POST', L(), { who: T.mod, body: shape('Plan') })).json.layout;
  await told('added', made.id, 'added', 'Mona');
  nobodyElse('added');

  // Saved: a rename, then a new shape; by the name on the account, whoever it is.
  clear();
  await expect('the owner renames it', 200, 'PUT', L(made.id), { who: T.owner, body: { name: 'Plans' } });
  for (const who of ['mod', 'member', 'member2']) {
    const e = await s[who].until(isNotice);
    same([e.layout, e.change, e.by], [made.id, 'saved', 'Olive'], `saved: ${who} is told, by the owner's name`);
  }
  await quiet(300);
  same(notices(s.owner).length, 0, 'saved: not the owner who saved it');
  same([notices(guest).length, notices(agent).length, notices(elsewhere).length], [0, 0, 0], 'saved: not a guest, an agent or another space');
  clear();
  await expect('the admin replaces its shape', 200, 'PUT', L(made.id), { who: T.admin, body: { shape: 'two-equal', areas: [null, null] } });
  const byAdmin = await s.member.until(isNotice);
  same([byAdmin.layout, byAdmin.change], [made.id, 'saved'], 'the admin\'s save is told too');
  ok(typeof byAdmin.by === 'string' && byAdmin.by.length > 0, 'with the admin\'s name');

  // The bar and the first visit.
  await quiet(300); // the admin's save has reached every stream
  clear();
  await expect('the owner makes it the first visit', 200, 'PATCH', `/api/spaces/${A}`, { who: T.owner, body: { defaultLayout: made.id } });
  await told('default', null, 'default', 'Olive', 'owner');
  same(notices(s.owner).length, 0, 'default: not the editor');
  clear();
  await expect('the same again changes nothing', 200, 'PATCH', `/api/spaces/${A}`, { who: T.owner, body: { defaultLayout: made.id } });
  await quiet(300);
  same(Object.values(s).flatMap(notices).length, 0, 'the same first visit again: nobody is told');
  clear();
  await expect('the moderator hides it (which ends its first visit)', 200, 'PATCH', `/api/spaces/${A}`, { who: T.mod, body: { tabs: { hide: [made.id] } } });
  for (const who of ['member', 'member2', 'owner']) {
    const e = await s[who].until(isNotice);
    same([e.layout, e.change, e.by], [null, 'tabs', 'Mona'], `tabs: ${who} is told, no layout, one event`);
  }
  await quiet(300);
  same([notices(s.member).length, notices(s.mod).length, notices(guest).length, notices(agent).length], [1, 0, 0, 0], 'tabs: once, not the moderator, not a guest or an agent');
  clear();
  await expect('the owner shows it again', 200, 'PATCH', `/api/spaces/${A}`, { who: T.owner, body: { tabs: null } });
  await told('tabs again', null, 'tabs', 'Olive', 'owner');
  clear();
  await expect('a PATCH of something else', 200, 'PATCH', `/api/spaces/${A}`, { who: T.owner, body: { closed: false } });
  await expect('the same tabs again (none)', 200, 'PATCH', `/api/spaces/${A}`, { who: T.owner, body: { tabs: null } });
  await quiet(300);
  same(Object.values(s).flatMap(notices).length, 0, 'a PATCH that changes neither the tabs nor the first visit tells nobody');

  // Refused writes tell nobody.
  clear();
  same((await call('PUT', L(made.id), { who: T.member, body: { name: 'Mine' } })).status, 403, 'a member can\'t save one');
  same((await call('POST', L(), { who: T.member, body: shape('Mine') })).status, 403, 'a member can\'t add one');
  same((await call('DELETE', L(made.id), { who: T.member })).status, 403, 'a member can\'t remove one');
  same((await call('PATCH', `/api/spaces/${A}`, { who: T.member, body: { tabs: { hide: [made.id] } } })).status, 403, 'a member can\'t change the tabs');
  same((await call('PUT', L(made.id), { who: T.mod, body: {} })).status, 400, 'an empty save is refused');
  same((await call('PUT', L('lzzzzzz'), { who: T.mod, body: { name: 'x' } })).status, 404, 'a layout that is not there: 404');
  await quiet(300);
  same(Object.values(s).flatMap(notices).length, 0, 'refused writes tell nobody');

  // Not held: a page that was closed while it went out does not get it when it comes back.
  s.member2.close();
  await quiet(200);
  await expect('the moderator saves it while a page is closed', 200, 'PUT', L(made.id), { who: T.mod, body: { name: 'Plan again' } });
  await s.member.until(isNotice);
  s.member2 = await live(T.member2);
  await quiet(500);
  same(notices(s.member2).length, 0, 'a stream opened later is told nothing (nothing is held)');

  // Removed.
  clear();
  await expect('the owner removes it', 204, 'DELETE', L(made.id), { who: T.owner });
  for (const who of ['mod', 'member', 'member2']) {
    const e = await s[who].until(isNotice);
    same([e.layout, e.change, e.by], [made.id, 'removed', 'Olive'], `removed: ${who} is told`);
  }
  await quiet(300);
  same([notices(s.owner).length, notices(guest).length, notices(agent).length, notices(elsewhere).length], [0, 0, 0, 0], 'removed: not the editor, a guest, an agent or another space');
  // A remove that is refused tells nobody.
  clear();
  same((await call('DELETE', L(made.id), { who: T.owner })).status, 404, 'it is gone: 404');
  await quiet(300);
  same(Object.values(s).flatMap(notices).length, 0, 'a refused remove tells nobody');
} catch (err) {
  failed += 1;
  console.error(`FAIL the routes\n${err.stack || err}`);
} finally {
  for (const s of open) s.close?.();
  await server.stop();
}

if (failed) {
  console.error(`check-workspace-notice: FAILED (${n} checks passed before it)`);
  process.exit(1);
}
console.log(`check-workspace-notice: ${n} checks passed`);
