#!/usr/bin/env node
/*
 * check-environment-export.mjs -- what an owner's copy of their environment (GET /api/environment/export) may carry,
 * run on server/environment-export.js and server/store.js directly (no server; the live run is in
 * check-host-registry.mjs):
 *   - default-deny: every field of a fully seeded app.json (top level, settings, each person, each person's own record
 *     per space, each space, each aside) is either on the copy's allow-list or on its documented left-out list, so a
 *     field added later fails here until someone classifies it; the copy carries only allowed fields, keeps every one
 *     of them as it is, and carries no left-out one; a field on neither list stays out of the copy;
 *   - every field a person, a space or an aside can be stored with, conditional ones included (read from the store's
 *     own sanitizeUser, sanitizeSpace and sanitizeAside), is set by the seed, so a new one has to be classified;
 *   - the same for files: every file the server keeps in an environment's folder is allowed or left out, and the
 *     copy carries exactly the allowed ones (a module's declared folder included, other people's private chat, each
 *     person's own module data, held clears and uploads, share links, half-written files and an unknown file not);
 *   - a host admin's stand-in never keeps a password, a personal link or a second factor of its own when loaded;
 *   - a session or stream key that is not as strong as the ones the server makes is replaced when loaded, a strong
 *     one is kept; a restore's files carry no session or stream key, and a record with role admin that is not the host
 *     admin's stand-in is restored as an owner.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Store } = require('../server/store.js');
const ex = require('../server/environment-export.js');
const { LEGACY_ENVIRONMENT_RECORD } = require('../server/migrate-names.js');

let n = 0;
let failed = 0;
const test = (name, fn) => {
  try { fn(); n += 1; } catch (err) { failed += 1; console.error(`check-environment-export: ${name}: ${err.stack || err}`); }
};
const freshDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'environment-export-'));
const hex = (bytes) => crypto.randomBytes(bytes).toString('hex');
const token = (bytes) => crypto.randomBytes(bytes).toString('base64url');

// A fully seeded app.json, as raw data: every optional field set, so each one is classified below.
const strong = { session: token(32), stream: token(18) };
function seededApp(secrets = strong) {
  const mfa = { secret: `aesgcm$${hex(16)}`, enrolledAt: '2026-01-01T00:00:00.000Z', recovery: [`scrypt$${hex(16)}`], version: 2, lastStep: 5, pending: { secret: `aesgcm$${hex(16)}`, startedAt: '2026-01-02T00:00:00.000Z' } };
  const feed = () => ({ hash: hex(32), made: '2026-01-03T00:00:00.000Z', readAt: null });
  return {
    version: 2,
    migrations: [{ id: 'names-roles', at: '2026-01-01T00:00:00.000Z', moved: [] }],
    template: { id: 'travel', appliedAt: '2026-01-01T00:00:00.000Z', appliedVersion: 1, switchedAt: '2026-01-01T00:00:00.000Z', applied: { words: 'abc' }, skipped: [] },
    templateHistory: [{ from: null, to: 'travel', at: '2026-01-01T00:00:00.000Z', by: 'ownerkey' }],
    templates: [{ id: 'mine', name: 'Mine' }],
    secrets,
    settings: {
      environmentName: 'Seeded', mfaRequired: true, words: { space: { one: 'trip' } },
      spaceDefaults: { profile: 'characters' }, otherCalendars: true, publishedCalendar: true,
      publishedCalendarFeed: feed(),
      welcomeNote: { text: 'Welcome to **us**.', updatedAt: '2026-01-02T00:00:00.000Z', by: 'ownerkey' },
      // The Roles grid's Agent column (plan-agent-matrix.md) beside a person's column: both kept in a copy.
      roles: { member: { chat: false }, agent: { chat: true, agentMembers: false }, setup: { agentMakeSpaces: true } },
    },
    users: [
      {
        key: 'ownerkey', login: 'owner', displayName: 'Owner', role: 'owner', passwordHash: `scrypt$${hex(16)}`, linkToken: token(24), signOut: 'sign-out-mark', mfa,
        images: { profile: 'profile.png' }, player: {}, callPrefs: { gain: 120 }, agentLimits: { reads: { perDay: 500 } }, agentsOff: true, themeMode: 'light', theme: 'strong-coffee', colorGrid: [{ color: '#d62828', opacity: 100 }], colorRecent: [{ color: '#d62828', opacity: 100 }], createdAt: '2026-01-01T00:00:00.000Z',
        calendarFeed: feed(),
        externalCalendars: [{ id: 'cal1', name: 'Work', url: `aesgcm$${hex(24)}`, readAt: null, error: null }],
        // What they agreed to (server/agreements.js): left out of the copy, so everyone is asked again after a restore of it.
        askBorn: true, // still to be asked: goes along in the copy
        born: '1990-05-01', // theirs alone: left out of the copy, and never brought back from one
        agreed: [{ doc: 'terms', version: hex(8), at: '2026-01-04T00:00:00.000Z' }],
        // When they marked the welcome note read: left out of the copy, so people in a restored copy see it again.
        welcomeSeen: '2026-01-05T00:00:00.000Z',
        // What they did with Get started (server/get-started.js): left out, as the other marks are.
        getStarted: { hidden: true, skipped: ['ai'], app: true },
        welcomeSpaces: { trip01: { v: 'abcdef012345', n: 4 } },
        pinnedSpaces: ['trip01'],
        // Their linked GitHub account (plan-github-full-sync.md, section 4): only ever theirs to see, so left out of the copy.
        github: { id: 4242, login: 'owner-gh', at: '2026-01-06T00:00:00.000Z' },
        // Their email address, its confirmation and their notice switches (plan-added-notices.md, step 5): kept in the copy.
        email: 'owner@example.com', emailConfirmed: '2026-01-07T00:00:00.000Z', notices: { added: { bell: true, email: false }, role: { bell: true, email: true }, named: { bell: true, email: true } },
        spaces: { trip01: { images: { player: 'p.png' }, useDefaultImages: false, level: 'visitor', flags: { traveler: false }, joined: { by: 'self', at: '2026-01-02T00:00:00.000Z' }, calendarFeed: feed() }, trip02: { images: {}, useDefaultImages: true, leftVisitor: true } },
      },
      // A host admin's stand-in, as a zip a person wrote by hand might give it: a password, a link and a factor of its own.
      { key: 'bosskey1', login: 'boss', displayName: 'boss', role: 'admin', hostAdmin: true, passwordHash: `scrypt$${hex(16)}`, linkToken: token(24), mfa, firstPassword: { hash: hex(32), expiresAt: '2099-01-01T00:00:00.000Z' }, createdAt: '2026-01-01T00:00:00.000Z' },
      // A new owner who has not set a first password yet (plan-first-password.md): the hash of a one-time link.
      { key: 'newowner', login: 'newowner', displayName: 'New', role: 'owner', passwordHash: null, ageClosed: '2026-01-08T00:00:00.000Z', firstPassword: { hash: hex(32), expiresAt: '2099-01-01T00:00:00.000Z' }, createdAt: '2026-01-01T00:00:00.000Z' },
      // A demo person (server/demo-loader.js): the mark is kept in a copy, so a demo load there may give them new passwords.
      { key: 'demoper1', login: 'mia', displayName: 'Mia Alvarez', role: 'member', passwordHash: null, demo: true, createdAt: '2026-01-01T00:00:00.000Z' },
      // An agent account, turned off (plan-agent-access.md): the marks are kept in a copy; its token (tokens.json) is not. A
      // `chatPost` left from before the Agent column (plan-agent-matrix.md) is dropped when the record is read.
      // A set-up agent (plan-admin-agent.md): its kind is kept in a copy too.
      { key: 'agentkey', login: 'agent-agentkey', displayName: 'Claude', role: 'member', passwordHash: null, agent: true, kind: 'setup', madeBy: 'ownerkey', off: true, used: true, client: 'client0001', address: 'abc234', limits: { reads: { perMinute: 30 }, writes: { perDay: 100 } }, chatPost: true, createdAt: '2026-01-01T00:00:00.000Z' },
      // An ordinary agent and the person it belongs to (plan-agent-owners.md): kept, or a restore would drop the agent.
      { key: 'agentown', login: 'agent-agentown', displayName: 'ChatGPT', role: 'member', passwordHash: null, agent: true, onBehalfOf: 'ownerkey', off: true, offByOwner: true, createdAt: '2026-01-01T00:00:00.000Z' },
    ],
    spaces: [
      { id: 'lobby', name: 'Lobby', members: ['ownerkey'], createdAt: '2026-01-01T00:00:00.000Z' },
      {
        id: 'trip01', name: 'Trip', description: 'A trip', members: ['ownerkey'], createdAt: '2026-01-01T00:00:00.000Z', profile: 'characters',
        link: 'https://example.com/', linkIcon: 'link', guestToken: token(20), allowGuests: true, entry: 'accounts', requestAccess: true, joinAs: 'visitor', closed: true, welcomeNote: { text: 'Welcome to the **space**.', updatedAt: '2026-01-03T00:00:00.000Z', by: 'ownerkey' }, welcomeShow: 'every', welcomeEvery: 7, defaultLayout: 'lay01', tabsFrom: '0123456789abcdef', tabs: { order: ['conference', 'workspace', 'calendar', 'maps', 'whiteboard', 'documents'], hide: ['maps'] },
        aiOff: true, agentsOff: true, template: 'games', aiSees: { chat: true }, publishCalendar: false, guestsSeeHidden: true, call: { position: 'left' }, phases: { main: { start: '2026-02-01', end: '2026-02-05' } }, phaseDone: { main: true }, phaseSet: { measure: 'goals', phases: [{ id: 'main', label: 'Main', main: true, color: '#1e5fd0' }] }, phasesOff: true, phasesGone: [{ id: 'old', label: 'Old' }],
        budget: { amount: 1200, currency: 'EUR' }, starterDone: true, tone: '#00796b', opensOn: 'conference', madeBy: 'agentkey', ownerMade: true, guestLinkByOwner: true, // the set-up agent's mark (plan-admin-agent.md)
      },
    ],
    asides: [{ id: 'asid01', members: ['ownerkey'], origin: 'trip01', private: true, createdAt: '2026-01-01T00:00:00.000Z' }],
    invites: [{ token: token(24), spaces: ['trip01'], createdAt: '2026-01-01T00:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z' }],
  };
}
function loadStore(app) {
  const dir = freshDir();
  fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify(app));
  return { dir, store: new Store(dir) };
}

// Each level of app.json: its fields as the store holds them, against the copy's two lists.
function levels(data) {
  const out = [['app.json', [data], ex.APP_FIELDS, ex.APP_LEFT_OUT], ['settings', [data.settings], ex.SETTINGS_FIELDS, ex.SETTINGS_LEFT_OUT]];
  out.push(['users[]', data.users || [], ex.USER_FIELDS, ex.USER_LEFT_OUT]);
  out.push(['users[].spaces{}', (data.users || []).flatMap((u) => Object.values(u.spaces || {})), ex.USER_SPACE_FIELDS, ex.USER_SPACE_LEFT_OUT]);
  out.push(['spaces[]', data.spaces || [], ex.SPACE_FIELDS, ex.SPACE_LEFT_OUT]);
  out.push(['asides[]', data.asides || [], ex.ASIDE_FIELDS, []]);
  return out;
}
const unclassified = ex.unclassifiedFields;

// The fields the store sets only sometimes (`...(cond ? { field: ... } : {})`), read from its own code, so one added
// later is caught below until the seed sets it (and so it is classified).
const conditionalFields = (fn) => [...new Set([...fn.toString().matchAll(/\?\s*\{\s*([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]))];

test("every field of a fully seeded environment is on the copy's allow-list or its left-out list", () => {
  const { store } = loadStore(seededApp());
  assert.deepEqual(unclassified(store.data), [], 'classify each of these in server/environment-export.js');
  // The seed reaches every left-out field, so none of them is checked only on paper.
  for (const [level, objects, , leftOut] of levels(store.data)) {
    for (const k of leftOut) assert.ok(objects.some((o) => k in o), `the seed sets ${level}: ${k}`);
  }
  // The seed sets every field each level is stored with, the ones the store keeps only while set included.
  for (const [level, objects, allowed, leftOut] of levels(store.data)) {
    if (level === 'app.json' || level === 'settings') continue;
    for (const k of [...allowed, ...leftOut]) assert.ok(objects.some((o) => k in o), `the seed sets ${level}: ${k}`);
  }
  const byLevel = Object.fromEntries(levels(store.data).map(([level, objects]) => [level, objects]));
  for (const [fn, where] of [[Store.prototype.sanitizeUser, ['users[]', 'users[].spaces{}']], [Store.prototype.sanitizeSpace, ['spaces[]']], [Store.prototype.sanitizeAside, ['asides[]']]]) {
    const fields = conditionalFields(fn);
    assert.ok(fn !== Store.prototype.sanitizeUser || fields.includes('themeMode'), 'the conditional fields are read from the store');
    for (const k of fields) assert.ok(where.some((level) => byLevel[level].some((o) => k in o)), `${fn.name} can store ${k}: set it in the seed here, and classify it in server/environment-export.js`);
  }
  // A field added later is caught here, and is not in the copy.
  const later = structuredClone(store.data);
  later.users[0].newField = 'x';
  later.spaces[1].newField = 'x';
  later.settings.newField = 'x';
  later.newField = 'x';
  assert.deepEqual(unclassified(later), ['app.json: newField', 'settings: newField', 'users[]: newField', 'spaces[]: newField']);
  const copy = ex.exportApp(later);
  assert.ok(!('newField' in copy) && !('newField' in copy.settings) && !('newField' in copy.users[0]) && !('newField' in copy.spaces[1]), 'a field on neither list stays out');
});

test('the copy carries only allowed fields, keeps each of them as it is, and none that is left out', () => {
  const { store } = loadStore(seededApp());
  const data = store.data;
  const copy = ex.exportApp(data);
  for (const [level, objects, allowed, leftOut] of levels(copy)) {
    for (const o of objects) for (const k of Object.keys(o)) {
      assert.ok(allowed.includes(k), `${level}: ${k} is allowed`);
      assert.ok(!leftOut.includes(k), `${level}: ${k} is not left out`);
    }
  }
  const keep = (o, fields) => Object.fromEntries(fields.filter((f) => f in o).map((f) => [f, o[f]]));
  for (const f of ex.APP_FIELDS.filter((k) => !['settings', 'users', 'spaces', 'asides'].includes(k))) assert.deepEqual(copy[f], data[f], `app.json: ${f} kept`);
  assert.deepEqual(copy.settings, keep(data.settings, ex.SETTINGS_FIELDS));
  assert.deepEqual(copy.spaces, data.spaces.map((s) => keep(s, ex.SPACE_FIELDS)));
  assert.deepEqual(copy.asides, data.asides.map((a) => keep(a, ex.ASIDE_FIELDS)));
  assert.deepEqual(copy.users, data.users.map((u) => ({ ...keep(u, ex.USER_FIELDS), spaces: Object.fromEntries(Object.entries(u.spaces).map(([id, s]) => [id, keep(s, ex.USER_SPACE_FIELDS)])) })));
  // No secret value of the seed is anywhere in the copy.
  const text = JSON.stringify(copy);
  assert.ok(!text.includes('aesgcm$') && !text.includes('scrypt$'), 'no sealed value or hash');
  for (const v of [data.secrets.session, data.secrets.stream, data.invites[0].token, data.spaces[1].guestToken, data.users[0].linkToken, data.users[0].calendarFeed.hash, data.settings.publishedCalendarFeed.hash, data.users[0].spaces.trip01.calendarFeed.hash, data.users[2].firstPassword.hash]) {
    assert.ok(!text.includes(v), `the copy carries ${v}`);
  }
  // The live data is unchanged.
  assert.ok(data.users[0].passwordHash && data.secrets.session && data.spaces[1].guestToken);
  // A restore of the copy reads back every person and space as they were, less what was left out.
  const back = loadStore(copy).store.data;
  assert.deepEqual(back.users.map((u) => [u.key, u.login, u.role, u.themeMode, u.passwordHash, u.linkToken, u.mfa]), [['ownerkey', 'owner', 'owner', 'light', null, null, null], ['bosskey1', 'boss', 'admin', undefined, null, null, null], ['newowner', 'newowner', 'owner', undefined, null, null, null], ['demoper1', 'mia', 'member', undefined, null, null, null], ['agentkey', 'agent-agentkey', 'member', undefined, null, null, null], ['agentown', 'agent-agentown', 'member', undefined, null, null, null]]);
  assert.equal(back.users.find((u) => u.key === 'demoper1').demo, true, 'a demo person stays marked in the copy');
  assert.deepEqual(['agent', 'kind', 'madeBy', 'off', 'chatPost'].map((f) => back.users.find((u) => u.key === 'agentkey')[f]), [true, 'setup', 'ownerkey', true, undefined], 'an agent stays an agent of its kind, with who made it, and turned off in the copy, with no chatPost');
  assert.deepEqual([back.users.find((u) => u.key === 'agentown').agent, back.users.find((u) => u.key === 'agentown').onBehalfOf], [true, 'ownerkey'], 'an ordinary agent stays its person\'s in the copy');
  assert.deepEqual([back.users.find((u) => u.key === 'agentown').offByOwner, back.users[0].agentLimits, back.users[0].agentsOff], [true, { reads: { perDay: 500 } }, true], 'an owner\'s Off and the limits too');
  assert.equal(back.spaces.find((x) => x.id === 'trip01').madeBy, 'agentkey', 'the set-up agent\'s mark survives a copy');
  assert.ok(copy.users.every((u) => !('chatPost' in u)), 'no chatPost in the copy');
  assert.deepEqual(copy.settings.roles, { member: { chat: false }, agent: { chat: true, agentMembers: false }, setup: { agentMakeSpaces: true } }, 'the agent columns are in the copy');
  assert.deepEqual(back.settings.roles.agent, { chat: true, agentMembers: false }, 'and survive a restore of it');
  assert.deepEqual(back.settings.roles.setup, { agentMakeSpaces: true }, 'the set-up column too');
  assert.ok(back.users.every((u) => !('firstPassword' in u)), 'a restored copy carries no first-password link');
  assert.deepEqual(back.spaces.map((s) => ({ ...s, guestToken: undefined })), data.spaces.map(({ guestLinkByOwner: _left, ...s }) => ({ ...s, guestToken: undefined })));
});

test("a host admin's stand-in keeps no password, personal link or second factor of its own when loaded, and the file is written without them", () => {
  const { dir, store } = loadStore(seededApp());
  const boss = store.userByLogin('boss');
  assert.deepEqual([boss.role, boss.hostAdmin, boss.passwordHash, boss.linkToken, boss.mfa], ['admin', true, null, null, null]);
  const owner = store.userByLogin('owner');
  assert.ok(owner.passwordHash && owner.linkToken && owner.mfa, "everyone else's are kept");
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).users.find((u) => u.login === 'boss');
  assert.deepEqual([onDisk.passwordHash, onDisk.linkToken, onDisk.mfa], [null, null, null]);
  assert.equal(store.userByLinkToken(seededApp().users[1].linkToken), null);
  assert.ok(!('firstPassword' in boss) && !('firstPassword' in onDisk), 'nor a first-password link');
});

// plan-first-password.md: the link's hash is kept across a load (a restart between sign-up and the exchange keeps it
// working), in its two shapes only, and never on an account with a password or on the stand-in.
test('a first-password link is kept when loaded, in its two shapes only, and only on an account with no password', () => {
  const hash = hex(32);
  const app = seededApp();
  app.users.push(
    { key: 'claimed1', login: 'claimed', role: 'owner', firstPassword: { claim: 'a'.repeat(32), claimedAt: '2026-01-02T00:00:00.000Z', expiresAt: '2026-01-02T00:15:00.000Z' } },
    { key: 'noclaim1', login: 'noclaim', role: 'owner', firstPassword: { claimedAt: '2026-01-02T00:00:00.000Z', expiresAt: '2026-01-02T00:15:00.000Z' } },
    { key: 'badclaim', login: 'badclaim', role: 'owner', firstPassword: { claim: '2026-01-02T00:00:00.000Z', claimedAt: '2026-01-02T00:00:00.000Z', expiresAt: '2026-01-02T00:15:00.000Z' } },
    { key: 'haspass1', login: 'haspass', role: 'owner', passwordHash: `scrypt$${hex(16)}`, firstPassword: { hash, expiresAt: '2099-01-01T00:00:00.000Z' } },
    { key: 'badhash1', login: 'badhash', role: 'owner', firstPassword: { hash: 'short', expiresAt: '2099-01-01T00:00:00.000Z' } },
    { key: 'noends01', login: 'noends', role: 'owner', firstPassword: { hash } },
    { key: 'tokenkp1', login: 'tokenkept', role: 'owner', firstPassword: { hash, expiresAt: '2099-01-01T00:00:00.000Z', token: 'plain-token' } },
  );
  const { store } = loadStore(app);
  const fp = (login) => store.userByLogin(login).firstPassword;
  assert.deepEqual(fp('newowner'), app.users[2].firstPassword);
  assert.deepEqual(fp('claimed'), { claim: 'a'.repeat(32), claimedAt: '2026-01-02T00:00:00.000Z', expiresAt: '2026-01-02T00:15:00.000Z' });
  for (const login of ['haspass', 'badhash', 'noends', 'noclaim', 'badclaim']) assert.equal(fp(login), undefined, login);
  assert.deepEqual(fp('tokenkept'), { hash, expiresAt: '2099-01-01T00:00:00.000Z' }, 'only the hash and the end are kept');
  assert.ok(store.awaitingFirstPassword());
  // A password set any other way ends the link.
  store.updateUser(store.userByLogin('newowner').key, { passwordHash: `scrypt$${hex(16)}` });
  assert.equal(fp('newowner'), undefined);
});

test('a session or stream key weaker than the ones the server makes is replaced when loaded; a strong one is kept', () => {
  for (const weak of [{ session: 'x', stream: 'y' }, { session: 'a'.repeat(42), stream: 'b'.repeat(23) }, { session: `${token(32)}!`, stream: `${token(18)} ` }, { session: 12345, stream: null }]) {
    const { dir, store } = loadStore(seededApp(weak));
    assert.notEqual(store.sessionSecret, weak.session);
    assert.notEqual(store.streamKey, weak.stream);
    assert.match(store.sessionSecret, /^[A-Za-z0-9_-]{43}$/);
    assert.match(store.streamKey, /^[A-Za-z0-9_-]{24}$/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).secrets, { session: store.sessionSecret, stream: store.streamKey }, 'written back');
  }
  const { store } = loadStore(seededApp());
  assert.deepEqual([store.sessionSecret, store.streamKey], [strong.session, strong.stream]);
});

test('a moderator tick in a copy made before levels is restored as the level moderator', () => {
  for (const backup of [false, true]) {
    const src = seededApp();
    const space = src.spaces[0];
    const user = src.users.find((u) => u.key === 'demoper1'); // a plain member: an owner moderates whatever is stored
    space.members = [...new Set([...space.members, user.key])];
    user.spaces = { [space.id]: { images: {}, useDefaultImages: true, permissions: { moderator: true } } };
    const [[, data]] = ex.restoreEntries([['app.json', Buffer.from(JSON.stringify(src))]], { backup });
    const { store } = loadStore(JSON.parse(data.toString('utf8')));
    assert.equal(store.spaceLevel(user.key, space.id), 'moderator');
    const again = ex.exportApp(store.data).users.find((u) => u.key === user.key).spaces[space.id];
    assert.equal(again.level, 'moderator', 'and the next copy says so as a level');
    assert.ok(!('permissions' in again));
  }
});

test("a restore's files carry no session or stream key; every other file is as it was", () => {
  const src = seededApp();
  const app = Buffer.from(JSON.stringify(src));
  const other = Buffer.from('{"a":1}');
  const out = ex.restoreEntries([['app.json', app], ['./app.json', app], ['chat.json', other], ['bad/app.json', app]], { backup: true });
  const { secrets, ...rest } = src;
  assert.ok(secrets.session);
  for (const i of [0, 1]) assert.deepEqual(JSON.parse(out[i][1].toString('utf8')), rest, 'everything else as it was');
  assert.equal(out[2][1], other);
  assert.equal(out[3][1], app, 'only the environment\'s own record');
  // An owner's copy (no `backup`) loses what it says people agreed to, and any agreements.json.
  const copy = ex.restoreEntries([['app.json', app], ['agreements.json', other], ['./agreements.json', other], ['chat.json', other]]);
  assert.deepEqual(copy.map(([n]) => n), ['app.json', 'chat.json']);
  // The sealed values of modules' secret settings (modules/secrets.json) never come in from an owner's copy; the host's backup keeps them.
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['modules/secrets.json', other], ['./modules/secrets.json', other]]).map(([n]) => n), ['app.json']);
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['modules/secrets.json', other]], { backup: true }).map(([n]) => n), ['app.json', 'modules/secrets.json']);
  // Likewise access.json (requests to enter and a guest's approvals): the host's backup keeps it, an owner's copy never carries it.
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['access.json', other], ['./access.json', other]]).map(([n]) => n), ['app.json']);
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['access.json', other]], { backup: true }).map(([n]) => n), ['app.json', 'access.json']);
  assert.equal(ex.fileAllowed('access.json'), false, 'never in an owner\'s copy');
  // Agents' tokens and their log (plan-agent-access.md), and the server log (plan-server-log.md): an owner's copy can't plant a token, spend a day's limit or plant a log line; the host's backup keeps them.
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['tokens.json', other], ['./tokens.json', other], ['/tokens.json', other], ['tokens.json/x', other], ['agent-log/abcd1234/2026-11-16.jsonl', other], ['./agent-log/x', other], ['server-log/2026-11-29.jsonl', other], ['Server-Log/2026-11-29.jsonl', other], ['./server-log\\2026-11-29.jsonl', other]]).map(([n]) => n), ['app.json']);
  // Whatever case or slashes the names come in (a case-insensitive data folder would store Tokens.json as tokens.json), and
  // a name with a NUL in it (yauzl hands it on as written; no file can have it): none of them comes in from an owner's copy.
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['Tokens.json', other], ['TOKENS.JSON', other], ['Agent-Log/abcd1234/2026-11-16.jsonl', other], ['agent-log\\abcd1234\\2026-11-16.jsonl', other], ['.\\tokens.json', other], ['tokens.json\u0000', other], ['chat.json\u0000', other]]).map(([n]) => n), ['app.json']);
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['tokens.json', other], ['agent-log/abcd1234/2026-11-16.jsonl', other], ['server-log/2026-11-29.jsonl', other]], { backup: true }).map(([n]) => n), ['app.json', 'tokens.json', 'agent-log/abcd1234/2026-11-16.jsonl', 'server-log/2026-11-29.jsonl']);
  // Set-up agents' asks and undo records (plan-admin-agent.md, step 2): an owner's copy can't plant an ask or an undo; the host's backup keeps them.
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['agent-records.json', other], ['./Agent-Records.json', other], ['agent-records.unreadable-1.json', other]]).map(([n]) => n), ['app.json']);
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['agent-records.json', other]], { backup: true }).map(([n]) => n), ['app.json', 'agent-records.json']);
  assert.ok(JSON.parse(copy[0][1].toString('utf8')).users.every((u) => !('agreed' in u)));
  // An owner's copy made by hand cannot bring friends or blocks, whatever else it holds; the host's backup keeps them.
  const withFriends = Buffer.from(JSON.stringify({ users: [], friends: { pairs: [['anna', 'bert']], requests: [], blocks: [] } }));
  for (const file of ['app.json', './app.json', LEGACY_ENVIRONMENT_RECORD]) {
    assert.deepEqual(JSON.parse(ex.restoreEntries([[file, withFriends]])[0][1].toString('utf8')), { users: [] }, `${file}: no friends from a copy`);
    assert.deepEqual(JSON.parse(ex.restoreEntries([[file, withFriends]], { backup: true })[0][1].toString('utf8')).friends.pairs, [['anna', 'bert']], `${file}: kept from a backup`);
  }

  // The mail account and the emails waiting: never from an owner's copy (the export leaves them out), kept in the host's backup.
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['mail.json', other], ['./Mail.json', other], ['mail-queue.json', other], ['.\\mail-queue.json', other]]).map(([n]) => n), ['app.json']);
  assert.deepEqual(ex.restoreEntries([['app.json', app], ['mail.json', other], ['mail-queue.json', other]], { backup: true }).map(([n]) => n), ['app.json', 'mail.json', 'mail-queue.json']);
  assert.equal(ex.restoreEntries([['app.json', Buffer.from('not json')]])[0][1].toString(), 'not json');
});

test('the welcome note travels in a copy, and a restore cleans it as a save does', () => {
  const src = seededApp();
  const data = ex.exportApp(src);
  assert.deepEqual(data.settings.welcomeNote, src.settings.welcomeNote);
  assert.ok(data.users.every((u) => !('welcomeSeen' in u)), 'the marks stay behind');
  assert.ok(data.users.every((u) => !('welcomeSpaces' in u)), 'the spaces\' marks and visit counts stay behind');
  assert.ok(data.users.every((u) => !('pinnedSpaces' in u)), 'the pinned projects stay behind (personal state)');
  assert.ok(data.spaces.some((r) => r.welcomeNote && r.welcomeNote.text === 'Welcome to the **space**.'), 'a space\'s note is in the copy');
  assert.ok(data.spaces.some((r) => r.welcomeShow === 'every' && r.welcomeEvery === 7), 'how often it shows is in the copy');
  src.settings.welcomeNote = { text: `<img src=x onerror=alert(1)>\n# H\n[j](javascript:alert(1))${'z'.repeat(20)}`, updatedAt: { evil: 1 }, by: ['x'] };
  const note = JSON.parse(ex.restoreEntries([['app.json', Buffer.from(JSON.stringify(src))]])[0][1].toString('utf8')).settings.welcomeNote;
  assert.deepEqual(note, { text: 'H\nj' + 'z'.repeat(20), updatedAt: null, by: null });
  src.settings.welcomeNote = { text: 'z'.repeat(20000) };
  assert.equal(JSON.parse(ex.restoreEntries([['app.json', Buffer.from(JSON.stringify(src))]])[0][1].toString('utf8')).settings.welcomeNote, null, 'over the length: dropped');
});

test("a restore turns every admin that is not the host admin's stand-in into an owner; the stand-in stays the admin", () => {
  for (const file of ['app.json', LEGACY_ENVIRONMENT_RECORD]) {
    const src = seededApp();
    delete src.secrets; // a zip with nothing else to take out still has its admins turned into owners
    src.users.push({ key: 'madeadm1', login: 'madeadmin', displayName: 'Made', role: 'admin', createdAt: '2026-01-01T00:00:00.000Z' });
    const [[, out]] = ex.restoreEntries([[file, Buffer.from(JSON.stringify(src))]]);
    const back = loadStore(JSON.parse(out.toString('utf8'))).store;
    assert.deepEqual(back.data.users.map((u) => [u.login, u.role, u.hostAdmin]), [['owner', 'owner', false], ['boss', 'admin', true], ['newowner', 'owner', false], ['mia', 'member', false], ['agent-agentkey', 'member', false], ['agent-agentown', 'member', false], ['madeadmin', 'owner', false]], file);
    assert.deepEqual(back.serverAdmins(), [], `${file}: no admin but the stand-in`);
  }
});

// --- files ---------------------------------------------------------------------------------------------------------

// What the server keeps in an environment's folder, one of each kind (and the copy's verdict).
const FILES = {
  allowed: [
    'chat.json', 'layouts.json', 'attention.json', 'facts.json', 'tags.json', 'comments/space-trip01.json', 'modules/assistant/ai-usage.json', 'modules/assistant/ai-log.jsonl',
    'images/ownerkey/player.png', 'images/site/icon.png', 'images/site/icon-dark.png', 'images/spaces/trip01.webp',
    'modules/registry.json', 'modules/settings.json', 'modules/activity.json', 'modules/announced.json', 'modules/links.json', 'modules/schedules.json', 'modules/notifications.json', 'modules/bus.json',
    'modules/todo/data/environment.json', 'modules/todo/data/space-trip01.json', 'modules/todo/trash/space-trip01.json',
    'modules/research/uploads/space-trip01/abc123.png', 'modules/research/uploads/space-trip01/abc123.json', 'modules/todo/versions/1.0.0/module.json',
    'modules/vault/library/space-trip01.json', 'modules/maps/geocode.json', 'modules/maps/image-map/castle.png',
  ],
  leftOut: [
    'secrets.key', 'modules/secrets.json', 'pre-names/a-part/app.json', 'chat-private.json', 'ai-threads.moved.json', 'ai-threads.json', LEGACY_ENVIRONMENT_RECORD, 'tmp/region-cut/x.pmtiles', 'tokens.json', 'agent-log/abcd1234/2026-11-16.jsonl', 'server-log/2026-11-29.jsonl', 'agent-records.json', 'visits.json',
    'modules/todo/data/person-ownerkey.json', 'modules/todo/trash/person-ownerkey.json', 'modules/research/uploads/person-ownerkey/abc123.png', 'modules/research/uploads/person-ownerkey/abc123.json',
    'modules/vault/library/space-trip01.shares.json', 'app.json.tmp', 'modules/maps/image-map/.upload-1a2b.part', 'modules/.staging-1-2/todo/module.json', 'modules/maps/map-tiles/x.pmtiles.part',
  ],
};
const declared = (id) => (id === 'maps' ? ['map-tiles', 'image-map'] : []);

test("every file the server keeps in an environment's folder is allowed in the copy or left out of it", () => {
  for (const name of FILES.allowed) assert.ok(ex.fileAllowed(name, declared) && !ex.fileLeftOut(name), `${name} is allowed`);
  for (const name of FILES.leftOut) assert.ok(!ex.fileAllowed(name, declared) && ex.fileLeftOut(name), `${name} is left out`);
  // A file of a kind nobody classified is on neither list, and is not in the copy.
  for (const name of ['new-thing.json', 'modules/todo/new-folder/a.json', 'modules/maps/undeclared/a.png', 'vault/trip01/abc']) {
    assert.ok(!ex.fileAllowed(name, declared), `${name} is not in the copy`);
    assert.ok(!ex.fileLeftOut(name), `${name} is not on the left-out list either, so the live guard fails on it`);
  }
  assert.equal(ex.fileAllowed('images/../secrets.key', declared), false, 'a path that climbs out');
});

test('the copy carries exactly the allowed files, app.json made from the data and the AI setting without any key', () => {
  const files = [...FILES.allowed, ...FILES.leftOut, 'new-thing.json'].map((name) => [name, Buffer.from(name === 'modules/notifications.json' ? '{"ownerkey":[]}' : name)]);
  files.push(['app.json', Buffer.from('{"secrets":{"session":"s"}}')], ['modules/assistant/ai.json', Buffer.from(JSON.stringify({ provider: 'anthropic', key: 'aesgcm$sealed' }))]);
  const out = ex.exportEntries(files, seededApp(), { declared });
  assert.deepEqual(out.map(([name]) => name).sort(), ['app.json', 'modules/assistant/ai.json', ...FILES.allowed].sort());
  assert.deepEqual(JSON.parse(out.find(([name]) => name === 'modules/assistant/ai.json')[1].toString()), { provider: 'anthropic' }, 'no key field, sealed or empty');
  assert.ok(!out.some(([name]) => name === 'modules/secrets.json'), 'the sealed values of secret settings (the AI key) are never in the copy');
  assert.ok(!out.some(([, data]) => data.toString().includes('aesgcm$')), 'no sealed value anywhere in the copy');
  assert.equal('secrets' in JSON.parse(out[0][1].toString()), false);
  // The bells, without the host's notices about a friend or a missed call; a module's own `about` of that name is not one.
  const bells = { ownerkey: [{ id: 'a', module: '$modules', about: { kind: 'friend', step: 'asked', by: 'x' } }, { id: 'b', module: '$modules', about: { kind: 'missed', by: 'x' } }, { id: 'c', module: '$modules', about: { kind: 'added' } }, { id: 'd', module: 'todo', about: { kind: 'friend' } }, { id: 'e', module: 'todo' }], odd: 'x' };
  const noticesOf = (text) => ex.exportEntries([['modules/notifications.json', Buffer.from(text)]], seededApp()).filter(([name]) => name !== 'app.json').map(([, data]) => JSON.parse(data.toString()));
  assert.deepEqual(noticesOf(JSON.stringify(bells)), [{ ownerkey: [bells.ownerkey[2], bells.ownerkey[3], bells.ownerkey[4]] }]);
  assert.deepEqual([noticesOf('not json'), noticesOf('[]')], [[], []], 'one that cannot be read is left out');
  for (const [name, data] of out) if (FILES.allowed.includes(name) && name !== 'modules/notifications.json') assert.equal(data.toString(), name, `${name} as it is`);
});

if (failed) {
  console.error(`check-environment-export: ${failed} failed`);
  process.exit(1);
}
console.log(`check-environment-export: ${n} groups OK`);
