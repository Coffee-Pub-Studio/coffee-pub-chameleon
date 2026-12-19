// Today on Home (documentation/plans/plan-today.md, phase 1b; plan-home-vision.md): the top of Home. The date, a greeting, one or two
// sentences of the read's counts, the one next step with Why now and Then beside it, and the week strip, read in one request from
// GET /api/today. The server picks and orders everything; this file only draws it, with the shared pieces (the banner, the row, the
// marks, the lateness line, the skeleton and the empty line) and the theme's tokens. The space cards come straight after it (space.js).
//
// Opening: a row, a week entry, or the next step's button, opens the object in its space the way a Home tile does (openRef in
// dashboard.js: tileRefTarget, then the space page's openInSpace, which enters with the module open on the pointer). A next step with no
// object enters its space (the page's own enter, as a space card does). Each row is a link to the same address, so a new tab (Ctrl or
// the middle button) is the browser's own.
//
// Fresh: read when Home comes into view (the first time, and each time it is shown again: #join shown with no space on the canvas),
// when the page becomes visible again, and when the bell's notification arrives while Home shows. No timer. A guest, the access key or
// an agent is refused by the route: nothing is drawn and no error is shown.
//
// Where things stand (phase 3; plan-home-vision.md, decision 8): the answer's `spaces`, with its `needs` and `since`, are handed to
// Home's space cards (space.js, takeSpaceRows: initToday's `spaces` hook), null when the read fails or is refused, so the cards fall
// back to the spaces' names and every space can still be entered. An owner's or the admin's ask row (`ask`, no module and no object)
// opens where it is answered, the bell's own link.
//
// The second layout pass (Thomas, 2026-12-18: the projects are the gateway, after the hero and the week): the separate Needs you, Today
// and New since lists left Home. What they said is said once: the next step and Then (with "All N that need you", a disclosure of the
// whole Needs you list, each row with its link and its lateness), the week's Late column (the overdue rows) and Today column (what is
// on), and each space card's "N new since Tue" (the overview says what is new by module). The visits marks still go out when Home is
// left (hidden tab, page leaving, or a space entered) and when a space is entered; a failed mark is dropped.
//
// Brief me (phase 5): drawn under the next step only when the answer says `brief: true` (the one AI policy lets this person use AI
// here), so an environment with no AI service shows nothing new. It asks POST /api/today/brief and shows its one paragraph with Close;
// while it waits the button says so, and a failure says "Couldn't write the brief. Try again." It never changes the rows or the next
// step, and Today's own read never waits for it.
//
// The focus, with its context (plan-home-vision.md, phase 2): the next step carries a "Why now" under its sentence, built only from
// what this read already says: how late (the lateness line, .sdk-lateline: design 5b's rule, a red triangle a day up to a week, then
// one triangle and the number), the space's pace ("Behind by 5 days", from its `phases.pace`), its next phase ("Next phase, Tiling, starts in 17 days",
// `phases.nextPhase`) and, for a vote, when it closes. Where the read says none of these, nothing is drawn: no reason is ever written by
// hand. Beside it, "Then": up to three of the other rows (Needs you first, then what is still on today), each with its status label and
// one line of its space's context. Status reads as words in its colour with a shape (principle 8): the lateness line for late, a clock
// for due, a check for on track; the pace is the shared .sdk-pace, an arrow down when behind or late and up when ahead, with its words.
//
// The week (plan-home-vision.md, phase 7, and design 5b): under the next step and Then, a Late column first when something is overdue
// (the read's overdue `needs` rows, each with its lateness line), then the seven days of the read's `week` (today first), each day's
// entries with the shared marks by kind (.sdk-mark: an event a circle, due a square, a vote closing a diamond), the time when there is
// one, the space's name, and "+N more" for the rest. An entry opens its object as a row does. A day with nothing says nothing; a week
// with nothing (and nothing late) is not drawn at all. On a phone (640px and narrower) the week is one line (plan-home-vision.md's phone
// drawing, "THIS WEEK T F [S] S M T W"; plan-phone-app.md, #1829): a button a day (Late first), each with its date and its entries'
// marks, and under it only the picked day's entries. The pick starts on the first column with something in it and stays across reads.
//
// The head (Thomas, 2026-12-18: Home is the gateway, it should feel personal and show progress): over the date a greeting by the time
// of day with the person's first name, and one or two sentences of the read's own counts. The first answer rises in once; a later read
// is drawn in place, and nothing moves with prefers-reduced-motion.
//
// A space's overview (plan-home-vision.md, phase 6, first cut): space.js draws the page at "/?overview=<space>"; overviewHtml gives it
// this read's lists for that one space with the same pieces (the Needs you rows, the week's entries, what is new by module), and a
// click on one opens it as here (onOverviewClick).
import { api, escapeHtml, iconClasses, word, verb } from '/brand.js';
import { tileRefTarget } from '/primary-nav.js';
import { openRef } from '/dashboard.js';

const $ = (id) => document.getElementById(id);

let hooks = { enterSpace: null, spaces: null, who: null };
let entered = false; // the first answer has been drawn once: the entrance plays only then (never on a later read)
let started = false;
let refused = false; // the route said no (a guest, the access key, an agent): nothing is drawn, nothing is asked again
let loaded = false; // a first answer is drawn: later reads keep it in place until the next answer
let asking = 0;
let lastNeeds = null; // the count last said aloud
// Brief me: 'idle' (the button), 'loading', 'shown' (the paragraph) or 'error'; kept across Today's own reads.
let brief = { state: 'idle', text: '', error: '' };
const BRIEF_FAILED = "Couldn't write the brief. Try again.";

// The person's zone, for the server's idea of "today".
function zone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
}
// Today's date in the person's zone, as YYYY-MM-DD (before the server has answered).
function localDay() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// "Wednesday, December 16" for a YYYY-MM-DD day.
function dayHeading(ymd) {
  const ms = Date.parse(`${ymd}T12:00:00Z`);
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(ms));
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// How many days late an overdue row is (the read's `days` is negative for the past): 1 at least.
const lateDays = (r) => Math.max(1, -(Number(r && r.days) || 0));

