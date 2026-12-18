// Today on Home (documentation/plans/plan-today.md, phase 1b): the top of Home's middle column, above Who's around. The
// date, the one next step, what needs the person (Needs you) and what is on today (Today), read in one request from
// GET /api/today. The server picks and orders everything; this file only draws it, with the shared pieces (the banner, the
// row, the group head, the badge, the skeleton and the empty line) and the theme's tokens.
//
// Opening: a row, or the next step's button, opens the object in its space the way a Home tile does (openRef in
// dashboard.js: tileRefTarget, then the space page's openInSpace, which enters with the module open on the pointer). A
// next step with no object enters its space (the page's own enter, as a space card does). Each row is a link to the same
// address, so a new tab (Ctrl or the middle button) is the browser's own.
//
// Fresh: read when Home comes into view (the first time, and each time it is shown again: #join shown with no space on
// the canvas), when the page becomes visible again, and when the bell's notification arrives while Home shows. No timer.
// A guest, the access key or an agent is refused by the route: nothing is drawn and no error is shown.
//
// Where things stand (phase 3; plan-home-vision.md, decision 8): the answer's `spaces`, with its `needs` and `since`, are handed to
// Home's space cards (space.js, takeSpaceRows: initToday's `spaces` hook), null when the read fails or is refused, so the cards fall
// back to the spaces' names and every space can still be entered.
// An owner's or the admin's ask row (`ask`, no module and no object) opens where it is answered, the bell's own link.
//
// New since (phase 2): a group of the spaces with something new since the person last left Home, from the answer's `changed`
// and `since` (none before the first mark). The notices are not drawn again: the bell lists them. The visits marks go out when
// Home is left (hidden tab, page leaving, or a space entered) and when a space is entered; a failed mark is dropped.
//
// Brief me (phase 5): drawn under the next step only when the answer says `brief: true` (the one AI policy lets this person use
// AI here), so an environment with no AI service shows nothing new. It asks POST /api/today/brief and shows its one paragraph
// with Close; while it waits the button says so, and a failure says "Couldn't write the brief. Try again." It never changes the
// rows or the next step, and Today's own read never waits for it.
//
// How it reads (Thomas, 2026-12-17: "better visual hierarchy and data visualization"): loudest first. The date is the page's title;
// the next step is the shared banner's lead size with the page's one Primary button; each group is a quiet head, its picture and its
// rows in one joined box (.sdk-list[data-joined]). Needs you carries the tally (.sdk-tally: how many are overdue, due, to answer, asks,
// in a split bar and in words) and each late or due row a status label in its tone; Today carries the day line (.sdk-dayline: the timed
// rows on the day's hours, a line at now) and its rows read time first, the past ones dimmed and the one on now saying Now; New since
// gives each space its count, large, with a short bar of its share of the busiest. Every picture is drawn from the same answer and has
// its words beside it or as its name.
//
// The focus, with its context (plan-home-vision.md, phase 2): the next step carries a "Why now" under its sentence, built only from
// what this read already says: how late (the lateness line, .sdk-lateline: a mark a day, the late ones red triangles), the space's
// pace ("Behind by 5 days", from its `phases.pace`), its next phase ("Tiling in 17 days", `phases.next`) and, for a vote, when it
// closes. Where the read says none of these, nothing is drawn: no reason is ever written by hand. Under it, "Then": up to three of the
// other rows (Needs you first, then what is still on today), each with its status label and one line of its space's context, and a
// button to the whole Needs you list. Status reads as words in its colour with a shape (principle 8): a triangle for late (the shared
// mark, .sdk-mark), a clock for due, a check for on track; the pace is the shared .sdk-pace, an arrow down when behind or late and up
// when ahead, with its words.
//
// The week (plan-home-vision.md, phase 7): under the next step and Then, the seven days of the read's `week` (today first), each day's
// entries with the shared marks by kind (.sdk-mark: an event a circle, due a square, a vote closing a diamond), the time when there is
// one, the space's name, and "+N more" for the rest. An entry opens its object as a row does. A day with nothing says nothing; a week
// with nothing is not drawn at all.
//
// The head and the focus (Thomas, 2026-12-18: Home is the gateway, it should feel personal and show progress): over the date a greeting
// by the time of day with the person's first name, and one or two sentences of the read's own counts (how many things need you and
// across how many spaces, how many spaces are on pace or ahead). The next step leads a two-column focus with Then beside it where there
// is room. The first answer rises in once; a later read is drawn in place, and nothing moves with prefers-reduced-motion.
//
// A space's overview (plan-home-vision.md, phase 6, first cut): space.js draws the page at "/?overview=<space>"; overviewHtml gives it
// this read's lists for that one space with the same pieces (the Needs you rows, the week's entries, what is new by module), and a
// click on one opens it as here (onOverviewClick).
import { api, escapeHtml, iconClasses, word, verb } from '/brand.js';
import { tileRefTarget } from '/primary-nav.js';
import { openRef } from '/dashboard.js';

