#!/usr/bin/env node
/*
 * check-schedule-dialog.mjs -- Project's "Change this piece of work" window (#1252), read as source:
 *   - the order: Title, Notes, then the Planning section (Tags, Phase and the fields first; Owners, Part of, the days and Waits on after),
 *     then an issue's Comments, last of what it holds;
 *   - Done is a button in the foot (Thomas, 2026-11-28), on the left in .sdk-actions-start before Cancel and Save: Mark done, or Reopen once
 *     done, saving at once with the same save as before;
 *   - Waits on is a short control: a list of the work already chosen, a search that lists at most 8 matches, tick to add and untick to
 *     remove, and the stored `waitsOn` is still the ticked boxes;
 *   - a pulled issue's own view: "Issue #n", an Open on GitHub link, the description (`description`, plan-github-full-sync.md step 1) as plain text (textContent, never markup) above where
 *     Notes were, Kind, the days, Owners, Part of, Waits on, Phase and Notes not shown, and no sentence that says "the rest comes from"
 *     GitHub (GitHub has no days, owners or waits on);
 *   - the same markup and code give own work the full window.
 *   - the one day a pulled issue has: a **Target date** in its view (not Starts and Ends), stored as the work's `end` with `start` left as
 *     the day it was opened, empty or the opened day meaning none, a date before the opened day refused, enabled for someone who may only
 *     set the plan's own fields, never sent to GitHub;
 * No page is run here: the live part is tools/check-schedule-fields.mjs, which opens this window on own work and on a pulled issue.
 * Usage: node modules/schedule/test/check-schedule-dialog.mjs. Exits 1 on failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(dir, ...p), 'utf8');
const html = read('src', 'schedule.html');
const page = read('src', 'schedule.js');
const css = read('src', 'schedule.css');
const form = html.slice(html.indexOf('<form id="form"'), html.indexOf('</form>', html.indexOf('<form id="form"')));

let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const at = (id) => { const i = form.indexOf(`id="${id}"`); assert.ok(i >= 0, `${id} is in the form`); return i; };

await test('the window\'s order: what a person reads and changes first, the days and Waits on after', () => {
  const order = ['f-title', 'f-desc-field', 'f-notes-field', 'f-plan', 'f-tags-field', 'f-phase-field', 'f-fields', 'f-owners-field', 'f-parent-field', 'f-dates', 'f-waits-field', 'f-comments-field', 'f-links-field', 'f-by', 'f-actions'];
  const spots = order.map(at);
  assert.deepEqual([...spots].sort((a, b) => a - b), spots, order.join(' < '));
  assert.ok(at('f-kind') < at('f-title'), 'Kind (own work only) stays first');
  assert.doesNotMatch(form, /id="f-source"|id="f-readonly"/, 'no link line and no hint line in the form: the link is an icon beside the number and the hint is an information icon in the heading');
  assert.match(form, /<h3 id="editor-title"><span id="editor-title-text">[^<]*<\/span><span id="editor-open"><\/span><button class="sdk-icon-btn btn-quiet btn-small editor-info" type="button" id="editor-info" hidden><\/button><\/h3>/);
  assert.match(form, /<fieldset class="sdk-section" id="f-plan">\s*<legend class="sdk-section-title" id="f-plan-title">Planning<\/legend>/, 'how it sits in the plan is one section, with a quiet heading');
  const plan = form.slice(at('f-plan'), form.indexOf('</fieldset>', at('f-plan')));
  for (const id of ['f-tags-field', 'f-phase-field', 'f-fields', 'f-target-field', 'f-owners-field', 'f-parent-field', 'f-dates', 'f-waits-field']) assert.ok(plan.includes(`id="${id}"`), `${id} is in Planning`);
  assert.match(form, /<fieldset class="sdk-section" id="f-comments-field" hidden>\s*<legend class="sdk-section-title" id="f-comments-label">Comments<\/legend>/, 'an issue\'s comments are a section of their own');
  assert.doesNotMatch(form, /id="f-done-field"|type="checkbox"[^>]*id="f-done"|id="f-done"[^>]*type="checkbox"/, 'Done is no longer a tick box in the form');
});
await test('Done is a button in the foot, on the left, that says what it does', () => {
  const foot = form.slice(at('f-actions'));
  const start = foot.slice(foot.indexOf('<div class="sdk-actions-start">'), foot.indexOf('</div>', foot.indexOf('<div class="sdk-actions-start">')));
  assert.match(start, /<button class="btn" type="button" id="f-done" hidden>Mark done<\/button>/, 'Mark done is a secondary button in the left slot of the foot');
  assert.ok(start.includes('id="f-delete"'), 'Delete sits on the left with it');
  assert.ok(foot.indexOf('sdk-actions-start') < foot.indexOf('id="f-cancel"') && foot.indexOf('id="f-cancel"') < foot.indexOf('id="f-save"'), 'the left slot first, then Cancel and Save on the right');
  assert.match(page, /b\.textContent = on \? 'Reopen' : 'Mark done';/, 'Reopen once it is done, else Mark done');
  assert.match(page, /const can = Boolean\(ed && ed\.id && !ed\.readOnly && !ed\.fieldsOnly && kind !== 'note'\);/, 'not on a note, new work, or where Done can\'t change');
  assert.match(page, /done: shown\.kind === 'milestone' \? Boolean\(shown\.ticked\) : Boolean\(shown\.done\), newIssue: fresh \};/, 'the window\'s Done is a milestone\'s ticked, a piece of work\'s done');
  assert.match(page, /Boolean\(state\.editing && state\.editing\.done\), \$\('f-notes'\)\.value/, 'and counts in the unsaved-changes check');
  assert.match(page, /ticked: kind === 'milestone' && Boolean\(ed\.done\),/);
  assert.match(page, /const done = Boolean\(ed\.done\);/, 'a pulled issue sends the same Done as before');
  assert.match(page, /if \(e\) ed\.done = e\.kind === 'milestone' \? Boolean\(e\.ticked\) : Boolean\(e\.done\);/, 'not saved: the window\'s Done goes back to what is stored');
});
await test('the line at the foot reads plainly: no "Added by someone"', () => {
  assert.doesNotMatch(page, /Added by \$\{nameOf\(shown\.by\) \|\| 'someone'\}/);
  assert.match(page, /byName: shown\.by \? nameOf\(shown\.by\) : ''/, 'only a person\'s name; a pulled issue (added by the pull) says nothing');
  assert.match(page, /const by = ed && ed\.byName \? `Added by \$\{ed\.byName\}` : '';/);
});
await test('the description and comment boxes can be typed in when they can be saved', () => {
  assert.match(page, /\(descEditable\(\) && \$\('f-desc-field'\)\.contains\(el\)\) \|\| \(cmtAdd\(\) && \$\('f-comments-field'\)\.contains\(el\)\)/);
  assert.doesNotMatch(form, /f-desc-save/, 'the description is saved by the window\'s own Save');
});
await test('Waits on: the chosen work, a search, and at most 8 matches listed', () => {
  assert.match(form, /id="f-waits-chosen"/);
  assert.match(form, /id="f-waits-search" type="search"/);
  assert.match(form, /id="f-waits-found"/);
  assert.match(page, /const WAITS_FOUND_MAX = 8;/);
  assert.match(page, /hits\.slice\(0, WAITS_FOUND_MAX\)/);
  assert.match(page, /\$\{hits\.length\} matches: type more to narrow them\./);
  assert.match(page, /'Nothing matches\.'/);
  assert.match(page, /box\.replaceChildren\(\.\.\.others\.filter\(\(x\) => chosenIds\.has\(x\.id\)\)\.map\(\(x\) => row\(x, true\)\)\)/, 'only the chosen work is listed at the start, not every piece of work');
  assert.match(page, /if \(ev\.target\.checked\) box\.append\(el\); else if \(box\.contains\(el\)\) el\.remove\(\);/, 'tick adds, untick removes');
  assert.match(page, /waitsOn: checked\(\$\('f-waits'\)\),/, 'the stored waitsOn is still the ticked boxes');
  assert.match(page, /checked\(\$\('f-waits'\)\), \$\('f-phase'\)\.value/, 'and the unsaved-changes check still sees them');
  assert.match(page, /!Number\(\$\('f-waits'\)\.dataset\.count\)/, 'Waits on is hidden when there is nothing to wait on');
});
await test('the information icon opens and closes the sentence in the window, and the window opens with it closed', () => {
  assert.match(html, /<div class="sdk-hint" id="editor-info-text" role="status" hidden><\/div>/, 'a line in the form, hidden to begin with');
  const head = page.slice(page.indexOf('function setEditorHead'), page.indexOf('function showIssueView'));
  assert.match(head, /\$\('editor-info-text'\)\.textContent = info \|\| '';\s*hide\(\$\('editor-info-text'\), true\);/, 'each open starts with it closed');
  assert.match(head, /b\.dataset\.tip = info;/, 'the tooltip stays (it shows where a pointer can hover)');
  assert.match(head, /setAttribute\('aria-controls', 'editor-info-text'\)/);
  assert.match(head, /\$\('editor-info'\)\.addEventListener\('click', \(\) => \{\s*const open = \$\('editor-info-text'\)\.hidden;\s*hide\(\$\('editor-info-text'\), !open\);\s*\$\('editor-info'\)\.setAttribute\('aria-expanded', String\(open\)\);/, 'a click flips it and says so to a screen reader');
});
await test('the approval line is core\'s, asked for the one permission that is missing here (#1226)', () => {
  assert.match(page, /const approval = host\.util\.approvalLine\(\{ permission: 'write_out' \}\);/, 'only when write_out is what waits');
  assert.match(page, /\$\{approval \? ` \$\{approval\}` : ''\}/, 'nothing is added when the host answers an empty string');
  assert.equal((page.match(/approvalLine\(/g) || []).length, 1, 'asked once, not called twice');
  assert.doesNotMatch(page, /Ask your admin|ask your admin|approve the update/i, 'the words are the host\'s (word(), owner or admin), never typed here');
});
await test('a List row\'s title button is not .sdk-open: core\'s cover would stretch it over the whole list (#1898)', () => {
  assert.doesNotMatch(html, /sdk-open/, 'the shared .sdk-open::after is position: absolute; inset: 0, so inside a row that is not positioned it covers the nearest positioned box, every row\'s button, the last one on top');
  assert.match(html, /<button class="title" type="button" data-action="open"><span data-slot="title"><\/span><\/button>/, 'the title opens the editor by data-action, a text-sized target');
  assert.doesNotMatch(page, /sdk-open/);
});
await test('a pulled issue has its own view, not a greyed form', () => {
  assert.match(page, /const issueView = fresh \|\| \(pulled\(shown\) && isIssue\(shown\)\);/);
  assert.match(page, /const titleText = fresh \? 'New issue' : issueView \? `Issue \$\{sourceNumber\(shown\)\}`/);
  assert.match(page, /setEditorHead\(titleText, /, 'the heading: the title, the link beside the number, the information icon');
  const view = page.match(/function showIssueView\(shown, on, fresh\) \{[\s\S]*?\n  \}\n/)[0];
  assert.match(view, /\[\$\('f-kind'\)\.closest\('label'\), \$\('f-notes-field'\)\]/, 'Kind and Notes');
  for (const id of ['f-dates', 'f-owners-field', 'f-parent-field', 'f-waits-field', 'f-phase-field']) assert.ok(view.includes(`'${id}'`), `${id} is not shown for an issue`);
  assert.match(view, /open\.append\(link\); hydrate\(open\);/, 'the link is an icon in the heading, beside the number, and its icon is drawn');
  assert.match(page, /a\.dataset\.tip = `Open on \$\{e\.source\.from === 'github' \? 'GitHub' : state\.pull\.name\}`/, 'the tooltip says where it goes');
  assert.match(view, /\$\('f-desc'\)\.textContent = on \? shown\.description : '';/, 'the description (its own field, never the notes) is text, never markup');
  assert.match(view, /hide\(\$\('f-desc-field'\), !on \|\| !shown\.description\);/);
  assert.doesNotMatch(view, /shown\.notes/, 'a pulled issue\'s notes are never drawn: it has none');
  assert.doesNotMatch(view, /innerHTML|insertAdjacentHTML/);
  assert.match(page, /fitKind\(\);\n\s*showIssueView\(shown, issueView, fresh\);/, 'applied after the window\'s own hiding');
  assert.match(css, /\.desc \{[^}]*white-space: pre-wrap;[^}]*overflow-wrap: anywhere;[^}]*max-height:/, 'a long description wraps and scrolls');
  assert.doesNotMatch(css.match(/\.desc \{[^}]*\}/)[0], /#[0-9a-f]{3,6}\b|rgb\(/i, 'no colour of its own');
});
await test('what the window says about a pulled issue is true: the days, owners and waits on are not GitHub\'s', () => {
  assert.doesNotMatch(page, /The rest comes from/);
  assert.match(page, /Only the fields change here\. The title, \$\{label\('tag', \{ many: true \}\)\} and Done come from \$\{state\.pull\.name\}\./);
  assert.match(page, /: partly \? `The \$\{goesOut\(\)\.join\(', '\)\.replace\(\/, \(\[\^,\]\*\)\$\/, ' and \$1'\)\} change on \$\{state\.pull\.name\}\.\$\{state\.fields\.length \? ' The fields stay here\.' : ''\}`/);
  assert.match(page, /const goesOut = \(\) => \['title', label\('tag', \{ many: true \}\), 'Done', \.\.\.\(descEditable\(\) \? \['description'\] : \[\]\), \.\.\.\(cmtAdd\(\) \? \['comments'\] : \[\]\), \.\.\.\(descCan\(\) \? \[label\('owner', \{ many: true \}\), kindWord\('milestone'\)\] : \[\]\)\];/, 'what goes to the service is what the window can change: the description, comments, Owners and milestone too');
  assert.doesNotMatch(page, /`The title, \$\{label\('tag', \{ many: true \}\)\} and Done change on/, 'the old line, which left out the description, comments, Owners and milestone, is gone');
});
await test('what is saved for a pulled issue and for own work is unchanged', () => {
  assert.match(page, /if \(ed\.partly\) \{ await savePulled\(ed\); return; \}/);
  assert.match(page, /async function savePulled\(ed\)/);
  assert.match(page, /\$\('f-notes'\)\.value,\n\s*parent,/, 'own work still saves its notes');
  assert.match(html, /<textarea id="f-notes" name="notes" rows="3" maxlength="2000">/);
});

await test('a pulled issue shows one Target date, which is the work\'s end', () => {
  assert.ok(at('f-fields') < at('f-target-field') && at('f-target-field') < at('f-owners-field'), 'after the fields, before the days of own work');
  assert.match(form, /id="f-target-field"[^>]* hidden>/, 'hidden unless it is an issue');
  assert.match(form, /<span class="sdk-label" id="f-target-label">Target date<\/span>/);
  assert.match(page, /const targetOf = \(e\) => \(e\.end && e\.start && e\.end > e\.start \? e\.end : ''\);/, 'empty when end is the day it was opened');
  assert.match(page, /\$\('f-target'\)\.value = on && targetOf\(shown\);/);
  assert.match(page, /hide\(\$\('f-target-field'\), !on\);/);
  assert.match(page, /\$\('f-target-field'\)\.contains\(el\)/, 'enabled with the plan\'s own fields, even where Title, Done and tags are not');
  assert.match(page, /const endOf = \(e\) => \(target \? target : e\.start \|\| e\.end\);/, 'empty goes back to the day it was opened');
  assert.match(page, /return \{ \.\.\.e, fields: fieldsFromForm\(e\.fields\), auto: scKeepAuto\(e, fieldPicks\(\)\), end: endOf\(e\), \.\.\.owned \};/);
  assert.match(page, /fields: fieldsFromForm\(e\.fields\), auto: scKeepAuto\(e, fieldPicks\(\)\), end: endOf\(e\), \.\.\.owned, \.\.\.placed \}; \/\/ a tag the plan no longer lists/);
  assert.match(page, /target < was\.start\) \{ editorError\(`The target date is before the day it was opened/, 'a date before it was opened is refused');
  assert.match(page, /dates\.target = host\.ui\.datePicker\(\$\('f-target'\), \{ clearable: true \}\);/);
  assert.match(page, /\[\x27start\x27, \x27end\x27, \x27target\x27\]\) if \(dates\[k\]\)/, 'its picker is destroyed with the others');
  assert.match(page, /\$\('f-end'\)\.value, \$\('f-target'\)\.value, ownersPick/, 'and counts in the unsaved-changes check');
  assert.doesNotMatch(page, /host\.issues\.[a-z]+\([^)]*(target|end)/, 'nothing about a day goes to the issue service');
});

await test('a new issue in a followed plan opens the same issue window, empty; Save makes the issue, then sends the rest (#1899)', () => {
  assert.match(page, /const fresh = Boolean\(!id && s\.newIssue && through\(\) && host\.issues && host\.issues\.create\);/, 'only where changes go back');
  assert.match(page, /const issueView = fresh \|\| \(pulled\(shown\) && isIssue\(shown\)\);/, 'the issue view, not a second form');
  assert.match(page, /const partly = !readOnly && !fresh && pulled\(shown\);/);
  assert.match(page, /if \(ed\.newIssue\) \{ await createIssue\(ed\); return; \}/);
  assert.match(page, /made = await host\.issues\.create\(\{ title, column: ed\.column \|\| 'inbox' \}\);/, 'created in the column the + was in');
  assert.match(page, /ed\.partly = true;[\s\S]*?await savePulled\(ed\);/, 'the rest goes the way a change to an existing issue does');
  assert.match(page, /if \(fresh\) descShowText\(''\);/, 'the description box starts empty and nothing is read from GitHub');
  assert.match(page, /\{ id: 'quick', label: 'Quick add an issue \(title only\)'/, 'the title-only box is only the labelled Quick add');
  assert.match(page, /function newIssue\(columnId\) \{[^}]*openEditor\(null, \{ newIssue: true, column: columnId \}\);/, 'the column + and the bar open the window');
});

console.log(`check-schedule-dialog: ${n} tests pass`);