// The head (Thomas, 2026-12-18: Home is the gateway, it should feel personal): a greeting by the time of day with the person's first
// name (the signed-in account's own, handed in by space.js), then one or two short sentences from the read's own counts. Nothing is
// written that the read does not say.
function greetingWords(nowMs = Date.now()) {
  const h = new Date(nowMs).getHours();
  const part = h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : 'evening';
  const who = hooks.who ? hooks.who() : null;
  const first = who && typeof who.displayName === 'string' ? who.displayName.trim().split(/\s+/)[0] : '';
  return `Good ${part}${first ? `, ${first}` : ''}`;
}
// "6 things need you across 3 spaces, 1 late. 2 spaces are on pace and 1 is ahead." The counts are the read's: Needs you, and each
// space row's pace (`phases.pace.state`). '' before the first answer or for a person in no space.
function summaryHtml(needs, on, spaces) {
  const b = (t) => `<b>${escapeHtml(t)}</b>`;
  const spaceWords = (n) => plural(n, word('space'), word('space', { many: true }));
  const out = [];
  if (needs.length) {
    const where = new Set(needs.map((r) => r.space && r.space.id).filter(Boolean));
    const late = needs.filter((r) => r.why === 'overdue').length;
    out.push(`${b(plural(needs.length, 'thing', 'things'))} ${needs.length === 1 ? 'needs' : 'need'} you${where.size > 1 ? ` across ${b(spaceWords(where.size))}` : ''}${late ? `, ${b(`${late} late`)}` : ''}.`);
  } else if (on.length) {
    out.push(`Nothing needs you right now, and ${b(plural(on.length, 'thing is', 'things are'))} on today.`);
  } else out.push('Nothing needs you right now.');
  const state = (x) => (x && x.phases && x.phases.pace && typeof x.phases.pace.state === 'string' ? x.phases.pace.state : '');
  const onPace = spaces.filter((x) => state(x) === 'on').length;
  const ahead = spaces.filter((x) => state(x) === 'ahead').length;
  if (onPace && ahead) out.push(`${b(spaceWords(onPace))} ${onPace === 1 ? 'is' : 'are'} on pace and ${b(String(ahead))} ${ahead === 1 ? 'is' : 'are'} ahead.`);
  else if (onPace) out.push(`${b(spaceWords(onPace))} ${onPace === 1 ? 'is' : 'are'} on pace.`);
  else if (ahead) out.push(`${b(spaceWords(ahead))} ${ahead === 1 ? 'is' : 'are'} ahead of plan.`);
  // What was finished this week, the rows' sum: only when more than none, with how it compares to the week before when that week had
  // any. Two sentences at most: with a pace sentence it joins that one.
  const done = spaces.reduce((n, x) => n + finishedOf(x), 0);
  if (done > 0) {
    const than = compareWords(done, spaces.reduce((n, x) => n + finishedBeforeOf(x), 0));
    const fin = `${b(plural(done, 'thing', 'things'))} finished this week${than ? `, ${escapeHtml(than)}` : ''}`;
    if (out.length > 1) out[1] = `${out[1].replace(/\.$/, '')}, and ${fin}.`;
    else out.push(`${fin}.`);
  }
  return out.join(' ');
}
// How many objects a space row says were finished this week, and in the seven days before (`finishedBefore`); 0 when it says none.
// The words (Thomas, 2026-12-18: "42 finished this week? is that good? fast? slow?"): "42 finished this week, 12 more than last week",
// "5 finished this week, 3 fewer than last week", "4 finished this week, same as last week". With no week before to compare with (none
// finished then, or no count) only "3 finished this week". Words only: no colour, no mark.
const countOf = (v) => (Number(v) > 0 ? Math.floor(Number(v)) : 0);
export const finishedOf = (s) => (s ? countOf(s.finished) : 0);
export const finishedBeforeOf = (s) => (s ? countOf(s.finishedBefore) : 0);
export function compareWords(now, before) {
  if (!(before > 0)) return '';
  if (now === before) return 'same as last week';
  return now > before ? `${now - before} more than last week` : `${before - now} fewer than last week`;
}
export function finishedWords(n, before = 0) {
  if (!(n > 0)) return '';
  const than = compareWords(n, before);
  return `${n} finished this week${than ? `, ${than}` : ''}`;
}
function paintHead({ summary = '' } = {}) {
  const greet = $('today-greeting');
  if (greet) { greet.textContent = greetingWords(); greet.hidden = false; }
  const sum = $('today-summary');
  if (sum) { sum.innerHTML = summary; sum.hidden = !summary; }
}
// A row's title as Home draws it: a doubled leading area word dropped ("Research: Research from any AI" says "Research from any AI"),
// the same rule as the next step's sentence (public/lead-title.js, shared with the server). Display only: the object's own title,
// its link and its ref are never changed.
const shownTitle = (r) => (window.LeadTitle ? window.LeadTitle.leadTitle(r && r.title) : String((r && r.title) ?? '')) || 'Untitled';
// What a row says at its end: why it needs the person, or when it is on.
function rowWhen(r) {
  if (r.why === 'overdue') return `${plural(lateDays(r), 'day', 'days')} late`;
  if (r.why === 'due') return 'Due today';
  if (r.why === 'answer') {
    if (r.days === null || r.days === undefined || r.days < 0) return 'Needs your answer';
    if (r.days === 0) return 'Closes today';
    if (r.days === 1) return 'Closes tomorrow';
    return `Closes in ${r.days} days`;
  }
  if (r.why === 'ask') return 'Asks you';
  if (r.allDay) return 'All day';
  const ms = Date.parse(r.when);
  return Number.isFinite(ms) ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(ms)) : '';
}
// A pointer the page can open: { module, kind, scope: 'space', space, id }.
const isRef = (ref) => Boolean(ref && typeof ref.module === 'string' && typeof ref.kind === 'string' && typeof ref.id === 'string');

