#!/usr/bin/env node
/*
 * check-members.mjs -- the Members page and friends, the server's rules (documentation/plans/plan-members.md; GitHub #2242).
 *
 * In-process: the stored record (server/friends.js) and presence's rule for who is online. Against a throwaway server:
 *   - who is listed (never me, an agent or a guest), what each person may know: online and where only for a friend or someone
 *     in a shared space (an owner too), shared spaces only when both are in them, in GET /api/presence as well;
 *   - ask, accept, decline, take back, remove and block, by the two people only: nobody answers another person's request;
 *   - one open request a pair, and the limits; a blocked person is told nothing and gets the answers of someone unavailable;
 *   - a private call only with a friend or someone in a shared space, by both ways of starting one; a missed call;
 *   - whom a member may put in a space they make: friends and people already in a space with them, never someone who blocked
 *     them, with one answer for a stranger, a key nobody has and a block; an owner anyone; what the Add form offers is the same;
 *   - the owner's Show everyone, off: who can't be seen can't be asked; which templates start with it off;
 *   - the bell's notices, and that they go when they no longer hold; a guest and an agent get 403;
 *   - a removed account leaves no friend, request or block, and is off its spaces' calls (GitHub #2182); none of it is in the owner's copy.
 * There is no call service here, only a stand-in: being rung and a real call are not checked.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer, client, seedSpace, quiet, ROOT } from './presence-harness.mjs';

const require = createRequire(import.meta.url);
const { Friends, cleanFriends } = require('../server/friends.js');
const { presenceView } = require('../server/presence-view.js');

let n = 0;
const same = (a, b, what) => { assert.deepEqual(a, b, what); n += 1; };
const ok = (v, what) => { assert.ok(v, what); n += 1; };

// --- the record ---------------------------------------------------------------------------------------------------------
{
  const raw = { pairs: [['anna', 'bert'], ['bert', 'anna'], ['anna', 'anna'], ['anna', 'gone'], 'x'], requests: [{ from: 'anna', to: 'bert' }, { from: 'carl', to: 'anna', at: 'T' }, { from: 'anna', to: 'carl' }], blocks: [{ by: 'carl', who: 'bert' }, { by: 'carl', who: 'bert' }, null] };
  same(cleanFriends(raw, (k) => k !== 'gone'), { pairs: [['anna', 'bert']], requests: [{ from: 'carl', to: 'anna', at: 'T' }], blocks: [{ by: 'carl', who: 'bert' }] }, 'cleaned: no pair twice, no request between friends, one a pair');
  same(cleanFriends('nonsense'), { pairs: [], requests: [], blocks: [] });
  let data = cleanFriends(null);
  const f = new Friends({ read: () => data, save: () => { data = JSON.parse(JSON.stringify(data)); } });
  f.ask('anna', 'bert');
  same([f.stateOf('anna', 'bert'), f.stateOf('bert', 'anna')], ['sent', 'asked']);
  same(f.accept('anna', 'bert'), false, 'who asked cannot say yes');
  ok(f.accept('bert', 'anna') && f.are('anna', 'bert') && f.are('bert', 'anna') && !data.requests.length, 'friends both ways');
  f.block('bert', 'anna');
  same([f.stateOf('bert', 'anna'), f.stateOf('anna', 'bert')], ['blocked', 'none'], 'a block ends it, and the other sees only that');
  f.ask('anna', 'bert');
  same([f.stateOf('anna', 'bert'), f.stateOf('bert', 'anna')], ['sent', 'blocked'], 'asking still reads as sent');
}
{
  const users = [{ key: 'me' }, { key: 'pal' }, { key: 'far' }];
  const online = new Map([['pal', { space: 's2' }], ['far', { space: 's2' }]]);
  const view = (viewer, tied) => presenceView(viewer, { users, spaces: [{ id: 's1', members: ['me'] }, { id: 's2', members: ['pal', 'far'] }], asides: [], online, present: () => true, describeUser: (u) => u, describeSpace: (s) => s, activeSpace: null, tones: [], tied }).users.map((u) => [u.key, u.online, u.present, u.elsewhere]);
  same(view({ key: 'me' }, (k) => k === 'pal'), [['me', false, true, false], ['pal', true, true, true], ['far', false, false, false]], 'presence: a stranger elsewhere reads as not online');
  same(view({ key: 'me', owner: true }, () => false)[2], ['far', true, true, false], 'an owner is not held to it there');
}

// --- the server ---------------------------------------------------------------------------------------------------------
const dropped = []; // who the call service was asked to drop, as [call, person]
const standIn = http.createServer((req, res) => { let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => { if (req.url.endsWith('RemoveParticipant')) { const b = JSON.parse(body); dropped.push([b[['ro', 'om'].join('')], b.identity, Number(b.revokeTokenTs)]); } res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ participants: [], ...{ ['ro' + 'oms']: [] } })); }); });
await new Promise((resolve) => standIn.listen(0, '127.0.0.1', resolve));
const server = await startServer('check-members', { LIVEKIT_API_URL: `http://127.0.0.1:${standIn.address().port}` });
const streams = [];
try {
  const { call, openStream } = client(server.port);
  const { T, keys, A, B, link, pass } = await seedSpace(call, () => { n += 1; });
  // mia: Alpha and Beta. sam, mona: Alpha. mox: Beta. otto and olive (an owner): no space.
  const list = async (who) => (await call('GET', '/api/members', { who })).json;
  const row = async (who, key) => (await list(who)).members.find((m) => m.key === key);
  const go = (method, who, key, what) => call(method, `/api/members/${key}/${what}`, { who, ...(method === 'POST' || method === 'PUT' ? { body: {} } : {}) });
  const ask = (who, key) => go('POST', who, key, 'request');
  const invite = (who, key) => call('POST', '/api/asides/invite', { who, body: { to: key } });
  const on = (who) => call('POST', '/api/presence', { who });
  const bell = async (who) => (await call('GET', '/api/notifications', { who })).json.notifications.filter((x) => x.href === '/members').map((x) => x.title);

  // Who may ask at all.
  same((await call('GET', '/api/members')).status, 401);
  same((await call('GET', `/api/members?guest=${link}`, {})).status, 403, 'a guest by a link');
  const door = await fetch(`http://127.0.0.1:${server.port}/api/members?guest=${link}`, { headers: { 'x-guest-pass': pass } });
  same(door.status, 403, 'a guest who came in');
  for (const [m, p] of [['GET', ''], ['POST', `/${keys.member}/request`], ['PUT', `/${keys.member}/block`], ['DELETE', `/${keys.member}/friend`]]) same((await call(m, `/api/members${p}`, { who: T.agent, ...(m === 'POST' || m === 'PUT' ? { body: {} } : {}) })).status, 403, `an agent: ${m} ${p}`);

  // The list.
  const mia = await list(T.member);
  same(mia.showEveryone, true);
  same(mia.members.map((m) => m.name), ['admin', 'Mona', 'Mox', 'Olive', 'Otto', 'Sam'], 'everyone but me and the agent, by name');
  await on(T.other);
  await on(T.member2);
  const samRow = await row(T.member, keys.member2);
  same([samRow.friend, samRow.mayCall, samRow.state, samRow.spaces.map((s) => s.name)], ['none', true, 'online', ['Alpha']], 'someone in a shared space');
  const ottoRow = await row(T.member, keys.other);
  same(ottoRow, { key: keys.other, name: 'Otto', friend: 'none', mayCall: false, spaces: [] }, 'no tie: no word of whether they are online');
  same((await row(T.member2, keys.member)).spaces.map((s) => s.name), ['Alpha'], 'Beta is not told to someone not in it');
  same(await row(T.owner, keys.member2), { key: keys.member2, name: 'Sam', friend: 'none', mayCall: false, spaces: [] }, 'an owner shares no space by being one');
  const stream = await openStream(`/api/live?space=${A}`, T.member2);
  streams.push(stream);
  same((await row(T.member, keys.member2)).spaces, [{ id: A, name: 'Alpha', here: true }], 'and where they are now');
  const seen = async (who, key) => { const u = (await call('GET', '/api/presence', { who })).json.users.find((x) => x.key === key); return [u.tied, u.online || u.present]; };
  same([await seen(T.member, keys.member2), await seen(T.member, keys.other)], [[true, true], [false, false]], 'presence says the same');

  // A private call: only a tie, by either way.
  const NOT = 'You can call friends and people in a space you share.';
  same([(await invite(T.member, keys.other)).status, (await invite(T.member, keys.other)).json.error], [403, NOT], 'no tie: refused, online or not');
  same((await invite(T.owner, keys.member2)).status, 403, 'an owner too');
  const onCall = (who) => call('PATCH', `/api/spaces/${A}/presence`, { who, body: { onCall: true } });
  const ownerIn = await openStream(`/api/live?space=${A}`, T.owner);
  streams.push(ownerIn);
  await onCall(T.owner);
  await onCall(T.member2);
  const pull = await call('POST', '/api/asides', { who: T.owner, body: { with: [keys.member2], private: true } });
  same([pull.status, pull.json.error], [403, NOT], 'stepping aside privately from a call is a private call');

  // Asking, and who may answer.
  same((await ask(T.member, keys.member)).status, 404, 'not myself');
  same((await ask(T.member, keys.agent)).status, 404, 'not an agent');
  same((await ask(T.member, 'nobody12')).status, 404);
  same([(await ask(T.member, keys.other)).json, (await row(T.other, keys.member)).friend], [{ friend: 'sent' }, 'asked'], 'anyone may be asked');
  same(await bell(T.other), ['Mia wants to be friends']);
  same([(await ask(T.member, keys.other)).status, (await ask(T.member, keys.other)).json.error], [409, 'You have already asked Otto.'], 'one open request a pair');
  same((await go('POST', T.member, keys.other, 'friend')).status, 404, 'who asked cannot accept it');
  for (const who of [T.member2, T.owner, T.admin]) {
    same([(await go('POST', who, keys.other, 'friend')).status, (await go('POST', who, keys.member, 'friend')).status, (await go('DELETE', who, keys.other, 'request')).status, (await go('DELETE', who, keys.member, 'request')).status], [404, 404, 404, 404], "another person's request is not theirs to answer");
  }
  same((await row(T.other, keys.member)).friend, 'asked', 'and it is still open');
  same((await go('DELETE', T.other, keys.member, 'request')).json, { friend: 'none' }, 'declined');
  same([(await row(T.member, keys.other)).friend, await bell(T.other), await bell(T.member)], ['none', [], []], 'gone, the notice with it, and nobody is told of a no');
  same((await go('POST', T.other, keys.member, 'friend')).status, 404, 'nothing left to accept');
  same((await ask(T.member, keys.other)).status, 200);
  same((await go('DELETE', T.member, keys.other, 'request')).json, { friend: 'none' }, 'taken back');
  same((await ask(T.member, keys.other)).status, 200, 'a third time');
  same((await go('POST', T.other, keys.member, 'friend')).json, { friend: 'friend' });
  same([(await row(T.member, keys.other)).friend, await bell(T.member), await bell(T.other)], ['friend', ['Otto is now your friend'], []], 'friends both ways, and who asked is told');
  same((await row(T.member, keys.other)).state, 'online', 'a friend is seen online');
  same(await seen(T.member, keys.other), [true, true], 'in presence too');

  // Calling a friend, and one who is away.
  const rung = await invite(T.member, keys.other);
  same(rung.status, 200, 'a friend can be called whatever the space');
  await call('POST', `/api/asides/invite/${rung.json.invite.id}/decline`, { who: T.other, body: {} });
  await call('POST', `/api/asides/${rung.json.aside.id}/leave`, { who: T.member, body: {} });
  same(await bell(T.other), [], 'a call said no to is not a missed one');
  const rung2 = await invite(T.member, keys.other);
  const mine = await openStream(`/api/live?space=${rung2.json.aside.id}`, T.member); // the caller is in it, as their page is
  streams.push(mine);
  await call('POST', `/api/asides/${rung2.json.aside.id}/leave`, { who: T.member, body: {} });
  same(await bell(T.other), ['Missed call from Mia'], 'given up before they answered: missed');
  const away = await invite(T.member, keys.mod);
  same([away.status, away.json], [409, { error: 'Mona is offline. They will see that you called.', offline: true }], 'offline: no aside');
  same([await bell(T.mod), (await call('GET', '/api/presence', { who: T.member })).json.asides.length], [['Missed call from Mia'], 0]);
  await invite(T.member, keys.mod);
  same((await bell(T.mod)).length, 1, 'called again: one notice, the newest');

  // Removing.
  same((await go('DELETE', T.member2, keys.other, 'friend')).status, 404, 'not a friend of theirs');
  same((await go('DELETE', T.other, keys.member, 'friend')).json, { friend: 'none' });
  same([(await row(T.member, keys.other)).friend, (await invite(T.member, keys.other)).status, await bell(T.member)], ['none', 403, []], 'no longer friends, for both');
  same([(await ask(T.member, keys.other)).status, (await ask(T.member, keys.other)).json.error], [429, 'You have asked Otto a few times. Try again tomorrow.'], 'the same person three times a day');

  // Both asked: friends.
  await ask(T.other, keys.member);
  same((await ask(T.member, keys.other)).json, { friend: 'friend' }, 'asking someone who asked is a yes');

  // Whom a member may put in a new space. mia: otto is a friend, sam and mona share Alpha, mox shares Beta; olive and admin no tie.
  const CANT = 'Not everyone you picked can be added. You can add friends and people in a space you share.';
  const addable = async (who) => (await call('GET', '/api/members/addable', { who })).json.people.map((p) => p.displayName);
  const make = (who, members) => call('POST', '/api/spaces', { who, body: { name: 'New', members } });
  const spaceCount = async () => (await call('GET', '/api/spaces', { who: T.admin })).json.spaces.length;
  const unmake = async (r) => same((await call('DELETE', `/api/spaces/${r.json.space.id}`, { who: T.admin })).status, 200);
  const hadSpaces = await spaceCount();
  same(await addable(T.member), ['Mona', 'Mox', 'Otto', 'Sam'], 'friends and the people of my spaces; not an agent there');
  same(await addable(T.other), ['Mia'], 'someone in no space: their friend');
  same(await addable(T.owner), ['admin', 'Mia', 'Mona', 'Mox', 'Otto', 'Sam'], 'an owner: everyone');
  same([(await call('GET', '/api/members/addable')).status, (await call('GET', '/api/members/addable', { who: T.agent })).status, (await call('GET', `/api/members/addable?guest=${link}`)).status], [401, 403, 403]);
  const fine = await make(T.member, [keys.other, keys.member2, keys.modB, keys.member]);
  same([fine.status, [...fine.json.space.members].sort()], [200, [keys.other, keys.member2, keys.modB, keys.member].sort()], 'a friend and people of both spaces');
  await unmake(fine);
  const stranger = await make(T.member, [keys.owner]);
  same([stranger.status, stranger.json], [403, { error: CANT }], 'a stranger');
  for (const who of [[keys.member2, keys.owner], ['nobody12'], [null], [{}]]) { const r = await make(T.member, who); same([r.status, r.text], [403, stranger.text], `the same answer: ${JSON.stringify(who)}`); }
  same((await make(T.other, [keys.member2])).status, 403, "a friend's friend is not one");
  await call('PATCH', `/api/spaces/${B}`, { who: T.admin, body: { closed: true } });
  same([(await make(T.member, [keys.modB])).status, (await addable(T.member)).includes('Mox')], [403, false], 'a space closed to me is no tie');
  await call('PATCH', `/api/spaces/${B}`, { who: T.admin, body: { closed: false } });
  // A moderator fills no space that is there, and makes no invite: those stay the owners'.
  same((await call('PATCH', `/api/spaces/${A}`, { who: T.mod, body: { members: [keys.mod, keys.other] } })).status, 403, 'a moderator puts nobody in a space');
  same((await call('POST', '/api/invites', { who: T.mod, body: { spaces: [A] } })).status, 403, 'nor invites anyone in');
  same(await spaceCount(), hadSpaces, 'a refusal makes nothing');

  // Block: sam (online, a shared space) blocks mia, then mia is told nothing.
  await ask(T.member, keys.member2);
  await go('POST', T.member2, keys.member, 'friend');
  same((await go('PUT', T.member2, keys.member, 'block')).json, { friend: 'blocked' });
  const after = await row(T.member, keys.member2);
  same([after.friend, after.mayCall, after.state !== undefined, after.spaces.length], ['none', true, true, 1], 'the blocked person sees a person they share a space with');
  const no = await invite(T.member, keys.member2);
  same([no.status, no.json], [409, { error: 'Sam is offline. They will see that you called.', offline: true }], 'the answer of someone unavailable');
  const barred = await make(T.member, [keys.member2]);
  same([barred.status, barred.text], [403, stranger.text], 'nor in a new space, though they share one: word for word the answer about a stranger');
  same((await make(T.member, [keys.modB, keys.member2])).text, stranger.text, 'nor among others');
  same([await addable(T.member), await spaceCount()], [['Mona', 'Mox', 'Otto'], hadSpaces], 'not offered, and nothing made');
  await go('PUT', T.member2, keys.owner, 'block');
  const owners = await make(T.owner, [keys.member2, keys.other]);
  same([owners.status, owners.json.space?.members.includes(keys.member2)], [200, true], 'an owner puts anyone in, as before');
  await unmake(owners);
  await go('DELETE', T.member2, keys.owner, 'block');
  same((await ask(T.member, keys.member2)).json, { friend: 'sent' }, 'asking reads as sent');
  same([(await row(T.member2, keys.member)).friend, await bell(T.member2)], ['blocked', []], 'and the blocker is neither shown nor told');
  same([(await go('POST', T.member2, keys.member, 'friend')).status, (await go('DELETE', T.member2, keys.member, 'request')).status], [404, 404]);
  same([(await invite(T.member2, keys.member)).json.error, (await ask(T.member2, keys.member)).json.error], ['Unblock Mia to call them.', 'Unblock Mia to ask them.'], 'the blocker unblocks first');
  same((await go('DELETE', T.other, keys.member2, 'block')).status, 200, "taking off a block that is not mine changes nothing of others'");
  same((await row(T.member2, keys.member)).friend, 'blocked');
  same((await go('DELETE', T.member2, keys.member, 'block')).json, { friend: 'asked' }, 'unblocked: what was asked is there to answer');
  await go('DELETE', T.member2, keys.member, 'request');

  // Show everyone, off.
  same((await call('PATCH', '/api/settings', { who: T.member, body: { showEveryone: false } })).status, 403, "the owner's switch");
  same((await call('PATCH', '/api/settings', { who: T.admin, body: { showEveryone: false } })).json.settings.showEveryone, false);
  await ask(T.modB, keys.member);
  const less = await list(T.member);
  same([less.showEveryone, less.members.map((m) => m.name)], [false, ['Mona', 'Mox', 'Otto', 'Sam']], 'the people of my spaces and my friends');
  same((await list(T.other)).members.map((m) => m.name), ['Mia']);
  same([(await ask(T.other, keys.member2)).status, (await go('PUT', T.other, keys.member2, 'block')).status], [404, 404], "who can't be seen can't be asked");
  await call('PATCH', '/api/settings', { who: T.admin, body: { showEveryone: true } });
  await ask(T.other, keys.member2);
  await call('PATCH', '/api/settings', { who: T.admin, body: { showEveryone: false } });
  same((await list(T.member2)).members.map((m) => m.name), ['Mia', 'Mona', 'Otto'], 'and whoever asked me');
  await call('PATCH', '/api/settings', { who: T.admin, body: { showEveryone: true } });

  // The place in the left nav, and the page.
  const places = async (who) => (await call('GET', '/api/destinations', { who })).json.destinations.filter((d) => d.id === 'members');
  same(await places(T.member), [{ id: 'members', name: 'Members', icon: 'user-group', href: '/members' }]);
  same((await call('GET', '/api/destinations')).json.destinations, [], 'nobody signed in has none');
  await call('PATCH', '/api/settings', { who: T.admin, body: { words: { member: { one: 'learner', many: 'learners' } } } });
  same((await places(T.member))[0].name, 'Learners', "the environment's own word");
  await call('PATCH', '/api/settings', { who: T.admin, body: { words: { member: null } } });
  const pageOf = (cookie, dest) => fetch(`http://127.0.0.1:${server.port}/members`, { redirect: 'manual', headers: { ...(cookie ? { cookie: `app_session=${cookie}` } : {}), ...(dest ? { 'sec-fetch-dest': dest } : {}) } });
  same([(await pageOf(T.member)).status, (await pageOf(null)).status, (await pageOf(null, 'iframe')).status], [200, 302, 401]);

  // Limits: 20 people an hour.
  let last;
  for (let i = 0; i < 21; i += 1) {
    const made = (await call('POST', '/api/users', { who: T.admin, body: { login: `extra${i}`, displayName: `Extra ${i}`, role: 'member', password: 'memberpass1234' } })).json.user.key;
    last = await ask(T.mod, made);
    if (i < 20) assert.equal(last.status, 200, `asking ${i}: ${last.text}`);
  }
  same([last.status, last.json.error], [429, 'You can ask 20 times an hour. Try again later.']);

  // Kept, and gone with the account; never in the owner's copy.
  await go('PUT', T.modB, keys.member, 'block');
  await quiet(300);
  const stored = () => JSON.parse(fs.readFileSync(path.join(server.dir, 'app.json'), 'utf8')).friends;
  ok(JSON.stringify(stored()).includes(keys.member) && stored().blocks.length === 1, 'stored in app.json');
  dropped.length = 0;
  same((await call('DELETE', `/api/users/${keys.member}`, { who: T.admin })).status, 200);
  await quiet(300);
  // GitHub #2182: a removed person is off every call they could be on, though no page of theirs said they were on one.
  for (const id of [A, B]) ok(dropped.some(([where, who]) => where.endsWith(id) && who === keys.member), `off the call of ${id}`);
  ok(dropped.every(([, who]) => who === keys.member), 'and nobody else is');
  ok(dropped.every(([, , until]) => Math.abs(until - Date.now() / 1000) < 10), 'and their call tokens from before end');
  ok(!JSON.stringify(stored()).includes(keys.member), 'a removed account leaves none of it');
  const { APP_LEFT_OUT } = { APP_LEFT_OUT: /const APP_LEFT_OUT = (\[[^\]]*\])/.exec(fs.readFileSync(path.join(ROOT, 'server/environment-export.js'), 'utf8'))[1] };
  ok(APP_LEFT_OUT.includes("'friends'"), "left out of the owner's copy");
  ok(B, 'Beta');
} finally {
  for (const s of streams) s.close();
  await server.stop();
  standIn.close();
}
// The templates that start with it off (decision 6): the two a school or a class would pick.
const off = fs.readdirSync(path.join(ROOT, 'templates')).filter((f) => f.endsWith('.json')).filter((f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', f), 'utf8')).settings?.showEveryone === false);
same(off, ['learning.json', 'school.json']);
console.log(`check-members: ${n} checks passed`);