const SHOWN = 5; // rows a group shows before "N more"
const $ = (id) => document.getElementById(id);

let hooks = { enterSpace: null, spaces: null, who: null };
let entered = false; // the first answer has been drawn once: the entrance plays only then (never on a later read)
let started = false;
let refused = false; // the route said no (a guest, the access key, an agent): nothing is drawn, nothing is asked again
let loaded = false; // a first answer is drawn: later reads keep it in place until the next answer
let asking = 0;
let lastNeeds = null; // the count last said aloud
const open = new Set(); // groups opened past their first five ("N more")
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
  return out.join(' ');
}
function paintHead({ summary = '' } = {}) {
  const greet = $('today-greeting');
  if (greet) { greet.textContent = greetingWords(); greet.hidden = false; }
  const sum = $('today-summary');
  if (sum) { sum.innerHTML = summary; sum.hidden = !summary; }
}
// What a row says at its end: why it needs the person, or when it is on.
function rowWhen(r) {
  if (r.why === 'overdue') return `Overdue by ${plural(Math.max(1, -(r.days || 0)), 'day', 'days')}`;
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
const statusHtml = (tone, words, cls = '') => `<span class="sdk-status${cls ? ` ${cls}` : ''}" data-tone="${tone}">${shapeHtml(tone)}${escapeHtml(words)}</span>`;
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
  const title = `<span class="sdk-row-main"><span class="sdk-row-title">${escapeHtml(r.title || 'Untitled')}</span>${sub ? `<span class="sdk-row-sub">${sub}</span>` : ''}</span>`;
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
  const meta = tone ? statusHtml(tone, rowWhen(r), 'sdk-row-meta') : `<span class="sdk-row-meta">${escapeHtml(rowWhen(r))}</span>`;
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
// The space's next phase in words ("Tiling in 17 days"), or ''.
const nextPhase = (p) => (p && typeof p.next === 'string' ? p.next : '');
// One line of a Then row's context: its space's pace (status words, inside the row's quiet line), else its next phase, else nothing.
function contextHtml(r) {
  const p = phasesOf(r);
  return paceHtml(p) || escapeHtml(nextPhase(p));
}
// "Sun, Dec 13": a day `back` days before the read's day.
function shortDay(back) {
  const ms = Date.parse(`${readDay || localDay()}T12:00:00Z`) - back * 86400000;
  return Number.isFinite(ms) ? new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(ms)) : '';
}
// The lateness line (.sdk-lateline, system.css): the due day's square, then a red triangle for each day late, today's the largest.
// Past 14 days the line is cut before today's mark. Its words sit beside it, so the marks are hidden from a screen reader.
const LATE_MARKS = 14;
function latelineHtml(late) {
  const day = (today) => `<span class="sdk-lateline-day" data-kind="late"${today ? ' data-today' : ''}></span>`;
  const shown = Math.min(late, LATE_MARKS);
  const marks = '<span class="sdk-lateline-day" data-kind="due"></span>'
    + day(false).repeat(shown - 1)
    + (late > LATE_MARKS ? '<span class="sdk-lateline-more">…</span>' : '')
    + day(true);
  return `<span class="sdk-lateline" aria-hidden="true">${marks}</span>`;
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
    const late = Math.max(1, -(r.days || 0));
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
  if (pace) lines.push(`<li>${pace}${phase ? ` <span class="today-why-sub">in ${escapeHtml(phase)}</span>` : ''}</li>`);
  const next = nextPhase(p);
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
// "Then": up to three rows after the next step (Needs you first, then what is still on today; never the next step's own row),
// each with its status and its space's context, then a button to the whole of Needs you when it holds more than is shown here.
function thenHtml(needs, next) {
  const picked = rows.map((r, i) => ({ r, i }))
    .filter(({ r }) => !sameRow(r, next) && (r.why !== 'on' || onState(r) !== 'past'))
    .slice(0, THEN);
  if (!picked.length) return '';
  // The button only when Needs you holds more than the next step and these lines already show.
  const shown = picked.filter(({ r }) => r.why !== 'on').length + (needs.some((r) => sameRow(r, next)) ? 1 : 0);
  const all = needs.length > shown
    ? `<button class="btn btn-small btn-quiet today-then-all" type="button" id="today-then-all">All ${needs.length} that need you</button>`
    : '';
  return '<div class="sdk-list-group today-then" id="today-then">'
    + '<h3 class="sdk-group-head today-then-head" id="today-then-title">Then</h3>'
    + `<ul class="sdk-list today-list" data-joined aria-labelledby="today-then-title">${picked.map(({ r, i }) => rowHtml(r, i, true)).join('')}</ul>`
    + all
    + '</div>';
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
  return `<li><a class="today-week-entry" href="${escapeHtml(href)}" data-week="${i}" data-kind="${kind}">`
    + `${markHtml(kind)}<span class="today-week-what"><span class="visually-hidden">${WEEK_WORD[kind]}: </span>`
    + `<span class="today-week-title">${time ? `<time class="today-week-time">${escapeHtml(time)}</time> ` : ''}${escapeHtml(e.title || 'Untitled')}</span>`
    + (space ? `<span class="today-week-space">${escapeHtml(space)}</span>` : '')
    + '</span></a></li>';
}
// The strip: its head with the key (the three marks in words), then a column a day. '' when the whole week holds nothing.
function weekHtml(week) {
  weekEntries = [];
  const days = (Array.isArray(week) ? week : []).filter((d) => d && typeof d.day === 'string').slice(0, 7);
  const count = (d) => (Array.isArray(d.entries) ? d.entries.length : 0) + (Number(d.more) > 0 ? Number(d.more) : 0);
  if (!days.some((d) => count(d) > 0)) return '';
  const kinds = new Set(days.flatMap((d) => (Array.isArray(d.entries) ? d.entries : []).map((e) => WEEK_MARK[e.kind] || 'event')));
  const key = ['event', 'due', 'decision'].filter((k) => kinds.has(k))
    .map((k) => `<li>${markHtml(k)}${WEEK_WORD[k]}</li>`).join('');
  const cols = days.map((d, i) => {
    const label = weekDayLabel(d.day, i);
    const entries = Array.isArray(d.entries) ? d.entries.filter((e) => e && typeof e === 'object') : [];
    const more = Number(d.more) > 0 ? Number(d.more) : 0;
    const n = entries.length + more;
    return `<li class="today-week-day"${i === 0 ? ' data-today' : ''}${n ? '' : ' data-empty'}>`
      + `<h4 class="today-week-label"><span aria-hidden="true">${escapeHtml(label.day)}${label.date ? ` <b>${escapeHtml(label.date)}</b>` : ''}</span><span class="visually-hidden">${escapeHtml(label.full)}${n ? `, ${plural(n, 'thing', 'things')}` : ', nothing'}</span></h4>`
      + (entries.length ? `<ul class="today-week-list">${entries.map((e) => weekEntryHtml(e)).join('')}</ul>` : '')
      + (more ? `<p class="today-week-more">+${more} more</p>` : '')
      + '</li>';
  }).join('');
  return '<div class="today-week" id="today-week">'
    + `<div class="today-week-head"><h3 class="sdk-group-head" id="today-week-title">This week</h3>${key ? `<ul class="today-week-key" aria-label="Key">${key}</ul>` : ''}</div>`
    + `<ol class="today-week-days" aria-labelledby="today-week-title">${cols}</ol>`
    + '</div>';
}

// The tally over Needs you (the shared .sdk-tally, system.css, Progress): one bar split by why, each part as long as its count, and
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

// The day line over Today (the shared .sdk-dayline, system.css, Progress): the timed rows as spans on the day's hours, the over ones
// quiet, the one on now strong, and a line at now. Drawn only when two or more rows have a time. A picture with its words as its name.
const hourWords = (h) => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(2000, 0, 1, h % 24));
function daylineHtml(on, nowMs = Date.now()) {
  const timed = on.filter((r) => !r.allDay && Number.isFinite(Date.parse(r.when)));
  if (timed.length < 2) return '';
  const day = new Date(nowMs);
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const hourOf = (ms) => (ms - dayStart) / 3600000;
  const spans = timed.map((r) => {
    const s = Date.parse(r.when);
    const e = Number.isFinite(Date.parse(r.end)) ? Date.parse(r.end) : s + 30 * 60000;
    return { r, from: Math.max(0, hourOf(s)), to: Math.min(24, Math.max(hourOf(e), hourOf(s) + 0.25)), state: onState(r, nowMs) };
  });
  const nowH = hourOf(nowMs);
  // The hours shown: 8 AM to 10 PM at least, widened to what is on, in whole two-hour steps.
  let from = Math.min(8, ...spans.map((x) => Math.floor(x.from)));
  let to = Math.max(22, ...spans.map((x) => Math.ceil(x.to)));
  from = Math.max(0, from - (from % 2));
  to = Math.min(24, to + (to % 2));
  const at = (h) => `${(((Math.min(to, Math.max(from, h)) - from) / (to - from)) * 100).toFixed(2)}%`;
  const ticks = [];
  const step = (to - from) / 4;
  for (let k = 0; k <= 4; k += 1) ticks.push(from + Math.round(step * k));
  const fmt = (ms) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
  const said = `${plural(timed.length, 'thing', 'things')} with a time today, from ${fmt(Date.parse(timed[0].when))}`
    + (nowH >= from && nowH <= to ? `. It is ${fmt(nowMs)} now.` : '.');
  const showNow = nowH >= from && nowH <= to;
  return `<div class="sdk-dayline today-dayline" role="img" aria-label="${escapeHtml(said)}">`
    + '<span class="sdk-dayline-track">'
    + spans.map((x) => `<span class="sdk-dayline-span"${x.state ? ` data-state="${x.state}"` : ''} style="--at:${at(x.from)};--w:${(((Math.min(to, x.to) - Math.max(from, x.from)) / (to - from)) * 100).toFixed(2)}%" title="${escapeHtml(`${rowWhen(x.r)} ${x.r.title || ''}`)}"></span>`).join('')
    + (showNow ? `<span class="sdk-dayline-now" style="--at:${at(nowH)}"></span>` : '')
    + '</span>'
    + `<span class="sdk-dayline-hours" aria-hidden="true">${ticks.map((h, k) => `<span class="sdk-dayline-hour"${k === 0 ? ' data-edge="start"' : k === ticks.length - 1 ? ' data-edge="end"' : ''} style="--at:${at(h)}">${escapeHtml(hourWords(h))}</span>`).join('')}</span>`
    + '</div>';
}
// A space's row in the New group: what is new there, in counts and the module's name, never an object's words. Entering the
// space is the page's own enter, as a Needs you row with no object does. iconOf: a Font Awesome name as the server gives a space's
// or a module's icon, else an icon the picker knows by id.
const iconOf = (name) => (/^[a-z0-9-]{1,40}$/.test(name || '') ? `fa-solid fa-${name}` : iconClasses(name || 'circle'));
function changedWords(c) {
  const parts = [];
  if (c.messages > 0) parts.push(plural(c.messages, 'message', 'messages'));
  const names = [];
  for (const l of Array.isArray(c.lines) ? c.lines : []) {
    const mod = (l.module && l.module.name) || '';
    if (l.added > 0) parts.push(`${l.added} new${mod ? ` in ${mod}` : ''}`);
    if (l.changed > 0) parts.push(`${l.changed} changed${mod ? ` in ${mod}` : ''}`);
    for (const n of Array.isArray(l.by) ? l.by : []) if (n && !names.includes(n)) names.push(n);
  }
  if (names.length) parts.push(`by ${names.slice(0, 3).join(', ')}`);
  return parts.join(' · ');
}
// How much is new in a space: its messages and the objects others added or changed.
function changedCount(c) {
  let n = c.messages > 0 ? c.messages : 0;
  for (const l of Array.isArray(c.lines) ? c.lines : []) n += (l.added > 0 ? l.added : 0) + (l.changed > 0 ? l.changed : 0);
  return n;
}
let changedMost = 1; // the largest count in the New group, for the length of each row's bar
function changedHtml(c, i) {
  const space = c.space || {};
  const n = changedCount(c);
  // The count, large, and a short bar as long as its share of the busiest space's: where the most happened shows at a glance.
  // The words under the name say the same counts, so the bar is hidden from a screen reader.
  return `<li><button class="sdk-row today-new" type="button" data-new="${i}">`
    + `<span class="sdk-card-icon" aria-hidden="true"><i class="${escapeHtml(iconOf(space.icon))}"></i></span>`
    + `<span class="sdk-row-main"><span class="sdk-row-title">${escapeHtml(space.name || '')}</span><span class="sdk-row-sub">${escapeHtml(changedWords(c))}</span></span>`
    + `<span class="today-new-count"><b>${n}</b><span class="visually-hidden"> new</span><span class="sdk-progress sdk-progress-sm" aria-hidden="true"><span class="sdk-progress-fill" style="--pct:${Math.round((n / changedMost) * 100)}%"></span></span></span>`
    + '<i class="fa-solid fa-chevron-right fa-fw today-row-go" aria-hidden="true"></i></button></li>';
}
// "New since Tuesday": the weekday of the last visit to Home, in the person's zone.
function sinceTitle(since) {
  const ms = Date.parse(since);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  if (d.toDateString() === new Date().toDateString()) return 'New since earlier today';
  return `New since ${new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(d)}`;
}
// One group: its heading (an h3 with its count), its rows as a list, the first five and "N more".
// `lead` is drawn between the heading and the rows: the group's picture (the tally, the day line), or nothing.
function groupHtml(id, title, icon, rows, offset, draw = rowHtml, lead = '') {
  if (!rows.length) return '';
  const all = open.has(id);
  const shown = all ? rows : rows.slice(0, SHOWN);
  const more = rows.length - shown.length;
  return `<div class="sdk-list-group today-group" data-group="${id}">`
    + `<h3 class="sdk-group-head" id="today-${id}-title"><i class="${icon} fa-fw" aria-hidden="true"></i> ${escapeHtml(title)} <span class="sdk-badge">${rows.length}</span></h3>`
    + lead
    + `<ul class="sdk-list today-list" data-joined aria-labelledby="today-${id}-title">${shown.map((r, i) => draw(r, offset + i)).join('')}</ul>`
    + (more > 0 ? `<button class="btn btn-small btn-quiet today-more" type="button" data-more="${id}">${more} more</button>` : '')
    + '</div>';
}