// An owner's or the admin's ask (phase 3): where it is answered, the bell's own link ("/?setup=<space>#members"), or ''. Only an
// address on this site that starts with "/?" is taken.
const askHref = (r) => (r && r.ask && typeof r.ask.href === 'string' && /^\/\?[A-Za-z0-9_=&%.-]+(#[A-Za-z0-9_-]+)?$/.test(r.ask.href) ? r.ask.href : '');
const ASK_ICONS = { access: 'user-plus' };

// A status's shape, by its tone (plan-home-vision.md, principle 8): a triangle for late, a clock for due or behind, a check for on
// track (and for done). The words always come with it.
// Late is the shared mark (.sdk-mark, system.css): the same triangle the week and every page use. The words come with it, so it is
// hidden from a screen reader.
const SHAPE = { danger: 'triangle-exclamation', warn: 'clock', ok: 'check', neutral: 'check' };
const markHtml = (kind) => `<span class="sdk-mark" data-kind="${kind}" aria-hidden="true"></span>`;
const shapeHtml = (tone, fw = '') => (tone === 'danger' ? markHtml('late') : `<i class="fa-solid fa-${SHAPE[tone] || 'circle-info'}${fw}" aria-hidden="true"></i>`);
// As words in the status colour with the shape and no fill (.home-status): inside a line of other words (Why now, a Then row's context).
const wordsHtml = (tone, words) => `<span class="home-status" data-tone="${tone}">${shapeHtml(tone, ' fa-fw')} ${escapeHtml(words)}</span>`;
const statusHtml = (tone, words, cls = '', late = 0) => `<span class="sdk-status${cls ? ` ${cls}` : ''}" data-tone="${tone}">${late ? latelineHtml(late) : shapeHtml(tone)}${escapeHtml(words)}</span>`;
// How urgent a Needs you row is, as the status label at its end (words first, the tone second): overdue in the danger tone,
// due today (and a vote that closes today) in the warn tone; the rest of the answers and the asks stay quiet text, so the late
// things are what the eye finds.
function urgencyOf(r) {
  if (r.why === 'overdue') return 'danger';
  if (r.why === 'due' || (r.why === 'answer' && r.days === 0)) return 'warn';
  return '';
}
// Where a timed Today row stands against now: 'past' (over), 'now' (on), or '' (later, or all day).
function onState(r, now = Date.now()) {
  if (r.allDay) return '';
  const start = Date.parse(r.when);
  if (!Number.isFinite(start)) return '';
  const end = Number.isFinite(Date.parse(r.end)) ? Date.parse(r.end) : start + 30 * 60000;
  if (end <= now) return 'past';
  return start <= now ? 'now' : '';
}

// A row. `then` draws it as one of the next step's "Then" lines (.today-then-row, not a group's .today-row), with one line of its
// space's context after the space's name. `i` is its place in `rows`, which a click opens. `here` draws it inside its own space's
// overview: the module alone, since the space is the page.
function rowHtml(r, i, then = false, here = false) {
  const href = isRef(r.ref) ? tileRefTarget(r.ref).href : askHref(r);
  // The module's icon as the tiles draw it (a Font Awesome name); an icon the picker knows by id is looked up. An ask has no module:
  // its kind's icon.
  const name = r.module && typeof r.module.icon === 'string' ? r.module.icon : (r.ask && ASK_ICONS[r.ask.kind]) || '';
  const icon = /^[a-z0-9-]{1,40}$/.test(name) ? `fa-solid fa-${name}` : iconClasses(name || 'circle');
  const space = r.space && r.space.name ? r.space.name : '';
  // The space first (where it is), then the module: the space is what tells two rows apart. A Then line says the space and its
  // context instead (its pace, else its next phase), since the module is in the icon.
  const context = then ? contextHtml(r) : '';
  const where = then ? escapeHtml(space) : escapeHtml([here ? '' : space, r.module && r.module.name].filter(Boolean).join(' · '));
  const sub = [where, context].filter(Boolean).join(' · ');
  const title = `<span class="sdk-row-main"><span class="sdk-row-title">${escapeHtml(shownTitle(r))}</span>${sub ? `<span class="sdk-row-sub">${sub}</span>` : ''}</span>`;
  const go = '<i class="fa-solid fa-chevron-right fa-fw today-row-go" aria-hidden="true"></i></a></li>';
  const open = `<li><a class="sdk-row ${then ? 'today-then-row' : 'today-row'}" href="${escapeHtml(href)}" data-row="${i}" data-why="${escapeHtml(r.why)}"`;
  // A Today row is an agenda line: the time first, in its own column, then what and where. Over is dimmed; on now says so, with
  // the live dot.
  if (r.why === 'on') {
    const state = onState(r);
    return `${open}${state ? ` data-state="${state}"` : ''}>`
      + `<span class="sdk-row-meta today-time">${escapeHtml(rowWhen(r))}</span>`
      + title
      + (state === 'now' ? '<span class="sdk-status today-now" data-tone="ok"><span class="sdk-chip-dot" aria-hidden="true"></span>Now</span>' : '')
      + go;
  }
  const tone = urgencyOf(r);
  const meta = tone ? statusHtml(tone, rowWhen(r), 'sdk-row-meta', r.why === 'overdue' ? lateDays(r) : 0) : `<span class="sdk-row-meta">${escapeHtml(rowWhen(r))}</span>`;
  return `${open}>`
    + `<span class="sdk-card-icon" aria-hidden="true"><i class="${escapeHtml(icon)}"></i></span>`
    + title + meta + go;
}

// --- The focus's context (plan-home-vision.md, phase 2): only what this read says, never a reason written by hand. ---------------
let spacesById = new Map(); // the answer's `spaces`, by id: each row's space's `phases` (pace, next)
let readDay = ''; // the answer's `day`, YYYY-MM-DD in the person's zone
// A space's phases from the read, or null (no phases, or a space the read gives no row for).
const phasesOf = (r) => {
  const s = r && r.space && r.space.id ? spacesById.get(r.space.id) : null;
  return s && s.phases && typeof s.phases === 'object' ? s.phases : null;
};
// A space's pace as a status, from its `phases` (plan-home-vision.md, principle 8): { tone, dir, words }; `dir` is the arrow of the
// shared .sdk-pace, 'down' when behind or late, 'up' when ahead, '' on pace; null when the phase is not judged or is done. The space
// cards (space.js) draw the same.
export function paceStatus(p) {
  const pace = p && p.pace;
  if (!pace || typeof pace.words !== 'string' || !pace.words || pace.state === 'done') return null;
  const tone = ['danger', 'warn', 'ok'].includes(pace.tone) ? pace.tone : 'neutral';
  const dir = pace.state === 'behind' || pace.state === 'late' ? 'down' : pace.state === 'ahead' ? 'up' : '';
  return { tone, dir, words: pace.words };
}
// The space's pace: the arrow and its words (.sdk-pace, "Behind by 5 days" with an arrow down in the warn colour); on pace, the words
// with a check (principle 8); or ''.
function paceHtml(p) {
  const pace = paceStatus(p);
  if (!pace) return '';
  if (!pace.dir) return wordsHtml(pace.tone, pace.words);
  return `<span class="sdk-pace" data-dir="${pace.dir}" data-tone="${pace.tone}"><i class="fa-solid fa-arrow-${pace.dir} fa-fw sdk-pace-arrow" aria-hidden="true"></i><span class="sdk-pace-words">${escapeHtml(pace.words)}</span></span>`;
}
// Why now's phase line says what it is (Thomas, 2026-12-18: "Test in 2 days" read like a stray flag): "Next phase, Test, starts in
// 2 days" (or "starts tomorrow"), from the read's `phases.nextPhase` (its name and the days until it starts). '' when the read gives
// no next phase: nothing is guessed from the strip's words.
// `short`: a Then row's line, which has room for less ("Trip starts in 10 days": the same fact without the "Next phase," lead).
function nextPhaseWords(p, short = false) {
  const n = p && p.nextPhase;
  if (!n || typeof n.name !== 'string' || !n.name.trim() || !Number.isInteger(n.days) || n.days < 1) return '';
  return `${short ? '' : 'Next phase, '}${n.name.trim()}${short ? '' : ','} starts ${n.days === 1 ? 'tomorrow' : `in ${n.days} days`}`;
}
// One line of a Then row's context: its space's pace (status words, inside the row's quiet line), else its next phase from the same
// data as Why now, in its shorter words ("Trip starts in 10 days": the full "Next phase, Trip, starts in 10 days" is cut on a row's
// one line), else nothing.
function contextHtml(r) {
  const p = phasesOf(r);
  return paceHtml(p) || escapeHtml(nextPhaseWords(p, true));
}
// "Sun, Dec 13": a day `back` days before the read's day.
function shortDay(back) {
  const ms = Date.parse(`${readDay || localDay()}T12:00:00Z`) - back * 86400000;
  return Number.isFinite(ms) ? new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(ms)) : '';
}
// The lateness line (.sdk-lateline, system.css; design 5b's rule, Thomas 2026-12-18): the shared late mark (.sdk-mark, a red triangle)
// once for each day late up to a week; past a week one triangle only, and the words beside it say the number ("84 days late"). A
// picture: hidden from a screen reader, since its words always sit beside it. Home's Why now, its late rows, the week's Late column and
// the space cards (space.js) draw it.
export const LATE_WEEK = 7;
export function latelineHtml(late) {
  const days = Math.max(1, Math.round(Number(late) || 1));
  return `<span class="sdk-lateline" aria-hidden="true">${markHtml('late').repeat(days <= LATE_WEEK ? days : 1)}</span>`;
}
// When a vote closes, in words: "Closes at 6:00 PM" today, "Closes tomorrow", "Closes Friday", or ''.
function closesWords(r) {
  if (r.days === null || r.days === undefined || r.days < 0) return '';
  const ms = Date.parse(r.when);
  if (r.days === 0) return Number.isFinite(ms) ? `Closes at ${new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(ms))}` : 'Closes today';
  if (r.days === 1) return 'Closes tomorrow';
  if (r.days < 7 && Number.isFinite(ms)) return `Closes ${new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(new Date(ms))}`;
  return rowWhen(r);
}
// The next step's "Why now": a short list under its sentence, each line from the read. '' when the read says nothing more.
function whyHtml(r) {
  if (!r) return '';
  const lines = [];
  if (r.why === 'overdue') {
    const late = lateDays(r);
    lines.push(`<li class="today-why-late">${latelineHtml(late)}<span>Due ${escapeHtml(shortDay(late))} · ${escapeHtml(plural(late, 'day', 'days'))} late</span></li>`);
  }
  if (r.why === 'due') lines.push(`<li>${wordsHtml('warn', 'Due today')}</li>`);
  if (r.why === 'answer') {
    const closes = closesWords(r);
    if (closes) lines.push(`<li>${r.days === 0 ? wordsHtml('warn', closes) : `<i class="fa-solid fa-clock fa-fw today-why-icon" aria-hidden="true"></i><span>${escapeHtml(closes)}</span>`}</li>`);
  }
  const p = phasesOf(r);
  const pace = paceHtml(p);
  const phase = p && p.label && typeof p.label.name === 'string' ? p.label.name : '';
  if (pace) lines.push(`<li>${pace}${phase ? ` <span class="today-why-sub">in the ${escapeHtml(phase)} phase</span>` : ''}</li>`);
  const next = nextPhaseWords(p);
  if (next) lines.push(`<li><i class="fa-solid fa-flag fa-fw today-why-icon" aria-hidden="true"></i><span>${escapeHtml(next)}</span></li>`);
  if (!lines.length) return '';
  return '<div class="today-why" id="today-why"><p class="today-why-head" id="today-why-head">Why now</p>'
    + `<ul class="today-why-list" aria-labelledby="today-why-head">${lines.join('')}</ul></div>`;
}
// The same object? (The next step's row and a Needs you row are two copies of one object in the answer.)
function sameRow(a, b) {
  if (!a || !b) return false;
  if (isRef(a.ref) && isRef(b.ref)) return a.ref.module === b.ref.module && a.ref.kind === b.ref.kind && a.ref.space === b.ref.space && a.ref.id === b.ref.id;
  if (a.ask && b.ask) return a.ask.id === b.ask.id;
  return false;
}
const THEN = 3; // the most Then lines under the next step
let needsOpen = false; // "All N that need you" is open: the whole of Needs you under Then
// "Then": up to three rows after the next step (Needs you first, then what is still on today; never the next step's own row),
// each with its status and its space's context. When Needs you holds more than the next step and these lines show, "All N that need
// you" opens the whole list (a disclosure: the rows as Needs you draws them, each with its link and its lateness), so nothing
// that needs the person is ever out of reach once the separate Needs you list left Home (Thomas, 2026-12-18: the second layout pass).
// Then is a card like the next step beside it (the shared .sdk-card; Thomas, 2026-12-18: "Then" is the same card as the hero, its
// label inside it), the disclosure at its foot (`html`). The opened list is returned apart (`list`), so it runs under both cards at the full
// width and the two cards keep one height.
function thenHtml(needs, next) {
  const picked = rows.map((r, i) => ({ r, i }))
    .filter(({ r }) => !sameRow(r, next) && (r.why !== 'on' || onState(r) !== 'past'))
    .slice(0, THEN);
  if (!picked.length) return { html: '', list: '' };
  const shown = picked.filter(({ r }) => r.why !== 'on').length + (needs.some((r) => sameRow(r, next)) ? 1 : 0);
  const more = needs.length > shown;
  if (!more) needsOpen = false;
  const all = more
    ? `<button class="btn btn-small btn-quiet today-then-all" type="button" id="today-then-all" aria-expanded="${needsOpen}" aria-controls="today-needs">`
      + `All ${needs.length} that need you<i class="fa-solid fa-chevron-down fa-fw today-then-all-icon" aria-hidden="true"></i></button>`
    : '';
  const list = more && needsOpen
    ? '<div class="sdk-list-group today-needs" id="today-needs" data-group="needs">'
      + '<h4 class="visually-hidden" id="today-needs-title">Everything that needs you</h4>'
      + `<ul class="sdk-list today-list" data-joined aria-labelledby="today-needs-title">${needs.map((r, i) => rowHtml(r, i)).join('')}</ul></div>`
    : '';
  const html = '<div class="sdk-card sdk-list-group today-then" id="today-then">'
    + '<h3 class="sdk-group-head today-then-head" id="today-then-title">Then</h3>'
    + `<ul class="sdk-list today-list" data-joined aria-labelledby="today-then-title">${picked.map(({ r, i }) => rowHtml(r, i, true)).join('')}</ul>`
    + all
    + '</div>';
  return { html, list };
}

// --- The week (plan-home-vision.md, phase 7): the read's `week`, seven days from today. ---------------------------------------------
const WEEK_MARK = { event: 'event', due: 'due', decision: 'decision' }; // an entry's kind, as the shared mark's
const WEEK_WORD = { event: 'Event', due: 'Due', decision: 'Decision' }; // and as words, for a screen reader
let weekEntries = []; // what the week's links point at, by data-week
// "Today", else "Sat 19": a day of the week, short, with its date.
function weekDayLabel(ymd, i) {
  if (i === 0) return { day: 'Today', date: '', full: `Today, ${dayHeading(ymd)}` };
  const ms = Date.parse(`${ymd}T12:00:00Z`);
  if (!Number.isFinite(ms)) return { day: '', date: '', full: '' };
  const f = (o) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...o }).format(new Date(ms));
  return { day: f({ weekday: 'short' }), date: f({ day: 'numeric' }), full: dayHeading(ymd) };
}
// `into`: the list a click looks the entry up in (the strip's, or the overview's); `space`: say the space's name (not inside its overview).
function weekEntryHtml(e, { into = weekEntries, space: saySpace = true } = {}) {
  const i = into.push(e) - 1;
  const kind = WEEK_MARK[e.kind] || 'event';
  // Its object's address, as a row's; one with no object enters its space (the card's own address).
  const href = isRef(e.ref) ? tileRefTarget(e.ref).href : e.space && typeof e.space.id === 'string' ? `/#join=${encodeURIComponent(e.space.id)}` : '#';
  const ms = e.time ? Date.parse(e.time) : NaN;
  const time = !e.allDay && Number.isFinite(ms) ? new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(ms)) : '';
  const space = saySpace && e.space && e.space.name ? e.space.name : '';
  // A long title is cut at two lines (style.css); the whole of it is the link's tooltip.
  return `<li><a class="today-week-entry" href="${escapeHtml(href)}" data-week="${i}" data-kind="${kind}" title="${escapeHtml([time, shownTitle(e)].filter(Boolean).join(' '))}">`
    + `${markHtml(kind)}<span class="today-week-what"><span class="visually-hidden">${WEEK_WORD[kind]}: </span>`
    + `<span class="today-week-title">${time ? `<time class="today-week-time">${escapeHtml(time)}</time> ` : ''}${escapeHtml(shownTitle(e))}</span>`
    + (space ? `<span class="today-week-space">${escapeHtml(space)}</span>` : '')
    + '</span></a></li>';
}
// The week's Late column (design 5b): the read's overdue rows (Needs you, `why: 'overdue'`), the oldest first, each with its lateness
// line (a triangle a day up to a week, then one and the number), its space and how late in words. A link opens its object as a row
// does (data-row, its place in `rows`). At most three, as a day, then "+N more" ("All N that need you" under Then has every one).
const LATE_SHOWN = 3;
// A day shows its first three entries in the read's order, then "+N more" (the rest of the read's, and its own `more`), so the strip
// stays short and the space cards come soon after it (Thomas, 2026-12-18, the second layout pass).
const WEEK_SHOWN = 3;
function lateColumnHtml(needs) {
  const late = needs.map((r, i) => ({ r, i })).filter(({ r }) => r.why === 'overdue')
    .sort((a, b) => lateDays(b.r) - lateDays(a.r) || a.i - b.i);
  if (!late.length) return '';
  const shown = late.slice(0, LATE_SHOWN);
  const more = late.length - shown.length;
  const entry = ({ r, i }) => {
    const href = isRef(r.ref) ? tileRefTarget(r.ref).href : askHref(r) || (r.space && typeof r.space.id === 'string' ? `/#join=${encodeURIComponent(r.space.id)}` : '#');
    const days = plural(lateDays(r), 'day', 'days');
    return `<li><a class="today-week-entry" href="${escapeHtml(href)}" data-row="${i}" data-kind="late" title="${escapeHtml(shownTitle(r))}">`
      + `${latelineHtml(lateDays(r))}<span class="today-week-what"><span class="visually-hidden">Late: </span>`
      + `<span class="today-week-title">${escapeHtml(shownTitle(r))}</span>`
      + `<span class="today-week-space">${escapeHtml([r.space && r.space.name, days].filter(Boolean).join(' · '))}</span>`
      + '</span></a></li>';
  };
  return `<li class="today-week-day" data-late data-day="late"${weekPick === 'late' ? ' data-picked' : ''}>`
    + `<h4 class="today-week-label"><span aria-hidden="true">Late <b>${late.length}</b></span><span class="visually-hidden">Late, ${plural(late.length, 'thing', 'things')}</span></h4>`
    + `<ul class="today-week-list">${shown.map(entry).join('')}</ul>`
    + (more ? `<p class="today-week-more">+${more} more</p>` : '')
    + '</li>';
}
// The strip: its head with the key (the marks in words), then the Late column when something is late, then a column a day. '' when
// nothing is late and the whole week holds nothing.
let weekPick = null; // the phone's picked column: 'late' or a day's place (0 is today), kept across reads while it is still there
// The phone's one line, as the shared day chips (.sdk-daystrip, .sdk-daychip, system.css): a chip a column, "Late" and its count, then
// "Today" and each day short with its date, and under the date the marks of up to three of its entries (a picture: the chip's name says
// the day and how many). The picked chip is aria-current, as the chips mark the day being looked at; a day with nothing is .is-empty.
const PICK_MARKS = 3;
function weekPickHtml(days, lateCount) {
  const chip = (key, top, date, kinds, said, extra = '') => `<button class="sdk-daychip today-week-pick${extra}" type="button" data-pick="${key}"`
    + `${weekPick === key ? ' aria-current="true"' : ''} aria-label="${escapeHtml(said)}"><span aria-hidden="true">${escapeHtml(top)}</span>`
    + `<b aria-hidden="true">${escapeHtml(date)}</b><span class="today-week-pick-marks" aria-hidden="true">${kinds.slice(0, PICK_MARKS).map(markHtml).join('')}</span></button>`;
  const late = lateCount ? chip('late', 'Late', String(lateCount), ['late'], `Late, ${plural(lateCount, 'thing', 'things')}`, ' today-week-pick-late') : '';
  return `<div class="sdk-daystrip today-week-picks" role="group" aria-label="Pick a day">${late}${days.map((d, i) => {
    const ms = Date.parse(`${d.day}T12:00:00Z`);
    const f = (o) => (Number.isFinite(ms) ? new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...o }).format(new Date(ms)) : '');
    const entries = Array.isArray(d.entries) ? d.entries.filter((e) => e && typeof e === 'object') : [];
    const n = entries.length + (Number(d.more) > 0 ? Number(d.more) : 0);
    return chip(String(i), i === 0 ? 'Today' : f({ weekday: 'short' }), f({ day: 'numeric' }), entries.map((e) => WEEK_MARK[e.kind] || 'event'),
      `${weekDayLabel(d.day, i).full}, ${n ? plural(n, 'thing', 'things') : 'nothing'}`, n ? '' : ' is-empty');
  }).join('')}</div>`;
}
function weekHtml(week, needs = []) {
  weekEntries = [];
  const days = (Array.isArray(week) ? week : []).filter((d) => d && typeof d.day === 'string').slice(0, 7);
  const count = (d) => (Array.isArray(d.entries) ? d.entries.length : 0) + (Number(d.more) > 0 ? Number(d.more) : 0);
  const lateCount = needs.filter((r) => r && r.why === 'overdue').length;
  // The phone's pick: kept while its column is still drawn, else the first column with something in it (Late, then today on).
  const keys = [...(lateCount ? ['late'] : []), ...days.map((_, i) => String(i))];
  const full = [...(lateCount ? ['late'] : []), ...days.map((d, i) => (count(d) > 0 ? String(i) : '')).filter(Boolean)];
  if (!keys.includes(weekPick)) weekPick = full[0] || '0';
  const late = lateColumnHtml(needs);
  if (!late && !days.some((d) => count(d) > 0)) return '';
  const kinds = new Set(days.flatMap((d) => (Array.isArray(d.entries) ? d.entries : []).map((e) => WEEK_MARK[e.kind] || 'event')));
  if (late) kinds.add('late');
  const key = ['event', 'due', 'late', 'decision'].filter((k) => kinds.has(k))
    .map((k) => `<li>${markHtml(k)}${k === 'late' ? 'Late, one a day' : WEEK_WORD[k]}</li>`).join('');
  const cols = days.map((d, i) => {
    const label = weekDayLabel(d.day, i);
    const all = Array.isArray(d.entries) ? d.entries.filter((e) => e && typeof e === 'object') : [];
    const entries = all.slice(0, WEEK_SHOWN);
    const more = all.length - entries.length + (Number(d.more) > 0 ? Number(d.more) : 0);
    const n = entries.length + more;
    return `<li class="today-week-day" data-day="${i}"${i === 0 ? ' data-today' : ''}${n ? '' : ' data-empty'}${weekPick === String(i) ? ' data-picked' : ''}>`
      + `<h4 class="today-week-label"><span aria-hidden="true">${escapeHtml(label.day)}${label.date ? ` <b>${escapeHtml(label.date)}</b>` : ''}</span><span class="visually-hidden">${escapeHtml(label.full)}${n ? `, ${plural(n, 'thing', 'things')}` : ', nothing'}</span></h4>`
      + (entries.length ? `<ul class="today-week-list">${entries.map((e) => weekEntryHtml(e)).join('')}</ul>` : '')
      + (more ? `<p class="today-week-more">+${more} more</p>` : '')
      + (n ? '' : '<p class="today-week-none">Nothing on this day.</p>')
      + '</li>';
  }).join('');
  return `<div class="today-week" id="today-week"${late ? ' data-late' : ''}>`
    + `<div class="today-week-head"><h3 class="sdk-group-head" id="today-week-title">This week</h3>${key ? `<ul class="today-week-key" aria-label="Key">${key}</ul>` : ''}</div>`
    + weekPickHtml(days, lateCount)
    + `<ol class="today-week-days" aria-labelledby="today-week-title">${late}${cols}</ol>`
    + '</div>';
}

