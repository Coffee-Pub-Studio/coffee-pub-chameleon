// Booking pages (documentation/plans/plan-booking-pages.md, steps 3 and 4): a person publishes when they are free, and a
// visitor with no account picks a time and books it. A module that declares `"booking": true` (the Calendar) offers it; the
// engine is here, in core. The link mechanics (the token and its hash, the sealed copy for its maker, the end, the opened
// count, the limits' Window, the headers, "This link has ended.") are the shared link piece's (server/share-links.js); free
// and busy is server/busy-times.js. Nothing is mailed: the person gets a notice in the product, the visitor a calendar file
// and a private link.
//
// --- Signed in (`:id` the module; a person's own pages and bookings only) -----------------------------------------------
// Each needs the owner's switch (settings.bookingPages), the module's approved `booking` hook and its `booking` permission
// (owners and the admin always hold it); never a guest, the access key or an agent. A module without `booking` is 404.
//   GET    /api/modules/:id/booking-pages[?space=<id>]     200 { pages: [page] }  (`space`: only that space's pages)
//   POST   /api/modules/:id/booking-pages                  the page's fields  201 { page, url: "/shared/<token>",
//                                                          embed: "/embed/<token>" }; 429 past 10
//   GET    /api/modules/:id/booking-pages/:pid/address     200 { url, embed }  (the sealed token opened; its maker only)
//   PUT    /api/modules/:id/booking-pages/:pid             any of the page's fields  200 { page }  (bookings made never move)
//   POST   /api/modules/:id/booking-pages/:pid/new-address 200 { url, embed }  (the old address ends at once)
//   DELETE /api/modules/:id/booking-pages/:pid             200 { ok: true }  (bookings made stay, their links still work)
//   GET    /api/modules/:id/bookings?from=&to=&space=      200 { bookings: [{ id, page, pageTitle, space, start, end, name, email,
//                                                          answers: [{ label, text }], state, by, note }] }  (`space`: only
//                                                          the bookings made on that space's pages)
//   DELETE /api/modules/:id/bookings/:bid                  { note? } 200 { ok: true }  (the visitor's link shows it)
// page: { id, title, description, showAs, space, on, lengths: [minutes], step, tz, hours: { mon: [["09:00", "17:00"]], ...,
//         sun: [] }, before, after, notice (minutes), ahead (days), perDay, blocks: { external: [id], spaces: [id] }, place,
//         questions: [{ id, label, long, needed }], origins: [origin], at, updated, opened, coming }
//
// --- Public (the door, no session) ----------------------------------------------------------------------------------------
// A booking page's link (kind "booking-page"):
//   GET  /embed/<token>             the page for the person's own website, framed only by the page's `origins`
//                                   (server/share-links.js; plan step 8); a page with none: frame-ancestors 'none'
//   GET  /api/shared/<token>        200 { kind, title, description, showAs, lengths, step, tz, ahead, questions, origins,
//                                   stamp }  (`origins`: the sites it may be framed by, as /embed's header says, with each
//                                   listed host's www or non-www twin; the embedded page tells only those its height)
//   GET  /api/shared/<token>/slots?from=YYYY-MM-DD&to=YYYY-MM-DD&length=&tz=   200 { slots: [ISO instant] }
//   POST /api/shared/<token>/book   { start, length, name, email, answers, tz, stamp, website }
//                                   201 { booking: { title, showAs, start, end, place }, manage, calendarFile }; 409 taken
// A visitor's own link (kind "booking"):
//   GET  /api/shared/<token>        200 { kind, title, showAs, start, end, length, place, state, cancelledBy, note, name,
//                                   canChange, canMove, stamp }
//   GET  /api/shared/<token>/slots  as above, for the booking's own length, its own time counted as free
//   POST /api/shared/<token>/move   { start, stamp } 200 { booking }; 409 taken
//   POST /api/shared/<token>/cancel 200 { ok: true }
//   GET  /api/shared/<token>/calendar.ics   the calendar file, one event
//
// Kept: DATA_DIR/modules/<id>/booking-pages/person-<key>.json and .../bookings/person-<key>.json (server/environment.js).
// Never in the module's data or an owner's copy. A booking's details go 30 days after the meeting or its cancelling (its
// link's end), at start and once a day; a person's all go with the person; all of them go when the module is uninstalled.
'use strict';

const crypto = require('crypto');
const { LinkError, Window, ENDED, embedOrigin, embedAllowed, EMBED_ORIGINS_MAX } = require('./share-links');
const busyTimes = require('./busy-times');
const ics = require('./ics');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const KEEP_DAYS = 30; // a visitor's details are kept this long after the meeting or its cancelling
const PAGES_MAX = 10; // booking pages per person (and module)
const SLOT_DAYS_MAX = 42; // days of free times per ask
const STAMP_MIN_MS = 3 * 1000; // a booking sent sooner than this after the page loaded is refused
const STAMP_MAX_MS = HOUR; // and one sent later than this
// The limits: per address, bookings an hour and asks for free times a minute; per page, bookings a day; per visitor's
// link, changes (moves and cancels) an hour.
const LIMITS = { bookAddress: 5, slotsAddress: 60, bookPage: 30, changes: 10 };
const LIMIT_TEXT = {
  title: 80, description: 1000, showAs: 60, place: 300, question: 120, questions: 5, origins: EMBED_ORIGINS_MAX,
  name: 100, email: 254, answer: 1000, note: 300,
};
const LENGTHS = { most: 4, min: 10, max: 240, every: 5 };
const STEPS = [15, 30, 60];
const GAP_MAX = 120; // minutes before and after
const NOTICE_MAX = 14 * 24 * 60; // minutes
const AHEAD = { min: 1, max: 90 };
const PER_DAY_MAX = 20;
const SPANS_MAX = 4; // spans of working hours a day
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const PAGE_FIELDS = ['title', 'description', 'showAs', 'space', 'on', 'lengths', 'step', 'tz', 'hours', 'before', 'after', 'notice', 'ahead', 'perDay', 'blocks', 'place', 'questions', 'origins'];
const BOOK_FIELDS = ['start', 'length', 'name', 'email', 'answers', 'tz', 'stamp', 'website'];
const QUESTION_ID_RE = /^[a-z0-9]{1,12}$/;
const HM_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Control characters (a line break and a tab only where text may run over lines), the invisible ones that turn text
// around, and anything that reads as an HTML tag, a comment or a declaration.
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩]/;
const LINE_BREAK_RE = /[\r\n\t]/;
const HTML_RE = /<\s*(?:[/?]?\s*[A-Za-z]|!)/;

