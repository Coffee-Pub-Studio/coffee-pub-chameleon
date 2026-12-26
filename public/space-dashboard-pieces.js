// The Dashboard's shared pieces, drawn from plain data (documentation/plans/plan-project-dashboard.md, step 4, "The shared pieces and the
// Design System entry"). The styles are the dashboard block of public/sdk/system.css; this file only draws the markup. Nothing draws a
// Dashboard part by hand: the page (step 5) and the Design System page call these.
//
// The data is the server's read as it comes, GET /api/spaces/:id/dashboard (server/space-dashboard.js has the whole shape):
//   { day, since, head, insights: { stands, changed, next }, you, project, wide, tail }
// and a few things the page knows about the space: { name, tone, icon, spaceWord }:
//   name       the space's name; tone its colour, '#rrggbb' (space-card.js paintSpaceTone); icon a Font Awesome name (the faint picture on the
//              Project card's cover)
//   spaceWord  the template's space word for the Project card's title ("Project", "Trip"); word('space') without it
// Options, for every draw: { onOpen(target, event), burndown(el, options), iconClasses(name), portraitUrl(key), profileUrl(key), workspaceName(id), now }
//   onOpen     a row, a ready group, a door or a button was chosen: target is { ref } (a row's ref), { module } (a door), { ask } (an ask's
//              href), { continue: workspace }, { join: true } or { retry: true }; without it the links go nowhere
//   burndown   host.ui.burndown's drawing, (el, options) -> { set, destroy }: the pace chart. On a page that loads public/sdk/host.js,
//              pageBurndown() gives it; without it the pace says its sentence alone
//   iconClasses  the full class list for an icon id (brand.js's); a plain solid name is assumed without it
//   portraitUrl(key), profileUrl(key)  the pictures of the faces on the Project card's head, as createFaceStack takes them; first letters without them
//   workspaceName  the shown name of a workspace id (head.last.workspace), for Continue in <name>
//   now        a Date for "since" words (the Design System page holds it still); the clock without it
// Every sentence here is made by rules from counts and stored fields (decision 13): nothing is written by an AI.

import { createFaceStack, FACE_MAX } from '/space-people.js';
import { word } from '/words.js';
import { paintSpaceTone } from '/space-card.js';

// ---- small helpers ----
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = String(text);
  return e;
}
const hidden = (e) => { e.setAttribute('aria-hidden', 'true'); return e; };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const count = (v) => (Number(v) > 0 ? Math.floor(Number(v)) : 0);
const FA = /^[a-z0-9-]{1,40}$/;
function icon(name, opts, cls = '') {
  const n = FA.test(name || '') ? name : 'circle';
  const classes = opts && opts.iconClasses && !FA.test(name || '') ? opts.iconClasses(name) : `fa-solid fa-${n}`;
  return hidden(el('i', `${classes} fa-fw${cls ? ` ${cls}` : ''}`));
}
const dayMs = (ymd) => Date.parse(`${ymd}T12:00:00Z`);
const daysFrom = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 86400000);
function dayWords(ymd, today) {
  const ms = dayMs(ymd);
  if (!Number.isFinite(ms)) return '';
  const k = today ? daysFrom(today, ymd) : NaN;
  if (k === 0) return 'Today';
  if (k === 1) return 'Tomorrow';
  if (k > 1 && k < 7) return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long' }).format(new Date(ms));
  return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(ms));
}
const shortDay = (ymd) => (Number.isFinite(dayMs(ymd)) ? new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'short' }).format(new Date(dayMs(ymd))) : '');
// One opener on a link or button: the page's onOpen, else nothing happens (the Design System page).
function opener(node, target, opts) {
  node.addEventListener('click', (ev) => {
    if (node.tagName === 'A') ev.preventDefault();
    if (opts && opts.onOpen) opts.onOpen(target, ev);
  });
  return node;
}
const isRef = (ref) => Boolean(ref && typeof ref.module === 'string' && typeof ref.id === 'string');
const targetOf = (r) => (isRef(r.ref) ? { ref: r.ref } : r.ask && typeof r.ask.href === 'string' ? { ask: r.ask.href } : null);

// What a row says at its end: why it waits on someone, or when it is. The one rule for Today's rows too (public/today.js): `clock` says
// when a row is on by its time ("4:30 PM", "All day", as Today's agenda lines do); without it, by its day ("Tomorrow", "Friday").
export function rowWhen(r, today, { clock = false } = {}) {
  const days = r.days === null || r.days === undefined ? NaN : Number(r.days);
  if (r.why === 'overdue') return `${plural(Math.max(1, -days || 1), 'day')} late`;
  if (r.why === 'due') return 'Due today';
  if (r.why === 'answer') {
    if (!Number.isFinite(days) || days < 0) return 'Needs your answer';
    if (days === 0) return 'Closes today';
    if (days === 1) return 'Closes tomorrow';
    return `Closes in ${days} days`;
  }
  if (r.why === 'ask') return 'Asks you';
  if (clock) {
    if (r.allDay) return 'All day';
    const ms = Date.parse(r.when);
    return Number.isFinite(ms) ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(ms)) : '';
  }
  const day =typeof r.when === 'string' ? r.when.slice(0, 10) : '';
  return day ? dayWords(day, today) : '';
}
// The tone of a row's end: late is danger, due today warn, the rest quiet.
const urgencyOf = (r) => (r.why === 'overdue' ? 'danger' : r.why === 'due' || (r.why === 'answer' && Number(r.days) === 0) ? 'warn' : '');
// A phase's pace as a status ({ tone, dir, words }), or null: the one rule, also for Today and Home's cards (today.js, space.js).
export function paceStatus(phases) {
  const pace = phases && phases.pace;
  if (!pace || typeof pace.words !== 'string' || !pace.words || pace.state === 'done') return null;
  const tone = ['danger', 'warn', 'ok'].includes(pace.tone) ? pace.tone : 'neutral';
  const dir = pace.state === 'behind' || pace.state === 'late' ? 'down' : pace.state === 'ahead' ? 'up' : '';
  return { tone, dir, words: pace.words };
}
// The pace as the shared .sdk-pace: an arrow and its words.
function paceEl(st) {
  const p = el('span', 'sdk-pace');
  if (st.dir) p.dataset.dir = st.dir;
  p.dataset.tone = st.tone;
  if (st.dir) p.append(hidden(el('i', `fa-solid fa-arrow-${st.dir} fa-fw sdk-pace-arrow`)));
  p.append(el('span', 'sdk-pace-words', st.words));
  return p;
}
// "Since Tuesday 16:40", "Since earlier today", "Since 12 Dec".
export function sinceWords(iso, now = new Date()) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d);
  if (d.toDateString() === now.toDateString()) return `Since ${time} today`;
  if (now - d < 6 * 86400000) return `Since ${new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(d)} ${time}`;
  return `Since ${new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(d)}`;
}
const workWords = (w) => [count(w && w.open) ? `${count(w.open)} open` : '', count(w && w.inFlight) ? `${count(w.inFlight)} in flight` : '', count(w && w.done) ? `${count(w.done)} done` : ''].filter(Boolean).join(' · ');
const names = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

