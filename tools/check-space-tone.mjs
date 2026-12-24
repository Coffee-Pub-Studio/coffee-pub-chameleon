#!/usr/bin/env node
/*
 * check-space-tone.mjs -- a space's colour, `tone` (step 1 of the floating-cards left nav, Thomas, 2026-12-21). Covers:
 *   - the rule (server/tints.js spaceTone): '#rrggbb', the chosen one when set, else one of the eight theme colours, the same for
 *     the same id every time, spread over more than one; the eight are the environment's theme's own (store.spaceTones()), in the mode it opens in;
 *   - the store: a space stored without `tone` (an old one) reads the one its id gives; a stored tone that is not a six-digit
 *     hex (an old name, "teal") is dropped when loaded and reads as the default; a chosen one is stored lower case, null clears it,
 *     "" or any other value is refused; the Lobby takes none;
 *   - the copy (server/environment-export.js): a chosen tone is carried, a default one is not written;
 *   - against a throwaway seeded server (the travel seed; no LiveKit): PATCH /api/spaces/:id { tone } by the admin sets it and
 *     null clears it back to the default; a moderator of that space (Mia) may set and clear it too (Thomas, 2026-12-21), but
 *     not with an owners' field in the same body, and not in a space she does not moderate; a member (Sam), a member agent
 *     and nobody signed in are refused and nothing changes; anything that is not '#rrggbb' ("", a name, a short or long hex, markup, a number) is 400 with one sentence; the
 *     Lobby takes none (400); the tone is on every read the switcher and the left column use: the PATCH answer, GET /api/spaces,
 *     GET /api/spaces/:id (owner and moderator), GET /api/presence's spaces and GET /api/today's `spaces` rows; the Lobby
 *     carries none on any of them.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { TINTS, spaceTone: toneIn, tonesOf } = require('../server/tints.js');
const { TINTS: MODULE_TINTS } = require('../server/modules.js');
const { Store, DEFAULT_THEME } = require('../server/store.js');
const HEX = /^#[0-9a-f]{6}$/;
const EIGHT = tonesOf(DEFAULT_THEME.dark, 'dark'); // a new environment: the product's theme, opening dark
const spaceTone = (space) => toneIn(space, EIGHT);
const BAD = 'Pick a colour, such as #00796b.';
const ex = require('../server/environment-export.js');
const { bootSeeded, stopServer, freePort } = await import('./shots.mjs');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'check-space-tone-'));

await test('the rule: a hex, one of the eight by default, stable, the chosen one first', async () => {
  assert.equal(TINTS.length, 8);
  assert.equal(MODULE_TINTS, TINTS, 'a module\'s colour reads the same one list');
  const ids = Array.from({ length: 200 }, (_, i) => `sp${i.toString(36).padStart(4, '0')}`);
  for (const id of ids) {
    const t = spaceTone({ id });
    assert.ok(EIGHT.includes(t) && HEX.test(t), `${id}: ${t}`);
    assert.equal(spaceTone({ id }), t, `${id} reads the same twice`);
    assert.equal(spaceTone({ id, tone: '#FFFF00' }), '#ffff00', 'a chosen colour wins');
    for (const old of ['pink', 'chartreuse', '#fff', '#ffff0080']) assert.equal(spaceTone({ id, tone: old }), t, `${old} is no colour and reads as the default`);
  }
  assert.ok(new Set(ids.map((id) => spaceTone({ id }))).size >= 6, 'the defaults spread over the eight');
  // The eight are the theme's own where it sets them, else the stylesheet's for the mode; an uncoloured space keeps its place in the list.
  assert.equal(tonesOf(DEFAULT_THEME.light, 'light')[3], DEFAULT_THEME.light['tone-teal']);
  assert.notDeepEqual(tonesOf(null, 'light'), tonesOf(null, 'dark'));
  for (const mode of ['light', 'dark']) assert.ok(tonesOf(null, mode).length === 8 && tonesOf(null, mode).every((c) => HEX.test(c)));
  for (const id of ids.slice(0, 20)) assert.equal(tonesOf(DEFAULT_THEME.light, 'light').indexOf(toneIn({ id }, tonesOf(DEFAULT_THEME.light, 'light'))), EIGHT.indexOf(spaceTone({ id })));
});

await test('the store: an old space reads its default, a bad stored tone is dropped, only a chosen one is stored, none on the Lobby', async () => {
  const dir = fs.mkdtempSync(path.join(work, 'store-'));
  fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({
    users: [{ key: 'ownerkey', login: 'owner', displayName: 'Owner', role: 'owner' }],
    spaces: [
      { id: 'lobby', name: 'Lobby', members: [], tone: 'blue' },
      { id: 'old00001', name: 'Old', members: ['ownerkey'] },
      { id: 'bad00001', name: 'Bad', members: ['ownerkey'], tone: '<b>red</b>' },
      { id: 'set00001', name: 'Set', members: ['ownerkey'], tone: '#00796B' },
      { id: 'nam00001', name: 'Named', members: ['ownerkey'], tone: 'teal' },
    ],
  }));
  const store = new Store(dir);
  const read = (id) => spaceTone(store.spaceById(id));
  assert.equal(read('old00001'), spaceTone({ id: 'old00001' }));
  assert.equal(read('bad00001'), spaceTone({ id: 'bad00001' }));
  assert.equal(read('set00001'), '#00796b');
  assert.equal(read('nam00001'), spaceTone({ id: 'nam00001' }), 'an old name reads as the default');
  const raw = (id) => store.data.spaces.find((r) => r.id === id);
  assert.equal('tone' in raw('old00001'), false, 'the default is not stored');
  assert.equal('tone' in raw('bad00001'), false, 'a bad tone is dropped');
  assert.equal('tone' in raw('nam00001'), false, 'an old name is dropped');
  assert.equal('tone' in raw('lobby'), false);
  assert.deepEqual(store.spaceTones(), EIGHT, 'the environment\'s eight');
  store.updateSettings({ themeMode: 'light' });
  assert.deepEqual(store.spaceTones(), tonesOf(DEFAULT_THEME.light, 'light'), 'and in light, the light ones');
  store.updateSpace('old00001', { tone: '#B35A00' });
  assert.equal(raw('old00001').tone, '#b35a00', 'stored lower case');
  store.updateSpace('old00001', { tone: null });
  assert.equal('tone' in raw('old00001'), false, 'null clears it');
  store.updateSpace('set00001', { tone: null });
  assert.equal('tone' in raw('set00001'), false, 'null clears it');
  store.updateSpace('set00001', { tone: '#ffff00' });
  store.updateSpace('set00001', { name: 'Renamed' });
  assert.equal(raw('set00001').tone, '#ffff00', 'another change keeps it');
  assert.throws(() => store.updateSpace('lobby', { tone: '#ffff00' }), /^Error: The Lobby has no colour\.$/);
  for (const bad of ['gold', '', '#fff', 'ffff00']) assert.throws(() => store.updateSpace('set00001', { tone: bad }), (err) => err.status === 400 && err.message === BAD);
  assert.equal(raw('set00001').tone, '#ffff00', 'a refused tone changes nothing');
  // The copy carries the chosen one and writes no default.
  const copy = ex.exportApp(store.data);
  assert.equal(copy.spaces.find((r) => r.id === 'set00001').tone, '#ffff00');
  assert.equal('tone' in copy.spaces.find((r) => r.id === 'old00001'), false);
  assert.deepEqual(ex.unclassifiedFields(store.data), []);
});

let server;
try {
  const port = await freePort();
  const boot = await bootSeeded('travel', path.join(work, 'data'), port, { env: { AGENT_TOKENS: 'true' } });
  server = boot.server;
  const { ctx, cookies } = boot;
  const jar = (as) => (cookies[as] || []).map((c) => `${c.name}=${c.value}`).join('; ');
  const api = async (method, url, body, as = 'admin', headers = {}) => {
    const r = await fetch(server.base + url, { method, headers: { 'content-type': 'application/json', ...(as ? { cookie: jar(as) } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* none */ }
    return { status: r.status, json };
  };
  const trip = ctx.trip;
  const derived = spaceTone({ id: trip });
  const listed = async (as = 'admin') => (await api('GET', '/api/spaces', undefined, as)).json.spaces;
  const toneNow = async () => (await api('GET', `/api/spaces/${trip}`)).json.space.tone;
  // Every read the switcher and the left column use, as `as` reads it: the tone of `trip` on each, and none on the Lobby.
  const reads = async (as, want) => {
    const sp = (await listed(as)).find((x) => x.id === trip);
    assert.equal(sp?.tone, want, `GET /api/spaces as ${as}`);
    const pres = (await api('GET', '/api/presence', undefined, as)).json.spaces;
    assert.equal(pres.find((x) => x.id === trip)?.tone, want, `GET /api/presence as ${as}`);
    const today = await api('GET', '/api/today?tz=UTC', undefined, as);
    assert.equal(today.status, 200, JSON.stringify(today.json));
    assert.equal(today.json.spaces.find((x) => x.id === trip)?.tone, want, `GET /api/today as ${as}`);
    for (const lobby of [(await listed(as)).find((x) => x.isLobby), pres.find((x) => x.isLobby)]) if (lobby) assert.equal('tone' in lobby, false, 'the Lobby has no tone');
    for (const s of [...(await listed(as)), ...pres].filter((x) => !x.isLobby)) assert.ok(HEX.test(s.tone), `${s.id} has a colour (${s.tone})`);
  };

  await test('a seeded space (none stored) reads its default on every read', async () => {
    assert.equal(await toneNow(), derived);
    await reads('admin', derived);
    await reads('sam', derived);
    const mod = await api('GET', `/api/spaces/${trip}`, undefined, 'mia');
    assert.equal(mod.status, 200);
    assert.equal(mod.json.space.tone, derived, 'the moderator\'s Set up read');
  });

  const chosen = '#ffff00';
  await test('the admin sets it; it is on every read; null clears it back', async () => {
    const r = await api('PATCH', `/api/spaces/${trip}`, { tone: chosen });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.space.tone, chosen, 'the PATCH answer');
    await reads('admin', chosen);
    await reads('sam', chosen);
    await reads('mia', chosen);
    assert.equal((await api('GET', `/api/spaces/${trip}`, undefined, 'mia')).json.space.tone, chosen);
    const c = await api('PATCH', `/api/spaces/${trip}`, { tone: null });
    assert.equal(c.status, 200, JSON.stringify(c.json));
    assert.equal(c.json.space.tone, derived, 'null goes back to the default');
    await reads('sam', derived);
  });

  await test('a moderator of the space sets and clears it (Thomas, 2026-12-21: "Moderators too"), with nothing else of the owners\'', async () => {
    const set = await api('PATCH', `/api/spaces/${trip}`, { tone: chosen }, 'mia');
    assert.equal(set.status, 200, JSON.stringify(set.json));
    assert.equal(set.json.space.tone, chosen, 'the PATCH answer');
    assert.equal((await api('GET', `/api/spaces/${trip}`, undefined, 'mia')).json.space.tone, chosen, 'her Set up read');
    await reads('sam', chosen);
    const bad = await api('PATCH', `/api/spaces/${trip}`, { tone: 'chartreuse' }, 'mia');
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error, BAD);
    // The colour with a field that is the owners' (the name) is refused whole, as before: nothing changes.
    const mixed = await api('PATCH', `/api/spaces/${trip}`, { tone: '#ff0000', name: 'Elsewhere' }, 'mia');
    assert.equal(mixed.status, 403);
    assert.equal(mixed.json.error, 'owners only');
    assert.equal(await toneNow(), chosen, 'a refused body changes nothing');
    const clear = await api('PATCH', `/api/spaces/${trip}`, { tone: null }, 'mia');
    assert.equal(clear.status, 200, JSON.stringify(clear.json));
    assert.equal(clear.json.space.tone, derived, 'null goes back to the default');
    // A moderator of one space is no one's in another (Mia moderates Lisbon, not Kyoto).
    const other = await api('PATCH', `/api/spaces/${ctx.second}`, { tone: chosen }, 'mia');
    assert.ok(other.status === 403 || other.status === 404, `another space: ${other.status} ${JSON.stringify(other.json)}`);
    assert.equal((await api('GET', `/api/spaces/${ctx.second}`)).json.space.tone, spaceTone({ id: ctx.second }), 'Kyoto unchanged');
  });

  await test('a member and an agent cannot set it', async () => {
    const sam = await api('PATCH', `/api/spaces/${trip}`, { tone: chosen }, 'sam');
    assert.equal(sam.status, 403);
    assert.match(sam.json.error, /^[^\n]+$/);
    assert.equal((await api('PATCH', `/api/spaces/${trip}`, { tone: chosen }, null)).status, 401, 'signed out');
    assert.equal((await api('PATCH', '/api/settings', { agents: true })).status, 200);
    const agent = (await api('POST', '/api/users', { agent: true, displayName: 'Helper' })).json.user;
    const token = (await api('POST', `/api/users/${agent.key}/token`)).json.token;
    assert.ok(token, 'an agent token');
    const members = (await api('GET', `/api/spaces/${trip}`)).json.space.members;
    assert.equal((await api('PATCH', `/api/spaces/${trip}`, { members: [...members, agent.key] })).status, 200);
    const byAgent = await api('PATCH', `/api/spaces/${trip}`, { tone: chosen }, null, { authorization: `Bearer ${token}` });
    assert.equal(byAgent.status, 403, JSON.stringify(byAgent.json));
    assert.equal(await toneNow(), derived, 'nothing changed');
  });

  await test('only #rrggbb, either case: anything else is 400 with one sentence and changes nothing', async () => {
    const upper = await api('PATCH', `/api/spaces/${trip}`, { tone: '#AbCdEf' });
    assert.equal(upper.json.space.tone, '#abcdef', 'answered and stored lower case');
    assert.equal((await api('PATCH', `/api/spaces/${trip}`, { tone: null })).status, 200);
    for (const bad of ['', 'teal', 'Blue', '#fff', '#ff000080', 'ff0000', '#ff0000;}', ' #ff0000', '<script>', 3, true, ['#ff0000'], { tone: '#ff0000' }]) {
      const r = await api('PATCH', `/api/spaces/${trip}`, { tone: bad });
      assert.equal(r.status, 400, `${JSON.stringify(bad)}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.error, BAD);
    }
    assert.equal(await toneNow(), derived);
    const lobby = await api('PATCH', '/api/spaces/lobby', { tone: '#ff0000' });
    assert.equal(lobby.status, 400);
    assert.equal(lobby.json.error, 'The Lobby has no colour.');
  });

  await test('a space a person may only ask to enter carries its colour in their switcher too', async () => {
    const made = await api('POST', '/api/spaces', { name: 'Ask first', members: [], starter: false });
    assert.equal(made.status, 200, JSON.stringify(made.json));
    const id = made.json.space.id;
    assert.equal(made.json.space.tone, spaceTone({ id }), 'the POST answer');
    assert.equal((await api('PATCH', `/api/spaces/${id}`, { requestAccess: true, tone: '#0000ff' })).status, 200);
    for (const rows of [await listed('sam'), (await api('GET', '/api/presence', undefined, 'sam')).json.spaces]) {
      const row = rows.find((x) => x.id === id);
      assert.equal(row?.request, 'request', 'told as one to ask for');
      assert.equal(row.tone, '#0000ff');
    }
  });

  await test('the copy of the environment carries a chosen tone', async () => {
    assert.equal((await api('PATCH', `/api/spaces/${trip}`, { tone: chosen })).status, 200);
    const appFile = fs.readdirSync(path.join(work, 'data'), { recursive: true }).map(String).find((f) => path.basename(f) === 'app.json');
    const data = JSON.parse(fs.readFileSync(path.join(work, 'data', appFile), 'utf8'));
    assert.equal(data.spaces.find((r) => r.id === trip).tone, chosen, 'stored');
    // GET /api/environment/export is for a hosted environment only (404 on a single install): its app.json is exportApp's.
    assert.equal(ex.exportApp(data).spaces.find((r) => r.id === trip).tone, chosen, 'in the copy');
  });
} catch (err) {
  failed += 1;
  console.error(`FAIL setting up the server\n${err.stack || err}`);
} finally {
  if (server) await stopServer(server);
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

if (failed) { console.error(`check-space-tone: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-space-tone: OK (${n} checks)`);
process.exit(0);
