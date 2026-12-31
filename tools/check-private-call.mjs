#!/usr/bin/env node
/*
 * check-private-call.mjs -- a private call, the server's part and the page's words (GitHub #2244, #2249).
 *
 * In-process: how long an aside lasts (server/aside-life.js), a chat held in memory only (server/chat-history.js), and the
 * card's name and words (public/private-call.js). Against a throwaway server: the chat of an aside is its own two people's
 * and nobody else's (a third member, the owner, the admin, a moderator, an agent, a guest and the access key are all
 * answered as for an id that does not exist, and none of them is sent a chat event on the live stream); what is not offered
 * there answers the same; leaving, declining and coming back; and that no word or picture of it is in any file.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  same([w.read, w.gone, w.hint], ['Only you and Mia can read this. It is deleted when you both leave.', 'Temporary. Gone when you both leave.', 'Message Mia']);
  const three = privateWords({ private: true, others: ['Mia', 'Sam'] });
  same([three.read, three.gone, three.hint], ['Only you, Mia and Sam can read this. It is deleted when you all leave.', 'Temporary. Gone when you all leave.', 'Message Mia and Sam']);
  same(w.onCall({ came: [], left: [], keys: ['mia'] }), 'Mia has been asked. No one is on the call yet.');
  same(w.onCall({ came: ['mia'], left: [], keys: ['mia'] }), 'No one is on the call yet. Be the first to join.');
  same(w.gonePeople({ came: ['mia'], left: ['mia'], keys: ['mia'] }), 'Mia left. This closes when you leave too.');
  same(w.gonePeople({ came: [], left: ['mia'], keys: ['mia'] }), "Mia can't talk right now. This closes when you leave.");
  same(w.gonePeople({ came: ['mia'], left: [], keys: ['mia'] }), '');
  same(three.gonePeople({ came: ['mia', 'sam'], left: ['mia'], keys: ['mia', 'sam'] }), 'Mia left.');
  same([w.ended, w.endedText], ['Your private chat with Mia ended', 'Its messages are deleted.']);
}

// --- the server -----------------------------------------------------------------------------------------------------
const server = await startServer('check-private-call', { STREAM_KEY: 'streamkeystreamkey' });
try {
  const { call, openStream } = client(server.port);
  const { T, keys, link, pass } = await seedSpace(call, () => { n += 1; });
  const on = (who) => call('POST', '/api/presence', { who });
  const invite = async (from, to, toKey) => {
    await on(to);
    const r = await call('POST', '/api/asides/invite', { who: from, body: { to: toKey } });
    assert.equal(r.status, 200, r.text);
    return { id: r.json.aside.id, invite: r.json.invite.id };
  };
  const secret = 'saffronwindmill';
  const { id } = await invite(T.member, T.member2, keys.member2);
  const at = `/api/spaces/${id}/chat`;
  const mia = await openStream(`/api/live?space=${id}`, T.member);
  const sam = await openStream(`/api/live?space=${id}`, T.member2);
  // The owner may still open an aside (as before); its chat is not the owner's.
  const olive = await openStream(`/api/live?space=${id}`, T.owner);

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
  for (const [name, q] of [['a guest', `guest=${encodeURIComponent(link)}&pass=${encodeURIComponent(pass)}`], ['the access key', 'key=streamkeystreamkey']]) {
    const r = await call('GET', `${at}?${q}`);
    ok([401, 403, 404].includes(r.status) && !r.text.includes(secret), `${name} is refused (${r.status})`);
  }
  // Not offered to its own people either: Make private, a link's preview, picture and Keep, and what an owner does to a space's chat.
  for (const [method, url, body] of requests(id).filter(([m, u]) => m === 'PATCH' || /\/(preview|image|keep|private)$/.test(u) || (m === 'DELETE' && u === at))) {
    same((await call(method, url, { who: T.member, body })).status, 404, `not offered here: ${method} ${url}`);
  }
  same((await call('DELETE', `${at}/messages?type=all&scope=everyone`, { who: T.member })).status, 403, 'nor clearing the other\'s');
  await quiet();
  same(olive.events.filter((e) => String(e.type).startsWith('chat')), [], 'the owner looking in is sent none of the chat');
  // The commands and the AI, by its own person.
  for (const url of [`/api/spaces/${id}/ai`, `/api/spaces/${id}/modules`]) ok(!(await call('GET', url, { who: T.member })).text.includes(secret), `${url} holds none of it`);

  // The Assistant's own reads, the list and Today of the others hold none of it.
  for (const url of ['/api/presence', '/api/spaces', '/api/today', '/api/notifications']) {
    for (const who of [T.owner, T.admin, T.mod, T.member]) ok(!(await call('GET', url, { who })).text.includes(secret), `${url} holds none of it`);
  }

  // Who came and who is gone is told to its own people alone.
  const row = async (who) => ((await call('GET', '/api/presence', { who })).json.asides || []).find((a) => a.id === id);
  same([(await row(T.member)).came.sort(), (await row(T.member)).left], [[keys.member, keys.member2].sort(), []]);
  same('came' in (await row(T.owner)), false, 'not to an owner, who is only told there is one');
  same(await row(T.mod), undefined, 'and nobody else is told there is one');

  // One leaves: the other is told, it goes on, and the chat with it.
  const left = await call('POST', `/api/asides/${id}/leave`, { who: T.member2, body: {} });
  same([left.status, left.json], [200, { ended: false }], 'one left: it goes on');
  const told = await mia.until((e) => e.type === 'aside-left');
  same([told.spaceId, told.by, told.name, told.declined], [id, keys.member2, 'Sam', false], 'and the other is told');
  same((await sam.until((e) => e.type === 'removed')).reason, 'left', 'their page still there is ended');
  same((await row(T.member)).left, [keys.member2]);
  same((await call('GET', at, { who: T.member })).json.messages.length, 1, 'the chat goes on');
  // They come back while the other is there; the connection drops for a while; it is all still there.
  const again = await openStream(`/api/live?space=${id}`, T.member2);
  same((await row(T.member)).left, [], 'back again');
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
  same((await call('POST', `/api/asides/${id}/leave`, { who: T.member2, body: {} })).json, { ended: true }, 'and the second: it ended');
  again.close();
  olive.close();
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
  same((await call('POST', `/api/asides/${no.id}/leave`, { who: T.member, body: {} })).json, { ended: true }, 'and it ends when they leave');
  wait.close();
} finally {
  await server.stop();
}
console.log(`check-private-call: ${n} checks passed`);