// The tally over a space's overview's Needs you (the shared .sdk-tally, system.css, Progress): one bar split by why, each part as long as its count, and
// its key in words under it, so the colour is never the only way to read it. The bar is hidden from a screen reader; the key says it.
const TALLY = [
  ['overdue', 'danger', (n) => `${n} overdue`],
  ['due', 'warn', (n) => `${n} due today`],
  ['answer', 'info', (n) => `${n} to answer`],
  ['ask', 'neutral', (n) => plural(n, 'ask', 'asks')],
];
function tallyHtml(needs) {
  const parts = TALLY.map(([why, tone, words]) => ({ tone, n: needs.filter((r) => r.why === why).length, words })).filter((p) => p.n > 0);
  if (!parts.length) return '';
  const all = parts.reduce((a, p) => a + p.n, 0);
  return '<div class="sdk-tally today-tally">'
    + `<span class="sdk-tally-bar" aria-hidden="true">${parts.map((p) => `<span class="sdk-tally-part" data-tone="${p.tone}" style="--w:${((p.n / all) * 100).toFixed(2)}%"></span>`).join('')}</span>`
    + `<ul class="sdk-tally-keys">${parts.map((p) => `<li class="sdk-tally-key" data-tone="${p.tone}"><span class="sdk-tally-swatch" aria-hidden="true"></span>${escapeHtml(p.words(p.n))}</li>`).join('')}</ul>`
    + '</div>';
}