// ---- the insight: a small card, a title, one large line, up to three short lines, links ----
// An insight is plain data: { id, title, icon, big, unit, line, target?, lines: [{ text, target? }], status: { tone, dir, words } | null, muted }
//   big and unit  the large line ("3", "ready to test"); muted draws it quiet, for an empty answer ("Nothing new")
//   line          one sentence under it; lines up to three short lines, each a link when it has a target
export function drawInsight(ins, opts = {}) {
  const box = el('section', 'sdk-insight');
  box.dataset.insight = ins.id || '';
  if (ins.muted) box.dataset.empty = '';
  const head = el('h4', 'sdk-insight-title');
  head.append(hidden(el('span', 'sdk-insight-icon')), document.createTextNode(ins.title));
  head.firstChild.append(icon(ins.icon, opts));
  const big = el('p', 'sdk-insight-big');
  big.append(el('span', 'sdk-insight-n', ins.big));
  if (ins.unit) big.append(el('span', 'sdk-insight-unit', ins.unit));
  box.append(head, big);
  if (ins.line && ins.target) {
    const p = el('p', 'sdk-insight-line');
    p.append(opener(Object.assign(el('a', 'sdk-insight-link', ins.line), { href: '#' }), ins.target, opts));
    box.append(p);
  } else if (ins.line) box.append(el('p', 'sdk-insight-line', ins.line));
  const lines = (ins.lines || []).slice(0, 3);
  if (lines.length) {
    const ul = el('ul', 'sdk-insight-lines');
    for (const l of lines) {
      const li = el('li');
      if (l.target) li.append(opener(Object.assign(el('a', 'sdk-insight-link', l.text), { href: '#' }), l.target, opts));
      else li.append(el('span', '', l.text));
      ul.append(li);
    }
    box.append(ul);
  }
  if (ins.status) box.append(paceEl(ins.status));
  return box;
}

// Where it stands: the phase and its pace, the work split, and what was finished this week.
export function standsInsight(stands) {
  const s = stands || {};
  const p = s.phases;
  const work = workWords(s.work);
  const fin = count(s.finished);
  const finWords = fin ? `${fin} finished this week` : '';
  const base = { id: 'stands', title: 'Where it stands', icon: 'compass' };
  if (p && p.label && p.label.name) {
    const countdown = p.countdown && typeof p.countdown.words === 'string' ? p.countdown.words : '';
    return { ...base, big: p.label.name, unit: p.label.of ? p.label.of.charAt(0).toLowerCase() + p.label.of.slice(1) : '', line: work || 'No work yet', lines: [countdown, finWords].filter(Boolean).map((text) => ({ text })), status: paceStatus(p) };
  }
  const open = count(s.work && s.work.open);
  if (!open && !count(s.work && s.work.done) && !count(s.work && s.work.inFlight)) return { ...base, big: 'Just started', muted: true, line: 'Nothing to count yet.', lines: [] };
  const rest = [count(s.work.inFlight) ? `${count(s.work.inFlight)} in flight` : '', count(s.work.done) ? `${count(s.work.done)} done` : ''].filter(Boolean).join(' · ');
  return { ...base, big: String(open), unit: 'open', line: rest, lines: finWords ? [{ text: finWords }] : [] };
}

// Since you left: others' changes since the person last left the space, a line a module.
export function changedInsight(changed, since, opts = {}) {
  const c = changed || {};
  const base = { id: 'changed', title: 'Since you left', icon: 'clock-rotate-left' };
  if (!since) return { ...base, big: 'First visit', muted: true, line: 'Your first time here.', lines: [] };
  const when = sinceWords(since, opts.now || new Date());
  const total = count(c.total);
  const messages = count(c.messages);
  if (!total && !messages) return { ...base, big: 'Nothing new', muted: true, line: 'Nothing changed since you left.', lines: [] };
  const people = count(c.people);
  const lines = (Array.isArray(c.lines) ? c.lines : []).slice(0, messages ? 2 : 3).map((l) => {
    const parts = [count(l.finished) ? `${count(l.finished)} finished` : '', count(l.added) ? `${count(l.added)} added` : '', count(l.changed) ? `${count(l.changed)} changed` : ''].filter(Boolean).join(', ');
    const by = Array.isArray(l.by) && l.by.length ? ` by ${names(l.by)}` : '';
    return { text: `${(l.module && l.module.name) || word('module', { a: true, cap: true })}: ${parts}${by}` };
  });
  if (messages) lines.push({ text: plural(messages, 'message') });
  return { ...base, big: String(total || messages), unit: total ? (total === 1 ? 'change' : 'changes') : (messages === 1 ? 'message' : 'messages'), line: `${when}${people ? ` · by ${plural(people, 'person', 'people')}` : ''}`, lines };
}

