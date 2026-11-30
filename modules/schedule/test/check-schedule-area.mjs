#!/usr/bin/env node
/*
 * check-schedule-area.mjs -- Area from the title prefix on pulled work, run in Node:
 *   - the prefix is the text before the first colon (one or two plain words, at most 24 characters); no colon, a long prefix, a sentence
 *     or a link gives none;
 *   - with no Area field the plan gets one (virtual) with a choice for each prefix, slugged, label as written, within the caps;
 *   - an existing Area field (any case of its label) is matched case-insensitively on choice labels and gets no new choices;
 *   - work with an Area of its own keeps it; a retitled issue follows its new prefix; scValue never stores a derived choice.
 * No page, no host, no network. Usage: node modules/schedule/test/check-schedule-area.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const L = new Function(`${fs.readFileSync(path.join(dir, 'src', 'schedule-lib.js'), 'utf8')}\nreturn { scClean, scValue, scAreaPrefix, scAreaFields, scAreaApply, scBoardRows };`)();

let passed = 0;
const fails = [];
function test(name, fn) { try { fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } }
const issue = (n, title, fields) => L.scClean(`gh-${n}`, { kind: 'work', title, source: { from: 'github', repo: 'a/b', number: n, url: 'https://x/1', updated: '2026-01-01' }, ...(fields ? { fields } : {}) });

test('prefix rules', () => {
  assert.equal(L.scAreaPrefix('Whiteboard: Dot-voting on notes'), 'Whiteboard');
  assert.equal(L.scAreaPrefix('  To-do : x'), 'To-do');
  assert.equal(L.scAreaPrefix('Design System: x'), 'Design System');
  for (const t of ['No colon here', 'Something rather long that goes past the limit: x', 'It is a whole sentence now: x', 'See http://x.y', ': x', 'Fix, then: x', 'Why?: x']) assert.equal(L.scAreaPrefix(t), '', t);
});
test('a field is made from the prefixes', () => {
  const bases = [issue(1, 'Whiteboard: a'), issue(2, 'whiteboard: b'), issue(3, 'Settings: c'), issue(4, 'no prefix')];
  const r = L.scAreaFields([], bases);
  assert.equal(r.field.virtual, true);
  assert.deepEqual(r.field.options, [{ id: 'whiteboard', label: 'Whiteboard' }, { id: 'settings', label: 'Settings' }]);
  const got = bases.map((e) => L.scAreaApply(e, r.field).fields.area || '');
  assert.deepEqual(got, ['whiteboard', 'whiteboard', 'settings', '']);
  assert.deepEqual(L.scBoardRows(bases.map((e) => L.scAreaApply(e, r.field)), 'field:area', [], () => '', '', r.fields).rows.map((x) => x.label), ['Whiteboard', 'Settings']);
});
test('own work (not pulled) gets none; none made when no prefix', () => {
  const own = L.scClean('a', { kind: 'work', title: 'Core: x' });
  assert.equal(L.scAreaFields([], [own, issue(1, 'plain')]).field, null);
});
test('an existing Area field is matched, not extended', () => {
  const area = { id: 'area', label: 'Area', options: [{ id: 'core', label: 'Core' }], order: 0 };
  const r = L.scAreaFields([area], [issue(1, 'CORE: a'), issue(2, 'Other: b')]);
  assert.equal(r.field, area);
  assert.equal(L.scAreaApply(issue(1, 'CORE: a'), area).fields.area, 'core');
  assert.equal(L.scAreaApply(issue(2, 'Other: b'), area).fields.area, undefined);
});
test('a hand-set Area is kept; a retitle follows; nothing derived is stored', () => {
  const field = { id: 'area', label: 'Area', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], order: 0 };
  const hand = issue(1, 'B: x', { area: 'a' });
  assert.equal(L.scAreaApply(hand, field).fields.area, 'a');
  const e = issue(2, 'A: x');
  const shown = L.scAreaApply(e, field);
  assert.equal(shown.fields.area, 'a');
  assert.equal(L.scValue(shown).fields, undefined);
  assert.equal(L.scAreaApply({ ...e, title: 'B: x' }, field).fields.area, 'b');
  assert.equal(L.scValue(L.scAreaApply(hand, field)).fields.area, 'a');
});
test('caps: 30 choices, and 8 fields', () => {
  const many = Array.from({ length: 35 }, (_, i) => issue(i, `Area${String.fromCharCode(97 + (i % 26))}${i >= 26 ? 'z' : ''}: x`));
  const r = L.scAreaFields([], many);
  assert.equal(r.field.options.length, 30);
  assert.equal(r.capped, true);
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: `f${String.fromCharCode(97 + i)}`, label: `F${i}`, options: [], order: i }));
  const full = L.scAreaFields(eight, [issue(1, 'Core: x')]);
  assert.equal(full.field, null);
  assert.equal(full.capped, true);
});

if (fails.length) { console.error(fails.join('\n')); console.error(`check-schedule-area: ${fails.length} failed, ${passed} passed`); process.exit(1); }
console.log(`check-schedule-area: ${passed} passed`);