// A Font Awesome name as the server gives a space's or a module's icon, else an icon the picker knows by id.
const iconOf = (name) => (/^[a-z0-9-]{1,40}$/.test(name || '') ? `fa-solid fa-${name}` : iconClasses(name || 'circle'));
// "New since Tuesday": the weekday of the last visit to Home, in the person's zone.
function sinceTitle(since) {
  const ms = Date.parse(since);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  if (d.toDateString() === new Date().toDateString()) return 'New since earlier today';
  return `New since ${new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(d)}`;
}
let rows = []; // what the drawn links point at, by data-row
let nextRow = null;
let lastData = null; // the last answer, drawn again when "All N that need you" opens or closes

// Brief me's place, under the next step: the button, the wait, the paragraph with Close, or the failure with Try again.
function briefHtml() {
  let inner;
  if (brief.state === 'shown') {
    inner = `<p class="today-brief-text" id="today-brief-text">${escapeHtml(brief.text)}</p>`
      + '<button class="btn btn-small btn-quiet today-brief-close" type="button" id="today-brief-close">Close</button>';
  } else if (brief.state === 'error') {
    inner = `<p class="sdk-empty-line" data-kind="error" id="today-brief-error"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> ${escapeHtml(brief.error || BRIEF_FAILED)}</p>`
      + '<span class="today-brief-actions"><button class="btn btn-small" type="button" id="today-brief-retry">Try again</button>'
      + '<button class="btn btn-small btn-quiet" type="button" id="today-brief-close">Close</button></span>';
  } else {
    const busy = brief.state === 'loading';
    inner = `<button class="btn btn-small btn-quiet today-brief-go" type="button" id="today-brief-go"${busy ? ' disabled aria-busy="true"' : ''}>`
      + `<i class="fa-solid fa-${busy ? 'circle-notch fa-spin' : 'wand-magic-sparkles'}" aria-hidden="true"></i> ${busy ? 'Writing the brief...' : 'Brief me'}</button>`;
  }
  return `<div class="today-brief" id="today-brief" data-state="${brief.state}" aria-live="polite">${inner}</div>`;
}
// Draw Brief me again in place, without touching the rows.
function paintBrief() {
  const at = $('today-brief');
  if (at) at.outerHTML = briefHtml();
}
async function askBrief() {
  if (brief.state === 'loading') return;
  brief = { state: 'loading', text: '', error: '' };
  paintBrief();
  try {
    const tz = zone();
    const out = await api('POST', '/api/today/brief', tz ? { tz } : {});
    const text = out && typeof out.text === 'string' ? out.text.trim() : '';
    brief = text ? { state: 'shown', text, error: '' } : { state: 'error', text: '', error: BRIEF_FAILED };
  } catch (err) {
    // A limit (one brief every 30 seconds, the month's allowance) says its own sentence; anything else the plain one.
    brief = { state: 'error', text: '', error: err.status === 429 && err.serverSaid ? err.message : BRIEF_FAILED };
  }
  paintBrief();
  const focus = brief.state === 'shown' ? $('today-brief-close') : $('today-brief-retry');
  focus?.focus();
}

