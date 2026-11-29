#!/usr/bin/env node
/*
 * check-issue-service.mjs -- going to GitHub from Profile and from a module's settings (public/issue-service.js).
 *
 * GitHub's page refuses to be framed, so a framed Chameleon must not navigate itself there. In this process, with fake window
 * objects (no browser, no server): the top window goes there in place; a framed one opens a new tab cut off from this page (open() never given the noopener feature, which hides a blocked tab) and does not
 * navigate itself, and says to finish there and come back; a blocked new tab falls back to a link that opens in a new tab with
 * noopener; coming back (focus, or the tab shown again) calls onReturn once and only once, and a few minutes later it stops
 * listening. Also that both pages use the helper and neither navigates to GitHub with location.assign any more.
 *
 * Not checked here: a real frame in a browser (seen once by hand in headless Chromium, not in this check).
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { goToIssueService } from '../public/issue-service.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { console.error(`check-issue-service: ${name}: ${err.stack || err.message}`); process.exit(1); } };

function fake({ framed, blocked = false }) {
  const w = { assigned: [], opened: [], on: {}, timers: [], removed: [] };
  w.top = framed ? {} : w;
  w.location = { assign: (u) => w.assigned.push(u) };
  w.tab = { opener: 'page' };
  w.open = (...a) => { w.opened.push(a); return blocked ? null : w.tab; };
  w.addEventListener = (t, f) => { w.on[t] = f; };
  w.removeEventListener = (t) => { w.removed.push(t); delete w.on[t]; };
  w.setTimeout = (f) => { w.timers.push(f); return w.timers.length; };
  w.clearTimeout = () => {};
  const doc = { visibilityState: 'visible', on: {}, createElement: () => ({ children: [] }), addEventListener: (t, f) => { doc.on[t] = f; }, removeEventListener: (t) => { delete doc.on[t]; } };
  w.document = doc;
  const status = { textContent: '', appended: [], classList: { remove() {} }, appendChild(a) { status.appended.push(a); } };
  return { w, doc, status };
}

test('the top window goes there in place', () => {
  const { w, status } = fake({ framed: false });
  assert.equal(goToIssueService('https://github.com/x', { status, win: w }), 'here');
  assert.deepEqual(w.assigned, ['https://github.com/x']);
  assert.equal(w.opened.length, 0);
});

test('a framed window opens a new tab, cut off from the page (opener null), and does not navigate itself', () => {
  const { w, status } = fake({ framed: true });
  assert.equal(goToIssueService('https://github.com/x', { status, win: w }), 'tab');
  assert.deepEqual(w.opened, [['https://github.com/x', '_blank']]);
  assert.equal(w.tab.opener, null);
  assert.equal(w.assigned.length, 0);
  assert.equal(status.textContent, 'Finish in the new tab, then come back and reload this page.');
});

test('a blocked new tab falls back to a link', () => {
  const { w, status } = fake({ framed: true, blocked: true });
  assert.equal(goToIssueService('https://github.com/x', { status, win: w }), 'link');
  assert.equal(w.assigned.length, 0);
  const a = status.appended[0];
  assert.equal(a.href, 'https://github.com/x');
  assert.equal(a.target, '_blank');
  assert.equal(a.rel, 'noopener');
});

test('coming back calls onReturn once; a hidden page does not count; the wait ends', () => {
  const { w, doc, status } = fake({ framed: true });
  let called = 0;
  goToIssueService('https://github.com/x', { status, win: w, onReturn: () => { called += 1; } });
  doc.visibilityState = 'hidden';
  doc.on.visibilitychange();
  assert.equal(called, 0);
  doc.visibilityState = 'visible';
  w.on.focus();
  assert.equal(called, 1);
  assert.equal(w.on.focus, undefined);
  assert.equal(doc.on.visibilitychange, undefined);
  const b = fake({ framed: true });
  goToIssueService('https://github.com/x', { win: b.w, onReturn: () => { called += 1; } });
  b.w.timers[0]();
  assert.equal(b.w.on.focus, undefined);
  assert.equal(called, 1);
});

test('no onReturn when not framed or blocked', () => {
  for (const o of [{ framed: false }, { framed: true, blocked: true }]) {
    const { w, doc, status } = fake(o);
    goToIssueService('https://github.com/x', { status, win: w, onReturn: () => assert.fail('called') });
    assert.equal(w.on.focus, undefined);
    assert.equal(doc.on.visibilitychange, undefined);
  }
});

test('both pages use the helper and do not assign the address themselves', () => {
  for (const f of ['public/profile.js', 'public/module-settings.js']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(src, /from '\/issue-service\.js'/, f);
    assert.match(src, /goToIssueService\(url/, f);
    assert.doesNotMatch(src, /location\.assign\(url\)/, f);
  }
});

console.log(`check-issue-service: ok (${n} tests)`);