// Next: the ready groups first ("3 ready to test"), then the next dated object and the next phase.
export function nextInsight(next, today) {
  const n = next || {};
  const base = { id: 'next', title: 'Next', icon: 'forward' };
  const ready = (Array.isArray(n.ready) ? n.ready : []).filter((g) => count(g.count));
  const dated = n.dated && n.dated.title ? n.dated : null;
  const phase = n.phase && n.phase.name ? n.phase : null;
  const datedLine = dated ? { text: `${dated.title} · ${rowWhen({ ...dated, why: dated.why === 'overdue' ? 'overdue' : 'on' }, today)}`, target: targetOf(dated) } : null;
  const phaseLine = phase ? { text: `${phase.name} starts ${dayWords(phase.starts, today).replace(/^(Today|Tomorrow)$/, (w) => w.toLowerCase())}` } : null;
  if (ready.length) {
    const [first, ...rest] = ready;
    const label = String(first.label || '').trim();
    return { ...base, big: String(count(first.count)), unit: label ? label.charAt(0).toLowerCase() + label.slice(1) : 'ready', line: first.module && first.module.name ? `In ${first.module.name}` : '',
      lines: [...rest.map((g) => ({ text: `${count(g.count)} ${String(g.label || '').toLowerCase()}`, target: { module: g.module && g.module.id, kind: g.kind } })), datedLine, phaseLine].filter(Boolean) };
  }
  if (dated) return { ...base, big: dayWords(String(dated.when || '').slice(0, 10), today) || 'Soon', unit: '', line: `${dated.title}${dated.module && dated.module.name ? ` · ${dated.module.name}` : ''}`, lines: [phaseLine].filter(Boolean), target: targetOf(dated) };
  if (phase) return { ...base, big: phase.name, unit: 'next phase', line: `Starts ${dayWords(phase.starts, today)}`, lines: [] };
  return { ...base, big: 'Nothing yet', muted: true, line: 'Nothing coming up.', lines: [] };
}

export function insightsOf(data, opts = {}) {
  const d = data || {};
  const i = d.insights || {};
  return [standsInsight(i.stands), changedInsight(i.changed, d.since, opts), nextInsight(i.next, d.day)];
}

// ---- a row: the shared .sdk-row as one link ----
function rowEl(r, opts, { sub = '', meta = '' } = {}) {
  const target = targetOf(r);
  const a = el(target ? 'a' : 'div', 'sdk-row sdk-dash-row');
  if (target) { a.href = '#'; opener(a, target, opts); }
  const ic = hidden(el('span', 'sdk-card-icon'));
  ic.append(icon(r.module && r.module.icon ? r.module.icon : r.ask ? 'user-plus' : 'circle', opts));
  const main = el('span', 'sdk-row-main');
  main.append(el('span', 'sdk-row-title', r.title || 'Untitled'));
  const s = sub || (r.module && r.module.name) || '';
  if (s) main.append(el('span', 'sdk-row-sub', s));
  a.append(ic, main);
  const end = meta || rowWhen(r, opts.today);
  if (end) {
    const tone = urgencyOf(r);
    const m = el('span', `sdk-row-meta${tone ? ' sdk-status' : ''}`, end);
    if (tone) m.dataset.tone = tone;
    a.append(m);
  }
  return a;
}
function listOf(nodes) {
  const ul = el('ul', 'sdk-dash-list');
  for (const n of nodes) { const li = el('li'); li.append(n); ul.append(li); }
  return ul;
}

// ---- the person's week: seven small bars with day letters ----
// week: [{ day: 'YYYY-MM-DD', finished }], oldest first, today last. The words beside it are its accessible text.
export function weekWords(week) {
  const list = Array.isArray(week) ? week : [];
  const total = list.reduce((a, w) => a + count(w.finished), 0);
  if (!total) return 'Your week: nothing finished yet.';
  const top = list.reduce((a, w) => (count(w.finished) > count(a.finished) ? w : a), list[0]);
  const most = list.filter((w) => count(w.finished) === count(top.finished)).length === 1 && total > 1
    ? `, most on ${new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long' }).format(new Date(dayMs(top.day)))}` : '';
  return `Your week: ${total} finished${most}.`;
}
export function drawWeekBars(week, opts = {}) {
  const list = (Array.isArray(week) ? week : []).slice(-7);
  const box = el('div', 'sdk-week-bars');
  if (!list.some((w) => count(w.finished))) box.dataset.empty = ''; // nothing to be tall for: the letters and their stubs alone on a phone
  const most = Math.max(3, ...list.map((w) => count(w.finished)));
  const bars = hidden(el('div', 'sdk-week-bars-chart'));
  list.forEach((w, i) => {
    const col = el('span', 'sdk-week-bar');
    if (i === list.length - 1) col.dataset.today = '';
    if (!count(w.finished)) col.dataset.none = '';
    col.style.setProperty('--h', `${Math.round((count(w.finished) / most) * 100)}%`);
    col.append(el('span', 'sdk-week-bar-fill'), el('span', 'sdk-week-bar-day', shortDay(w.day).charAt(0)));
    bars.append(col);
  });
  box.append(bars, el('p', 'sdk-week-bars-words', opts.words || weekWords(list)));
  return box;
}

// ---- progress by area: labelled done-of-total bars (the shared .sdk-progress) ----
// areas: [{ module, kind, name, done, total }], up to four.
export function areaWords(areas) {
  const list = (Array.isArray(areas) ? areas : []).filter((a) => count(a.total));
  return list.length ? `By area: ${list.map((a) => `${a.name} ${count(a.done)} of ${count(a.total)} done`).join(', ')}.` : '';
}
export function drawAreaBars(areas) {
  const list = (Array.isArray(areas) ? areas : []).filter((a) => count(a.total)).slice(0, 4);
  const ul = el('ul', 'sdk-area-bars');
  ul.setAttribute('aria-label', areaWords(list));
  for (const a of list) {
    const li = hidden(el('li', 'sdk-area-bar'));
    const pct = Math.min(100, Math.round((count(a.done) / count(a.total)) * 100));
    const bar = el('span', 'sdk-progress sdk-progress-sm');
    const fill = el('span', 'sdk-progress-fill');
    fill.style.setProperty('--pct', `${pct}%`);
    bar.append(fill);
    li.append(el('span', 'sdk-area-bar-name', a.name), bar, el('span', 'sdk-area-bar-count', `${count(a.done)} of ${count(a.total)}`));
    ul.append(li);
  }
  return ul;
}

