#!/usr/bin/env node
/*
 * check-timesheets-guards.mjs -- whose hours a time entry is, as the server holds it (server/module-guards.js with the manifest's own
 * guards, the rules every data write and delete goes through): the server names the person adding it (byKey, by); a member adds
 * only in their own name, changes and deletes only their own, and can't change whose hours they are; a moderator ("Change anyone's
 * hours", manage_any) adds for someone else and changes and deletes anyone's; a guest does nothing; the stored shape is held
 * (minutes 1 to 1440, a day). Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const guards = require('../../../server/module-guards.js');
const { ModuleError } = require('../../../server/modules.js');
const raw = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
const G = guards.cleanGuards(raw.guards, raw.permissions.map((p) => p.key), ModuleError);

// Each role's rights in this module as the manifest's defaults give them.
const rights = (role) => new Set(raw.permissions.filter((p) => p.default[role]).map((p) => p.key));
const person = (key, name, role) => ({ key, name, can: (perm) => rights(role).has(perm), owner: false });
const ANA = person('u-ana', 'Ana', 'member');
const BO = person('u-bo', 'Bo', 'member');
const MOD = person('u-mo', 'Mo', 'moderator');
const GUEST = { key: null, name: 'Guest', can: (perm) => rights('guest').has(perm), owner: false };

let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const put = (who, value, before = null) => guards.checkPut(G, { key: 'time:e1', before, value, who, read: () => null });
const del = (who, before) => guards.checkDelete(G, { key: 'time:e1', before, who, read: () => null });
const ENTRY = { day: '2027-01-04', minutes: 90, note: 'Sketches', billable: false, title: 'Sketches' };
const ANAS = { ...ENTRY, byKey: 'u-ana', by: 'Ana' };

test('the manifest\'s guards read: the owner field, its name, and manage_any for someone else\'s', () => {
  const rule = G.keys.find((k) => k.key === 'time:{id}');
  assert.equal(rule.owner, 'byKey');
  assert.equal(rule.ownerName, 'by');
  assert.equal(rule.need, 'edit');
  assert.deepEqual([rule.others.change, rule.others.delete, rule.others.may], ['manage_any', 'manage_any', []]);
  assert.equal(G.clear, 'owner');
});
test('a member adds their own: the server names them, whatever the page sent as the name', () => {
  assert.deepEqual(put(ANA, ENTRY).value, { ...ENTRY, byKey: 'u-ana', by: 'Ana' });
  assert.deepEqual(put(ANA, { ...ENTRY, byKey: 'u-ana', by: 'Someone else' }).value, { ...ENTRY, byKey: 'u-ana', by: 'Ana' });
});
test('a member can\'t add hours in someone else\'s name; a moderator can', () => {
  assert.deepEqual(put(ANA, { ...ENTRY, byKey: 'u-bo', by: 'Bo' }), { status: 403, error: 'You can only add it in your own name.' });
  assert.deepEqual(put(MOD, { ...ENTRY, byKey: 'u-bo', by: 'Bo' }).value, { ...ENTRY, byKey: 'u-bo', by: 'Bo' });
});
test('a member changes their own entry, not another\'s; a moderator changes anyone\'s', () => {
  assert.deepEqual(put(ANA, { ...ANAS, minutes: 120 }, ANAS).value, { ...ANAS, minutes: 120 });
  const refused = put(BO, { ...ANAS, minutes: 600 }, ANAS);
  assert.equal(refused.status, 403);
  assert.equal(refused.error, 'Your role can\'t change what someone else added in this module.');
  assert.deepEqual(put(MOD, { ...ANAS, minutes: 60 }, ANAS).value, { ...ANAS, minutes: 60 });
});
test('whose hours they are never changes, not even by a moderator; left out, it is kept', () => {
  assert.deepEqual(put(MOD, { ...ANAS, byKey: 'u-bo' }, ANAS), { status: 403, error: 'Who added it can\'t be changed.' });
  const { byKey, by, ...bare } = ANAS;
  assert.deepEqual(put(ANA, { ...bare, minutes: 30 }, ANAS).value, { ...ANAS, minutes: 30 });
});
test('a member deletes their own entry, not another\'s; a moderator deletes anyone\'s', () => {
  assert.equal(del(ANA, ANAS), null);
  assert.deepEqual(del(BO, ANAS), { status: 403, error: 'Your role can\'t remove what someone else added in this module.' });
  assert.equal(del(MOD, ANAS), null);
});
test('a guest adds, changes and deletes nothing', () => {
  assert.equal(put(GUEST, ENTRY).status, 403);
  assert.equal(put(GUEST, ANAS, ANAS).status, 403);
  assert.equal(del(GUEST, ANAS).status, 403);
});
test('the stored shape is held: minutes 1 to 1440 and a day', () => {
  assert.equal(put(ANA, { ...ENTRY, minutes: 0 }).status, 400);
  assert.equal(put(ANA, { ...ENTRY, minutes: 1441 }).status, 400);
  assert.equal(put(ANA, { ...ENTRY, minutes: '90' }).status, 400);
  const { day, ...noDay } = ENTRY;
  assert.equal(put(ANA, noDay).status, 400);
  assert.equal(put(ANA, { ...ENTRY, billable: 'yes' }).status, 400);
});

if (!process.exitCode) console.log(`check-timesheets-guards: OK (${n} tests)`);
