// The Dashboard stays current without polling (documentation/plans/plan-project-dashboard.md, "Live", decision 9; step 7). The channel
// is the one core already has: the modules' event stream (GET /api/modules/stream, public/module-stream.js, joined with
// module-host.js's joinStream). It says `change` (one key) and `changes` (many at once) for every write to a module's data, only to a
// viewer who may read that module in that space, each with `scope: 'space'` and the `spaceId`. Nothing here opens a stream or a timer
// of its own beyond the wait before one read: this file only decides what a message means and when to read again, so a check can run it
// without a browser (check-space-dashboard-live).
//
// One place decides when the page is read again: FRESH_MS (no read younger than this is asked for, however it comes: coming
// into view, a nudge) and BACK_MS (back in view after longer than this).

export const FRESH_MS = 5000; // decision 9's pace: the Dashboard reads at most this often
export const BACK_MS = 60000; // the window back in view after longer than this: read again
export const SETTLE_MS = 1500; // the wait after the last nudge, so a burst of changes is one read

// A read made at `readAt` is old enough to be asked for again at `now`.
export const readDue = (readAt, now, ms = FRESH_MS) => now - readAt > ms;

// How many changes a stream message says for `spaceId`: 0 when it is not a data change in that space (a message for another space or
// for the page's own view, a person's own data, a live message, a schedule, a settings change ...).
export function changeCount(type, data, spaceId) {
  if (!spaceId || !data || typeof data !== 'object' || data.scope !== 'space' || data.spaceId !== spaceId || data.view === 'page') return 0;
  if (type === 'change') return 1;
  if (type === 'changes') return Array.isArray(data.changes) && data.changes.length ? data.changes.length : 1; // a big batch comes without its changes
  return 0;
}

// The polite line for what a read found: "1 new change", "3 new changes".
export const newChangesWords = (n) => `${n} new ${n === 1 ? 'change' : 'changes'}`;

// The nudge. `join(spaceId, fn)` follows the stream and answers its stop function. `read(count)` is called when the Dashboard should read
// again, with how many changes came since the last read. `readAt()` is when the last read was made. `visible()` is whether the tab is
// shown. Messages that come while the tab is hidden are counted and read once it is shown again (`wake()`).
export function createNudge({ join, read, readAt = () => 0, visible = () => true, now = () => Date.now(), schedule = (fn, ms) => setTimeout(fn, ms), cancel = (t) => clearTimeout(t) }) {
  let stop = null;
  let spaceId = '';
  let timer = null;
  let pending = 0;
  const clear = () => { if (timer !== null) cancel(timer); timer = null; };
  function fire() {
    timer = null;
    if (!stop) return;
    if (!visible()) return; // wake() takes it up when the tab is shown
    const n = pending;
    pending = 0;
    if (n > 0) read(n);
  }
  // The wait: SETTLE_MS after the last message, and never so soon that the read would be younger than FRESH_MS.
  function arm() {
    clear();
    if (!stop || !pending || !visible()) return;
    timer = schedule(fire, Math.max(SETTLE_MS, readAt() + FRESH_MS - now()));
  }
  function start(id) {
    if (stop && spaceId === id) return;
    end();
    spaceId = id;
    pending = 0;
    stop = join(id, (type, data) => {
      const n = changeCount(type, data, spaceId);
      if (!n) return;
      pending += n;
      arm();
    }) || (() => {});
  }
  function end() {
    clear();
    pending = 0;
    if (stop) stop();
    stop = null;
    spaceId = '';
  }
  return { start, end, wake: arm, get pending() { return pending; }, get on() { return Boolean(stop); } };
}