// ---- a module door: a small button with the module's icon, its name and how many of its things need the person ----
// door: { module, name, icon, needs, late }
export function drawDoor(d, opts = {}) {
  const b = el('button', 'btn btn-small sdk-door');
  b.type = 'button';
  b.dataset.door = d.module;
  const needs = count(d.needs);
  const late = count(d.late);
  b.setAttribute('aria-label', `Open ${d.name}${needs ? `, ${needs} ${needs === 1 ? 'needs' : 'need'} you` : ''}${late ? `, ${late} late` : ''}`);
  if (d.icon) b.append(icon(d.icon, opts, 'sdk-door-icon'));
  b.append(el('span', 'sdk-door-name', d.name));
  if (late) b.append(hidden(el('span', 'sdk-mark sdk-door-late')));
  if (late) b.lastChild.dataset.kind = 'late';
  if (needs) b.append(hidden(el('span', 'sdk-badge', String(needs))));
  opener(b, { module: d.module }, opts);
  return b;
}
// The doors, those with a count first, wrapping.
export function drawDoors(doors, opts = {}) {
  const list = (Array.isArray(doors) ? doors : []).map((d, i) => ({ d, i, w: count(d.needs) + count(d.late) ? 0 : 1 })).sort((a, b) => a.w - b.w || a.i - b.i).map((x) => x.d);
  const box = el('div', 'sdk-doors');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', `All ${word('module', { many: true })}`);
  for (const d of list) box.append(drawDoor(d, opts));
  return box;
}

// ---- the card head: one piece for the Dashboard's You and Project cards and for a project's card on Today (public/space.js) ----
// A small label, the name in the display face and an optional line under it, on the project's colour (--space-cover), inset 4px in the white
// card, with the project's icon large and faint off its right edge. At its right end, three slots, each drawn only when it holds something:
//   marks   what the page puts there (`marks`, an element: You're here, the made mark with Keep), after the count of what needs the person
//   who     who is there now: up to HEAD_FACES faces, then "+N" for the rest. The camera sits before the faces that are on the call (they come first),
//           so it is never by someone who is not. Each face names its person on hover (data-tip). Never a number of its own
//   glance  room for a small chart at a glance; nothing is drawn in it yet
// In a card under 440px wide the marks and the faces take a row of their own under the name, so the name is never squeezed.
// The card around it is the query container `dash-card` and gives the colour (--space-tone; system.css makes --space-cover and --space-ghost from it).
// opts: { tag, portraitUrl(key), profileUrl(key) }; `tag` is the name's element, an h4 without it.
// Answers { el, marks, glance, draw(d) }; draw may be called again (the faces keep their pictures). d: { eyebrow, name, sub, icon, needs, here,
// inCall, faces }: sub is a node or null, icon the full icon classes, faces [{ key, name, onCall }], here how many are there (faces is the first of them).
export const HEAD_FACES = FACE_MAX;
export function createCardHead({ tag = 'h4', portraitUrl, profileUrl } = {}) {
  const head = el('header', 'sdk-dash-card-head');
  const picture = hidden(el('i'));
  const eyebrow = el('p', 'sdk-dash-card-eyebrow');
  const title = el(tag, 'sdk-dash-card-title');
  const marks = el('div', 'sdk-dash-card-marks');
  const needs = hidden(el('span', 'sdk-badge'));
  needs.dataset.headNeeds = '';
  marks.append(needs);
  const who = el('div', 'sdk-dash-card-who');
  who.dataset.faces = '';
  const call = hidden(el('span', 'sdk-status'));
  call.dataset.tone = 'ok';
  call.dataset.call = '';
  call.append(hidden(el('i', 'fa-solid fa-video fa-fw')));
  const none = () => 'data:,'; // no pictures given: the first letters
  const pieces = { doc: document, portraitUrl: portraitUrl || none, profileUrl: profileUrl || portraitUrl || none };
  const stack = createFaceStack(pieces); // the people not on the call, then "+N"
  const callStack = createFaceStack(pieces); // the people on the call, after the camera
  const whoWords = el('span', 'visually-hidden');
  who.append(call, callStack.el, stack.el, whoWords);
  const glance = el('div', 'sdk-dash-card-glance');
  head.append(picture, eyebrow, title, marks, who, glance);
  let line = null;
  function draw(d = {}) {
    picture.className = d.icon ? `${d.icon} fa-fw sdk-dash-card-picture` : 'sdk-dash-card-picture';
    picture.hidden = !d.icon;
    eyebrow.textContent = d.eyebrow || '';
    title.textContent = d.name || '';
    if (line) line.remove();
    line = d.sub || null;
    if (line) title.after(line);
    const n = count(d.needs);
    needs.textContent = n ? String(n) : '';
    needs.hidden = !n;
    const people = (Array.isArray(d.faces) ? d.faces : []).filter((p) => p && p.key);
    const faces = people.slice(0, HEAD_FACES);
    const here = Math.max(people.length, count(d.here), count(d.inCall));
    const inCall = count(d.inCall);
    const calling = faces.filter((p) => p.onCall);
    const rest = faces.filter((p) => !p.onCall);
    callStack.draw(calling);
    stack.draw(rest, here - faces.length);
    callStack.el.hidden = !calling.length;
    stack.el.hidden = !rest.length && here <= faces.length;
    for (const [list, node] of [[calling, callStack.el], [rest, stack.el]]) list.forEach((p, i) => { if (node.children[i]) node.children[i].dataset.tip = p.name || ''; }); // a face names its person
    call.hidden = !inCall;
    who.hidden = !here;
    whoWords.textContent = here ? `${plural(here, 'person', 'people')} here${inCall ? `, ${inCall} in the call` : ''}${faces.length ? `: ${faces.map((p) => p.name).join(', ')}` : ''}` : '';
    who.dataset.tip = whoWords.textContent;
  }
  return { el: head, marks, glance, draw };
}

// ---- the You and Project cards: a frame with the card head and a body ----
function cardFrame(kind, d, opts, tone) {
  const card = el('section', 'sdk-dash-card');
  card.dataset.kind = kind;
  if (tone) paintSpaceTone(card, tone);
  const head = createCardHead(opts);
  head.draw(d);
  const body = el('div', 'sdk-dash-card-body');
  card.append(head.el, body);
  return { card, body };
}
function part(label, extra) {
  const p = el('div', 'sdk-dash-card-part');
  const h = el('p', 'sdk-dash-card-label', label);
  if (extra) h.append(el('b', '', extra));
  p.append(h);
  return p;
}