function draw(data) {
  lastData = data;
  const section = $('today');
  const body = $('today-body');
  const start = $('today-start');
  section.removeAttribute('aria-busy');
  $('today-date').textContent = dayHeading(data.day || localDay());
  const needs = Array.isArray(data.needs) ? data.needs : [];
  const on = Array.isArray(data.on) ? data.on : [];
  rows = [...needs, ...on];
  nextRow = data.next && data.next.row ? data.next.row : null;
  readDay = typeof data.day === 'string' ? data.day : '';
  spacesById = new Map((Array.isArray(data.spaces) ? data.spaces : []).filter((x) => x && x.id).map((x) => [x.id, x]));
  let html = '';
  // Brief me: only where the server offers it. Inside the next step's card, at its foot after Open (so Open stays the first stop), so
  // the card and Then beside it start and end level (Thomas, 2026-12-18: no giant empty spaces); alone when there is no next step.
  const briefOn = data.brief === true;
  if (!briefOn) brief = { state: 'idle', text: '', error: '' };
  // The focus: the next step (and Brief me) in the lead column, Then beside it where there is room (.today-focus).
  if (data.next && data.next.text) {
    const toObject = isRef(nextRow && nextRow.ref) || Boolean(askHref(nextRow)); // an object, or an ask: Open; a space: Enter
    // The next step is the page's lead (the shared banner's lead size), in its status colour (principle 8): a call running now in
    // the ok tone, something late in the danger tone, something due today (or a vote closing today) in the warn tone, the rest in the
    // info tone. Its button is the page's one Primary button. Under its sentence, Why now (whyHtml), when the read has any.
    const kind = data.next.why === 'now' ? 'ok' : data.next.why === 'overdue' ? 'danger' : nextRow && urgencyOf(nextRow) === 'warn' ? 'warn' : 'info';
    const why = data.next.why === 'now' ? '' : whyHtml(nextRow);
    const glyph = { now: 'video', overdue: 'triangle-exclamation', due: 'list-check', answer: 'square-poll-vertical', ask: 'user-plus', next: 'calendar-day', back: 'door-open' }[data.next.why] || 'arrow-right';
    // The button says where it goes (Thomas, 2026-12-18: "Open" alone is not click-worthy): "Open in Linden Bakery", the space the
    // object is in; "Open" when the row names no space. One line: a long name ends in an ellipsis, the whole name in its title.
    const where = nextRow && nextRow.space && typeof nextRow.space.name === 'string' ? nextRow.space.name.trim() : '';
    const label = toObject ? (where ? `Open in ${where}` : 'Open') : verb('enter');
    html += `<div class="sdk-banner sdk-banner-lead today-next" id="today-next" data-kind="${kind}" data-why="${escapeHtml(data.next.why)}"${why ? ' data-context' : ''}>`
      + `<span class="sdk-banner-icon" aria-hidden="true"><i class="fa-solid fa-${glyph}"></i></span>`
      + `<div class="sdk-banner-text today-next-main"><span class="today-next-kicker">${data.next.why === 'now' ? 'Happening now' : 'Start here'}</span><span class="today-next-text" id="today-next-text">${escapeHtml(data.next.text)}</span>${why}</div>`
      + `<button class="btn btn-primary sdk-banner-action" type="button" id="today-next-go" aria-describedby="today-next-text"${toObject && where ? ` title="${escapeHtml(label)}"` : ''}><span class="today-next-go-label">${escapeHtml(label)}</span></button>`
      + `${briefOn ? briefHtml() : ''}</div>`;
  } else if (briefOn) html = briefHtml();
  // Then: what comes after the next step, beside it (under it on a narrow screen); the opened "All N" list under both.
  const then = data.next && data.next.text ? thenHtml(needs, nextRow) : { html: '', list: '' };
  if (html || then.html) html = `<div class="today-focus"${then.html ? ' data-then' : ''}><div class="today-lead">${html}</div>${then.html}${then.list}</div>`;
  // The week: the Late column (the overdue rows) and the next seven days across the spaces, under the next step and Then; nothing when
  // it holds nothing. The separate Needs you, Today and New since lists left Home (Thomas, 2026-12-18, the second layout pass): the next
  // step, Then (with "All N that need you"), the week's Late and Today columns and the space cards ("N new since Tue") say them, and the
  // space cards come straight after the week.
  html += weekHtml(data.week, needs);
  if (!needs.length && !on.length && !data.start && !(data.next && data.next.text)) html += '<p class="sdk-empty-line" id="today-empty"><i class="fa-solid fa-mug-hot" aria-hidden="true"></i> Nothing needs you today.</p>';
  body.innerHTML = html;
  paintHead({ summary: data.start && data.start.reason === 'no-spaces' ? '' : summaryHtml(needs, on, Array.isArray(data.spaces) ? data.spaces : []) });
  // The first answer rises in once (style.css, .today-body[data-enter]); a later read is drawn in place, still.
  if (!entered) {
    entered = true;
    body.setAttribute('data-enter', '');
    setTimeout(() => body.removeAttribute('data-enter'), 1200);
  }
  // The start slot (onboarding's seam): no spaces, or spaces with nothing in them yet.
  if (data.start) {
    const none = data.start.reason === 'no-spaces';
    start.innerHTML = `<p class="sdk-empty-line" data-reason="${escapeHtml(data.start.reason)}"><i class="fa-solid fa-${none ? 'door-open' : 'mug-hot'}" aria-hidden="true"></i> ${none ? `You're not in any ${escapeHtml(word('space', { many: true }))} yet.` : 'Nothing needs you today.'}</p>`;
    start.hidden = false;
  } else {
    start.replaceChildren();
    start.hidden = true;
  }
  // Said once when the number changes, and nothing else.
  if (lastNeeds !== needs.length) {
    lastNeeds = needs.length;
    $('today-said').textContent = needs.length ? `${plural(needs.length, 'thing needs', 'things need')} you` : '';
  }
  section.hidden = false;
  // Where things stand (phase 3): the space cards are Home's (space.js draws them in #spaces), from this same read.
  if (hooks.spaces) hooks.spaces(Array.isArray(data.spaces) ? data.spaces : [], { needs, since: data.since || '' }); // and a space's overview
}
function drawLoading() {
  const section = $('today');
  section.setAttribute('aria-busy', 'true');
  $('today-date').textContent = dayHeading(localDay());
  paintHead();
  const skel = '<div class="sdk-skel-row"><span class="sdk-skel sdk-skel-dot"></span><span class="sdk-skel-stack"><span class="sdk-skel sdk-skel-title"></span><span class="sdk-skel sdk-skel-line" style="--w: 60%"></span></span></div>';
  $('today-body').innerHTML = `<div class="sdk-skel-list today-loading" aria-hidden="true">${skel.repeat(3)}</div>`;
  $('today-start').hidden = true;
  section.hidden = false;
}
function drawError() {
  const section = $('today');
  section.removeAttribute('aria-busy');
  $('today-body').innerHTML = '<p class="sdk-empty-line" data-kind="error" id="today-error"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Couldn\'t load today. <button class="btn btn-small" type="button" id="today-retry">Retry</button></p>';
  $('today-start').hidden = true;
  section.hidden = false;
  if (hooks.spaces) hooks.spaces(null); // the space cards fall back to their names, so every space can still be entered
}