// The sentences.
const SAY = {
  taken: 'That time was just taken. Pick another.',
  reload: 'That could not be booked. Reload the page and try again.',
  tooMany: 'Too many tries. Wait a while and try again.',
  noChange: 'This meeting can no longer be changed here.',
  noMove: 'This meeting can no longer be moved here. You can still cancel it.',
  cancelled: 'This meeting is cancelled.',
  noPage: 'There is no such booking page.',
  noBooking: 'There is no such booking.',
  zone: 'That time zone is not known.',
  length: 'That length is not offered here.',
  dates: 'from and to are dates, such as 2026-12-01.',
  html: 'Write plain text: a booking page can\'t hold HTML.',
};

const isPlain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const refuse = (sentence, status = 400) => { throw new LinkError(sentence, status); };
const wholeIn = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// One text field: a string within its limit, plain. `many` lets it run over lines; `need` refuses it empty. Answers it
// trimmed; `say` is the sentence for a wrong one.
function text(v, { max, many = false, need = false, say }) {
  if (v === undefined || v === null) {
    if (need) refuse(say);
    return '';
  }
  if (typeof v !== 'string') refuse(say);
  const s = v.normalize('NFC').trim();
  if (need && !s) refuse(say);
  if (CONTROL_RE.test(s) || (!many && LINE_BREAK_RE.test(s))) refuse(say);
  if (HTML_RE.test(s)) refuse(SAY.html);
  if (Array.from(s).length > max) refuse(say);
  return s;
}

// The working hours: each weekday's spans, [["09:00", "17:00"]], in order and apart; "24:00" ends a day.
function cleanHours(raw) {
  const say = 'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.';
  if (!isPlain(raw) || Object.keys(raw).some((k) => !DAYS.includes(k))) refuse(say);
  const out = {};
  let any = false;
  for (const day of DAYS) {
    const spans = raw[day] === undefined ? [] : raw[day];
    if (!Array.isArray(spans) || spans.length > SPANS_MAX) refuse(say);
    const clean = spans.map((s) => {
      if (!Array.isArray(s) || s.length !== 2 || !s.every((t) => typeof t === 'string' && HM_RE.test(t)) || s[0] === '24:00' || s[0] >= s[1]) refuse(say);
      return [s[0], s[1]];
    }).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    for (let i = 1; i < clean.length; i += 1) if (clean[i][0] < clean[i - 1][1]) refuse(say);
    out[day] = clean;
    if (clean.length) any = true;
  }
  if (!any) refuse('Give at least one span of working hours.');
  return out;
}