// You (job 1): the next step (one accent), what waits on the person, and their week. you: { next, needs, more, week }.
export function drawYouCard(you, opts = {}) {
  const y = you || {};
  const needs = Array.isArray(y.needs) ? y.needs : [];
  const waiting = needs.length + count(y.more);
  const total = waiting + (y.next ? 1 : 0);
  const sub = el('p', 'sdk-dash-card-sub');
  if (total) { sub.append(el('b', '', String(total))); sub.append(document.createTextNode(` ${total === 1 ? 'waits' : 'wait'} on you here`)); }
  const { card, body } = cardFrame('you', { eyebrow: 'You', name: y.next ? 'Your next step' : 'All clear', sub: total ? sub : null, icon: 'fa-solid fa-bullseye' }, opts);
  if (y.next && y.next.row) {
    const r = y.next.row;
    const step = el('div', 'sdk-dash-next');
    const words = el('div', 'sdk-dash-next-words');
    words.append(el('p', 'sdk-dash-next-label', 'Next'), el('p', 'sdk-dash-next-title', r.title || 'Untitled'), el('p', 'sdk-dash-next-why', [rowWhen(r, opts.today || y.day), r.module && r.module.name].filter(Boolean).join(' · ')));
    step.append(words);
    const t = targetOf(r);
    if (t) {
      const b = el('button', 'btn sdk-dash-next-open', 'Open');
      b.type = 'button';
      b.setAttribute('aria-label', `Open ${r.title || 'it'}`);
      step.append(opener(b, t, opts));
    }
    body.append(step);
  } else {
    body.append(el('p', 'sdk-empty-line', 'Nothing needs you here.'));
  }
  if (needs.length) {
    const w = part('Waiting on you', String(waiting));
    w.append(listOf(needs.slice(0, 3).map((r) => rowEl(r, opts))));
    if (count(y.more)) w.append(el('p', 'sdk-dash-more', `${count(y.more)} more`));
    body.append(w);
  }
  const wk = part('Your week');
  wk.append(drawWeekBars(y.week));
  body.append(wk);
  return card;
}

// The thin phase track (.sdk-journey[data-thin]) with the phase names under it; laid out by layoutDash once it has a width.
function phaseTrack(phases) {
  const box = el('div', 'sdk-dash-track');
  const segs = Array.isArray(phases && phases.segments) ? phases.segments : [];
  const track = hidden(el('div', 'sdk-journey'));
  track.dataset.thin = '';
  track._segments = segs;
  const nm = hidden(el('div', 'sdk-dash-track-names'));
  for (const s of segs.filter((x) => x.kind !== 'gap')) {
    const n = el('span', '', (s.names && s.names[s.names.length - 1]) || '');
    if (s.state === 'current') n.dataset.now = '';
    nm.append(n);
  }
  box.append(track, nm);
  return box;
}
// Pace against plan, in the words under the chart: "4 of 9 done; the plan says 6 by today." (the burndown's words).
export function paceWords(pace, today) {
  if (!pace) return '';
  const at = (list) => { let n = 0; for (const [d, v] of list || []) if (d <= today) n = count(v); return n; };
  const total = Math.max(0, ...(pace.planned || []).map(([, v]) => count(v)));
  const done = at(pace.done);
  const plan = at(pace.planned);
  return `${done} of ${total} done; the plan says ${plan} by today.`;
}
// The pace as host.ui.burndown draws it: what is left, planned (dashed) against done (solid), the phases behind.
export function paceChart(pace, today) {
  const total = Math.max(0, ...(pace.planned || []).map(([, v]) => count(v)), ...(pace.done || []).map(([, v]) => count(v)));
  const pts = (list) => (list || []).map(([day, v]) => ({ day, left: total - count(v) }));
  return {
    total, from: pace.from, to: pace.to, bands: Array.isArray(pace.bands) ? pace.bands : [],
    series: [{ id: 'planned', label: 'Plan', kind: 'dashed', points: pts(pace.planned) }, { id: 'done', label: 'Done', kind: 'solid', points: pts(pace.done) }],
    format: (n) => String(Math.round(n)),
    words: `Left to do. ${paceWords(pace, today)}`, empty: 'Not enough dated work for a chart yet.',
  };
}

// Project (job 2): the phase track, pace against plan, the work split and progress by area.
// project: { phases, pace, work, areas }; space: { name, tone, icon, spaceWord }; opts.here, opts.inCall and opts.faces: the read's head.
// The line under the name is the phase (on Today the card's own sentence sits under the head instead); who is there now is the head's faces.
export function drawProjectCard(project, space = {}, opts = {}) {
  const pr = project || {};
  const p = pr.phases;
  const sub = el('p', 'sdk-dash-card-sub');
  const bits = [];
  if (p && p.label && p.label.name) bits.push(p.label.name, p.label.of || '');
  if (bits.length) { sub.append(el('b', '', bits[0])); if (bits.length > 1) sub.append(document.createTextNode(` · ${bits.slice(1).filter(Boolean).join(' · ')}`)); }
  const { card, body } = cardFrame('project', {
    eyebrow: space.spaceWord || word('space', { cap: true }), name: space.name || '', sub: bits.length ? sub : null,
    icon: space.icon ? (opts.iconClasses ? opts.iconClasses(space.icon) : `fa-solid fa-${space.icon}`) : '', here: opts.here, inCall: opts.inCall, faces: opts.faces,
  }, opts, space.tone);
  const w = pr.work || {};
  const hasWork = count(w.open) + count(w.inFlight) + count(w.done) > 0;
  if (p && Array.isArray(p.segments) && p.segments.length) {
    const ph = part('Phase', p.label && p.label.name);
    ph.append(phaseTrack(p));
    const st = paceStatus(p);
    if (st || p.said) {
      const line = el('p', 'sdk-dash-card-words');
      if (st) line.append(paceEl(st));
      else line.textContent = p.words || '';
      ph.append(line);
    }
    body.append(ph);
  }
  if (!hasWork) {
    body.append(el('p', 'sdk-empty-line', `Nothing here yet. Open ${word('module', { a: true })} to start.`));
    return card;
  }
  const grid = el('div', 'sdk-dash-card-grid');
  if (pr.pace) {
    const pc = part('Pace against plan');
    const chart = el('div', 'sdk-dash-pace');
    const o = paceChart(pr.pace, opts.today);
    if (typeof opts.burndown === 'function') {
      try { opts.burndown(chart, o); } catch (err) { console.error(err); chart.append(el('p', 'sdk-dash-card-words', o.words)); }
    } else chart.append(el('p', 'sdk-dash-card-words', o.words));
    pc.append(chart);
    grid.append(pc);
  }
  const right = el('div', 'sdk-dash-card-stack');
  const wp = part('Work');
  const tally = el('div', 'sdk-tally');
  // the read's split: open (not started), in flight and done, each a part of one bar, its key in words
  const sum = count(w.open) + count(w.inFlight) + count(w.done);
  const bar = hidden(el('span', 'sdk-tally-bar'));
  const keys = el('ul', 'sdk-tally-keys');
  for (const [tone, n, words] of [['neutral', count(w.open), 'open'], ['info', count(w.inFlight), 'in flight'], ['ok', count(w.done), 'done']]) {
    if (!n) continue;
    const s = el('span', 'sdk-tally-part');
    s.dataset.tone = tone;
    s.style.setProperty('--w', `${((n / sum) * 100).toFixed(1)}%`);
    bar.append(s);
    const k = el('li', 'sdk-tally-key');
    k.dataset.tone = tone;
    k.append(hidden(el('span', 'sdk-tally-swatch')), document.createTextNode(`${n} ${words}`));
    keys.append(k);
  }
  tally.append(bar, keys);
  wp.append(tally);
  right.append(wp);
  const areas = (Array.isArray(pr.areas) ? pr.areas : []).filter((a) => count(a.total));
  if (areas.length) {
    const ap = part('By area');
    ap.append(drawAreaBars(areas));
    right.append(ap);
  }
  grid.append(right);
  body.append(grid);
  return card;
}

