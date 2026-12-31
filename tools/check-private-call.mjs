#!/usr/bin/env node
/*
 * check-private-call.mjs -- a private call, the server's part and the page's words (GitHub #2244, #2249).
 *
 * In-process: how long an aside lasts (server/aside-life.js), a chat held in memory only (server/chat-history.js), and the
 * card's name and words (public/private-call.js). Against a throwaway server: the chat of an aside is its own two people's
 * and nobody else's (a third member, the owner, the admin, a moderator, an agent, a guest and the access key are all
 * answered as for an id that does not exist, and none of them is sent a chat event on the live stream); what is not offered
 * there answers the same; leaving, declining and coming back; and that no word or picture of it is in any file.
 * With a stand-in call service (GitHub #2259): a private call is its own people's (nobody else opens it, joins it, watches
 * it, kicks or mutes in it, or sends its people out), who left or declined is out of all of it until they open it again,
 * leaving takes a person off the call on every page and ending an aside ends the call, and invitations have their limits.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer, client, seedSpace, quiet } from './presence-harness.mjs';

const require = createRequire(import.meta.url);
const { AsideLife, GRACE_MS, YOUNG_MS } = require('../server/aside-life.js');
const { ChatHistory } = require('../server/chat-history.js');
const words = await import('../public/private-call.js');

let n = 0;
const same = (a, b, what) => { assert.deepEqual(a, b, what); n += 1; };
const ok = (v, what) => { assert.ok(v, what); n += 1; };

// --- how long one lasts ---------------------------------------------------------------------------------------------
{
  let now = 1e12;
  const make = () => { const life = new AsideLife({ now: () => now }); now += 1000; return { life, aside: { id: 'as1', members: ['ann', 'mia'], createdAt: new Date(now).toISOString() } }; };
  const nobody = () => false;
  {
    const { life, aside } = make();
    ok(!life.over(aside, nobody), 'just made, nobody there yet');
    now += YOUNG_MS;
    ok(life.over(aside, nobody), 'nobody ever came: over');
  }
  {
    const { life, aside } = make();
    life.entered('as1', 'ann');
    now += GRACE_MS - 1;
    ok(!life.over(aside, nobody), 'a dropped connection is waited for');
    ok(!life.over(aside, (k) => k === 'ann'), 'back in time');
    now += GRACE_MS - 1;
    ok(!life.over(aside, nobody), 'and the wait starts again');
    now += 1;
    ok(life.over(aside, nobody), 'then it is over');
  }
  {
    const { life, aside } = make();
    life.entered('as1', 'ann');
    life.entered('as1', 'mia');
    ok(life.left('as1', 'mia') && !life.left('as1', 'mia'), 'leaving is news once');
    ok(!life.over(aside, () => true), 'one left, one there: it goes on');
    same(life.view('as1'), { came: ['ann', 'mia'], left: ['mia'] });
    life.entered('as1', 'mia');
    same(life.view('as1').left, [], 'opened again: not gone');
    life.left('as1', 'mia');
    life.left('as1', 'ann');
    ok(life.over(aside, () => true), 'both left: over at once, whatever the register still says');
  }
  {
    const { life, aside } = make();
    life.entered('as1', 'ann');
    life.left('as1', 'ann');
    ok(life.over(aside, nobody), 'the one who asked left before the other came: over');
  }
  {
    const { life, aside } = make();
    life.left('as1', 'mia');
    life.entered('as1', 'ann');
    now += YOUNG_MS * 2;
    ok(!life.over(aside, (k) => k === 'ann'), 'a no leaves the one who asked in it');
    now += YOUNG_MS;
    ok(!life.over(aside, (k, came) => came && k === 'ann'), 'and looking at another page is not leaving');
  }
  {
    const { life, aside } = make();
    ok(!life.over(aside, (k, came) => came), 'being on the site is not having come');
    now += YOUNG_MS;
    ok(life.over(aside, (k, came) => came), 'so it is over for one who was only asked');
  }
  {
    const { life, aside } = make();
    aside.createdAt = new Date(now - 1e7).toISOString();
    ok(!life.over(aside, nobody), 'one from before a restart is waited for');
    now += GRACE_MS;
    ok(life.over(aside, nobody), 'and then over');
  }
  const { life, aside } = make();
  aside.members = [];
  ok(life.over(aside, nobody), 'its people are gone from the environment: over');
}

// --- a chat in memory only ------------------------------------------------------------------------------------------
{
  const h = new ChatHistory(null);
  const m = h.add('as1', { by: 'ann', who: 'Ann', text: 'hello' });
  same([h.list('as1').length, h.timer, h.flush(), h.moveThreads()], [1, null, true, 0], 'nothing waits to be written');
  h.remove('as1', m.id, 'ann');
  h.clear('as1');
  h.forgetSpace('as1');
  same([h.list('as1'), h.clearedAt('as1')], [[], 0], 'and forgotten');
}

// --- the words ------------------------------------------------------------------------------------------------------
{
  const { privateName, privateWords } = words;
  const two = { private: true, others: ['Mia Reyes'] };
  same(privateName(two), 'Private with Mia');
  same(privateName({ private: true, others: ['Mia Reyes', 'Sam Holt'] }), 'Private with Mia and Sam');
  same(privateName({ private: true, others: ['Mia', 'Sam', 'Lee'] }), 'Private with Mia and 2 others');
  same(privateName({ private: true, others: ['Mia Reyes', 'Mia Holt'] }), 'Private with Mia Reyes and Mia Holt', 'two of one first name keep their whole names');
  same(privateName({ private: false, others: ['Mia Reyes'], word: 'Aside' }), 'Aside with Mia');
  same(privateName({ private: true, others: [] }), 'Private conversation');
  const w = privateWords(two);
  same(privateWords({ private: false, others: ['Mia'] }).read, 'Only you and Mia can read this. It is deleted when you both leave.', 'an ordinary one\'s line is as it was');
  same([w.read, w.gone, w.hint], ['Only you and Mia can read this. It is deleted when you both leave. A copy you save stays yours.', 'Temporary. Gone when you both leave.', 'Message Mia']);
  const three = privateWords({ private: true, others: ['Mia', 'Sam'] });
  same([three.read, three.gone, three.hint], ['Only you, Mia and Sam can read this. It is deleted when you all leave. A copy you save stays yours.', 'Temporary. Gone when you all leave.', 'Message Mia and Sam']);
  same(w.onCall({ came: [], left: [], keys: ['mia'] }), 'Mia has been asked. No one is on the call yet.');
  same(w.onCall({ came: ['mia'], left: [], keys: ['mia'] }), 'No one is on the call yet. Be the first to join.');
  same(w.gonePeople({ came: ['mia'], left: ['mia'], keys: ['mia'] }), 'Mia left. This closes when you leave too.');
  same(w.gonePeople({ came: [], left: ['mia'], keys: ['mia'] }), "Mia can't talk right now. This closes when you leave.");
  same(w.gonePeople({ came: ['mia'], left: [], keys: ['mia'] }), '');
  same(three.gonePeople({ came: ['mia', 'sam'], left: ['mia'], keys: ['mia', 'sam'] }), 'Mia left.');
  same([w.ended, w.endedText], ['Your private chat with Mia ended', 'Its messages are deleted.']);
}

// --- the server -----------------------------------------------------------------------------------------------------
// A stand-in call service: `asked` is every request that changes a call, [what, call, who].
const asked = [];
const standIn = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const what = req.url.split('/').pop();
    const ask = body ? JSON.parse(body) : {};
    if (!what.startsWith('List')) asked.push([what, ask.room, ...(ask.identity ? [ask.identity] : [])]);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(what === 'ListRooms' ? { rooms: [] } : what === 'ListParticipants' ? { participants: [] } : {}));
  });
});
await new Promise((resolve) => standIn.listen(0, '127.0.0.1', resolve));
const server = await startServer('check-private-call', { LIVEKIT_API_URL: `http://127.0.0.1:${standIn.address().port}` });
try {
  const { call, openStream } = client(server.port);
  const { T, keys, A, link, pass } = await seedSpace(call, () => { n += 1; });
  await quiet(2600); // the server's own key is written
  const key = encodeURIComponent(JSON.parse(fs.readFileSync(path.join(server.dir, 'app.json'), 'utf8')).secrets.stream);
  const on = (who) => call('POST', '/api/presence', { who });
  const invite = async (from, to, toKey) => {
    await on(to);
    const r = await call('POST', '/api/asides/invite', { who: from, body: { to: toKey } });
    assert.equal(r.status, 200, r.text);
    return { id: r.json.aside.id, invite: r.json.invite.id };
  };
  // Some here share no space, so they are friends first (plan-members.md; check-members.mjs has that rule).
  for (const [from, to, fromKey, toKey] of [[T.mod, T.other, keys.mod, keys.other], [T.owner, T.member, keys.owner, keys.member]]) {
    await call('POST', `/api/members/${toKey}/request`, { who: from, body: {} });
    same((await call('POST', `/api/members/${fromKey}/friend`, { who: to, body: {} })).status, 200);
  }
  const secret = 'saffronwindmill';
  const { id } = await invite(T.member, T.member2, keys.member2);
  const at = `/api/spaces/${id}/chat`;
  const mia = await openStream(`/api/live?space=${id}`, T.member);
  const sam = await openStream(`/api/live?space=${id}`, T.member2);

  // The two of them: the whole chat.
  const said = await call('POST', at, { who: T.member, body: { text: `**${secret}** https://example.com/a` } });
  same(said.status, 200, 'the first says something');
  const msg = said.json.message;
  same([msg.by, msg.preview], [keys.member, undefined], 'a link asks for no preview: nothing here could fetch or keep it');
  await sam.until((e) => e.type === 'chat' && e.id === msg.id);
  const read = await call('GET', at, { who: T.member2 });
  same([read.status, read.json.messages.map((m) => m.id)], [200, [msg.id]], 'the other reads it back');
  const cache = await fetch(`http://127.0.0.1:${server.port}${at}`, { headers: { cookie: `app_session=${T.member2}` } });
  same(cache.headers.get('cache-control'), 'no-store', 'and no browser keeps it');
  const glyph = '👍';
  same((await call('PUT', `${at}/${msg.id}/reaction`, { who: T.member2, body: { glyph, on: true } })).status, 200, 'a reaction');
  await mia.until((e) => e.type === 'chat-reactions' && e.id === msg.id);
  same((await call('DELETE', `${at}/${msg.id}`, { who: T.member2 })).status, 403, 'nobody deletes the other\'s');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const sendPicture = (who) => fetch(`http://127.0.0.1:${server.port}${at}/pictures?file=secret.png`, { method: 'POST', headers: { cookie: `app_session=${who}`, 'content-type': 'image/png' }, body: png });
  const sent = await sendPicture(T.member2);
  same(sent.status, 200, 'a picture');
  const picture = (await sent.json()).url;
  await mia.until((e) => e.type === 'chat-picture');
  const got = await fetch(`http://127.0.0.1:${server.port}${picture}`, { headers: { cookie: `app_session=${T.member}` } });
  same([got.status, got.headers.get('cache-control')], [200, 'no-store'], 'the other sees it');

  // Everyone else, every route: as for an id that does not exist.
  const nowhere = id.replace(/./g, (c) => (c === 'z' ? 'y' : 'z'));
  const requests = (where) => {
    const c = `/api/spaces/${where}/chat`;
    return [
      ['GET', c], ['POST', c, { text: 'let me in' }], ['DELETE', c], ['DELETE', `${c}/private`], ['DELETE', `${c}/messages?type=all&scope=mine`],
      ['DELETE', `${c}/messages?type=all&scope=everyone`], ['DELETE', `${c}/${msg.id}`], ['PATCH', `${c}/${msg.id}`, { visibility: 'private' }],
      ['PUT', `${c}/${msg.id}/reaction`, { glyph, on: true }], ['POST', `${c}/${msg.id}/preview`, {}], ['GET', `${c}/${msg.id}/image`], ['POST', `${c}/${msg.id}/keep`, {}],
      ['GET', `${c}/pictures/${picture.split('/').pop()}`], ['POST', `${c}/pictures?file=a.png`, {}],
    ];
  };
  const others = { 'a third member': T.mod, 'a member of neither': T.other, 'the owner': T.owner, 'the admin': T.admin, 'an agent': T.agent, 'nobody signed in': null };
  for (const [name, who] of Object.entries(others)) {
    const there = requests(id);
    const none = requests(nowhere);
    for (let i = 0; i < there.length; i += 1) {
      const [method, url, body] = there[i];
      const a = await call(method, url, { who, body });
      const b = await call(method, none[i][1], { who, body });
      same([a.status, a.text], [b.status, b.text], `${name}: ${method} ${url} is answered as an unknown id`);
      ok(a.status >= 400 && !a.text.includes(secret), `${name}: ${method} ${url} is refused (${a.status})`);
    }
    same((await call('POST', `/api/asides/${id}/leave`, { who, body: {} })).status, who === null ? 401 : who === T.agent ? 403 : 404, `${name} cannot leave it`);
  }
  for (const [name, q] of [['a guest', `guest=${encodeURIComponent(link)}&pass=${encodeURIComponent(pass)}`], ['the access key', `s=${key}`]]) {
    const r = await call('GET', `${at}?${q}`);
    ok([401, 403, 404].includes(r.status) && !r.text.includes(secret), `${name} is refused (${r.status})`);
  }
  // Not offered to its own people either: Make private, a link's preview, picture and Keep, and what an owner does to a space's chat.
  for (const [method, url, body] of requests(id).filter(([m, u]) => m === 'PATCH' || /\/(preview|image|keep|private)$/.test(u) || (m === 'DELETE' && u === at))) {
    same((await call(method, url, { who: T.member, body })).status, 404, `not offered here: ${method} ${url}`);
  }
  same((await call('DELETE', `${at}/messages?type=all&scope=everyone`, { who: T.member })).status, 403, 'nor clearing the other\'s');
  // Its call: as an unknown id too, whoever asks, by any way in; and nobody else ends it for its people.
  const gone = async (what, make, who) => {
    const [a, b] = [await make(id, who), await make(nowhere, who)];
    same([a.status, a.text], [b.status, b.text], `${what} is answered as an unknown id`);
    ok(a.status >= 400, `${what} is refused (${a.status})`);
  };
  const opens = (where, who) => openStream(`/api/live?space=${where}`, who);
  const says = (where, who) => call('PATCH', `/api/spaces/${where}/presence`, { who, body: { onCall: true } });
  const joins = (where, who) => call('POST', '/api/call/join', { who, body: { space: where } });
  const watches = (where, who) => call('POST', '/api/token', { who, body: { role: 'viewer', space: where } });
  for (const [name, who] of Object.entries(others)) {
    await gone(`${name}: opening it`, opens, who);
    await gone(`${name}: saying they are on its call`, says, who);
    await gone(`${name}: joining its call`, joins, who);
    await gone(`${name}: watching its call hidden`, watches, who);
  }
  await gone('one of its own people: watching its call hidden', watches, T.member);
  await gone('the access key: watching its call hidden', (where) => call('POST', `/api/token?s=${key}`, { body: { role: 'viewer', space: where } }));
  same((await call('POST', `/api/token?s=${key}`, { body: { role: 'viewer', space: A } })).status, 200, 'a space\'s call is still watched');
  for (const [name, who] of [['the owner', T.owner], ['the admin', T.admin], ['a moderator', T.mod]]) {
    ok((await call('POST', '/api/asides/return', { who, body: {} })).status === 400, `${name} sends nobody back from it`);
    for (const act of ['kick', 'mute']) same((await call('POST', `/api/users/${keys.member}/${act}`, { who, body: {} })).status, 404, `${name} can't ${act} someone in it`);
  }
  const oliveIn = await openStream(`/api/live?space=${A}`, T.owner);
  same((await call('PATCH', `/api/spaces/${A}/presence`, { who: T.owner, body: { onCall: true } })).status, 200);
  same((await call('POST', '/api/asides', { who: T.owner, body: { with: [keys.member], private: true } })).status, 404, 'an owner pulls nobody out of it');
  for (const act of ['kick', 'mute']) same((await call('POST', `/api/users/${keys.member}/${act}`, { who: T.owner, body: {} })).status, 404, `nor can they ${act} from a call of their own`);
  await quiet();
  same([mia, sam].map((s) => s.events.filter((e) => ['aside-return', 'removed', 'call-ended'].includes(e.type)).length), [0, 0], 'and its people heard nothing of it');
  oliveIn.close();
  // Its own people get on it, with a token that opens the call for a few minutes only.
  const ticket = (await joins(id, T.member)).json;
  const told = JSON.parse(Buffer.from(ticket.token.split('.')[1], 'base64url'));
  ok(told.video.room === `aside-${id}` && told.exp - Date.now() / 1000 <= 600, 'the token is for this call and short');
  // The commands and the AI, by its own person.
  for (const url of [`/api/spaces/${id}/ai`, `/api/spaces/${id}/modules`]) ok(!(await call('GET', url, { who: T.member })).text.includes(secret), `${url} holds none of it`);

  // The Assistant's own reads, the list and Today of the others hold none of it.
  for (const url of ['/api/presence', '/api/spaces', '/api/today', '/api/notifications']) {
    for (const who of [T.owner, T.admin, T.mod, T.member]) ok(!(await call('GET', url, { who })).text.includes(secret), `${url} holds none of it`);
  }

  // Who came and who is gone is told to its own people alone.
  const row = async (who) => ((await call('GET', '/api/presence', { who })).json.asides || []).find((a) => a.id === id);
  same([(await row(T.member)).came.sort(), (await row(T.member)).left], [[keys.member, keys.member2].sort(), []]);
  for (const who of [T.owner, T.admin, T.mod]) same(await row(who), undefined, 'nobody else is told there is one, an owner neither');

  // One leaves: the other is told, it goes on, and the chat with it. They are off its call on every page: Sam is Away on it on Home.
  const home = await openStream('/api/live', T.member2);
  same((await call('PATCH', `/api/spaces/${id}/presence`, { who: T.member2, body: { onCall: true, away: true, stream: home.ready.stream } })).status, 200);
  asked.length = 0;
  const left = await call('POST', `/api/asides/${id}/leave`, { who: T.member2, body: {} });
  same([left.status, left.json], [200, { ended: false }], 'one left: it goes on');
  const leftNote = await mia.until((e) => e.type === 'aside-left');
  same([leftNote.spaceId, leftNote.by, leftNote.name, leftNote.declined], [id, keys.member2, 'Sam', false], 'and the other is told');
  same((await sam.until((e) => e.type === 'removed')).reason, 'left', 'their page still there is ended');
  same((await row(T.member)).left, [keys.member2]);
  same((await call('GET', at, { who: T.member })).json.messages.length, 1, 'the chat goes on');
  const ended = await home.until((e) => e.type === 'call-ended');
  same([ended.spaceId, ended.reason], [id, 'left'], 'a page of theirs Away on its call is told');
  await quiet();
  same(asked, [['RemoveParticipant', `aside-${id}`, keys.member2]], 'and the call service takes them, and only them, off it');
  // Out is out, until they open it again: the chat, the call, and saying so from another page.
  const outOf = async (where, who, stream, name) => {
    for (const [method, url, body] of requests(where).filter(([m, u]) => m !== 'PATCH' && !/\/(preview|image|keep|private)$/.test(u))) same((await call(method, url, { who, body })).status, 404, `${name}: ${method} ${url}`);
    same((await joins(where, who)).status, 404, `${name}: joining its call`);
    same((await call('PATCH', `/api/spaces/${where}/presence`, { who, body: { onCall: true, stream } })).status, 404, `${name}: saying they are on it`);
  };
  await outOf(id, T.member2, home.ready.stream, 'someone who left');
  home.close();
  // They come back while the other is there; the connection drops for a while; it is all still there.
  const again = await openStream(`/api/live?space=${id}`, T.member2);
  same((await row(T.member)).left, [], 'back again');
  same((await call('GET', at, { who: T.member2 })).status, 200, 'and they read again');
  mia.close();
  await quiet();
  same((await call('GET', at, { who: T.member })).json.messages.length, 1, 'a dropped connection ends nothing');

  // Nothing of it is in any file, while it is on.
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const inFiles = () => files(server.dir).filter((f) => { const b = fs.readFileSync(f); return b.includes(secret) || b.includes('secret.png') || b.includes(png); });
  await quiet(2600); // longer than a space's chat waits before it is written
  same(inFiles(), [], 'no word and no picture of it is in any file');
  ok(!server.log().includes(secret), 'nor in the log');

  // Both gone: the record, the chat and its pictures.
  same((await call('POST', `/api/asides/${id}/leave`, { who: T.member, body: {} })).json, { ended: false }, 'the first leaves');
  // A slow picture of the second's: begun while it was on, and done after it ended.
  const slow = new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method: 'POST', path: `${at}/pictures?file=late.png`, headers: { cookie: `app_session=${T.member2}`, 'content-type': 'image/png', 'content-length': png.length } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', () => resolve(0));
    req.write(png.subarray(0, 20));
    setTimeout(() => req.end(png.subarray(20)), 700);
  });
  await quiet();
  asked.length = 0;
  same((await call('POST', `/api/asides/${id}/leave`, { who: T.member2, body: {} })).json, { ended: true }, 'and the second: it ended');
  await quiet(150);
  ok(asked.some(([what, name]) => what === 'DeleteRoom' && name === `aside-${id}`), 'its call is ended at the call service, by its own name');
  same(await slow, 404, 'a picture that comes in after the end is not kept');
  again.close();
  for (const url of [at, picture]) same((await call('GET', url, { who: T.member })).status, 404, `gone: ${url}`);
  same(await row(T.member), undefined, 'and off the list');
  same(inFiles(), [], 'and in no file');

  // An invitation declined: the one asked is out at once, the one who asked is told and stays.
  const no = await invite(T.member, T.member2, keys.member2);
  const wait = await openStream(`/api/live?space=${no.id}`, T.member);
  same((await call('POST', `/api/asides/invite/${no.invite}/decline`, { who: T.member2, body: {} })).status, 200);
  same((await wait.until((e) => e.type === 'aside-left')).declined, true, 'told they can\'t');
  const after = ((await call('GET', '/api/presence', { who: T.member })).json.asides || []).find((a) => a.id === no.id);
  same([after.came, after.left], [[keys.member], [keys.member2]]);
  await call('POST', `/api/spaces/${no.id}/chat`, { who: T.member, body: { text: 'never mind' } });
  await outOf(no.id, T.member2, null, 'someone who said no');
  same((await call('POST', `/api/asides/${no.id}/leave`, { who: T.member, body: {} })).json, { ended: true }, 'and it ends when they leave');
  wait.close();

  // An ordinary aside is as it was: an owner may look in and be on its call, and the stream may watch; but only its people
  // send the others back.
  const inA = [];
  for (const who of [T.owner, T.member]) {
    inA.push(await openStream(`/api/live?space=${A}`, who));
    same((await call('PATCH', `/api/spaces/${A}/presence`, { who, body: { onCall: true } })).status, 200);
  }
  const plain = (await call('POST', '/api/asides', { who: T.owner, body: { with: [keys.member] } })).json.aside.id;
  const miaPlain = await openStream(`/api/live?space=${plain}`, T.member);
  const look = await openStream(`/api/live?space=${plain}`, T.admin);
  same([look.status, (await joins(plain, T.admin)).status], [200, 200], 'the admin looks in, and may join its call');
  same((await call('POST', `/api/token?s=${key}`, { body: { role: 'viewer', space: plain } })).status, 200, 'the stream may watch it');
  same((await call('POST', '/api/asides/return', { who: T.admin, body: {} })).status, 400, 'someone looking in sends nobody back');
  await quiet();
  same(miaPlain.events.filter((e) => e.type === 'aside-return'), [], 'and nobody was told to go');
  const olivePlain = await openStream(`/api/live?space=${plain}`, T.owner);
  same((await call('POST', '/api/asides/return', { who: T.owner, body: {} })).json.space.id, A, 'one of its people does');
  await miaPlain.until((e) => e.type === 'aside-return');
  for (const s of [...inA, miaPlain, look, olivePlain]) s.close();

  // Pull participants back: an owner ends a private conversation from the space it came from, told only that it is there and
  // who is in it. Its people hear it, and whoever has not gone by themselves is out of it, and off its call, soon after.
  const from = [];
  for (const who of [T.owner, T.member, T.member2]) {
    from.push(await openStream(`/api/live?space=${A}`, who));
    same((await call('PATCH', `/api/spaces/${A}/presence`, { who, body: { onCall: true } })).status, 200);
  }
  const hush = (await call('POST', '/api/asides', { who: T.member, body: { with: [keys.member2], private: true } })).json.aside.id;
  const [miaHush, samHush] = [await openStream(`/api/live?space=${hush}`, T.member), await openStream(`/api/live?space=${hush}`, T.member2)];
  // Its id goes to nobody outside it, and nothing can be pulled from inside it, where Pull participants back would not reach.
  same((await miaHush.until((e) => e.type === 'ready')).you, keys.member);
  await quiet();
  same(from[0].events.filter((e) => e.type === 'aside-started' && e.private).map(({ type, spaceId, private: p, members }) => [type, spaceId, p, members]), [['aside-started', undefined, true, undefined]], 'the owner in the space hears one started, with no id');
  same(from[1].events.filter((e) => e.type === 'aside-started' && e.private).map((e) => e.spaceId), [hush], 'its own people are told which');
  same((await call('PATCH', `/api/spaces/${hush}/presence`, { who: T.member, body: { onCall: true } })).status, 200);
  for (const priv of [true, false]) {
    const r = await call('POST', '/api/asides', { who: T.member, body: { with: [keys.member2], private: priv } });
    same([r.status, r.json.error], [403, "you can't start one from inside a private conversation"], 'nothing is started from inside a private one');
  }
  // One started by invitation has no space: an owner is told of it too, and ends it apart from Pull participants back.
  const loose = await invite(T.other, T.mod, keys.mod);
  const looseStreams = [await openStream(`/api/live?space=${loose.id}`, T.other), await openStream(`/api/live?space=${loose.id}`, T.mod)];
  for (const who of [T.owner, T.admin]) {
    const r = await call('GET', '/api/presence', { who });
    same([r.json.privateAsides, r.text.includes(hush), r.text.includes(loose.id)], [[{ origin: A, members: [keys.member, keys.member2] }, { members: [keys.other, keys.mod] }], false, false], 'told both exist and who is in them, never an id');
  }
  for (const who of [T.mod, T.member, T.other]) {
    same('privateAsides' in (await call('GET', '/api/presence', { who })).json, false, 'nobody else is told that');
    same((await call('POST', '/api/asides/recall', { who, body: {} })).status, 403, 'nor pulls anyone back');
  }
  same([(await opens(hush, T.owner)).status, (await joins(hush, T.owner)).status, (await watches(hush, T.owner)).status, (await call('GET', `/api/spaces/${hush}/chat`, { who: T.owner })).status], [404, 404, 404, 404], 'being told of it opens nothing');
  asked.length = 0;
  same((await call('POST', '/api/asides/recall', { who: T.owner, body: {} })).json, { recalled: 1 });
  for (const s of [miaHush, samHush]) await s.until((e) => e.type === 'aside-recall');
  same((await call('POST', `/api/asides/${hush}/leave`, { who: T.member, body: {} })).json, { ended: false }, 'Mia\'s page goes as the countdown ends');
  same((await samHush.until((e) => e.type === 'removed', 17000)).reason, 'left', 'Sam\'s did not: the server puts him out');
  await quiet();
  same([asked.map(([what, name, who]) => [what, name === `aside-${hush}`, who]).sort(), (await opens(hush, T.member2)).status], [[['DeleteRoom', true, undefined], ['RemoveParticipant', true, keys.member], ['RemoveParticipant', true, keys.member2]].sort(), 404], 'both are off its call at the call service, and it is over');
  same((await call('GET', '/api/presence', { who: T.owner })).json.privateAsides, [{ members: [keys.other, keys.mod] }], 'the one by invitation goes on: it came from no space');
  for (const s of [...from, miaHush]) s.close();

  same((await call('POST', '/api/asides/recall', { who: T.owner, body: {} })).status, 400, 'Pull participants back never reaches it');
  same((await call('POST', '/api/asides/recall', { who: T.other, body: { invited: true } })).status, 403, 'a member ends nothing this way');
  same([(await opens(loose.id, T.owner)).status, (await joins(loose.id, T.owner)).status, (await watches(loose.id, T.owner)).status, (await call('GET', `/api/spaces/${loose.id}/chat`, { who: T.owner })).status], [404, 404, 404, 404], 'being told of it opens nothing');
  asked.length = 0;
  same((await call('POST', '/api/asides/recall', { who: T.admin, body: { invited: true } })).json, { recalled: 1 }, 'the admin ends it, in no space at all');
  for (const s of looseStreams) same((await s.until((e) => e.type === 'aside-recall')).spaceId, null, 'its people are warned, with no space to go back to');
  same((await opens(loose.id, T.mod)).status, 200, 'and it goes on through the countdown');
  for (const s of looseStreams) same((await s.until((e) => e.type === 'removed', 17000)).reason, 'left', 'still there after it: the server puts them out');
  await quiet();
  same([asked.some(([what, name]) => what === 'DeleteRoom' && name === `aside-${loose.id}`), (await opens(loose.id, T.mod)).status], [true, 404], 'its call is ended and it is over');
  same((await call('GET', '/api/presence', { who: T.owner })).json.privateAsides, []);
  // An owner's own is not one to end from outside: they leave it.
  const own = await invite(T.owner, T.member, keys.member);
  same([(await call('GET', '/api/presence', { who: T.owner })).json.privateAsides, (await call('POST', '/api/asides/recall', { who: T.owner, body: { invited: true } })).status], [[], 400]);
  same((await call('GET', '/api/presence', { who: T.admin })).json.privateAsides, [{ members: [keys.owner, keys.member] }], 'the admin, not in it, may');
  for (const who of [T.owner, T.member]) await call('POST', `/api/asides/${own.id}/leave`, { who, body: {} });

  // Invitations: one open between two people, whoever asked, and 20 an hour from one person.
  const ask = (from, toKey) => call('POST', '/api/asides/invite', { who: from, body: { to: toKey } });
  await on(T.mod);
  await on(T.other);
  const first = await ask(T.mod, keys.other);
  same(first.status, 200);
  same([await ask(T.mod, keys.other), await ask(T.other, keys.mod)].map((r) => [r.status, r.json.error]), [[409, 'You have already asked Otto.'], [409, 'Mona has already asked you.']], 'one open invitation a pair');
  let last = first;
  for (let i = 1; i < 20; i += 1) {
    await call('POST', `/api/asides/invite/${last.json.invite.id}/decline`, { who: T.other, body: {} });
    last = await ask(T.mod, keys.other);
    assert.equal(last.status, 200, `asking again after a no (${i}): ${last.text}`);
  }
  await call('POST', `/api/asides/invite/${last.json.invite.id}/decline`, { who: T.other, body: {} });
  const over = await ask(T.mod, keys.other);
  same([over.status, over.json.error], [429, 'You can ask 20 times an hour. Try again later.'], 'and no more than 20 an hour');
  same((await ask(T.other, keys.mod)).status, 200, 'counted a person');
} finally {
  await server.stop();
  standIn.close();
}
console.log(`check-private-call: ${n} checks passed`);
