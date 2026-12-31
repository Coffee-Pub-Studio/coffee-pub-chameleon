// The Dashboard in a project (documentation/plans/plan-project-dashboard.md, step 5, "The page in a project and the landing"): the
// page that takes the canvas's place when a person enters a project (decision 2), and whenever they pick the Dashboard row in the left
// column. The call column and the chat stay as on every workspace. This file reads and draws it; public/space.js owns when it shows
// (showDashboard, hideDashboard) and what each press does (`onOpen`). The drawing is public/space-dashboard-pieces.js's, the styles the
// dashboard block of public/sdk/system.css: nothing here draws a part by hand.
//
// The read: GET /api/spaces/:id/dashboard?tz=<zone> (server/space-dashboard.js). It is read when the Dashboard first shows for a space
// (the skeletons first), and again when it comes into view later (from a workspace, a module, Home's links) and when the window comes
// back into view after more than a minute (the drawn page stays until the answer comes). While it is shown it also reads again when a
// change is made in the space (step 7, public/space-dashboard-live.js: the modules' event stream, no timer, no polling), once after a short
// settle and never more often than every 5 seconds; the page is redrawn in place (scroll, folds and the keyboard stay, and nothing is
// drawn when the answer is the same), and Activity is refreshed only when the person has not paged it.
// The first read of a visit waits for the entry mark (`entry`, POST /api/today/seen { space }) to reach the server, so a first visit is
// never read as a repeat (decision 14: "since" is the moment the person last left).
//
// States: loading (the skeleton cards, a fixed height), an error (the head, one line with Retry, and the module doors from Home's read
// when it has them), the page. One polite line says "N need you" when the You count changes and "New changes" when Since you left grows,
// never on the first read (plan, "Keyboard and screen reader").
import { api } from '/brand.js';
import { paintSpaceTone } from '/space-card.js';
import { FRESH_MS, BACK_MS, readDue, createNudge, newChangesWords } from '/space-dashboard-live.js';
import { HEAD_FACES, drawDash, foldOpen, drawDashHead, drawDashLoading, drawDashError, drawTail, layoutDash, pageBurndown } from '/space-dashboard-pieces.js';

const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