// ---- the head: the space's name, its status line, Join and Continue ----
// head: { here, inCall, faces, last: { workspace } | null }
export function drawDashHead(head, space = {}, project = {}, opts = {}) {
  const h = head || {};
  const box = el('header', 'sdk-dash-head');
  const text = el('div', 'sdk-dash-head-text');
  const title = el('h2', 'sdk-dash-head-name', space.name || '');
  title.tabIndex = -1;
  const p = project && project.phases;
  const status = [p && p.label && p.label.name ? `${p.label.name}` : '', paceStatus(p) ? paceStatus(p).words : '', count(h.here) ? `${count(h.here)} here` : '', count(h.inCall) ? 'Call live' : ''].filter(Boolean).join(' · ');
  text.append(el('p', 'sdk-dash-head-eyebrow', 'Dashboard'), title);
  if (status) text.append(el('p', 'sdk-dash-head-status', status));
  box.append(text);
  const acts = el('div', 'sdk-dash-head-actions');
  if (count(h.inCall)) {
    const j = el('button', 'btn', 'Join');
    j.type = 'button';
    j.prepend(icon('video', opts));
    acts.append(opener(j, { join: true }, opts));
  }
  // the read gives the workspace's id; the page knows its shown name (opts.workspaceName); no name, no button
  const ws = h.last && h.last.workspace;
  const wsName = ws && typeof opts.workspaceName === 'function' ? opts.workspaceName(ws) : '';
  if (wsName) {
    const c = el('button', 'btn btn-primary', `Continue in ${wsName}`);
    c.type = 'button';
    acts.append(opener(c, { continue: ws }, opts));
  }
  if (acts.childNodes.length) box.append(acts);
  return box;
}

// ---- zone 2: the wider picture ----
function partCard(title, content, empty) {
  const c = el('section', 'sdk-card sdk-dash-part');
  c.append(el('h4', 'sdk-card-title', title));
  if (content) c.append(content); else c.append(el('p', 'sdk-empty-line', empty));
  return c;
}
// wide: { coming, working, facts, factsAt, attention, story }. Parts with nothing to say are not drawn, except Coming up.
export function drawWide(wide, opts = {}) {
  const w = wide || {};
  const out = [];
  const days = (Array.isArray(w.coming) ? w.coming : []).filter((d) => Array.isArray(d.entries) && d.entries.length);
  const rows = [];
  for (const d of days) for (const e of d.entries) rows.push(rowEl({ ...e, why: 'on', when: d.day }, opts, { sub: e.module && e.module.name, meta: dayWords(d.day, opts.today) }));
  out.push(partCard('Coming up', rows.length ? listOf(rows.slice(0, 6)) : null, 'Nothing in the next seven days.'));
  const working = Array.isArray(w.working) ? w.working : [];
  if (working.length) {
    const ul = el('ul', 'sdk-dash-list');
    for (const x of working) {
      const li = el('li', 'sdk-row sdk-dash-who');
      const anyone = x.person === 'anyone' || !x.person;
      const name = anyone ? 'Anyone' : x.person.name;
      const av = hidden(el('span', 'sdk-avatar sdk-avatar-24', anyone ? '' : (Array.from(String(name).trim())[0] || '?').toUpperCase()));
      if (anyone) av.append(icon('user', opts));
      const main = el('span', 'sdk-row-main');
      main.append(el('span', 'sdk-row-title', name), el('span', 'sdk-row-sub', (x.titles || []).join(' · ')));
      li.append(av, main, el('span', 'sdk-row-meta', `${count(x.open)} open`));
      ul.append(li);
    }
    out.push(partCard('Who is on what', ul));
  }
  const facts = Array.isArray(w.facts) ? w.facts : [];
  if (facts.length) {
    const box = el('div', 'sdk-dash-facts');
    for (const f of facts) {
      const m = el('div', 'sdk-meter');
      const hd = el('div', 'sdk-meter-head');
      const lb = el('span', 'sdk-meter-label');
      lb.append(icon(f.icon || 'chart-simple', opts), document.createTextNode(` ${f.text}`));
      hd.append(lb);
      m.append(hd);
      if (Number.isFinite(Number(f.progress))) {
        const bar = el('span', 'sdk-progress');
        const fill = el('span', 'sdk-progress-fill');
        fill.style.setProperty('--pct', `${Math.max(0, Math.min(100, Math.round(Number(f.progress) * 100)))}%`);
        bar.append(fill);
        m.append(bar);
      }
      box.append(m);
    }
    out.push(partCard('Budget', box));
  }
  const att = Array.isArray(w.attention) ? w.attention : [];
  if (att.length) {
    const list = att.slice(0, 5).map((r) => rowEl(r, opts, { sub: [r.module && r.module.name, r.who === 'anyone' ? 'Anyone' : Array.isArray(r.who) ? names(r.who) : ''].filter(Boolean).join(' · ') }));
    const box = listOf(list);
    const c = partCard('Needs attention', box);
    if (att.length > 5) c.append(el('p', 'sdk-dash-more', `${att.length - 5} more`));
    out.push(c);
  }
  const story = Array.isArray(w.story) ? w.story : [];
  if (story.length) {
    const ol = el('ol', 'sdk-dash-story');
    for (const s of story.slice(0, 6)) {
      const li = el('li');
      const t = el('time', '', dayWords(s.day, '') || s.day);
      t.dateTime = s.day;
      li.append(t, el('span', '', s.text));
      ol.append(li);
    }
    out.push(partCard('Story', ol));
  }
  return out;
}

