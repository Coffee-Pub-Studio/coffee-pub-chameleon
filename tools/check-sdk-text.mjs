#!/usr/bin/env node
/*
 * check-sdk-text.mjs -- the SDK's search matcher (host.util.text, public/sdk/host.js; issue #1323) and the rule that a bundled module
 * does not carry its own copy of it:
 *   - matchAll: every word typed must be found, in any case, with extra spaces; an empty query matches all; the length cap (80 by
 *     default, `max` to change it); `#12` against `12` with `hashNumber`; numbers are searched; nullish fields are skipped;
 *   - words: the words typed, lower-cased, capped, a lone # dropped with hashNumber;
 *   - ranges: where the words typed stand in one text (for a find bar, host.ui.findBar): together, in order, any case, any white
 *     space between, never a pattern, never overlapping, capped;
 *   - no module under modules/<id>/src splits a typed query into words and lower-cases it itself;
 *   - host.util.approvalLine (the shared "this update waits for an approval" line): empty until something waits; the owner-or-admin
 *     wording for an owner or the admin and "Ask an owner or the admin ..." for anyone else; { permission } says it only when that
 *     key is among module.pendingPermissions.
 * Usage: node tools/check-sdk-text.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sdk = fs.readFileSync(path.join(ROOT, 'public', 'sdk', 'host.js'), 'utf8');
const win = { addEventListener() {}, location: { search: '' } };
win.parent = win;
new Function('window', 'document', sdk)(win, { createElement: (tag) => ({ tag }) });
const made = win.createHost({ call: async () => ({}), root: { appendChild() {} }, rootElement: {} });
const text = made.host.util.text;

// host.screen on a stand-in window with no navigator and no matchMedia (as the module checks use): the neutral facts, never a throw
// (#1858: screenFacts read win.navigator.standalone and crashed check-travel).
assert.deepEqual({ ...made.host.screen, on: undefined, oneRow: undefined }, { width: 'wide', touch: false, hover: true, installed: false, orientation: 'portrait', on: undefined, oneRow: undefined }, 'host.screen on a window with no navigator or matchMedia reads wide, no touch, not installed');

// A module's own word-splitting matcher: in a few lines, a split on whitespace, a lower-case, and a search, filter or query word.
const OWN_MATCHER = /split\(\s*\/\\s\+\/\s*\)/;
export function ownMatcherLines(src) {
  const lines = src.split('\n');
  const hits = [];
  lines.forEach((line, i) => {
    if (!OWN_MATCHER.test(line)) return;
    const near = lines.slice(Math.max(0, i - 2), i + 3).join('\n');
    if (/toLowerCase\(\)|toLocaleLowerCase\(/.test(near) && /search|query|filter|\bq\b/i.test(near)) hits.push(i + 1);
  });
  return hits;
}

let passed = 0;
const fails = [];
function test(name, fn) { try { fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } }

test('the helper is on host.util and frozen', () => {
  assert.equal(typeof text.matchAll, 'function');
  assert.equal(typeof text.words, 'function');
  assert.ok(Object.isFrozen(text));
});
test('every word must be found, in any case', () => {
  const f = ['Quiet hotel', 'near the Station'];
  assert.equal(text.matchAll('hotel', f), true);
  assert.equal(text.matchAll('QUIET station', f), true);
  assert.equal(text.matchAll('hotel airport', f), false, 'one word missing');
  assert.equal(text.matchAll('tel', f), true, 'a word is found inside text');
  assert.equal(text.matchAll('station quiet', f), true, 'order does not matter');
});
test('extra spaces and an empty query', () => {
  assert.equal(text.matchAll('  hotel   quiet  ', ['Quiet hotel']), true);
  assert.equal(text.matchAll('', ['x']), true);
  assert.equal(text.matchAll('   ', ['x']), true);
  assert.equal(text.matchAll(null, []), true);
  assert.equal(text.matchAll(undefined, null), true);
  assert.equal(text.matchAll('a', []), false);
});
test('the length cap', () => {
  assert.equal(text.matchAll('x'.repeat(200), [`${'x'.repeat(80)}y`]), true, 'only 80 characters are read');
  assert.equal(text.words('x'.repeat(200)).join('').length, 80);
  assert.equal(text.words('x'.repeat(200), { max: 10 }).join('').length, 10);
  assert.equal(text.matchAll(`${'a'.repeat(80)} zzz`, ['a'.repeat(80)]), true, 'the words past the cap are not read');
});
test('#12 against 12', () => {
  const o = { hashNumber: true };
  assert.equal(text.matchAll('#12', ['Fix it', 12], o), true);
  assert.equal(text.matchAll('#12', ['Fix it', '12'], o), true);
  assert.equal(text.matchAll('#12', ['Fix it', '#12'], o), true);
  assert.equal(text.matchAll('#1', ['Fix it', 12], o), false, 'exactly that number');
  assert.equal(text.matchAll('#12', ['Fix issue 123', 123], o), false);
  assert.equal(text.matchAll('#12', ['Fix issue 12 now'], o), false, 'not inside a longer field');
  assert.equal(text.matchAll('12', ['Fix it', 123], o), true, 'a plain number is found anywhere');
  assert.equal(text.matchAll('fix #12', ['Fix it', 12], o), true, 'with other words');
  assert.equal(text.matchAll('#12', ['x', 12]), false, 'without hashNumber # is just a character');
  assert.equal(text.matchAll('#', ['x'], o), true, 'a lone # is no word');
  assert.deepEqual(text.words('# a #', o), ['a']);
  assert.deepEqual(text.words('# a'), ['#', 'a']);
});
test('numbers and nullish fields', () => {
  assert.equal(text.matchAll('42', [42]), true);
  assert.equal(text.matchAll('0', [0]), true);
  assert.equal(text.matchAll('hotel', [null, undefined, 'Hotel', NaN]), true);
  assert.equal(text.matchAll('null', [null]), false);
  assert.equal(text.matchAll('undefined', [undefined]), false);
  assert.equal(text.matchAll('nan', [NaN]), false);
  assert.equal(text.matchAll('hotel', 'Hotel'), true, 'one string is one field');
  assert.equal(text.matchAll('a b', ['a', 'b']), true, 'words may sit in different fields');
});
test('ranges: where the words stand in a text', () => {
  assert.equal(typeof text.ranges, 'function');
  assert.deepEqual(text.ranges('cat', 'The cat and the CAT.'), [{ start: 4, end: 7 }, { start: 16, end: 19 }], 'any case, in reading order');
  assert.deepEqual(text.ranges('the  cat', 'The\ncat, the cat'), [{ start: 0, end: 7 }, { start: 9, end: 16 }], 'the words together, any white space between');
  assert.deepEqual(text.ranges('cat the', 'the cat'), [], 'in the order typed');
  assert.deepEqual(text.ranges('aa', 'aaaa'), [{ start: 0, end: 2 }, { start: 2, end: 4 }], 'never overlapping');
  assert.deepEqual(text.ranges('a.c (x) [y] $1 ^ * + ? | \\', 'a.c (x) [y] $1 ^ * + ? | \\ abc'), [{ start: 0, end: 26 }], 'what was typed is text, never a pattern');
  assert.deepEqual(text.ranges('', 'x'), []);
  assert.deepEqual(text.ranges('   ', 'x'), []);
  assert.deepEqual(text.ranges('x', ''), []);
  assert.deepEqual(text.ranges('x', null), []);
  assert.deepEqual(text.ranges(null, 'x'), []);
  assert.equal(text.ranges('a', 'a'.repeat(5000)).length, 1000, 'at most 1000 places');
  assert.equal(text.ranges('a', 'aaaa', { limit: 2 }).length, 2);
  assert.deepEqual(text.ranges('é', 'CAFÉ café'), [{ start: 3, end: 4 }, { start: 8, end: 9 }]);
  assert.deepEqual(text.ranges('😀', 'a 😀 b'), [{ start: 2, end: 4 }], 'places count as the text\'s own string does');
  assert.equal(text.ranges('x'.repeat(200), 'x'.repeat(80)).length, 1, 'only 80 characters of the words are read');
});
test('the detector sees a module\'s own matcher', () => {
  assert.equal(ownMatcherLines("const words = String(q || '').toLowerCase().split(/\\s+/).filter(Boolean);").length, 1);
  assert.equal(ownMatcherLines("const parts = name.split(/\\s+/);").length, 0);
});
test('no bundled module carries its own search matcher', () => {
  const found = [];
  for (const id of fs.readdirSync(path.join(ROOT, 'modules'))) {
    const src = path.join(ROOT, 'modules', id, 'src');
    if (!fs.existsSync(src)) continue;
    for (const f of fs.readdirSync(src, { recursive: true })) {
      if (!/\.(js|mjs)$/.test(f)) continue;
      const lines = ownMatcherLines(fs.readFileSync(path.join(src, f), 'utf8'));
      if (lines.length) found.push(`modules/${id}/src/${f}:${lines.join(',')}`);
    }
  }
  assert.deepEqual(found, [], `use host.util.text.matchAll instead: ${found.join(' ')}`);
});

// host.util.approvalLine, with the hello a frame would answer (module.needsApproval, module.pendingPermissions, user.role).
async function approvalHost(role, module) {
  const { host } = win.createHost({ call: async (name) => (name === 'hello' ? { user: { key: 'u', name: 'U', role }, module: { id: 'planner', name: 'Planner', ...module } } : {}), root: { appendChild() {} }, rootElement: {} });
  await host.ready();
  return host.util.approvalLine;
}
const WAITING = { needsApproval: true, pendingPermissions: ['plan.edit'] };
const ASK = 'Ask an owner or the admin to approve the update to Planner in Manage > Modules.';
const APPROVE = 'Approve the update to Planner in Manage > Modules.';
for (const [name, fn] of [
  ['approvalLine is empty before ready and when nothing waits', async () => {
    const early = win.createHost({ call: () => new Promise(() => {}), root: { appendChild() {} }, rootElement: {} }).host.util.approvalLine;
    assert.equal(early(), '');
    assert.equal((await approvalHost('member', { needsApproval: false, pendingPermissions: [] }))(), '');
    assert.equal((await approvalHost('member', { needsApproval: false, pendingPermissions: ['plan.edit'] }))({ permission: 'plan.edit' }), '', 'a key alone is not a wait');
  }],
  ['approvalLine with no argument says it for anyone waiting', async () => {
    assert.equal((await approvalHost('member', WAITING))(), ASK);
    assert.equal((await approvalHost('guest', WAITING))(), ASK);
    assert.equal((await approvalHost('moderator', WAITING))(), ASK, 'a moderator cannot approve');
    assert.equal((await approvalHost('owner', WAITING))(), APPROVE);
    assert.equal((await approvalHost('admin', WAITING))(), APPROVE);
  }],
  ['approvalLine { permission } says it only for a waiting key', async () => {
    const asMember = await approvalHost('member', WAITING);
    assert.equal(asMember({ permission: 'plan.edit' }), ASK);
    assert.equal(asMember({ permission: 'plan.other' }), '');
    assert.equal(asMember({}), ASK, 'no permission named: as with no argument');
    assert.equal((await approvalHost('owner', WAITING))({ permission: 'plan.edit' }), APPROVE);
    assert.equal((await approvalHost('owner', WAITING))({ permission: 'plan.other' }), '');
    assert.equal((await approvalHost('member', { needsApproval: true }))({ permission: 'plan.edit' }), '', 'no list: nothing is known to wait');
    assert.equal((await approvalHost('member', { needsApproval: true, pendingPermissions: [] }))({ permission: 'plan.edit' }), '');
  }],
]) {
  try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); }
}

if (fails.length) {
  console.error(`check-sdk-text: ${fails.length} failed`);
  for (const f of fails) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`check-sdk-text: ${passed} tests passed`);