let rows = []; // what the drawn links point at, by data-row
let nextRow = null;
let changed = []; // the New group's entries, by data-new
let lastData = null; // the last answer, drawn again when a group opens past its first five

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
  // The focus: the next step (and Brief me) in the lead column, Then beside it where there is room (.today-focus).
  if (data.next && data.next.text) {
    const toObject = isRef(nextRow && nextRow.ref) || Boolean(askHref(nextRow)); // an object, or an ask: Open; a space: Enter
    // The next step is the page's lead (the shared banner's lead size), in its status colour (principle 8): a call running now in
    // the ok tone, something late in the danger tone, something due today (or a vote closing today) in the warn tone, the rest in the
    // info tone. Its button is the page's one Primary button. Under its sentence, Why now (whyHtml), when the read has any.
    const kind = data.next.why === 'now' ? 'ok' : data.next.why === 'overdue' ? 'danger' : nextRow && urgencyOf(nextRow) === 'warn' ? 'warn' : 'info';
    const why = data.next.why === 'now' ? '' : whyHtml(nextRow);
    const glyph = { now: 'video', overdue: 'triangle-exclamation', due: 'list-check', answer: 'square-poll-vertical', ask: 'user-plus', next: 'calendar-day', back: 'door-open' }[data.next.why] || 'arrow-right';
    const label = toObject ? 'Open' : verb('enter');
    html += `<div class="sdk-banner sdk-banner-lead today-next" id="today-next" data-kind="${kind}" data-why="${escapeHtml(data.next.why)}"${why ? ' data-context' : ''}>`
      + `<span class="sdk-banner-icon" aria-hidden="true"><i class="fa-solid fa-${glyph}"></i></span>`
      + `<div class="sdk-banner-text today-next-main"><span class="today-next-kicker">${data.next.why === 'now' ? 'Happening now' : 'Start here'}</span><span class="today-next-text" id="today-next-text">${escapeHtml(data.next.text)}</span>${why}</div>`
      + `<button class="btn btn-primary sdk-banner-action" type="button" id="today-next-go" aria-describedby="today-next-text">${escapeHtml(label)}</button></div>`;
  }
  // Brief me, under the next step: only where the server offers it.
  if (data.brief === true) html += briefHtml();
  else brief = { state: 'idle', text: '', error: '' };
  // Then: what comes after the next step, beside it (under it on a narrow screen).
  const then = data.next && data.next.text ? thenHtml(needs, nextRow) : '';
  if (html || then) html = `<div class="today-focus"${then ? ' data-then' : ''}><div class="today-lead">${html}</div>${then}</div>`;
  // The week: the next seven days across the spaces, under the next step and Then; nothing when it holds nothing.
  html += weekHtml(data.week);
  html += groupHtml('needs', 'Needs you', 'fa-solid fa-circle-exclamation', needs, 0, rowHtml, tallyHtml(needs));
  html += groupHtml('on', 'Today', 'fa-solid fa-calendar-day', on, needs.length, rowHtml, daylineHtml(on));
  // New since the last visit to Home. Before the first mark `since` is null and nothing is new. The notices (`data.notices`)
  // are not drawn: the bell already lists them, and an owner's asks are Needs you rows.
  changed = data.since && Array.isArray(data.changed) ? data.changed.filter((c) => c && c.space && c.space.id) : [];
  changedMost = Math.max(1, ...changed.map(changedCount));
  html += groupHtml('new', sinceTitle(data.since), 'fa-solid fa-clock-rotate-left', changed, 0, changedHtml);
  if (!needs.length && !on.length && !changed.length && !data.start) html += '<p class="sdk-empty-line" id="today-empty"><i class="fa-solid fa-mug-hot" aria-hidden="true"></i> Nothing needs you today.</p>';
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
  const more = event.target.closest('[data-more]');
  if (more) {
    open.add(more.dataset.more);
    const focusAt = more.closest('.today-group').querySelectorAll('.today-row, .today-new').length; // the first row that was hidden
    const group = more.dataset.more;
    draw(lastData);
    $('today-body').querySelector(`[data-group="${group}"] li:nth-child(${focusAt + 1}) :is(.today-row, .today-new)`)?.focus();
    return;
  }
  if (event.target.closest('#today-retry')) { refreshToday(); return; }
  if (event.target.closest('#today-brief-go, #today-brief-retry')) { askBrief(); return; }
  if (event.target.closest('#today-brief-close')) {
    brief = { state: 'idle', text: '', error: '' };
    paintBrief();
    $('today-brief-go')?.focus();
    return;
  }
  if (event.target.closest('#today-next-go')) { go(nextRow); return; }
  if (event.target.closest('#today-then-all')) {
    // The whole of Needs you: its first row, in view and focused.
    const first = $('today-body').querySelector('[data-group="needs"] .today-row');
    first?.scrollIntoView({ block: 'nearest' });
    first?.focus();
    return;
  }
  const fresh = event.target.closest('.today-new');
  if (fresh) {
    const c = changed[Number(fresh.dataset.new)];
    if (c && c.space && hooks.enterSpace) hooks.enterSpace(c.space.id);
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