// ---- zone 3: the long tail ----
// tail: { doors, files }. Each part is a fold: a <details> whose summary is its heading and a count. Open on a wide screen and folded
// on a phone (open question 5's lean); a person's own press on one is kept in opts.folds across redraws.
//   opts.activity  false leaves Activity out (the error state); else { rows, next, state } the Activity part's data: rows from GET .../dashboard/activity, `next` its cursor, state
//                  'idle' (not asked yet), 'loading', 'error' or 'done'
//   opts.folds     { [part]: boolean } the person's own open or folded choice, written by onFold
//   opts.onFold(part, open)   a fold was opened or closed (the page asks for Activity's first page when it opens)
//   opts.onOpen({ activityMore: true })   Show more was pressed (Retry is { activityMore: true } too)
//   opts.activityStale  true draws "New changes · Refresh" above the rows (changes came while the person had paged); Refresh is { activityRefresh: true }
const PHONE = '(max-width: 640px)';
export function foldOpen(part, opts = {}) {
  const own = opts.folds && opts.folds[part];
  if (typeof own === 'boolean') return own;
  return !(typeof matchMedia === 'function' && matchMedia(PHONE).matches);
}
function fold(part, title, countText, body, opts) {
  const d = el('details', 'sdk-card sdk-dash-part sdk-dash-fold');
  d.dataset.part = part;
  d.open = foldOpen(part, opts);
  const head = el('summary', 'sdk-dash-fold-head');
  const h = el('h4', 'sdk-card-title', title);
  head.append(h);
  if (countText) head.append(el('span', 'sdk-dash-fold-count', countText));
  d.append(head, el('div', 'sdk-dash-fold-body'));
  d.lastChild.append(body);
  let last = d.open; // the draw's own setting also fires `toggle`; only a change after it is the person's
  d.addEventListener('toggle', () => {
    if (d.open === last) return;
    last = d.open;
    if (opts.folds) opts.folds[part] = d.open;
    if (opts.onFold) opts.onFold(part, d.open);
  });
  return d;
}
// When a change was made: its time today, else its day ("14:05", "Yesterday", "12 Dec").
export function activityWhen(iso, now = new Date()) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  if (d.toDateString() === now.toDateString()) return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(d);
}
// One change as a row: the object's title, who did what in which module, and when. A file shows its icon and size.
function activityRow(r, opts) {
  const who = r.mine ? 'You' : r.by || 'Someone';
  const what = r.what === 'added' ? 'added' : 'changed';
  const mod = r.module ? { ...r.module, icon: r.icon || r.module.icon } : r.module;
  return rowEl({ ...r, module: mod }, opts, { sub: `${who} ${what} · ${(r.module && r.module.name) || ''}`.replace(/ · $/, ''), meta: activityWhen(r.at, opts.now) });
}
function filesRow(r, opts) {
  const mod = r.module ? { ...r.module, icon: r.icon || r.module.icon } : r.module;
  return rowEl({ ...r, module: mod }, opts, { sub: [r.subtitle, r.mine ? 'You' : r.by].filter(Boolean).join(' · '), meta: activityWhen(r.at, opts.now) });
}
export function drawActivity(act, opts = {}) {
  const a = act || { rows: [], next: null, state: 'idle' };
  const rows = Array.isArray(a.rows) ? a.rows : [];
  const box = el('div', 'sdk-dash-activity');
  if (opts.activityStale) {
    // Changes came while the person had paged Activity: their pages stay and this quiet line offers the first again.
    const line = el('p', 'sdk-empty-line sdk-dash-stale');
    line.append(el('span', '', 'New changes'), el('span', '', '\u00b7'));
    line.lastChild.setAttribute('aria-hidden', 'true');
    const b = el('button', 'btn btn-small', 'Refresh');
    b.type = 'button';
    line.append(opener(b, { activityRefresh: true }, opts));
    box.append(line);
  }
  if (rows.length) box.append(listOf(rows.map((r) => activityRow(r, opts))));
  else if (a.state === 'loading' || a.state === 'idle') box.append(el('p', 'sdk-empty-line', 'Loading...'));
  else if (a.state !== 'error') box.append(el('p', 'sdk-empty-line', 'Nothing has changed here yet.'));
  if (a.state === 'error') {
    const line = el('p', 'sdk-empty-line');
    line.dataset.kind = 'error';
    line.append(icon('circle-exclamation', opts), el('span', '', 'Activity could not load.'));
    const b = el('button', 'btn btn-small', 'Retry');
    b.type = 'button';
    line.append(opener(b, { activityMore: true }, opts));
    box.append(line);
  } else if (a.next && rows.length) {
    const b = el('button', 'btn btn-small sdk-dash-show-more', a.state === 'loading' ? 'Loading...' : 'Show more');
    b.type = 'button';
    box.append(opener(b, { activityMore: true }, opts));
  }
  return box;
}
export function drawTail(tail, opts = {}) {
  const t = tail || {};
  const out = [];
  const a = opts.activity || { rows: [], next: null, state: 'idle' };
  const n = Array.isArray(a.rows) ? a.rows.length : 0;
  if (opts.activity !== false) out.push(fold('activity', 'Activity', n ? `${n}${a.next ? '+' : ''}` : '', drawActivity(a, opts), opts));
  const doors = Array.isArray(t.doors) ? t.doors : [];
  const all = fold('doors', `All ${word('module', { many: true })}`, doors.length ? String(doors.length) : '',
    doors.length ? drawDoors(doors, opts) : el('p', 'sdk-empty-line', `No ${word('module', { many: true })} here yet.`), opts);
  out.push(all);
  const files = Array.isArray(t.files) ? t.files : [];
  if (files.length) out.push(fold('files', 'Files', String(files.length), listOf(files.slice(0, 5).map((f) => filesRow(f, opts))), opts));
  return out;
}

