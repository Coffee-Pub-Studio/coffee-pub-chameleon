#!/usr/bin/env node
/*
 * check-space-dashboard-live.mjs -- the Dashboard's live nudge (documentation/plans/plan-project-dashboard.md, "Live", step 7), the
 * parts that need no browser: public/space-dashboard-live.js run against a stand-in stream and clock.
 *   - changeCount: only `change` / `changes` for this space with scope 'space' count; another space, the page's view, a person's own
 *     data, live and schedule messages are 0; a batch counts its changes, a big one (no list) counts one.
 *   - createNudge: a burst is one read after the settle; never sooner than FRESH_MS after the last read; nothing is read while the
 *     tab is hidden, and wake() reads once it is shown; end() stops following and cancels the wait; start() for another space
 *     follows that one only; messages for another space are not counted.
 *   - the page follows the one channel: space-dashboard.js joins only through `join` and holds no timer of its own (no setInterval,
 *     no EventSource, no fetch of its own).
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const live = await import(pathToFileURL(path.join(ROOT, 'public/space-dashboard-live.js')).href);
const { changeCount, createNudge, newChangesWords, readDue, FRESH_MS, SETTLE_MS, BACK_MS } = live;

// ---- changeCount
const here = { scope: 'space', spaceId: 's1' };
assert.equal(changeCount('change', { ...here, module: 'todo' }, 's1'), 1);
assert.equal(changeCount('changes', { ...here, changes: [{}, {}, {}] }, 's1'), 3);
assert.equal(changeCount('changes', { ...here, reload: true, changes: [] }, 's1'), 1);
assert.equal(changeCount('change', { ...here }, 's2'), 0, 'another space');
assert.equal(changeCount('change', { scope: 'spaces', spaceId: 's1' }, 's1'), 0, 'the page view');
assert.equal(changeCount('change', { ...here, view: 'page' }, 's1'), 0);
assert.equal(changeCount('change', { scope: 'person', spaceId: null }, 's1'), 0, 'own data');
for (const t of ['live', 'schedule', 'ready', 'links', 'bus', 'settings', 'joined']) assert.equal(changeCount(t, here, 's1'), 0, t);
assert.equal(changeCount('change', null, 's1'), 0);
assert.equal(changeCount('change', here, ''), 0);
assert.equal(newChangesWords(1), '1 new change');
assert.equal(newChangesWords(3), '3 new changes');
assert.equal(readDue(1000, 1000 + FRESH_MS), false);
assert.equal(readDue(1000, 1001 + FRESH_MS), true);
assert.ok(BACK_MS > FRESH_MS && SETTLE_MS < FRESH_MS);

// ---- createNudge on a stand-in clock and stream
function rig({ visible = true } = {}) {
  const r = { t: 100000, readAt: 0, visible, reads: [], timers: new Map(), n: 0, fns: null, joined: [], stopped: 0 };
  r.nudge = createNudge({
    join: (id, fn) => { r.joined.push(id); r.fns = fn; return () => { r.stopped += 1; }; },
    read: (c) => { r.reads.push(c); r.readAt = r.t; },
    readAt: () => r.readAt,
    visible: () => r.visible,
    now: () => r.t,
    schedule: (fn, ms) => { const k = ++r.n; r.timers.set(k, { fn, at: r.t + ms }); return k; },
    cancel: (k) => r.timers.delete(k),
  });
  r.advance = (ms) => {
    const to = r.t + ms;
    for (;;) {
      const due = [...r.timers.entries()].filter(([, v]) => v.at <= to).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      r.t = due[1].at;
      r.timers.delete(due[0]);
      due[1].fn();
    }
    r.t = to;
  };
  return r;
}

{ // a burst is one read, after the settle; the count adds up
  const r = rig();
  r.nudge.start('s1');
  r.fns('change', { ...here });
  r.advance(500);
  r.fns('changes', { ...here, changes: [{}, {}] });
  r.advance(SETTLE_MS - 1);
  assert.deepEqual(r.reads, [], 'not yet: the settle restarts with each message');
  r.advance(1);
  assert.deepEqual(r.reads, [3], 'one read for the burst, with its count');
}
{ // never sooner than FRESH_MS after the last read
  const r = rig();
  r.nudge.start('s1');
  r.readAt = r.t; // a read just made
  r.fns('change', { ...here });
  r.advance(SETTLE_MS + 10);
  assert.deepEqual(r.reads, [], 'too young to read again');
  r.advance(FRESH_MS);
  assert.deepEqual(r.reads, [1]);
}
{ // another space's messages are not counted
  const r = rig();
  r.nudge.start('s1');
  r.fns('change', { scope: 'space', spaceId: 's2' });
  r.advance(60000);
  assert.deepEqual(r.reads, []);
}
{ // hidden tab: nothing is read; wake() reads once it is shown
  const r = rig({ visible: false });
  r.nudge.start('s1');
  r.fns('change', { ...here });
  r.advance(60000);
  assert.deepEqual(r.reads, [], 'hidden');
  assert.equal(r.nudge.pending, 1);
  r.visible = true;
  r.nudge.wake();
  r.advance(SETTLE_MS);
  assert.deepEqual(r.reads, [1]);
  assert.equal(r.nudge.pending, 0);
}
{ // end() stops following and cancels the wait; start() again follows a new stream
  const r = rig();
  r.nudge.start('s1');
  r.nudge.start('s1');
  assert.deepEqual(r.joined, ['s1'], 'the same space is not joined twice');
  r.fns('change', { ...here });
  r.nudge.end();
  assert.equal(r.stopped, 1);
  assert.equal(r.timers.size, 0);
  r.advance(60000);
  assert.deepEqual(r.reads, []);
  r.nudge.start('s2');
  r.fns('change', { scope: 'space', spaceId: 's1' });
  r.advance(60000);
  assert.deepEqual(r.reads, [], 'only the space followed');
  r.fns('change', { scope: 'space', spaceId: 's2' });
  r.advance(60000);
  assert.deepEqual(r.reads, [1]);
}

// ---- the page uses that one channel and no timer of its own
const page = fs.readFileSync(path.join(ROOT, 'public/space-dashboard.js'), 'utf8').replace(/\/\/.*$/gm, '');
assert.match(page, /createNudge/);
assert.doesNotMatch(page, /setInterval|EventSource|fetch\(/, 'no polling, no second channel');
assert.match(page, /nudge\.start\(id\)/);
assert.match(page, /nudge\.end\(\)/);
const pieces = fs.readFileSync(path.join(ROOT, 'public/space-dashboard-pieces.js'), 'utf8');
assert.match(pieces, /sdk-dash-stale/);
assert.match(pieces, /activityRefresh/);
const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
assert.match(space, /join: \(spaceId, fn\) => joinStream\(spaceId, null, fn\)/);

console.log('check-space-dashboard-live: ok');