// `box`: the element the page is drawn in (space.html #space-dashboard). `space()`: { id, name, tone, icon, spaceWord } of the project
// shown. `onOpen(target, event)`: a press (space-dashboard-pieces.js's targets). `workspaceName(id)`, `iconClasses(name)`: as the pieces
// take them, and `portraitUrl(key)`, `profileUrl(key)` for the faces on the Project card. `doors(id)`: the module doors Home's read gives for the space (the error state's), or [].
// `join(spaceId, fn)`: follows the modules' event stream (module-host.js joinStream) and answers its stop function; without it the page is not live.
// `others()`: who else is in the space now, as the space's live stream says ([{ key, name, guest, onCall }], never the person), or null before
// it has said: the head's "who is here" follows it (`people()`), so it is not the age of the last read.
export function createSpaceDashboard({ box, space, onOpen, workspaceName, iconClasses, portraitUrl, profileUrl, doors = () => [], join = null, others = () => null }) {
  const live = document.createElement('p');
  live.className = 'visually-hidden';
  live.setAttribute('aria-live', 'polite');
  let id = ''; // the space whose read is held
  let data = null; // its last answer
  let readAt = 0;
  let asking = 0;
  let entry = null; // the entry mark still to wait for, before the first read
  let shown = false;
  let stopLayout = () => {};
  let wantFocus = false;
  let said = null; // { you, changed } last read, for the polite line
  const folds = {}; // the person's own open or folded choice for each zone 3 part, kept while the page is shown
  let activity = { rows: [], next: null, state: 'idle' }; // Activity (zone 3): the pages read so far, the cursor for the next
  let activityFor = ''; // the space its rows are of
  let activityAsk = 0;
  let paged = false; // the person pressed Show more: Activity's pages are theirs, a live refresh does not replace them
  let stale = false; // changes came while Activity is paged: say so, quietly, and offer Refresh
  let sayNew = 0; // the changes the last live read answered, for the polite line

  const opts = () => ({
    onOpen: (target, event) => (target && target.activityMore ? moreActivity() : target && target.activityRefresh ? refreshActivity() : onOpen(target, event)),
    onFold, folds, activity, activityStale: stale, workspaceName, iconClasses, portraitUrl, profileUrl, burndown: pageBurndown() || undefined,
  });
  const youCount = (d) => (d && d.you ? (Array.isArray(d.you.needs) ? d.you.needs.length : 0) + (Number(d.you.more) || 0) + (d.you.next ? 1 : 0) : 0);
  const changedCount = (d) => (d && d.insights && d.insights.changed ? (Number(d.insights.changed.total) || 0) + (Number(d.insights.changed.messages) || 0) : 0);

  // Where the keyboard was in the drawn page, so a redraw can put it back on the same control (the nth focusable one).
  const FOCUSABLE = 'a[href], button, summary, [tabindex="-1"]';
  function focusPlace() {
    const at = document.activeElement;
    if (!at || !box.contains(at)) return -1;
    return [...box.querySelectorAll(FOCUSABLE)].indexOf(at);
  }
  function put(node) {
    const place = focusPlace();
    const at = box.scrollTop; // a redraw is in place: the scroll stays
    stopLayout();
    box.replaceChildren(node, live);
    stopLayout = layoutDash(node);
    if (at) box.scrollTop = at;
    if (wantFocus) {
      const name = box.querySelector('.sdk-dash-head-name');
      if (name) { wantFocus = false; name.focus({ preventScroll: true }); }
    } else if (place >= 0) box.querySelectorAll(FOCUSABLE)[place]?.focus({ preventScroll: true });
  }
  // Activity is asked when its part is open: the first page after the page is read, and a page more on Show more. A redraw
  // draws what is held; the page stays while a fresh first page comes.
  const activityOpen = () => foldOpen('activity', { folds });
  function onFold(part, open) {
    if (part === 'activity' && open && activity.state === 'idle') loadActivity(false);
  }
  async function loadActivity(more, quiet = false) {
    const n = ++activityAsk;
    const of = id;
    if (activityFor !== of) { activity = { rows: [], next: null, state: 'loading' }; activityFor = of; }
    const before = more ? activity.next : null;
    if (more && !before) return;
    if (!quiet) {
      activity = { ...activity, state: 'loading' };
      if (shown && data) drawPage();
    }
    try {
      const got = await api('GET', `/api/spaces/${encodeURIComponent(of)}/dashboard/activity${before ? `?before=${encodeURIComponent(before)}` : ''}`);
      if (n !== activityAsk || of !== id) return;
      const seen = new Set((more ? activity.rows : []).map((r) => `${r.ref.module}|${r.ref.kind}|${r.ref.id}|${r.at}`));
      const fresh = got.rows.filter((r) => !seen.has(`${r.ref.module}|${r.ref.kind}|${r.ref.id}|${r.at}`));
      activity = { rows: more ? [...activity.rows, ...fresh] : got.rows, next: got.next, state: 'done' };
      if (more) paged = true;
      else { paged = false; stale = false; }
    } catch {
      if (n !== activityAsk || of !== id) return;
      if (quiet) return; // a quiet refresh that failed leaves the rows as they were
      activity = { ...activity, state: 'error' };
    }
    if (shown && data) drawPage();
  }
  // Show more (and Retry): the next page, or the first again when none is held.
  function moreActivity() { if (activity.state === 'loading') return; loadActivity(Boolean(activity.rows.length && activity.next)); }
  // "New changes · Refresh": the first page again, and the person's paging is over.
  function refreshActivity() { paged = false; stale = false; loadActivity(false); }

  // The head's who-is-here from the live stream (plan-project-dashboard.md, "Live": here now follows presence): the faces keep the order they
  // had, newcomers after them; guests count but wear no face. True when the head changed.
  function followPeople() {
    const list = others();
    if (!data || !data.head || !Array.isArray(list)) return false;
    const known = new Map(list.filter((p) => p && p.key && !p.guest).map((p) => [p.key, p]));
    const face = (p) => ({ key: p.key, name: p.name, onCall: Boolean(p.onCall) });
    const kept = (Array.isArray(data.head.faces) ? data.head.faces : []).filter((f) => known.has(f.key)).map((f) => face(known.get(f.key)));
    const faces = kept.concat([...known.values()].filter((p) => !kept.some((f) => f.key === p.key)).map(face)).slice(0, HEAD_FACES);
    const head = { ...data.head, here: list.length, inCall: list.filter((p) => p.onCall).length, faces };
    if (JSON.stringify(head) === JSON.stringify(data.head)) return false;
    data = { ...data, head };
    return true;
  }
  // The live stream's people changed: the head says so at once, the rest of the page as it was.
  function people() { if (followPeople() && shown) drawPage(); }

  function drawPage() {
    const s = space();
    put(drawDash(data, s, opts()));
    const you = youCount(data);
    const changed = changedCount(data);
    if (said && said.id === id) {
      const lines = [];
      if (you !== said.you) lines.push(you ? `${you} ${you === 1 ? 'needs' : 'need'} you` : 'Nothing needs you here');
      if (sayNew) lines.push(newChangesWords(sayNew));
      else if (changed > said.changed) lines.push('New changes');
      if (lines.length) live.textContent = lines.join('. ');
    }
    said = { id, you, changed };
    sayNew = 0;
  }
  function drawError() {
    const s = space();
    const root = document.createElement('div');
    root.className = 'sdk-dash';
    paintSpaceTone(root, s.tone);
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', `${s.name || ''} dashboard`);
    const o = opts();
    root.append(drawDashHead({}, s, {}, o), drawDashError(o));
    const list = doors(id);
    if (Array.isArray(list) && list.length) {
      const z = document.createElement('section');
      z.className = 'sdk-dash-zone sdk-dash-tail';
      const h = document.createElement('h3');
      h.className = 'sdk-dash-zone-title';
      h.textContent = 'Everything else';
      const g = document.createElement('div');
      g.className = 'sdk-dash-parts';
      g.append(...drawTail({ doors: list }, { ...o, activity: false }));
      z.append(h, g);
      root.append(z);
    }
    put(root);
  }

  // `count`: the changes that came on the stream since the last read (a live read), else 0.
  async function read(count = 0) {
    const n = ++asking;
    const of = id;
    if (!data) put(drawDashLoading());
    if (entry) {
      const wait = entry;
      await wait;
      if (entry === wait) entry = null;
    }
    if (n !== asking || of !== id) return;
    const tz = zone();
    try {
      const got = await api('GET', `/api/spaces/${encodeURIComponent(of)}/dashboard${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`);
      if (n !== asking || of !== id) return;
      readAt = Date.now();
      // A live read that finds the same page draws nothing, so nothing moves under the pointer or the keyboard.
      const same = Boolean(count && data && JSON.stringify(got) === JSON.stringify(data));
      data = got;
      followPeople(); // the stream has been saying who is here since before this answer was made
      sayNew = same ? 0 : count;
      const redraw = () => drawPage();
      if (shown && !same) redraw();
      if (shown && activityOpen()) {
        if (count && paged) { stale = true; redraw(); } // the person's pages stay; a quiet line offers the first again
        else loadActivity(false, Boolean(count)); // a live refresh is quiet: the rows stay until the new ones come
      }
    } catch (err) {
      if (n !== asking || of !== id) return;
      readAt = 0;
      if (data && shown) return; // a page already drawn stays; the next coming into view asks again
      if (shown) drawError();
    }
  }

  // The live nudge: the modules' event stream (joined only while shown) says a change was made in this space.
  const nudge = createNudge({
    join: (sid, fn) => (join ? join(sid, fn) : null),
    read: (count) => { if (shown && id) read(count); },
    readAt: () => readAt,
    visible: () => !document.hidden,
  });

  // Show the Dashboard for space `spaceId`. `entry`: the entry mark's promise when this showing is the visit's first (wait for it);
  // `focus`: put the keyboard on the space's name once it is drawn (entering).
  function show(spaceId, { entry: mark = null, focus = false } = {}) {
    if (spaceId !== id) {
      id = spaceId;
      data = null;
      readAt = 0;
      said = null;
      live.textContent = '';
      activityAsk += 1;
      activity = { rows: [], next: null, state: 'idle' };
      activityFor = '';
      paged = false;
      stale = false;
    }
    if (mark) { entry = mark; data = null; readAt = 0; said = null; } // a new visit: its own read, after its mark
    if (mark || !data) box.scrollTop = 0; // a new visit starts at the top
    shown = true;
    box.hidden = false;
    wantFocus = Boolean(focus);
    if (!data) { read(); nudge.start(id); return; }
    followPeople();
    drawPage();
    if (readDue(readAt, Date.now())) read();
    nudge.start(id);
  }
  function hide() {
    shown = false;
    wantFocus = false;
    box.hidden = true;
    nudge.end(); // only while the Dashboard is shown; coming into view reads again when the page is older than FRESH_MS
  }
  // The window back in view after more than a minute: read again (a tab switch is not leaving; nothing is marked).
  // Changes that came while it was hidden are read now (the nudge waits out FRESH_MS), else the minute rule.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !shown || !id) return;
    if (nudge.pending) nudge.wake();
    else if (readDue(readAt, Date.now(), BACK_MS)) read();
  });
  // What the page says changed without a change in a module (the space's phases): read again now, or when it is next shown.
  function again() { readAt = 0; if (shown && data) read(); }
  // A press on Retry reads again (space.js routes { retry } here).
  function retry() {
    data = null;
    read();
  }
  // The space is left: nothing of it is kept.
  function forget() {
    hide();
    asking += 1;
    stopLayout();
    stopLayout = () => {};
    id = '';
    data = null;
    entry = null;
    said = null;
    activityAsk += 1;
    activity = { rows: [], next: null, state: 'idle' };
    activityFor = '';
    box.replaceChildren();
    paged = false;
    stale = false;
    sayNew = 0;
  }
  return { show, hide, retry, again, forget, people, shown: () => shown };
}