// ---- the page: the head, then the three zones ----
function zone(title, cls, visible = true) {
  const s = el('section', `sdk-dash-zone ${cls}`);
  const h = el('h3', visible ? 'sdk-dash-zone-title' : 'visually-hidden', title);
  s.append(h);
  return s;
}
// data: the server's read; space: { name, tone, icon, spaceWord }. Returns the whole page in one element.
export function drawDash(data, space = {}, opts = {}) {
  const d = data || {};
  const o = { ...opts, today: d.day, here: d.head && d.head.here, inCall: d.head && d.head.inCall, faces: d.head && d.head.faces };
  const root = el('div', 'sdk-dash');
  paintSpaceTone(root, space.tone);
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', `${space.name || ''} dashboard`);
  root.append(drawDashHead(d.head, space, d.project, o));
  const z1 = zone('At a glance', 'sdk-dash-glance', false);
  const ins = el('div', 'sdk-dash-insights');
  for (const i of insightsOf(d, o)) ins.append(drawInsight(i, o));
  const pair = el('div', 'sdk-dash-pair');
  pair.append(drawYouCard({ ...d.you, day: d.day }, o), drawProjectCard(d.project, space, o));
  z1.append(ins, pair);
  const z2 = zone('The wider picture', 'sdk-dash-wide');
  const g2 = el('div', 'sdk-dash-parts');
  g2.append(...drawWide(d.wide, o));
  z2.append(g2);
  const z3 = zone('Everything else', 'sdk-dash-tail');
  const g3 = el('div', 'sdk-dash-parts');
  g3.append(...drawTail(d.tail, o));
  z3.append(g3);
  root.append(z1, z2, z3);
  return root;
}

// Loading: the head's place and skeleton cards at a fixed height. Error: one line with Retry (the page still draws the head and the doors).
export function drawDashLoading() {
  const root = el('div', 'sdk-dash');
  root.setAttribute('aria-busy', 'true');
  root.setAttribute('aria-label', 'Loading the dashboard');
  const head = hidden(el('div', 'sdk-dash-skel-head'));
  head.append(el('span', 'sdk-skel sdk-skel-line'), el('span', 'sdk-skel sdk-skel-title'));
  root.append(head);
  const z1 = el('div', 'sdk-dash-zone');
  const ins = el('div', 'sdk-dash-insights');
  for (let i = 0; i < 3; i += 1) {
    const c = hidden(el('div', 'sdk-skel-card sdk-dash-skel-insight'));
    c.append(el('span', 'sdk-skel sdk-skel-title'), el('span', 'sdk-skel sdk-skel-line'), el('span', 'sdk-skel sdk-skel-line'));
    ins.append(c);
  }
  const pair = el('div', 'sdk-dash-pair');
  for (let i = 0; i < 2; i += 1) {
    const c = hidden(el('div', 'sdk-skel-card sdk-dash-skel-card'));
    c.append(el('span', 'sdk-skel sdk-skel-title'), el('span', 'sdk-skel sdk-skel-block'), el('span', 'sdk-skel sdk-skel-line'));
    pair.append(c);
  }
  z1.append(ins, pair);
  root.append(z1);
  return root;
}
export function drawDashError(opts = {}) {
  const line = el('p', 'sdk-empty-line');
  line.dataset.kind = 'error';
  line.setAttribute('role', 'alert');
  line.append(icon('circle-exclamation', opts), el('span', '', 'The dashboard could not load.'));
  const b = el('button', 'btn btn-small', 'Retry');
  b.type = 'button';
  line.append(opener(b, { retry: true }, opts));
  return line;
}

// ---- after drawing: the thin phase tracks need their width ----
const NAME_MIN = 24; // a phase with less width than this shows no name: a cut-off first letter says nothing
// Lays out every thin track under `root` at its own width (public/journey-layout.js, the same as Home's cards), and again when that
// width changes. Returns a stop().
export function layoutDash(root) {
  const L = globalThis.JourneyLayout;
  if (!L || !L.journeyBands || !root) return () => {};
  const draw = () => {
    for (const track of root.querySelectorAll('.sdk-dash-track > .sdk-journey[data-thin]')) {
      const width = Math.round(track.getBoundingClientRect().width);
      if (!width || !track._segments || track.dataset.width === String(width)) continue;
      track.dataset.width = String(width);
      const lay = L.journeyLayout(track._segments, width, { min: 6, gapMin: 3 });
      track.replaceChildren(...L.journeyBands(track.ownerDocument, track._segments, lay, { focus: false }));
      // the names under the track sit under their own segments
      const nm = track.nextElementSibling;
      if (nm) {
        const segs = lay.segments.filter((g, i) => track._segments[i].kind !== 'gap');
        [...nm.children].forEach((n, i) => { if (segs[i]) { n.style.setProperty('--x', `${segs[i].x}px`); n.style.setProperty('--w', `${segs[i].w}px`); n.hidden = segs[i].w < NAME_MIN; } });
      }
    }
  };
  draw();
  const win = root.ownerDocument.defaultView;
  const ro = win && win.ResizeObserver ? new win.ResizeObserver(() => draw()) : null;
  if (ro) ro.observe(root);
  return () => { if (ro) ro.disconnect(); };
}

// host.ui.burndown on a page: the page loads public/sdk/host.js (data-host-sdk), which gives createHost; one host is made for the
// charts, as hostColour does. Null where the SDK is not loaded.
let pageHost = null;
export function pageBurndown() {
  const make = globalThis.createHost;
  if (typeof make !== 'function') return null;
  if (!pageHost) pageHost = make({ call: () => Promise.resolve({}), root: document, rootElement: document.documentElement, elementAt: (pt) => document.elementFromPoint(pt.x, pt.y), applyTheme: () => {} }).host;
  return (el2, o) => pageHost.ui.burndown(el2, o);
}
