#!/usr/bin/env node
/*
 * check-reset-tabs.mjs -- a space resets its tabs to its template (documentation/plans/plan-template-tab-list.md, Decision 1),
 * POST /api/spaces/:id/reset-tabs, against a throwaway server (no LiveKit):
 *   - a space made before the template changed (its shared workspace under the old name "Workspace", the old order,
 *     a shared workspace of its own, a workspace of one person) is reset: the template's missing workspace is added, one with the same
 *     name is set to the template's shape, areas and icon (and keeps its id and spelling), the tabs are the template's rows in its order
 *     then the rest, hidden (the old "Workspace" and the space's own too), the first shown row opens first, the Goals tab is there while
 *     its module is on and is listed (not turned on) while it is off
 *   - nothing else changes: the whole space record apart from `tabs` (no `defaultLayout` is stored), the modules on or off, the people's own
 *     workspaces, the other shared workspaces' contents
 *   - refusals, each with nothing written: a member, a guest, an agent, another space's moderator (403), signed out (401), an aside's id
 *     (404), the Lobby and a template with no workspace (400, and the layouts answer has no `resetTabs`), a space over the cap of shared
 *     workspaces, a template whose shown tabs are all for modules that are off (400)
 *   - a shared workspace with every area empty in the template is neither added nor set
 *   - the notices: once for each workspace added or set, then once for the tabs, to the others with the space open
 *   - the notice that a space is behind its template (plan-template-tab-list.md, decisions 6, 7 and 9): a space records `tabsFrom`, the
 *     fingerprint of the template's workspace its tabs were set from, when it is made and when it is reset; the layouts answer's
 *     `tabsBehind` is true only for those who may set tabs, and only for a space with no key or an older one; Keep mine
 *     (POST /api/spaces/:id/keep-tabs) writes the template's current key and nothing else, tells nobody, has the reset's permissions and
 *     refusals; a reset that is refused leaves the notice
 *   - the page: Set up's button and its confirm (checked in tools/check-setup-tabs.mjs)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, startServer, client, seedSpace, quiet } from './presence-harness.mjs';

let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };
const template = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'project.json'), 'utf8'));
const SHARED = template.workspace.shared[0];

const server = await startServer('check-reset-tabs');
const open = [];
try {
  const { call, openStream } = client(server.port);
  const { T, keys, A, B, link, pass, expect } = await seedSpace(call, () => { n += 1; });
  // The modules the Projects template's tabs name, so the tabs are the real ones: Goals on, the others its Working view holds.
  for (const m of ['goals', 'schedule', 'todo', 'budget']) {
    await expect(`${m} installs`, 201, 'POST', `/api/modules/bundled/${m}/install`, { who: T.admin, body: {} });
    await expect(`${m} on`, 200, 'PATCH', `/api/modules/${m}`, { who: T.admin, body: { enabled: true, allSpaces: true } });
  }
  const L = (id, extra = '') => `/api/spaces/${id}/layouts${extra}`;
  const layouts = async (id, who = T.admin) => (await expect('layouts', 200, 'GET', L(id), { who })).json;
  const modulesOn = async () => (await expect('modules', 200, 'GET', '/api/modules', { who: T.admin })).json.modules.map((m) => [m.id, m.enabled]).sort();
  const record = async (id) => (await expect('the space', 200, 'GET', `/api/spaces/${id}`, { who: T.admin })).json.space;
  const rowsOf = template.workspace.tabs.map((r) => (typeof r.shared === 'string' ? ['shared', r.shared, r.show] : [r.id, r.show]));
  const listedIds = (shared) => template.workspace.tabs.map((r) => (typeof r.shared === 'string' ? shared.get(r.shared) : r.id));

  // A space made before the template changed: from Projects, then made as an old one was.
  const made = await expect('a space on Projects', 200, 'POST', '/api/spaces', { who: T.admin, body: { name: 'Old plan', description: 'Kept as it is', starter: false, template: 'project', members: [keys.mod, keys.member, keys.agent] } });
  const S = made.json.space.id;
  await expect('mona moderates it', 200, 'PATCH', `/api/users/${keys.mod}/spaces/${S}`, { who: T.admin, body: { permissions: { moderator: true } } });
  const seeded = await layouts(S);
  same(seeded.shared.map((l) => l.name), [SHARED.name], 'a new space has the template\'s shared workspace');
  const old = seeded.shared[0].id;
  await expect('renamed to the old name', 200, 'PUT', L(S, `/${old}`), { who: T.admin, body: { name: 'Workspace' } });
  await expect('shaped as it was', 200, 'PUT', L(S, `/${old}`), { who: T.admin, body: { shape: 'one', areas: [null] } });
  const own = (await expect('a shared workspace of its own', 201, 'POST', L(S), { who: T.admin, body: { shared: true, name: 'Our notes', shape: 'two-equal', areas: [null, null] } })).json.layout.id;
  await expect('the old order', 200, 'PATCH', `/api/spaces/${S}`, { who: T.admin, body: { tabs: { order: ['conference', old, own, 'calendar'], hide: ['goals', 'polls'] } } });
  const personal = (await expect('a workspace of one person', 201, 'POST', `/api/spaces/${S}/workspaces`, { who: T.member, body: { name: 'Mia\'s desk' } })).json.workspace;
  const before = { space: await record(S), layouts: await layouts(S), modules: await modulesOn(), personal: (await expect('theirs', 200, 'GET', `/api/spaces/${S}/workspaces`, { who: T.member })).json.workspaces };
  same(before.layouts.shared.map((l) => l.name), ['Workspace', 'Our notes'], 'the space has the old name and one of its own');
  ok(before.layouts.tabs.hide.includes('goals'), 'and no Goals tab');
  const ownBefore = before.layouts.shared.find((l) => l.id === own);

  // Who may, and who may not: nothing is written for any of them.
  const same2 = async (label) => same([await record(S), await layouts(S)], [before.space, before.layouts], `${label}: nothing was written`);
  const refuse = async (label, status, who, id = S) => {
    const r = await call('POST', `/api/spaces/${id}/reset-tabs`, { who });
    same(r.status, status, `${label}: ${status} (${r.text})`);
    ok(r.json && typeof r.json.error === 'string' && r.json.error.length > 0 && !/\n/.test(r.json.error), `${label}: one sentence`);
    return r;
  };
  const noOne = await refuse('a member', 403, T.member);
  ok(/^Only owners, the admin and this \w+'s moderators can reset its tabs\.$/.test(noOne.json.error), `the sentence says who may (${noOne.json.error})`);
  await refuse('an agent', 403, T.agent);
  await refuse('someone outside the space (it is not theirs to see)', 404, T.other);
  await refuse('another space\'s moderator', 404, T.modB);
  await refuse('signed out', 401, null);
  await refuse('an aside\'s id', 404, T.admin, 'a-no-such-space');
  const guestRes = await call('POST', `/api/spaces/${S}/reset-tabs?guest=${encodeURIComponent(link)}&pass=${encodeURIComponent(pass)}`, {});
  ok([401, 403, 404].includes(guestRes.status), `a guest is refused (${guestRes.status})`);
  await same2('the refusals');
  const lobby = await refuse('the Lobby', 400, T.admin, 'lobby');
  same(lobby.json.error, 'The Lobby is never set from a template, so it has no tabs to reset.', 'the Lobby\'s sentence');

  // The notices: the others with the space open, and not the editor.
  const live = async (who, id = S) => { const s = await openStream(`/api/live?space=${id}`, who); open.push(s); return s; };
  const heard = { member: await live(T.member), mod: await live(T.mod), admin: await live(T.admin) };
  const notices = (s) => s.events.filter((e) => e.type === 'workspace-changed');

  // Reset by the space's moderator.
  const r = await expect('the moderator resets', 200, 'POST', `/api/spaces/${S}/reset-tabs`, { who: T.mod });
  same(Object.keys(r.json).sort(), ['added', 'hidden', 'saved', 'space'], 'the answer: { space, added, saved, hidden }');
  same([r.json.added, r.json.saved], [1, 0], 'one added (the template\'s), none set');
  same(r.json.hidden, ['Workspace', 'Our notes'], 'the names of the space\'s own workspaces the template does not name');
  ok(r.json.space && r.json.space.id === S, 'the space as PATCH answers it');
  const after = await layouts(S);
  same(after.shared.map((l) => l.name), ['Workspace', 'Our notes', SHARED.name], 'the old one stays, the template\'s is added last');
  const overview = after.shared.find((l) => l.name === SHARED.name);
  same([overview.shape, overview.areas, overview.icon], [SHARED.shape, SHARED.areas, SHARED.icon], 'with the template\'s shape, areas and icon');
  same(after.shared.find((l) => l.id === old), { ...before.layouts.shared.find((l) => l.id === old), shown: false, pinned: false }, 'the old Workspace is not changed, only hidden');
  same({ ...after.shared.find((l) => l.id === own), shown: ownBefore.shown, pinned: ownBefore.pinned }, ownBefore, 'the space\'s own shared workspace is not changed');
  const ids = new Map([[SHARED.name, overview.id]]);
  const order = after.tabs.order;
  same(order.slice(0, template.workspace.tabs.length), listedIds(ids), 'the order is the template\'s rows first');
  same(order.slice(template.workspace.tabs.length).filter((id) => [old, own].includes(id)), [old, own], 'the space\'s own follow, in the order it had them');
  same(new Set(order).size, order.length, 'each once');
  const wantHidden = [...template.workspace.tabs.filter((x) => !x.show).map((x) => (x.shared ? ids.get(x.shared) : x.id)), ...order.slice(template.workspace.tabs.length)];
  same([...after.tabs.hide].sort(), [...new Set(wantHidden)].sort(), 'hidden: the rows the template does not show, and everything it does not name');
  ok(after.tabs.hide.includes(old) && after.tabs.hide.includes(own), 'the old Workspace and the space\'s own are hidden');
  ok(!after.tabs.hide.includes('goals') && after.bar.includes('goals'), 'the Goals tab is shown');
  same(after.bar.slice(0, 3), [overview.id, 'conference', 'schedule'].filter((id) => after.bar.includes(id)), 'the bar leads with the Working view');
  same([after.firstVisit.layout, after.bar[0], 'defaultLayout' in after, 'defaultLayout' in (await record(S))], [overview.id, overview.id, false, false], 'the Working view is the first tab, so it opens first; no default is stored');
  // Nothing else.
  const rec = await record(S);
  const strip = ({ tabs, ...rest }) => rest;
  same(strip(rec), strip(before.space), 'the whole space is the same but for its tabs');
  same(await modulesOn(), before.modules, 'no module was turned on or off');
  same((await expect('theirs', 200, 'GET', `/api/spaces/${S}/workspaces`, { who: T.member })).json.workspaces, before.personal, 'a person\'s own workspace is untouched');
  ok(personal.id && after.bar.includes(personal.id) === before.layouts.bar.includes(personal.id), 'and it is where it was in the bar');
  // The notices.
  await heard.member.until((e) => e.type === 'workspace-changed' && e.change === 'tabs');
  await quiet(300);
  for (const who of ['member', 'admin']) {
    same(notices(heard[who]).map((e) => [e.change, e.layout, e.by]), [['added', overview.id, 'Mona'], ['tabs', null, 'Mona']], `${who} is told: the workspace added, then the tabs, by Mona`);
  }
  same(notices(heard.mod).length, 0, 'not the moderator who pressed it');

  // A second reset: nothing to add, and the same tabs; a changed same-named workspace is set back.
  await expect('the Working view is changed', 200, 'PUT', L(S, `/${overview.id}`), { who: T.admin, body: { shape: 'one', areas: [null], name: 'working view' } });
  await quiet(300); // the admin's own save has reached every stream
  for (const s of Object.values(heard)) s.events.length = 0;
  const again = await expect('the owner resets again', 200, 'POST', `/api/spaces/${S}/reset-tabs`, { who: T.admin });
  same([again.json.added, again.json.saved], [0, 1], 'nothing added, the Working view set');
  const back = (await layouts(S)).shared.find((l) => l.id === overview.id);
  same([back.name, back.shape, back.areas, back.icon], ['working view', SHARED.shape, SHARED.areas, SHARED.icon], 'back to the template\'s shape, areas and icon, keeping its id and its own spelling');
  same((await layouts(S)).tabs, after.tabs, 'the same tabs');
  await heard.member.until((e) => e.type === 'workspace-changed' && e.change === 'tabs');
  await quiet(300);
  same(notices(heard.member).map((e) => [e.change, e.layout]), [['saved', overview.id], ['tabs', null]], 'told: the workspace set, then the tabs');
  same(notices(heard.admin).length, 0, 'the admin who pressed it is not told');

  // The button is offered to those who may and only where the template has something to give.
  same([(await layouts(S, T.admin)).resetTabs, (await layouts(S, T.mod)).resetTabs], [true, true], 'resetTabs is true for those who may save the tabs');
  same('resetTabs' in (await layouts(S, T.member)), false, 'and there is none for a member');

  // A module that is off stays off, and its tab is listed.
  await expect('Goals off', 200, 'PATCH', '/api/modules/goals', { who: T.admin, body: { enabled: false } });
  const modulesOff = await modulesOn();
  await expect('reset with Goals off', 200, 'POST', `/api/spaces/${S}/reset-tabs`, { who: T.admin });
  const off = await layouts(S);
  ok(off.tabs.order.includes('goals') && !off.tabs.hide.includes('goals') && !off.bar.includes('goals'), 'the Goals tab is listed and does not show while its module is off');
  same(await modulesOn(), modulesOff, 'the reset did not turn it on');
  await expect('Goals on', 200, 'PATCH', '/api/modules/goals', { who: T.admin, body: { enabled: true, allSpaces: true } });
  ok((await layouts(S)).bar.includes('goals'), 'it shows when the module is turned on');

  // Over the cap of shared workspaces: nothing is written.
  const full = (await expect('another space on Projects', 200, 'POST', '/api/spaces', { who: T.admin, body: { name: 'Full', starter: false, template: 'project' } })).json.space.id;
  const fullFirst = await layouts(full);
  await expect('renamed', 200, 'PUT', L(full, `/${fullFirst.shared[0].id}`), { who: T.admin, body: { name: 'Workspace' } });
  for (let i = 1; i < 10; i += 1) await expect(`filler ${i}`, 201, 'POST', L(full), { who: T.admin, body: { shared: true, name: `Filler ${i}`, shape: 'one', areas: [null] } });
  const fullRecord = await record(full);
  const fullLayouts = await layouts(full);
  const over = await call('POST', `/api/spaces/${full}/reset-tabs`, { who: T.admin });
  same(over.status, 400, 'over the cap of shared workspaces: 400');
  ok(/^This \w+ can take 0 more shared workspaces, and the template adds 1\. Delete one first\.$/.test(over.json.error), `with one sentence (${over.json.error})`);
  same([await record(full), await layouts(full)], [fullRecord, fullLayouts], 'and nothing is written');

  // The owner's own templates, copies of Projects with another workspace: none at all, a hollow workspace beside a real one, and a tab
  // list that shows only a module that is off.
  const copyOf = async (id, workspace) => {
    await expect(`a copy ${id}`, 201, 'POST', '/api/environment/templates', { who: T.admin, body: { from: 'project', id, name: id } });
    await expect(`${id} edited`, 200, 'PATCH', `/api/environment/templates/${id}`, { who: T.admin, body: { workspace } });
    return (await expect(`a space on ${id}`, 200, 'POST', '/api/spaces', { who: T.admin, body: { name: `On ${id}`, starter: false, template: id } })).json.space.id;
  };
  const unchanged = async (label, id, was) => same([await record(id), await layouts(id)], was, `${label}: nothing is written`);

  // A template with no workspace: no button, 400, nothing written.
  const bare = await copyOf('bare', null);
  const bareWas = [await record(bare), await layouts(bare)];
  same(bareWas[1].resetTabs, false, 'a template with no workspace: resetTabs is false');
  const none = await call('POST', `/api/spaces/${bare}/reset-tabs`, { who: T.admin });
  same(none.status, 400, 'a template with no workspace: 400');
  ok(/^This \w+'s template has no workspaces to reset its tabs to\.$/.test(none.json.error), `with one sentence (${none.json.error})`);
  await unchanged('no workspace', bare, bareWas);

  // A workspace with every area empty is neither added nor set.
  const hollowSpec = { name: 'Hollow', shape: 'one', areas: [null] };
  const hollow = await copyOf('hollow', { shared: [hollowSpec, SHARED], tabs: [{ shared: 'Hollow', show: true }, { shared: SHARED.name, show: true }, { id: 'conference', show: true }] });
  const hollowWas = await layouts(hollow);
  ok(hollowWas.shared.some((l) => l.name === 'Hollow'), 'a new space gets the hollow workspace (the seed is unchanged)');
  const nameOf = (list, id) => list.shared.find((l) => l.id === id).name;
  await expect('the hollow one is renamed', 200, 'PUT', L(hollow, `/${hollowWas.shared.find((l) => l.name === 'Hollow').id}`), { who: T.admin, body: { name: 'Empty one', shape: 'two-equal', areas: [null, null] } });
  await expect('the Working view is deleted', 204, 'DELETE', L(hollow, `/${hollowWas.shared.find((l) => l.name === SHARED.name).id}`), { who: T.admin });
  const hollowThen = await layouts(hollow);
  const hr = await expect('reset', 200, 'POST', `/api/spaces/${hollow}/reset-tabs`, { who: T.admin });
  same([hr.json.added, hr.json.saved], [1, 0], 'only the real workspace is added');
  const hollowNow = await layouts(hollow);
  same(hollowNow.shared.map((l) => l.name), ['Empty one', SHARED.name], 'a workspace with every area empty is neither added nor set (the renamed one is as it was)');
  same(hollowNow.shared.find((l) => l.name === 'Empty one').areas, [null, null], 'its areas are as they were');
  ok(nameOf(hollowThen, hollowThen.shared[0].id) === 'Empty one', 'it was there before');
  same(hollowNow.tabs.hide.includes(hollowNow.shared.find((l) => l.name === 'Empty one').id), true, 'and it is hidden: the template does not name it');

  // A tab list that shows only modules that are off (Polls, and the Conference the template always lists): refused, with nothing written.
  const gone = await copyOf('gone', { shared: [SHARED], tabs: [{ id: 'polls', show: true }, { shared: SHARED.name, show: false }] });
  await expect('Polls installs', 201, 'POST', '/api/modules/bundled/polls/install', { who: T.admin, body: {} });
  await expect('and is off', 200, 'PATCH', '/api/modules/polls', { who: T.admin, body: { enabled: false } });
  await expect('the Conference off', 200, 'PATCH', '/api/settings', { who: T.admin, body: { conferenceEnabled: false } }); // the template cleaner adds a Conference row
  const goneOverview = (await layouts(gone)).shared.find((l) => l.name === SHARED.name);
  await expect('the Working view is deleted, so a reset would add it', 204, 'DELETE', L(gone, `/${goneOverview.id}`), { who: T.admin });
  const goneWas = [await record(gone), await layouts(gone)];
  const nothing = await call('POST', `/api/spaces/${gone}/reset-tabs`, { who: T.admin });
  same(nothing.status, 400, 'nothing would be on: 400');
  same(nothing.json.error, 'Keep at least one workspace on.', 'with the sentence the tabs use');
  await unchanged('nothing on', gone, goneWas);

  // --- behind the template: `tabsFrom`, the flag and Keep mine (decisions 6, 7 and 9) -------------------------------------------
  const KEY = /^[0-9a-f]{16}$/;
  const keyOf = async (id) => (await record(id)).tabsFrom;
  const behind = async (id, who = T.admin) => (await layouts(id, who)).tabsBehind;
  ok(KEY.test(await keyOf(S)) && KEY.test(await keyOf(full)), 'a space made on a template has its key');
  same(await keyOf(full), await keyOf(S), 'two spaces on one template have the same key');
  ok(KEY.test(await keyOf(bare)) && (await keyOf(bare)) !== (await keyOf(S)), 'a space on a template with no workspace has a key of its own, not the Projects one');
  same([await behind(S), await behind(S, T.mod), await behind(full)], [false, false, false], 'a space made on the template, or reset to it, is not behind');
  same('tabsBehind' in (await layouts(S, T.member)), false, 'a member is not told');

  // Alpha was made before it read any template: no key, so it counts as older (decision 7).
  same(await keyOf(A), undefined, 'a space made before has no key');
  same([await behind(A), await behind(A, T.mod)], [false, false], 'with no template to reset to, a space with no key is not behind');
  await expect('Alpha reads Projects', 200, 'PATCH', `/api/spaces/${A}`, { who: T.admin, body: { template: 'project' } });
  same(await keyOf(A), undefined, 'choosing a template in Set up leaves the key as it was');
  same([await behind(A), await behind(A, T.mod), await behind(A, T.owner)], [true, true, true], 'it is behind once it reads one: for the admin, its moderator and an owner');
  for (const [who, label] of [[T.member, 'a member'], [T.member2, 'another member'], [T.agent, 'an agent']]) {
    const answer = await call('GET', L(A), { who });
    ok(!('tabsBehind' in (answer.json || {})) && !('resetTabs' in (answer.json || {})), `${label} is not told it is behind`);
  }
  same('tabsBehind' in (await call('GET', `${L(A)}?guest=${encodeURIComponent(link)}&pass=${encodeURIComponent(pass)}`, {})).json, false, 'nor a guest');
  same((await layouts(bare)).tabsBehind, false, 'a template with no workspace: never behind');

  // Keep mine: who may. Alpha's tabs are its own: its owner ordered and hid some, so Documents opens first.
  await expect('Alpha\'s own tabs', 200, 'PATCH', `/api/spaces/${A}`, { who: T.admin, body: { tabs: { order: ['documents', 'calendar'], hide: ['calendar'] } } });
  const aWas = [await record(A), await layouts(A)];
  same([aWas[1].firstVisit.layout, aWas[0].tabs.hide], ['documents', ['calendar']], 'Alpha has tabs of its own, Documents first');
  const refuseKeep = async (label, status, who, id = A) => {
    const r = await call('POST', `/api/spaces/${id}/keep-tabs`, { who });
    same(r.status, status, `keep: ${label}: ${status} (${r.text})`);
    ok(r.json && typeof r.json.error === 'string' && r.json.error.length > 0 && !/\n/.test(r.json.error), `keep: ${label}: one sentence`);
    same([await record(A), await layouts(A)], aWas, `keep: ${label}: nothing was written`);
    return r;
  };
  const noKeep = await refuseKeep('a member', 403, T.member);
  ok(/^Only owners, the admin and this \w+'s moderators can keep its tabs\.$/.test(noKeep.json.error), `keep: the sentence says who may (${noKeep.json.error})`);
  await refuseKeep('another member', 403, T.member2);
  await refuseKeep('an agent', 403, T.agent);
  await refuseKeep('someone outside the space (Alpha takes guests, so it is not hidden from them)', 403, T.other);
  await refuseKeep('another space\'s moderator', 403, T.modB);
  await refuseKeep('signed out', 401, null);
  await refuseKeep('an aside\'s id', 404, T.admin, 'a-no-such-space');
  const guestKeep = await call('POST', `/api/spaces/${A}/keep-tabs?guest=${encodeURIComponent(link)}&pass=${encodeURIComponent(pass)}`, {});
  ok([401, 403, 404].includes(guestKeep.status), `keep: a guest is refused (${guestKeep.status})`);
  same([await record(A), await layouts(A)], aWas, 'keep: nothing was written for a guest');
  const lobbyKeep = await call('POST', '/api/spaces/lobby/keep-tabs', { who: T.admin });
  same([lobbyKeep.status, lobbyKeep.json.error], [400, 'The Lobby is never set from a template, so it has no tabs to keep.'], 'keep: the Lobby');
  const bareNow = [await record(bare), await layouts(bare)];
  const bareKeep = await call('POST', `/api/spaces/${bare}/keep-tabs`, { who: T.admin });
  same(bareKeep.status, 400, 'keep: a template with no workspace: 400');
  ok(/^This \w+'s template has no workspaces to keep its tabs from\.$/.test(bareKeep.json.error), `keep: with one sentence (${bareKeep.json.error})`);
  same([await record(bare), await layouts(bare)], bareNow, 'keep: and nothing is written');

  // Keep mine by the moderator: the key is the template's, the tabs and everything else stay, and nobody is told.
  const hearA = await live(T.member, A);
  const keepRes = await expect('the moderator keeps Alpha\'s tabs', 200, 'POST', `/api/spaces/${A}/keep-tabs`, { who: T.mod });
  same(Object.keys(keepRes.json), ['space'], 'the answer is { space }');
  same(keepRes.json.space.tabsFrom, await keyOf(S), 'the key is the template\'s as it is now');
  const aNow = [await record(A), await layouts(A)];
  const onlyKey = ({ tabsFrom, ...rest }) => rest;
  same([onlyKey(aNow[0]), { ...aNow[1], tabsBehind: aWas[1].tabsBehind }], [onlyKey(aWas[0]), aWas[1]], 'nothing else changed: the space, its tabs and its first visit are as they were');
  same(aNow[1].tabsBehind, false, 'and it is not behind any more');
  await quiet(300);
  same(notices(hearA).length, 0, 'nobody is told');
  same((await call('POST', `/api/spaces/${A}/keep-tabs`, { who: T.admin })).status, 200, 'the admin keeps it again: 200');
  same(await keyOf(A), await keyOf(S), 'the same key');

  // A template that changes: every space on it is behind again, and a reset that works writes the new key.
  const shapeOf = (rows) => ({ shared: [hollowSpec, SHARED], tabs: rows });
  const rowsA = [{ shared: 'Hollow', show: true }, { shared: SHARED.name, show: true }, { id: 'conference', show: true }];
  const rowsB = [{ id: 'conference', show: true }, { shared: SHARED.name, show: true }, { shared: 'Hollow', show: true }];
  const hollowKey = await keyOf(hollow);
  same(await behind(hollow), false, 'a space reset to its template is not behind');
  await expect('the template\'s tab order changes', 200, 'PATCH', '/api/environment/templates/hollow', { who: T.admin, body: { workspace: shapeOf(rowsB) } });
  same([await behind(hollow), await keyOf(hollow)], [true, hollowKey], 'a changed tab list puts the space behind; its key is as it was');
  const fresh = (await expect('a new space on it', 200, 'POST', '/api/spaces', { who: T.admin, body: { name: 'Fresh', starter: false, template: 'hollow' } })).json.space.id;
  ok(KEY.test(await keyOf(fresh)) && (await keyOf(fresh)) !== hollowKey, 'a new space has the new key');
  same(await behind(fresh), false, 'and is not behind');
  const hollowRec = await record(hollow);
  await expect('the reset', 200, 'POST', `/api/spaces/${hollow}/reset-tabs`, { who: T.admin });
  same([await keyOf(hollow), await behind(hollow)], [await keyOf(fresh), false], 'a reset writes the template\'s key, and the space is not behind');
  same(onlyKey(await record(hollow)).tabs !== undefined, true, 'with its tabs written');
  ok(JSON.stringify((await record(hollow)).tabs) !== JSON.stringify(hollowRec.tabs), 'the tabs are the new order');
  await expect('the order is changed back', 200, 'PATCH', '/api/environment/templates/hollow', { who: T.admin, body: { workspace: shapeOf(rowsA) } });
  same(await behind(hollow), true, 'behind again');
  await expect('Keep mine', 200, 'POST', `/api/spaces/${hollow}/keep-tabs`, { who: T.admin });
  same([await behind(hollow), (await record(hollow)).tabs], [false, (await record(hollow)).tabs], 'Keep mine hides it');
  await expect('words change only', 200, 'PATCH', '/api/environment/templates/hollow', { who: T.admin, body: { description: 'Words only.' } });
  same(await behind(hollow), false, 'a change of words alone does not raise it');

  // A refused reset leaves the notice (the key is written in the same save as the tabs).
  await expect('the Gone template\'s tabs change', 200, 'PATCH', '/api/environment/templates/gone', { who: T.admin, body: { workspace: { shared: [SHARED], tabs: [{ shared: SHARED.name, show: false }, { id: 'polls', show: true }] } } });
  const goneKey = await keyOf(gone);
  same(await behind(gone), true, 'the space on it is behind');
  same((await call('POST', `/api/spaces/${gone}/reset-tabs`, { who: T.admin })).status, 400, 'its reset is refused: nothing would be on');
  same([await keyOf(gone), await behind(gone)], [goneKey, true], 'the key is as it was and it is still behind');
} finally {
  for (const s of open) s.close();
  await server.stop();
}
console.log(`check-reset-tabs: OK (${n} checks)`);
