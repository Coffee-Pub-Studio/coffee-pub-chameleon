// The Dashboard in a project (documentation/plans/plan-project-dashboard.md, step 5, "The page in a project and the landing"): the
// page that takes the canvas's place when a person enters a project (decision 2), and whenever they pick the Dashboard row in the left
// column. The call column and the chat stay as on every workspace. This file reads and draws it; public/space.js owns when it shows
// (showDashboard, hideDashboard) and what each press does (`onOpen`). The drawing is public/space-dashboard-pieces.js's, the styles the
// dashboard block of public/sdk/system.css: nothing here draws a part by hand.
//
// The read: GET /api/spaces/:id/dashboard?tz=<zone> (server/space-dashboard.js). It is read when the Dashboard first shows for a space
// (the skeletons first), and again when it comes into view later (from a workspace, a module, Home's links) and when the window comes
// back into view after more than a minute (the drawn page stays until the answer comes). No timer: the live nudge is step 7.
// The first read of a visit waits for the entry mark (`entry`, POST /api/today/seen { space }) to reach the server, so a first visit is
// never read as a repeat (decision 14: "since" is the moment the person last left).
//
// States: loading (the skeleton cards, a fixed height), an error (the head, one line with Retry, and the module doors from Home's read
// when it has them), the page. One polite line says "N need you" when the You count changes and "New changes" when Since you left grows,
// never on the first read (plan, "Keyboard and screen reader").
import { api } from '/brand.js';
import { drawDash, foldOpen, drawDashHead, drawDashLoading, drawDashError, drawTail, layoutDash, pageBurndown } from '/space-dashboard-pieces.js';

const FRESH_MS = 5000; // a read younger than this is not asked again when the Dashboard comes into view (decision 9's pace)
const BACK_MS = 60000; // back in view after longer than this: read again

const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };

// `box`: the element the page is drawn in (space.html #space-dashboard). `space()`: { id, name, tone, icon, spaceWord } of the project
// shown. `onOpen(target, event)`: a press (space-dashboard-pieces.js's targets). `workspaceName(id)`, `iconClasses(name)`: as the pieces
// take them. `doors(id)`: the module doors Home's read gives for the space (the error state's), or [].
export function createSpaceDashboard({ box, space, onOpen, workspaceName, iconClasses, doors = () => [] }) {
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

  const opts = () => ({
    onOpen: (target, event) => (target && target.activityMore ? moreActivity() : onOpen(target, event)),
    onFold, folds, activity, workspaceName, iconClasses, burndown: pageBurndown() || undefined,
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
    stopLayout();
    box.replaceChildren(node, live);
    stopLayout = layoutDash(node);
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
  async function loadActivity(more) {
    const n = ++activityAsk;
    const of = id;
    if (activityFor !== of) { activity = { rows: [], next: null, state: 'loading' }; activityFor = of; }
    const before = more ? activity.next : null;
    if (more && !before) return;
    activity = { ...activity, state: 'loading' };
    if (shown && data) drawPage();
    try {
      const got = await api('GET', `/api/spaces/${encodeURIComponent(of)}/dashboard/activity${before ? `?before=${encodeURIComponent(before)}` : ''}`);
      if (n !== activityAsk || of !== id) return;
      const seen = new Set((more ? activity.rows : []).map((r) => `${r.ref.module}|${r.ref.kind}|${r.ref.id}|${r.at}`));
      const fresh = got.rows.filter((r) => !seen.has(`${r.ref.module}|${r.ref.kind}|${r.ref.id}|${r.at}`));
      activity = { rows: more ? [...activity.rows, ...fresh] : got.rows, next: got.next, state: 'done' };
    } catch {
      if (n !== activityAsk || of !== id) return;
      activity = { ...activity, state: 'error' };
    }
    if (shown && data) drawPage();
  }
  // Show more (and Retry): the next page, or the first again when none is held.
  function moreActivity() { if (activity.state === 'loading') return; loadActivity(Boolean(activity.rows.length && activity.next)); }

  function drawPage() {
    const s = space();
    put(drawDash(data, s, opts()));
    const you = youCount(data);
    const changed = changedCount(data);
    if (said && said.id === id) {
      const lines = [];
      if (you !== said.you) lines.push(you ? `${you} ${you === 1 ? 'needs' : 'need'} you` : 'Nothing needs you here');
      if (changed > said.changed) lines.push('New changes');
      if (lines.length) live.textContent = lines.join('. ');
    }
    said = { id, you, changed };
  }
  function drawError() {
    const s = space();
    const root = document.createElement('div');
    root.className = 'sdk-dash';
    if (s.tone) root.dataset.tone = s.tone;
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

  async function read() {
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
      data = got;
      readAt = Date.now();
      if (shown) drawPage();
      if (shown && activityOpen()) loadActivity(false);
    } catch (err) {
      if (n !== asking || of !== id) return;
      readAt = 0;
      if (data && shown) return; // a page already drawn stays; the next coming into view asks again
      if (shown) drawError();
    }
  }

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
    }
    if (mark) { entry = mark; data = null; readAt = 0; said = null; } // a new visit: its own read, after its mark
    if (mark || !data) box.scrollTop = 0; // a new visit starts at the top
    shown = true;
    box.hidden = false;
    wantFocus = Boolean(focus);
    if (!data) { read(); return; }
    drawPage();
    if (Date.now() - readAt > FRESH_MS) read();
  }
  function hide() {
    shown = false;
    wantFocus = false;
    box.hidden = true;
  }
  // The window back in view after more than a minute: read again (a tab switch is not leaving; nothing is marked).
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && shown && id && Date.now() - readAt > BACK_MS) read();
  });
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
  }
  return { show, hide, retry, forget, shown: () => shown };
}
