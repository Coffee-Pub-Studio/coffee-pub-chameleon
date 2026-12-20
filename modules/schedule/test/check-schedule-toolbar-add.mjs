#!/usr/bin/env node
/*
 * check-schedule-toolbar-add.mjs -- the bar's + and the Sync now button in a space that follows a GitHub repository
 * (plan-github-two-way.md, plan-github-full-sync.md). The block in src/schedule.js between "adding work (begin)" and "(end)" is run as
 * written against fakes, and the places that use it are read as code:
 *   - where changes go back (canEdit, the space's write switch and write_out) the + offers one entry, work, and no milestone;
 *   - it calls the one create path the column's + uses (newIssue -> host.issues.create), with column "inbox" and the title cut by
 *     scLine(text, SC_TITLE_MAX), and draws what GitHub answered; a refusal is said with the server's sentence;
 *   - a space that only follows (write off), someone without write_out or without edit gets nothing, and an unrelated id adds nothing;
 *   - a plan that is the space's own is as it was (all three kinds, the editor);
 *   - the button reads "Sync now" where changes go back and "Pull now" where the space only follows, and does the same thing.
 * Usage: node modules/schedule/test/check-schedule-toolbar-add.mjs. Exits 1 on failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(dir, 'src', 'schedule.js'), 'utf8');
const lib = fs.readFileSync(path.join(dir, 'src', 'schedule-lib.js'), 'utf8');

let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };

const block = page.slice(page.indexOf('// ---- adding work (begin) ----'), page.indexOf('// ---- adding work (end) ----'));
assert.ok(block.length > 500, 'the block is there');
const { scLine, SC_TITLE_MAX } = new Function(`${lib}\nreturn { scLine, SC_TITLE_MAX };`)();

// A fake page: `state.pull`, the rights and a host that records what it is asked.
function world({ on = true, write = true, edit = true, writeOut = true, create, typed = 'Server: a new thing', canCreate = true } = {}) {
  const calls = { create: [], prompt: [], editor: [], remembered: [], said: [], rendered: 0 };
  const state = { pull: { on, write: on && write, name: 'GitHub' } };
  const canEdit = edit;
  const host = {
    can: (r) => (r === 'write_out' ? writeOut : true),
    ui: { prompt: async (o) => { calls.prompt.push(o); return typed; } },
    issues: canCreate ? { create: create || (async (o) => { calls.create.push(o); return { key: 'plan:gh-9', value: { title: o.title, column: o.column }, version: 3 }; }) } : {},
  };
  const pullOn = () => Boolean(state.pull.on);
  const writeOn = () => Boolean(state.pull.on && state.pull.write);
  const through = () => canEdit && writeOn() && host.can('write_out');
  const canAdd = () => canEdit && !pullOn();
  const KINDS = ['milestone', 'work', 'note'];
  const make = new Function('canAdd', 'through', 'writeOn', 'host', 'state', 'SC_KINDS', 'KIND_ICON', 'cap', 'kindWord', 'openEditor', 'scLine', 'SC_TITLE_MAX', 'SC_PREFIX', 'remember', 'render', 'sayWhy', `${block}\nreturn { ADDS, addFrom, newIssue, quickIssue, pullWord };`);
  const api = make(canAdd, through, writeOn, host, state, KINDS, { milestone: 'flag', work: 'list-check', note: 'note-sticky' }, (s) => s[0].toUpperCase() + s.slice(1),
    (k, o) => (o && o.a ? `${k === 'milestone' ? 'a' : 'a'} ${k === 'work' ? 'task' : k}` : k), (...a) => calls.editor.push(a), scLine, SC_TITLE_MAX, 'plan:',
    (...a) => calls.remembered.push(a), () => { calls.rendered += 1; }, (t) => calls.said.push(t));
  return { api, state, calls };
}

await test('where changes go back the + offers work only, as an issue', () => {
  const w = world();
  assert.deepEqual(w.api.ADDS().map((a) => a.id), ['work', 'quick']);
  assert.equal(w.api.ADDS()[0].label, 'Add an issue');
  assert.match(w.api.ADDS()[1].label, /^Quick add an issue/, 'the title-only add is labelled as quick');
});
await test('Add an issue and a column\'s + open the full issue window, empty, in that column; nothing is made yet (#1899)', () => {
  const w = world();
  w.api.addFrom({ id: 'work' });
  w.api.newIssue('now');
  assert.deepEqual(w.calls.editor, [[null, { newIssue: true, column: 'inbox' }], [null, { newIssue: true, column: 'now' }]]);
  assert.deepEqual([w.calls.prompt.length, w.calls.create.length], [0, 0]);
});
await test('Quick add creates through host.issues.create in the Inbox, with the title cut, and draws what GitHub made', async () => {
  const w = world({ typed: `  ${'x'.repeat(SC_TITLE_MAX + 40)}  ` });
  w.api.addFrom({ id: 'quick' });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(w.calls.prompt.length, 1);
  assert.equal(w.calls.prompt[0].maxLength, SC_TITLE_MAX);
  assert.equal(w.calls.prompt[0].validate('  '), 'Give it a title.');
  assert.deepEqual(w.calls.create, [{ title: 'x'.repeat(SC_TITLE_MAX), column: 'inbox' }]);
  assert.deepEqual(w.calls.remembered, [['gh-9', { title: 'x'.repeat(SC_TITLE_MAX), column: 'inbox' }, 3]]);
  assert.equal(w.calls.rendered, 1);
  assert.deepEqual(w.calls.editor, [], 'no editor opens: GitHub makes it');
});
await test('a cancelled or empty title makes nothing', async () => {
  for (const typed of [null, '   ']) {
    const w = world({ typed });
    await w.api.quickIssue('inbox');
    assert.deepEqual([w.calls.create.length, w.calls.rendered], [0, 0]);
  }
});
await test('a refusal says the server\'s sentence and draws nothing', async () => {
  const w = world({ create: async () => { throw new Error('Too many changes. Wait a moment.'); } });
  await w.api.quickIssue('inbox');
  assert.deepEqual(w.calls.said, ['Too many changes. Wait a moment.']);
  assert.equal(w.calls.rendered, 0);
  const none = world({ create: async () => { throw new Error(''); } });
  await none.api.quickIssue('inbox');
  assert.deepEqual(none.calls.said, ['GitHub did not answer. Nothing was changed; try again.']);
});
await test('the quick add takes the column it is given', async () => {
  const w = world();
  await w.api.quickIssue('now');
  assert.deepEqual(w.calls.create.map((c) => c.column), ['now']);
});
await test('a space that only follows, or someone who may not write out, is offered nothing', async () => {
  for (const o of [{ write: false }, { writeOut: false }, { edit: false }, { canCreate: false }]) {
    const w = world(o);
    assert.deepEqual(w.api.ADDS(), [], JSON.stringify(o));
    for (const id of ['work', 'quick']) w.api.addFrom({ id });
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual([w.calls.prompt.length, w.calls.create.length, w.calls.editor.length], [0, 0, 0], JSON.stringify(o));
  }
});
await test('where changes go back, a milestone or a note is not added', async () => {
  const w = world();
  for (const id of ['milestone', 'note', 'x']) w.api.addFrom({ id });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([w.calls.prompt.length, w.calls.create.length, w.calls.editor.length], [0, 0, 0]);
});
await test('a plan that is the space\'s own is as it was: all three kinds, the editor', () => {
  const w = world({ on: false });
  assert.deepEqual(w.api.ADDS().map((a) => a.id), ['milestone', 'work', 'note']);
  w.api.addFrom({ id: 'milestone' });
  assert.deepEqual(w.calls.editor, [[null, { kind: 'milestone' }]]);
  assert.equal(w.calls.prompt.length, 0);
  assert.deepEqual(world({ on: false, edit: false }).api.ADDS(), []);
});
await test('the button: Sync now where changes go back, Pull now where the space only follows', () => {
  assert.equal(world().api.pullWord(), 'Sync now');
  assert.equal(world({ write: false }).api.pullWord(), 'Pull now');
});

await test('the page: the bar, the + and the column\'s + open one issue window; the others stay refused', () => {
  assert.equal((page.match(/host\.issues\.create\(/g) || []).length, 2, 'two create calls: Quick add and the issue window\'s Save');
  assert.match(page, /if \(ed\.newIssue\) \{ await createIssue\(ed\); return; \}/, 'Save makes the issue, then sends the rest as a change to an existing one');
  assert.match(page, /await savePulled\(ed\);/, 'the rest goes the existing issue\'s way: no second form');
  assert.match(page, /host\.on\('add', addFrom\);/);
  assert.match(page, /onAdd: \(columnId\) => \{ if \(pullOn\(\)\) newIssue\(columnId\);/, 'the column + calls newIssue');
  assert.match(page, /const canAdd = \(\) => canEdit && !pullOn\(\);/, 'milestones, the empty state, Import add and the List and Timeline adds stay behind canAdd');
  assert.match(page, /if \(pullOn\(\) && \(name\.startsWith\('add'\)/, 'the agent\'s addWork stays refused');
  assert.match(page, /id: 'plan-pull', icon: 'rotate', label: pulling \? \(writeOn\(\) \? 'Syncing' : 'Pulling'\) : pullWord\(\)/, 'the button is drawn with pullWord');
  assert.match(page, /if \(e\.id === 'plan-pull'\) \{ pullNow\(\); return; \}/, 'the same action either way');
  assert.match(page, /takePull\(await host\.issues\.pullNow\(\)\)/, 'the action pulls, and pushes nothing');
});

if (!process.exitCode) console.log(`check-schedule-toolbar-add: ${n} tests pass`);