// A booking page's fields as asked (`raw`), checked and laid over `base` (the page as it is, or the defaults). `mine`:
// { external: [the person's own other calendars' ids], spaceOk(id), fresh }. `fresh`: the page is being made (a page's `space`
// is set then and never changes; a page with a `space` and no `blocks.external` starts with all of the person's own other
// calendars, and keeps the ones it has when a change leaves `blocks.external` out). Answers the fields to keep; throws one sentence.
function cleanPage(raw, base, mine) {
  if (!isPlain(raw)) refuse('Send the booking page as JSON.');
  for (const k of Object.keys(raw)) if (!PAGE_FIELDS.includes(k)) refuse(`A booking page can't take "${k.length > 40 ? `${k.slice(0, 37)}...` : k}".`);
  const page = { ...base };
  const has = (k) => raw[k] !== undefined;
  if (has('title')) page.title = text(raw.title, { max: LIMIT_TEXT.title, need: true, say: `Give the booking page a title, up to ${LIMIT_TEXT.title} characters.` });
  if (has('description')) page.description = text(raw.description, { max: LIMIT_TEXT.description, many: true, say: `A description can be at most ${LIMIT_TEXT.description} characters.` });
  if (has('showAs')) page.showAs = text(raw.showAs, { max: LIMIT_TEXT.showAs, need: true, say: `Give the name visitors see, up to ${LIMIT_TEXT.showAs} characters.` });
  if (has('space')) {
    if (mine.fresh) {
      if (raw.space !== null && (typeof raw.space !== 'string' || !mine.spaceOk(raw.space))) refuse(mine.spaceSay);
      page.space = raw.space;
    } else if ((raw.space ?? null) !== (base.space ?? null)) refuse(mine.spaceFixed);
  }
  if (has('on')) {
    if (typeof raw.on !== 'boolean') refuse('on is true or false.');
    page.on = raw.on;
  }
  if (has('lengths')) {
    const l = raw.lengths;
    if (!Array.isArray(l) || !l.length || l.length > LENGTHS.most || !l.every((m) => wholeIn(m, LENGTHS.min, LENGTHS.max) && m % LENGTHS.every === 0)) refuse(`Lengths are 1 to ${LENGTHS.most} meetings of ${LENGTHS.min} to ${LENGTHS.max} minutes, in steps of ${LENGTHS.every}.`);
    page.lengths = [...new Set(l)].sort((a, b) => a - b);
  }
  if (has('step')) {
    if (!STEPS.includes(raw.step)) refuse('Start times are every 15, 30 or 60 minutes.');
    page.step = raw.step;
  }
  if (has('tz')) {
    const tz = busyTimes.zoneOk(raw.tz);
    if (!tz) refuse(SAY.zone);
    page.tz = tz;
  }
  if (has('hours')) page.hours = cleanHours(raw.hours);
  for (const k of ['before', 'after']) {
    if (!has(k)) continue;
    if (!wholeIn(raw[k], 0, GAP_MAX)) refuse(`A gap before or after a meeting is 0 to ${GAP_MAX} minutes.`);
    page[k] = raw[k];
  }
  if (has('notice')) {
    if (!wholeIn(raw.notice, 0, NOTICE_MAX)) refuse('The least notice is 0 to 14 days, given in minutes.');
    page.notice = raw.notice;
  }
  if (has('ahead')) {
    if (!wholeIn(raw.ahead, AHEAD.min, AHEAD.max)) refuse(`How far ahead is ${AHEAD.min} to ${AHEAD.max} days.`);
    page.ahead = raw.ahead;
  }
  if (has('perDay')) {
    if (raw.perDay !== null && !wholeIn(raw.perDay, 1, PER_DAY_MAX)) refuse(`At most a day is left empty, or 1 to ${PER_DAY_MAX}.`);
    page.perDay = raw.perDay;
  }
  if (has('blocks')) {
    const b = raw.blocks;
    if (!isPlain(b) || Object.keys(b).some((k) => k !== 'external' && k !== 'spaces')) refuse('Say which calendars block time: { external, spaces }.');
    // No `blocks.external` on a page that belongs to a space: the person's own other calendars (made) or the ones it has (changed),
    // because a space's page can't read them to say.
    const spaceOwn = page.space ? (mine.fresh ? mine.external : base.blocks?.external || []) : [];
    const external = b.external === undefined ? spaceOwn : b.external;
    const spaces = b.spaces === undefined ? [] : b.spaces;
    if (!Array.isArray(external) || !external.every((id) => typeof id === 'string' && mine.external.includes(id))) refuse('Calendars that block time must be your own other calendars.');
    if (!Array.isArray(spaces) || spaces.length > 50 || !spaces.every((id) => typeof id === 'string' && mine.spaceOk(id))) refuse(mine.spacesSay);
    page.blocks = { external: [...new Set(external)], spaces: [...new Set(spaces)] };
  }
  if (has('place')) page.place = text(raw.place, { max: LIMIT_TEXT.place, many: true, say: `A place can be at most ${LIMIT_TEXT.place} characters.` });
  if (has('questions')) {
    const q = raw.questions;
    if (!Array.isArray(q) || q.length > LIMIT_TEXT.questions) refuse(`A booking page asks at most ${LIMIT_TEXT.questions} questions.`);
    const ids = new Set();
    page.questions = q.map((one) => {
      if (!isPlain(one) || Object.keys(one).some((k) => !['id', 'label', 'long', 'needed'].includes(k))) refuse('A question is { label, long, needed }.');
      let id = one.id;
      if (id === undefined || id === null || id === '') id = crypto.randomBytes(4).toString('hex');
      if (typeof id !== 'string' || !QUESTION_ID_RE.test(id) || ids.has(id)) refuse('A question\'s id is up to 12 lowercase letters and digits, each once.');
      ids.add(id);
      const label = text(one.label, { max: LIMIT_TEXT.question, need: true, say: `Give each question its words, up to ${LIMIT_TEXT.question} characters.` });
      if ((one.long !== undefined && typeof one.long !== 'boolean') || (one.needed !== undefined && typeof one.needed !== 'boolean')) refuse('A question\'s long and needed are true or false.');
      return { id, label, long: one.long === true, needed: one.needed === true };
    });
  }
  if (has('origins')) {
    const o = raw.origins;
    const say = `A website is the start of its address, such as https://example.com, at most ${LIMIT_TEXT.origins}.`;
    if (!Array.isArray(o) || o.length > LIMIT_TEXT.origins) refuse(say);
    // Exactly https://host[:port] (server/share-links.js, the one rule the embed's header is built by): never a wildcard.
    page.origins = [...new Set(o.map((one) => embedOrigin(one) || refuse(say)))];
  }
  return page;
}

// The defaults a new page starts from: weekdays 9 to 5 in the server's zone, 30 minutes, every 30 minutes, 4 hours'
// notice, 60 days ahead, every one of the person's other calendars blocking time.
function defaultPage({ showAs, external, tz }) {
  const day = [['09:00', '17:00']];
  return {
    title: '', description: '', showAs, space: null, on: true, lengths: [30], step: 30, tz,
    hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: [], sun: [] },
    before: 0, after: 0, notice: 240, ahead: 60, perDay: null, blocks: { external: [...external], spaces: [] }, place: '', questions: [], origins: [],
  };
}

// --- the stamp: when the page was loaded, signed --------------------------------------------------------------------------
// "<ms>.<HMAC>", bound to the environment and the link, so it can't be made up, nor carried to another link.
function makeStamp(secret, slug, tokenHash, now) {
  const mac = crypto.createHmac('sha256', String(secret)).update(`booking-stamp\n${slug}\n${tokenHash}\n${now}`).digest('base64url');
  return `${now}.${mac}`;
}
// Whether a stamp is good now: signed here for this link, at least 3 seconds and at most an hour old.
function stampGood(stamp, secret, slug, tokenHash, now) {
  const m = /^(\d{10,16})\.([A-Za-z0-9_-]{43})$/.exec(typeof stamp === 'string' ? stamp : '');
  if (!m) return false;
  const at = Number(m[1]);
  const want = Buffer.from(makeStamp(secret, slug, tokenHash, at).split('.')[1]);
  const got = Buffer.from(m[2]);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return false;
  return now - at >= STAMP_MIN_MS && now - at <= STAMP_MAX_MS;
}