// Read Today again. The first read shows the skeleton; later ones keep what is drawn until the answer comes.
export async function refreshToday() {
  if (refused || !started || !$('today')) return;
  const n = ++asking;
  if (!loaded) drawLoading();
  try {
    const tz = zone();
    const data = await api('GET', `/api/today${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`);
    if (n !== asking) return;
    loaded = true;
    draw(data);
  } catch (err) {
    if (n !== asking) return;
    if (err.status === 401 || err.status === 403) { // not for this person: nothing at all
      refused = true;
      $('today').hidden = true;
      if (hooks.spaces) hooks.spaces(null);
      return;
    }
    loaded = false;
    drawError();
  }
}

// Whether Home shows now: #join on screen, with no space's canvas over it.
const homeShown = () => Boolean($('join')) && !$('join').hidden && !document.body.classList.contains('in-space') && !document.hidden;

function onClick(event) {
  if (event.target.closest('#today-retry')) { refreshToday(); return; }
  if (event.target.closest('#today-brief-go, #today-brief-retry')) { askBrief(); return; }
  if (event.target.closest('#today-brief-close')) {
    brief = { state: 'idle', text: '', error: '' };
    paintBrief();
    $('today-brief-go')?.focus();
    return;
  }
  if (event.target.closest('#today-next-go')) { go(nextRow); return; }
  const pick = event.target.closest('#today-week .today-week-pick');
  if (pick) {
    // The phone's week: show the picked column under the line, in place (nothing else is drawn again).
    weekPick = pick.dataset.pick;
    for (const b of $('today-week').querySelectorAll('.today-week-pick')) {
      if (b === pick) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
    for (const d of $('today-week').querySelectorAll('.today-week-day')) d.toggleAttribute('data-picked', d.dataset.day === weekPick);
    return;
  }
  if (event.target.closest('#today-then-all')) {
    // Open or close the whole of Needs you under Then; the button keeps the focus.
    needsOpen = !needsOpen;
    draw(lastData);
    $('today-then-all')?.focus();
    return;
  }
  const link = event.target.closest('.today-row, .today-then-row, .today-week-entry');
  if (!link) return;
  // A click meant for a new tab or window is the browser's.
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(link.dataset.week !== undefined ? weekEntries[Number(link.dataset.week)] : rows[Number(link.dataset.row)]);
}
// Open a row: its object in its space (as a tile opens one), an ask where it is answered (as the bell opens it), or its space
// when it names neither.
function go(r) {
  if (!r) return;
  if (isRef(r.ref)) { openRef(r.ref); return; }
  if (askHref(r)) { window.location.href = askHref(r); return; }
  if (r.space && r.space.id && hooks.enterSpace) hooks.enterSpace(r.space.id);
}

// --- A space's overview (plan-home-vision.md, phase 6, first cut): the parts drawn from this same read for one space. ------------
// space.js draws the overview's page (its address, name, sentence, phase, Budget bar, people, module buttons and Enter); these are the
// read's lists for that one space, drawn with the same pieces as Home's: its Needs you rows (the row, its status label and late mark,
// the tally), its entries in the week (the week's entries with their marks, by day; a day's "+N more" belongs to no one space, so it is
// not said here), and what is new there by module (counts and the module's name, never an object's words). A click on a row or an
// entry opens it as on Home (onOverviewClick). '' before the first answer.
let overviewWeek = []; // what the overview's week entries point at, by data-week
// What is new in one space, a line a module: its kinds added together.
function newByModule(c) {
  const by = new Map();
  for (const l of Array.isArray(c.lines) ? c.lines : []) {
    const m = l && l.module ? l.module : null;
    if (!m || typeof m.name !== 'string') continue;
    const key = m.id || m.name;
    if (!by.has(key)) by.set(key, { module: m, added: 0, changed: 0 });
    const line = by.get(key);
    line.added += l.added > 0 ? l.added : 0;
    line.changed += l.changed > 0 ? l.changed : 0;
  }
  return [...by.values()].filter((l) => l.added + l.changed > 0);
}
export function overviewHtml(spaceId) {
  overviewWeek = [];
  if (!lastData || typeof spaceId !== 'string') return '';
  const inSpace = (r) => Boolean(r && r.space && r.space.id === spaceId);
  let html = '';
  // First, what was finished here this week (the space's row): words only, when more than none.
  const sp = (Array.isArray(lastData.spaces) ? lastData.spaces : []).find((x) => x && x.id === spaceId);
  if (finishedOf(sp) > 0) html = `<p class="overview-finished" data-part="finished">${escapeHtml(finishedWords(finishedOf(sp), finishedBeforeOf(sp)))}</p>`;
  // Needs you: the read's rows for this space, as Home draws them (their place in `rows` is what a click opens).
  const needs = (Array.isArray(lastData.needs) ? lastData.needs : []).map((r, i) => ({ r, i })).filter(({ r }) => inSpace(r));
  html += '<div class="sdk-list-group overview-group" data-part="needs">'
    + `<h3 class="sdk-group-head" id="overview-needs-title"><i class="fa-solid fa-circle-exclamation fa-fw" aria-hidden="true"></i> Needs you${needs.length ? ` <span class="sdk-badge">${needs.length}</span>` : ''}</h3>`
    + (needs.length
      ? tallyHtml(needs.map(({ r }) => r)) + `<ul class="sdk-list today-list" data-joined aria-labelledby="overview-needs-title">${needs.map(({ r, i }) => rowHtml(r, i, false, true)).join('')}</ul>`
      : '<p class="sdk-empty-line" id="overview-needs-none"><i class="fa-solid fa-mug-hot" aria-hidden="true"></i> Nothing needs you here.</p>')
    + '</div>';
  // This week: the days with something of this space's, today first.
  const days = (Array.isArray(lastData.week) ? lastData.week : []).filter((d) => d && typeof d.day === 'string').slice(0, 7)
    .map((d, i) => ({ d, i, entries: (Array.isArray(d.entries) ? d.entries : []).filter((e) => e && typeof e === 'object' && inSpace(e)) }))
    .filter((x) => x.entries.length);
  if (days.length) {
    html += '<div class="sdk-list-group overview-group" data-part="week">'
      + '<h3 class="sdk-group-head" id="overview-week-title"><i class="fa-solid fa-calendar-week fa-fw" aria-hidden="true"></i> This week</h3>'
      + `<ol class="overview-week" aria-labelledby="overview-week-title">${days.map(({ d, i, entries }) => {
        const label = weekDayLabel(d.day, i);
        return `<li class="overview-week-day"${i === 0 ? ' data-today' : ''}><h4 class="overview-week-label">${escapeHtml(i === 0 ? 'Today' : label.full)}</h4>`
          + `<ul class="today-week-list">${entries.map((e) => weekEntryHtml(e, { into: overviewWeek, space: false })).join('')}</ul></li>`;
      }).join('')}</ol>`
      + '</div>';
  }
  // What is new here since the last visit, by module: counts and the module's name.
  const c = lastData.since && Array.isArray(lastData.changed) ? lastData.changed.find((x) => x && inSpace(x)) : null;
  const lines = c ? newByModule(c) : [];
  const messages = c && c.messages > 0 ? c.messages : 0;
  if (lines.length || messages) {
    const counts = (l) => [l.added ? `${l.added} new` : '', l.changed ? `${l.changed} changed` : ''].filter(Boolean).join(' · ');
    html += '<div class="sdk-list-group overview-group" data-part="new">'
      + `<h3 class="sdk-group-head" id="overview-new-title"><i class="fa-solid fa-clock-rotate-left fa-fw" aria-hidden="true"></i> ${escapeHtml(sinceTitle(c.since || lastData.since))}</h3>`
      + '<ul class="sdk-list overview-new" data-joined aria-labelledby="overview-new-title">'
      + lines.map((l) => `<li class="sdk-row overview-new-line"><span class="sdk-card-icon" aria-hidden="true"><i class="${escapeHtml(iconOf(l.module.icon))}"></i></span>`
        + `<span class="sdk-row-main"><span class="sdk-row-title">${escapeHtml(l.module.name)}</span></span><span class="sdk-row-meta">${escapeHtml(counts(l))}</span></li>`).join('')
      + (messages ? `<li class="sdk-row overview-new-line"><span class="sdk-card-icon" aria-hidden="true"><i class="fa-solid fa-comment"></i></span><span class="sdk-row-main"><span class="sdk-row-title">${escapeHtml(plural(messages, 'message', 'messages'))}</span></span></li>` : '')
      + '</ul></div>';
  }
  return html;
}
// A row or a week entry in the overview opens its object in its space, as on Home.
function onOverviewClick(event) {
  const link = event.target.closest('#overview-lists :is(.today-row, .today-week-entry)');
  if (!link) return;
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(link.dataset.week !== undefined ? overviewWeek[Number(link.dataset.week)] : rows[Number(link.dataset.row)]);
}

// The visits record (POST /api/today/seen): `{}` marks Home seen, `{ space }` marks a space entered. Sent when the person
// leaves, never when Home is first drawn, so the New group is there to be read. keepalive lets it finish as the page goes.
// A mark that fails is dropped: nothing on the page depends on it.
function mark(body) {
  if (refused) return;
  try {
    fetch('/api/today/seen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true })
      .catch(() => {});
  } catch { /* a mark is never worth a broken page */ }
}
// The person entered a space (space.js, enterSpace).
export function markSpaceSeen(id) {
  if (typeof id === 'string' && id) mark({ space: id });
}

// Called each time Home's people are drawn (space.js, loadPresence), never for a guest. The first call wires Today up and
// reads it if Home shows; after that Today reads itself again when Home comes back into view.
export function initToday(h = {}) {
  if (h.enterSpace) hooks.enterSpace = h.enterSpace;
  if (h.spaces) hooks.spaces = h.spaces;
  if (h.who) hooks.who = h.who;
  if (started || !$('today')) return;
  started = true;
  $('today').addEventListener('click', onClick);
  $('overview')?.addEventListener('click', onOverviewClick);
  let was = homeShown();
  const look = () => {
    const now = homeShown();
    if (now && !was) refreshToday();
    if (was && !now && loaded && !document.hidden) mark({}); // left Home for a space; a tab switch is not leaving (pagehide marks a close)
    was = now;
  };
  new MutationObserver(look).observe($('join'), { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(look).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', look);
  window.addEventListener('pagehide', () => { if (was && loaded) { was = false; mark({}); } });
  document.addEventListener('app:notification', () => { if (homeShown()) refreshToday(); });
  if (was) refreshToday();
}