// --- the engine ------------------------------------------------------------------------------------------------------------
function mountBooking(app, deps) {
  const {
    bookingPages, bookings, modules, store, word, moduleViewer, hookGranted, hookNotApproved, hasOwnerRights, agentCant,
    externalCalendars, spaceEvents, userIsIn, notify, logLine, noteActivity, slugOf, firstName,
  } = deps;
  const faultLine = typeof deps.faultLine === 'function' ? deps.faultLine : () => null;
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();

  const bookAddr = new Window(HOUR);
  const slotsAddr = new Window(MINUTE);
  const bookPage = new Window(DAY, Infinity); // its keys are pages that exist: a stranger can't push them out
  const changes = new Window(HOUR, Infinity); // keyed by bookings that exist
  setInterval(() => {
    for (const w of [bookAddr, slotsAddr, bookPage, changes]) for (const [k, e] of w.hits) if (Date.now() - e.first > w.ms) w.hits.delete(k);
  }, 60000).unref();

  // Whether the module offers booking pages here now: on, declaring `booking`, its hook approved, and the switch on.
  const gateOpen = (found) => Boolean(found && found.manifest.booking && hookGranted(found, 'booking') && store.settings.bookingPages === true);
  // Whether this person may publish booking pages with this module: owners and the admin always; a member with the
  // module's `booking` permission; never a guest or an agent.
  function mayPublish(user, moduleId) {
    if (!user || user.agent || user.role === 'guest') return false;
    if (hasOwnerRights(user)) return true;
    return Boolean(store.spacePermissions(user.key, null)[`module.${moduleId}.booking`]);
  }

  // Who is asking, for the signed-in routes: { found, manifest, name, user, by } or null after the refusal.
  function access(req, res) {
    const who = moduleViewer(req);
    if (!who) return void res.status(401).json({ error: 'Sign in first.' });
    const found = modules.enabled(req.params.id);
    if (!found || !found.manifest.booking) return void res.status(404).json({ error: `There is no such ${word('module')}.` });
    if (who.keyed) return void res.status(403).json({ error: 'The access key can\'t publish booking pages.' });
    if (!who.user || who.user.role === 'guest') return void res.status(403).json({ error: `${word('guest', { many: true, cap: true })} can't publish booking pages.` });
    if (who.user.agent) return void res.status(403).json({ error: agentCant });
    if (store.settings.bookingPages !== true) return void res.status(403).json({ error: `Booking pages are off in this ${word('environment')}.` });
    if (!hookGranted(found, 'booking')) return void res.status(403).json({ error: hookNotApproved('booking') });
    const name = modules.shownName(found.manifest);
    if (!mayPublish(who.user, found.manifest.id)) return void res.status(403).json({ error: `Your role can't publish booking pages in ${name}.` });
    return { found, manifest: found.manifest, moduleId: found.manifest.id, name, user: who.user, by: who.user.key };
  }
  const answerError = (req, res, err) => {
    if (err instanceof LinkError && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error(`A booking page could not be saved: ${err && err.message}`);
    const ref = faultLine(req, 500, err);
    return res.status(500).json({ error: 'That could not be saved. Try again, or ask the admin if it keeps happening.', ...(ref ? { ref } : {}) });
  };

  const mine = (user) => ({
    external: store.externalCalendarsOf(user.key).map((c) => c.id),
    spaceOk: (id) => {
      const space = store.spaceById(id);
      return Boolean(space && !space.isLobby && userIsIn(user, space));
    },
    spacesSay: `${word('space', { many: true, cap: true })} that block time must be ${word('space', { many: true })} you are in.`,
    spaceSay: `A booking page can belong only to ${word('space', { a: true })} you are in.`,
    spaceFixed: `A booking page's ${word('space')} is set when it is made and can't be changed.`,
  });
  // The space an ask names (`?space=`), or null for none; throws one sentence for one the person is not in, or the Lobby.
  function askedSpace(req, own) {
    const raw = req.query.space;
    if (raw === undefined) return null;
    if (typeof raw !== 'string' || !own.spaceOk(raw)) refuse(own.spaceSay);
    return raw;
  }
  const pageFields = (s) => Object.fromEntries(PAGE_FIELDS.map((k) => [k, s[k]]));
  const livePage = (s) => Boolean(s && bookingPages.live(s));
  function view(moduleId, personKey, s) {
    const t = now();
    const coming = bookings.list(moduleId, personKey).filter((b) => b.page === s.id && b.state === 'booked' && Date.parse(b.start) > t).length;
    return {
      id: s.id, ...pageFields(s), space: s.space ?? null, blocks: { external: [...(s.blocks?.external || [])], spaces: [...(s.blocks?.spaces || [])] },
      at: s.at, updated: s.updated || s.at, opened: Number(s.opened) || 0, coming,
    };
  }
  // A page's address, and the same link for the person's own website (GET /embed/<token>, framed only by its origins).
  const address = (token) => ({ url: `/shared/${token}`, embed: `/embed/${token}` });

  app.get('/api/modules/:id/booking-pages', (req, res) => {
    const ctx = access(req, res);
    if (!ctx) return;
    try {
      const space = askedSpace(req, mine(ctx.user));
      res.json({ pages: bookingPages.list(ctx.moduleId, ctx.by).filter((s) => space === null || s.space === space).map((s) => view(ctx.moduleId, ctx.by, s)) });
    } catch (err) {
      answerError(req, res, err);
    }
  });

  app.post('/api/modules/:id/booking-pages', (req, res) => {
    const ctx = access(req, res);
    if (!ctx) return;
    try {
      const own = { ...mine(ctx.user), fresh: true };
      const base = defaultPage({ showAs: firstName(ctx.by) || '', external: own.external, tz: ics.serverZone() });
      const fields = cleanPage(req.body, base, own);
      if (!fields.title) refuse(`Give the booking page a title, up to ${LIMIT_TEXT.title} characters.`);
      if (!fields.showAs) refuse(`Give the name visitors see, up to ${LIMIT_TEXT.showAs} characters.`);
      if (bookingPages.list(ctx.moduleId, ctx.by).length >= PAGES_MAX) refuse(`You already have ${PAGES_MAX} booking pages. Delete one first.`, 429);
      const made = bookingPages.add(ctx.moduleId, ctx.by, { name: '', by: ctx.by, days: null, fields: { ...fields, updated: new Date(now()).toISOString() } });
      noteActivity(ctx.moduleId, 'made a booking page', ctx.by, null);
      res.status(201).json({ page: view(ctx.moduleId, ctx.by, made.link), ...address(made.token) });
    } catch (err) {
      answerError(req, res, err);
    }
  });

  // A page of this person's, live, or null after the 404.
  function ownPage(ctx, req, res) {
    const s = bookingPages.get(ctx.moduleId, ctx.by, req.params.pid);
    if (!livePage(s)) return void res.status(404).json({ error: SAY.noPage });
    return s;
  }

  app.get('/api/modules/:id/booking-pages/:pid/address', (req, res) => {
    const ctx = access(req, res);
    if (!ctx) return;
    const s = ownPage(ctx, req, res);
    if (!s) return;
    const token = bookingPages.tokenOf(ctx.moduleId, ctx.by, s.id);
    if (!token) return res.status(409).json({ error: 'This address can\'t be shown again. Choose New address to make another.' });
    res.json(address(token));
  });

  app.put('/api/modules/:id/booking-pages/:pid', (req, res) => {
    const ctx = access(req, res);
    if (!ctx) return;
    const s = ownPage(ctx, req, res);
    if (!s) return;
    try {
      const fields = cleanPage(req.body, pageFields(s), mine(ctx.user));
      const saved = bookingPages.change(ctx.moduleId, ctx.by, s.id, { ...fields, updated: new Date(now()).toISOString() }, SAY.noPage);
      res.json({ page: view(ctx.moduleId, ctx.by, saved) });
    } catch (err) {
      answerError(req, res, err);
    }
  });

  app.post('/api/modules/:id/booking-pages/:pid/new-address', (req, res) => {
    const ctx = access(req, res);
    if (!ctx) return;
    const s = ownPage(ctx, req, res);
    if (!s) return;
    try {
      const { token } = bookingPages.rotate(ctx.moduleId, ctx.by, s.id, SAY.noPage);
      res.json(address(token));
    } catch (err) {
      answerError(req, res, err);
    }
  });

  app.delete('/api/modules/:id/booking-pages/:pid', (req, res) => {
    const ctx = access(req, res);
    if (!ctx) return;
    const s = ownPage(ctx, req, res);
    if (!s) return;
    if (!bookingPages.revoke(ctx.moduleId, ctx.by, s.id)) return res.status(404).json({ error: SAY.noPage });
    noteActivity(ctx.moduleId, 'deleted a booking page', ctx.by, null);
    res.json({ ok: true });
  });

  const dayOf = (raw) => {
    if (raw === undefined) return null;
    if (typeof raw !== 'string' || !DATE_RE.test(raw)) return NaN;
    const ms = Date.parse(`${raw}T00:00:00Z`);
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === raw ? ms : NaN;
  };
  const bookingView = (b) => ({
    id: b.id, page: b.page, pageTitle: b.pageTitle, space: b.space ?? null, start: b.start, end: b.end, name: b.name, email: b.email,
    answers: (b.answers || []).map((a) => ({ label: a.label, text: a.text })), state: b.state, by: b.cancelledBy || null, note: b.note || '',
  });

  app.get('/api/modules/:id/bookings', (req, res) => {
    const ctx = access(req, res);
    if (!ctx) return;
    const from = dayOf(req.query.from);
    const to = dayOf(req.query.to);
    if (Number.isNaN(from) || Number.isNaN(to)) return res.status(400).json({ error: SAY.dates });
    if (from !== null && to !== null && to < from) return res.status(400).json({ error: 'to comes after from.' });
    let space = null;
    try {
      space = askedSpace(req, mine(ctx.user));
    } catch (err) {
      return answerError(req, res, err);
    }
    const list = bookings.list(ctx.moduleId, ctx.by)
      .filter((b) => (space === null || b.space === space) && (from === null || Date.parse(b.end) > from) && (to === null || Date.parse(b.start) < to + DAY))
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    res.json({ bookings: list.map(bookingView) });
  });

  app.delete('/api/modules/:id/bookings/:bid', (req, res) => {
    const ctx = access(req, res);
    if (!ctx) return;
    const b = bookings.get(ctx.moduleId, ctx.by, req.params.bid);
    if (!b || !bookings.live(b)) return res.status(404).json({ error: SAY.noBooking });
    if (b.state !== 'booked') return res.status(409).json({ error: SAY.cancelled });
    try {
      const raw = isPlain(req.body) ? req.body.note : undefined;
      const note = text(raw, { max: LIMIT_TEXT.note, many: true, say: `A note can be at most ${LIMIT_TEXT.note} characters.` });
      bookings.change(ctx.moduleId, ctx.by, b.id, { state: 'cancelled', cancelledBy: 'person', note, ends: new Date(now() + KEEP_DAYS * DAY).toISOString() }, SAY.noBooking);
      logLine(req, 200, 'A booking was cancelled by its person.', ctx.moduleId);
      res.json({ ok: true });
    } catch (err) {
      answerError(req, res, err);
    }
  });

  // --- free and busy for one person ------------------------------------------------------------------------------------
  // The busy blocks of a person between `from` and `to` for `page`: their bookings (on every page; `except` one), the
  // other calendars the page ticks, and the timed events of the spaces it ticks, read with the person's own rights. All
  // synchronous: book and move run it and write with no wait between.
  function busyFor(req, moduleId, personKey, page, from, to, except = null) {
    const blocks = [];
    for (const b of bookings.list(moduleId, personKey)) if (b.state === 'booked' && b.id !== except) blocks.push([Date.parse(b.start), Date.parse(b.end)]);
    const external = page.blocks?.external || [];
    if (external.length && store.otherCalendarsOn()) {
      const { events } = externalCalendars.eventsFor(personKey, { from: from - 2 * DAY, to: to + 2 * DAY });
      blocks.push(...busyTimes.otherBlocks(events.filter((e) => external.includes(e.calendar)), page.tz));
    }
    const spaces = page.blocks?.spaces || [];
    if (spaces.length) {
      const { events, tz } = spaceEvents(req, moduleId, personKey, spaces);
      blocks.push(...busyTimes.spaceBlocks(events, tz, from - DAY, to + DAY));
    }
    return busyTimes.merge(blocks);
  }
  // The meetings already on each day of the page's zone, for its "at most a day".
  function perDayCounter(moduleId, personKey, page, except = null) {
    const counts = new Map();
    for (const b of bookings.list(moduleId, personKey)) {
      if (b.state !== 'booked' || b.page !== page.id || b.id === except) continue;
      const day = busyTimes.wallOf(Date.parse(b.start), page.tz).ymd;
      counts.set(day, (counts.get(day) || 0) + 1);
    }
    return (day) => counts.get(day) || 0;
  }
  function slotsFor(req, moduleId, personKey, page, from, to, length, except = null) {
    const busy = busyFor(req, moduleId, personKey, page, from, to, except);
    return busyTimes.freeStarts({ page, busy, from, to, length, now: now(), perDayCount: perDayCounter(moduleId, personKey, page, except) });
  }
  function freeNow(req, moduleId, personKey, page, start, length, except = null) {
    const busy = busyFor(req, moduleId, personKey, page, start, start + length * MINUTE, except);
    return busyTimes.isFreeStart({ page, busy, start, length, now: now(), perDayCount: perDayCounter(moduleId, personKey, page, except) });
  }

  // A notice to the person, in the product, with the module's `notify` hook when it is approved.
  const whenText = (ms, tz) => {
    const clock = store.settings.clock === '24' ? 'h23' : 'h12';
    return new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hourCycle: clock }).format(new Date(ms));
  };
  function tell(moduleId, personKey, title, b, tz) {
    const found = modules.enabled(moduleId);
    if (!found || !hookGranted(found, 'notify')) return;
    // A notice's title holds 100 characters: a long name is cut so the time always shows.
    const name = Array.from(b.name).length > 40 ? `${Array.from(b.name).slice(0, 39).join('')}…` : b.name;
    try { notify(moduleId, personKey, `${title}: ${name}, ${whenText(Date.parse(b.start), tz)}`, b.pageTitle); } catch { /* a notice is not worth the booking */ }
  }

  // The window of an ask for free times: from and to as days (in the visitor's zone when given, else the page's),
  // at most 42 days. Answers { from, to } in milliseconds, or throws one sentence.
  function askedWindow(q, page) {
    const fromDay = typeof q.from === 'string' && DATE_RE.test(q.from) ? q.from : null;
    const toDay = typeof q.to === 'string' && DATE_RE.test(q.to) ? q.to : null;
    if (!fromDay || !toDay || Number.isNaN(dayOf(fromDay)) || Number.isNaN(dayOf(toDay))) refuse(SAY.dates);
    if (toDay < fromDay) refuse('to comes after from.');
    if ((dayOf(toDay) - dayOf(fromDay)) / DAY + 1 > SLOT_DAYS_MAX) refuse(`Ask for at most ${SLOT_DAYS_MAX} days at a time.`);
    let tz = page.tz;
    if (q.tz !== undefined) {
      tz = busyTimes.zoneOk(q.tz);
      if (!tz) refuse(SAY.zone);
    }
    return { from: busyTimes.dayStart(fromDay, tz), to: busyTimes.dayStart(busyTimes.addDays(toDay, 1), tz) };
  }
  const overLimit = (res, w, key, most) => {
    if (w.count(key) < most) return false;
    res.status(429).set('Retry-After', String(w.left(key))).json({ error: SAY.tooMany });
    return true;
  };

  // --- the booking page kind --------------------------------------------------------------------------------------------
  // The person a link is held by, while they may still publish here.
  const publisher = (moduleId, personKey) => {
    const user = store.userByKey(personKey);
    return user && mayPublish(user, moduleId) ? user : null;
  };
  function openPage(token) {
    let found = null;
    for (const moduleId of bookingPages.modulesWith()) {
      const f = bookingPages.findByToken(moduleId, token);
      if (f && !found) found = { moduleId, ...f };
    }
    if (!found || found.link.on === false || !gateOpen(modules.enabled(found.moduleId)) || !publisher(found.moduleId, found.personKey)) return null;
    return { moduleId: found.moduleId, personKey: found.personKey, link: found.link };
  }
  const stampOf = (link) => makeStamp(store.sessionSecret, slugOf(), link.tokenHash, now());
  // The origins a page lists, each checked again as kept (never trusted from disk).
  const embedOrigins = (s) => [...new Set((Array.isArray(s.origins) ? s.origins : []).map(embedOrigin).filter(Boolean))].slice(0, EMBED_ORIGINS_MAX);
  // The door's access for a booking page's link, kept when its routes are mounted, for the free times route both kinds share.
  let pageAccess = null;

  const pageKind = {
    name: 'booking-page',
    open: openPage,
    answer(req, res, found) {
      const { moduleId, personKey, link: s } = found;
      bookingPages.noteOpened(moduleId, personKey, s.id);
      res.json({
        kind: 'booking-page', title: s.title, description: s.description, showAs: s.showAs, lengths: [...s.lengths], step: s.step,
        tz: s.tz, ahead: s.ahead, questions: (s.questions || []).map((q) => ({ id: q.id, label: q.label, long: q.long, needed: q.needed })),
        origins: embedAllowed(embedOrigins(s)), stamp: stampOf(s),
      });
    },
    // May be put on the person's own website: GET /embed/<token> is framed by these origins only (none: by no site).
    embed: (found) => embedOrigins(found.link),
    routes(appRef, open, { address: addressOf }) {
      // The free times route answers both kinds; it is mounted once, with the visitor's kind, below.
      pageAccess = open;

      appRef.post('/api/shared/:token/book', (req, res) => {
        const found = open(req, res);
        if (!found) return;
        const addr = addressOf(req);
        const pageKey = `${slugOf()}|${found.moduleId}|${found.link.id}`;
        if (overLimit(res, bookAddr, addr, LIMITS.bookAddress) || overLimit(res, bookPage, pageKey, LIMITS.bookPage)) return;
        bookAddr.add(addr);
        const page = found.link;
        try {
          const b = req.body;
          if (!isPlain(b) || Object.keys(b).some((k) => !BOOK_FIELDS.includes(k))) refuse(SAY.reload);
          // The hidden field a person never fills, and the signed stamp of when the page was loaded.
          if ((b.website !== undefined && b.website !== '') || !stampGood(b.stamp, store.sessionSecret, slugOf(), page.tokenHash, now())) refuse(SAY.reload);
          if (!page.lengths.includes(b.length)) refuse(SAY.length);
          const start = typeof b.start === 'string' ? Date.parse(b.start) : NaN;
          if (!Number.isFinite(start)) refuse('Pick a time to book.');
          const name = text(b.name, { max: LIMIT_TEXT.name, need: true, say: `Give your name, up to ${LIMIT_TEXT.name} characters.` });
          const email = text(b.email, { max: LIMIT_TEXT.email, need: true, say: 'Give your email address, such as ana@example.com.' });
          if (!EMAIL_RE.test(email)) refuse('Give your email address, such as ana@example.com.');
          const answers = cleanAnswers(b.answers, page.questions || []);
          let tz = null;
          if (b.tz !== undefined && b.tz !== null && b.tz !== '') {
            tz = busyTimes.zoneOk(b.tz);
            if (!tz) refuse(SAY.zone);
          }
          // The lock: the check and the write in one synchronous run, so a second visitor's request can't come between.
          if (!freeNow(req, found.moduleId, found.personKey, page, start, b.length)) refuse(SAY.taken, 409);
          const end = start + b.length * MINUTE;
          const fields = {
            page: page.id, pageTitle: page.title, space: page.space ?? null, showAs: page.showAs, place: page.place || '', tz, length: b.length,
            start: new Date(start).toISOString(), end: new Date(end).toISOString(), name, email, answers,
            state: 'booked', cancelledBy: null, note: '', moves: 0, notice: page.notice, changeBy: new Date(start - page.notice * MINUTE).toISOString(),
          };
          const made = bookings.add(found.moduleId, found.personKey, { name: '', by: found.personKey, ends: end + KEEP_DAYS * DAY, fields });
          bookPage.add(pageKey);
          logLine(req, 201, 'A booking was made.', found.moduleId);
          tell(found.moduleId, found.personKey, 'New booking', made.link, page.tz);
          res.status(201).json({
            booking: { title: page.title, showAs: page.showAs, start: fields.start, end: fields.end, place: fields.place },
            manage: `/shared/${made.token}`, calendarFile: `/api/shared/${made.token}/calendar.ics`,
          });
        } catch (err) {
          answerError(req, res, err);
        }
      });
    },
  };

  // The visitor's answers to the page's questions, by question id: each one asked for, needed ones given.
  function cleanAnswers(raw, questions) {
    const given = raw === undefined || raw === null ? {} : raw;
    if (!isPlain(given)) refuse('Send the answers by question.');
    for (const k of Object.keys(given)) if (!questions.some((q) => q.id === k)) refuse('That answer is for a question this page does not ask.');
    return questions.map((q) => {
      const t = text(given[q.id], { max: LIMIT_TEXT.answer, many: q.long, need: q.needed, say: q.needed ? `Answer "${q.label}", in up to ${LIMIT_TEXT.answer} characters.` : `An answer can be at most ${LIMIT_TEXT.answer} characters.` });
      return { id: q.id, label: q.label, text: t };
    }).filter((a) => a.text);
  }

  // --- the visitor's own kind --------------------------------------------------------------------------------------------
  function openBooking(token) {
    let found = null;
    for (const moduleId of bookings.modulesWith()) {
      const f = bookings.findByToken(moduleId, token);
      if (f && !found) found = { moduleId, ...f };
    }
    if (!found || !gateOpen(modules.enabled(found.moduleId)) || !store.userByKey(found.personKey)) return null;
    return { moduleId: found.moduleId, personKey: found.personKey, link: found.link };
  }
  // The page a booking was made on, while it is there and on, or null.
  const pageOf = (found) => {
    const s = bookingPages.get(found.moduleId, found.personKey, found.link.page);
    return s && bookingPages.live(s) && s.on !== false ? s : null;
  };
  const canChange = (b) => b.state === 'booked' && now() < Date.parse(b.changeBy);
  const meeting = (b) => ({ title: b.pageTitle, showAs: b.showAs, start: b.start, end: b.end, place: b.place });

  const bookingKind = {
    name: 'booking',
    open: openBooking,
    answer(req, res, found) {
      const b = found.link;
      const change = canChange(b);
      res.json({
        kind: 'booking', ...meeting(b), length: b.length, state: b.state, cancelledBy: b.cancelledBy || null, note: b.note || '', name: b.name,
        canChange: change, canMove: change && Boolean(pageOf(found)), stamp: stampOf(b),
      });
    },
    routes(appRef, open, { address: addressOf }) {
      // Free times, for both kinds: a booking page's for any length it offers; a visitor's own link's for its booking's
      // length, its own time counted as free, and none once it can't be moved.
      appRef.get('/api/shared/:token/slots', (req, res) => {
        const visitor = Boolean(openBooking(req.params.token));
        const found = visitor ? open(req, res) : pageAccess(req, res);
        if (!found) return;
        const addr = addressOf(req);
        if (overLimit(res, slotsAddr, addr, LIMITS.slotsAddress)) return;
        slotsAddr.add(addr);
        try {
          let page = found.link;
          let length = Number(req.query.length);
          let except = null;
          if (visitor) {
            page = pageOf(found);
            if (!page || !canChange(found.link)) return res.json({ slots: [] });
            length = found.link.length;
            except = found.link.id;
          } else if (!page.lengths.includes(length)) refuse(SAY.length);
          const { from, to } = askedWindow(req.query, page);
          const slots = slotsFor(req, found.moduleId, found.personKey, page, from, to, length, except);
          if (page.blocks?.external?.length) externalCalendars.readMissing(found.personKey);
          res.json({ slots: slots.map((ms) => new Date(ms).toISOString()) });
        } catch (err) {
          answerError(req, res, err);
        }
      });

      // Moves and cancels: 10 an hour per visitor's link.
      const changeOk = (req, res, found) => {
        const key = `${slugOf()}|${found.moduleId}|${found.link.id}`;
        if (overLimit(res, changes, key, LIMITS.changes)) return false;
        changes.add(key);
        if (found.link.state !== 'booked') { res.status(409).json({ error: SAY.cancelled }); return false; }
        if (!canChange(found.link)) { res.status(403).json({ error: SAY.noChange }); return false; }
        return true;
      };

      appRef.post('/api/shared/:token/move', (req, res) => {
        const found = open(req, res);
        if (!found || !changeOk(req, res, found)) return;
        const b = found.link;
        try {
          const body = isPlain(req.body) ? req.body : {};
          if (Object.keys(body).some((k) => k !== 'start' && k !== 'stamp') || !stampGood(body.stamp, store.sessionSecret, slugOf(), b.tokenHash, now())) refuse(SAY.reload);
          const page = pageOf(found);
          if (!page) refuse(SAY.noMove, 409);
          const start = typeof body.start === 'string' ? Date.parse(body.start) : NaN;
          if (!Number.isFinite(start)) refuse('Pick a time to move to.');
          // The lock, as for a booking: its own time counts as free.
          if (!freeNow(req, found.moduleId, found.personKey, page, start, b.length, b.id)) refuse(SAY.taken, 409);
          const end = start + b.length * MINUTE;
          const saved = bookings.change(found.moduleId, found.personKey, b.id, {
            start: new Date(start).toISOString(), end: new Date(end).toISOString(), moves: (Number(b.moves) || 0) + 1, notice: page.notice,
            changeBy: new Date(start - page.notice * MINUTE).toISOString(), ends: new Date(end + KEEP_DAYS * DAY).toISOString(),
          }, ENDED);
          logLine(req, 200, 'A booking was moved by its visitor.', found.moduleId);
          tell(found.moduleId, found.personKey, 'Booking moved', saved, page.tz);
          res.json({ booking: meeting(saved) });
        } catch (err) {
          answerError(req, res, err);
        }
      });

      appRef.post('/api/shared/:token/cancel', (req, res) => {
        const found = open(req, res);
        if (!found || !changeOk(req, res, found)) return;
        try {
          const saved = bookings.change(found.moduleId, found.personKey, found.link.id, { state: 'cancelled', cancelledBy: 'visitor', ends: new Date(now() + KEEP_DAYS * DAY).toISOString() }, ENDED);
          logLine(req, 200, 'A booking was cancelled by its visitor.', found.moduleId);
          const page = bookingPages.get(found.moduleId, found.personKey, saved.page);
          tell(found.moduleId, found.personKey, 'Booking cancelled', saved, page?.tz || ics.serverZone());
          res.json({ ok: true });
        } catch (err) {
          answerError(req, res, err);
        }
      });

      appRef.get('/api/shared/:token/calendar.ics', (req, res) => {
        const found = open(req, res);
        if (!found) return;
        const b = found.link;
        if (b.state !== 'booked') return res.status(409).json({ error: SAY.cancelled });
        const host = String(req.hostname || 'localhost');
        const file = ics.buildCalendar({
          name: b.pageTitle, tz: 'UTC', prodId: '-//Coffee Pub//Booking//EN', now: now(),
          events: [{ uid: `booking-${b.id}@${host}`, stamp: now(), title: `${b.pageTitle} with ${b.showAs}`, description: b.place || '', allDay: false, start: Date.parse(b.start), end: Date.parse(b.end), repeat: null }],
        });
        res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="meeting.ics"' }).send(file);
      });
    },
  };

  // `offers`: gateOpen, for the module's context answer (server/index.js), so host.can('booking') is true only while the
  // module offers booking pages here (GitHub #1565): a page never asks a route that would refuse it.
  return { pageKind, bookingKind, offers: gateOpen };
}

module.exports = { mountBooking, cleanPage, defaultPage, makeStamp, stampGood, LIMITS, PAGES_MAX, KEEP_DAYS, SLOT_DAYS_MAX, SAY };
