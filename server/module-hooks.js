// The hooks a module may ask the host to run for it: schedules (do something
// later) and notifications (tell people). A module never runs code on the
// server; it declares the hooks in its manifest, the admin approves them, and
// this file does the work. See documentation/architecture/architecture-modules.md.
//
// Schedules and each person's notifications persist under DATA_DIR/modules/
// (schedules.json, notifications.json), so a restart loses nothing.

const fs = require('fs');
const { writePrivate } = require('./private-files');
const path = require('path');
const { EventEmitter } = require('events');
const { StoreError } = require('./store');
const { word } = require('./words');

const LIMITS = {
  schedulesPerModule: 500,
  notificationsPerUser: 50,
  chatNotificationsPerUser: 30, // Chat's own (about.kind 'chat'), counted apart, so they never push another notice out
  lateFireMs: 6 * 60 * 60 * 1000, // a schedule missed by more than this while the server was off is dropped
  pastGraceMs: 5 * 60 * 1000, // scheduling for a moment ago is fine; longer ago is a mistake
  horizonMs: 366 * 24 * 60 * 60 * 1000,
  title: 100,
  body: 400,
};

const clean = (value, max) => String(value ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, max);

// --- repeating schedules ----------------------------------------------------
// A schedule may repeat: { every: 'day' | 'week' | '2weeks' | 'month' | 'year', until, tz }.
// The next time keeps the same wall-clock time in the given time zone (so an
// evening event stays in the evening across a daylight saving change); a
// monthly or yearly repeat keeps the day of the month, or the last day of a
// shorter month. Without a valid zone it steps in UTC.
const EVERY = ['day', 'week', '2weeks', 'month', 'year'];

function zoneOk(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function zonedParts(ms, tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(new Date(ms)).map((p) => [p.type, Number(p.value)]),
  );
  return { y: parts.year, mo: parts.month - 1, d: parts.day, h: parts.hour, mi: parts.minute, s: parts.second };
}

// The UTC time at which the wall clock in `tz` reads y-mo-d h:mi:s.
function fromZoned({ y, mo, d, h, mi, s }, tz) {
  const guess = Date.UTC(y, mo, d, h, mi, s);
  const offsetAt = (t) => {
    const p = zonedParts(t, tz);
    return Date.UTC(p.y, p.mo, p.d, p.h, p.mi, p.s) - t;
  };
  let utc = guess - offsetAt(guess);
  utc = guess - offsetAt(utc); // settle across a daylight saving edge
  return utc;
}

function nextOccurrence(at, repeat) {
  const tz = repeat.tz && zoneOk(repeat.tz) ? repeat.tz : 'UTC';
  const p = zonedParts(at, tz);
  if (repeat.every === 'day' || repeat.every === 'week' || repeat.every === '2weeks') {
    const days = repeat.every === 'day' ? 1 : repeat.every === 'week' ? 7 : 14;
    const d = new Date(Date.UTC(p.y, p.mo, p.d + days));
    return fromZoned({ y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: p.h, mi: p.mi, s: p.s }, tz);
  }
  const months = repeat.every === 'year' ? 12 : 1;
  const first = new Date(Date.UTC(p.y, p.mo + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return fromZoned({ y: first.getUTCFullYear(), mo: first.getUTCMonth(), d: Math.min(repeat.day || p.d, lastDay), h: p.h, mi: p.mi, s: p.s }, tz);
}

function cleanRepeat(spec, at) {
  if (!spec) return null;
  if (!EVERY.includes(spec.every)) throw new StoreError(`repeat.every must be one of ${EVERY.join(', ')}`);
  const until = spec.until === undefined || spec.until === null ? null : toMillis(spec.until);
  if (spec.until !== undefined && spec.until !== null && until === null) throw new StoreError('repeat.until must be a time');
  if (until !== null && until < at) throw new StoreError('repeat.until is before the first time');
  const tz = typeof spec.tz === 'string' && zoneOk(spec.tz) ? spec.tz : null;
  // Remember the day of the month it started on, so a repeat on the 31st goes
  // back to the 31st after a short month instead of staying on the 28th.
  const day = zonedParts(at, tz || 'UTC').d;
  return { every: spec.every, until, tz, day };
}

function toMillis(at) {
  const ms = typeof at === 'number' ? at : Date.parse(String(at));
  return Number.isFinite(ms) ? Math.round(ms) : null;
}

// The source id of the host's own notices. Not a valid module id (ids start with a letter), so no module can be it.
const HOST_SOURCE = '$modules';

class ModuleHooks extends EventEmitter {
  constructor(modulesDir, { resolveRecipients }) {
    super();
    this.setMaxListeners(0);
    this.dir = modulesDir;
    this.resolveRecipients = resolveRecipients; // ({ module, scopeKey, spaceId }, to) -> [user keys]
    this.schedulesFile = path.join(modulesDir, 'schedules.json');
    this.notificationsFile = path.join(modulesDir, 'notifications.json');
    this.schedules = this.read(this.schedulesFile, []);
    if (!Array.isArray(this.schedules)) this.schedules = [];
    this.notifications = this.read(this.notificationsFile, {});
    // What the host has already announced about the bundled modules (server/module-notices.js): null until the first run.
    this.announcedFile = path.join(modulesDir, 'announced.json');
    this.announced = fs.existsSync(this.announcedFile) ? this.read(this.announcedFile, null) : null;
    // Which agents were told their token or sign-in ends (server/module-notices.js, planTokenEnds): { <agent>: { wayIn, stage, at } }.
    this.tokenEndsFile = path.join(modulesDir, 'token-ends.json');
    this.tokenEnds = this.read(this.tokenEndsFile, {});
    if (!this.tokenEnds || typeof this.tokenEnds !== 'object' || Array.isArray(this.tokenEnds)) this.tokenEnds = {};
    this.timer = null;
    // Runs the timer's work inside this environment (server/index.js sets it to envContext.run for the environment),
    // so what a fired schedule tells its listeners reads this environment's services, not none.
    this.runIn = (fn) => fn();
    // Whether the timer waits (server/environment.js: the environment is suspended). What came due meanwhile is then treated as
    // after a server that was off: fired if it is not too late to matter, a repeating one at its next time.
    this.paused = () => false;
    // Told of each failure below, for the server log (server/index.js sets it): ({ kind, module, err }); never throws back.
    this.onFault = null;
  }

  fault(kind, module, err) {
    if (typeof this.onFault !== 'function') return;
    try { this.onFault({ kind, module: typeof module === 'string' ? module : null, err }); } catch { /* the log's own trouble */ }
  }

  // Tells every listener, each on its own: one that throws is logged and the rest still hear, and nothing already
  // stored (the schedule's removal, the notification) is undone or lost.
  tell(event, payload) {
    for (const listener of this.listeners(event)) {
      try {
        listener(payload);
      } catch (err) {
        console.error(`A ${event} listener failed: ${err.stack || err.message}`);
        this.fault('listener', payload && payload.module, err);
      }
    }
  }

  // The timer's tick: in this environment, and never able to stop the process.
  safeTick() {
    try {
      if (this.paused()) return;
      this.runIn(() => this.tick());
    } catch (err) {
      console.error(`Module schedules could not run: ${err.stack || err.message}`);
      this.fault('schedules', null, err);
    }
  }

  read(file, fallback) {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      return raw && typeof raw === 'object' ? raw : fallback;
    } catch {
      return fallback;
    }
  }

  write(file, value) {
    writePrivate(file, JSON.stringify(value));
  }

  start(intervalMs = 10000) {
    if (this.timer) return;
    this.timer = setInterval(() => this.safeTick(), intervalMs);
    this.timer.unref?.();
    this.safeTick();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  // --- schedules ----------------------------------------------------------

  id(module, scopeKey, key) {
    return `${module}|${scopeKey}|${key}`;
  }

  // ctx: { manifest, scope, scopeKey, spaceId, by }
  schedule(ctx, spec) {
    const key = clean(spec?.key, 128);
    if (!/^[A-Za-z0-9_.:/-]{1,128}$/.test(key)) throw new StoreError('a schedule key is 1 to 128 letters, digits and . _ : / -');
    const at = toMillis(spec?.at);
    const now = Date.now();
    if (at === null) throw new StoreError('"at" must be a time (milliseconds or an ISO date)');
    if (at < now - LIMITS.pastGraceMs) throw new StoreError('that time has already passed');
    if (at > now + LIMITS.horizonMs) throw new StoreError('that is more than a year away');
    const payload = spec.payload;
    if (payload !== undefined && JSON.stringify(payload).length > 4000) throw new StoreError('a schedule payload is at most 4 KB');
    let notify = null;
    if (spec.notify) {
      if (!ctx.manifest.hooks.notify) throw new StoreError(`this ${word('module')} did not ask for the notify hook`, 403);
      notify = {
        to: clean(spec.notify.to, 40) || (ctx.scope === 'space' ? 'space' : 'environment'),
        title: clean(spec.notify.title, LIMITS.title),
        body: clean(spec.notify.body, LIMITS.body),
      };
      if (!notify.title) throw new StoreError('a notification needs a title');
    }
    const repeat = cleanRepeat(spec.repeat, at);
    const id = this.id(ctx.manifest.id, ctx.scopeKey, key);
    const mine = this.schedules.filter((s) => s.module === ctx.manifest.id);
    if (!mine.some((s) => s.id === id) && mine.length >= LIMITS.schedulesPerModule) throw new StoreError(`this ${word('module')} has too many schedules`, 413);
    this.schedules = this.schedules.filter((s) => s.id !== id);
    // `ctx.ref`: the module's own object the schedule is about (checked by the route), so what it tells goes only to those who
    // may see that object (a copy's original; GitHub #857).
    this.schedules.push({ id, module: ctx.manifest.id, scopeKey: ctx.scopeKey, spaceId: ctx.spaceId, key, at, payload, notify, repeat, by: ctx.by, ...(ctx.ref ? { ref: ctx.ref } : {}) });
    this.write(this.schedulesFile, this.schedules);
    return { key, at, repeat: Boolean(repeat) };
  }

  // The object a schedule here says it is about (its `ref`), or null.
  refOf(ctx, key) {
    const id = this.id(ctx.manifest.id, ctx.scopeKey, key);
    return this.schedules.find((s) => s.id === id)?.ref || null;
  }

  cancel(ctx, key) {
    const id = this.id(ctx.manifest.id, ctx.scopeKey, key);
    const before = this.schedules.length;
    this.schedules = this.schedules.filter((s) => s.id !== id);
    if (this.schedules.length !== before) this.write(this.schedulesFile, this.schedules);
    return { key, cancelled: before !== this.schedules.length };
  }

  // Cancel every schedule of `module` in `scopeKey` that says it is about `ref` (its `ref`, set by the schedule route). The
  // keys cancelled. Used when the server changed that object without the module's page (server/index.js carryOnServer).
  cancelAbout(module, scopeKey, ref) {
    const same = (r) => Boolean(r) && r.module === ref.module && r.kind === ref.kind && r.id === ref.id && r.scope === ref.scope && (r.space || '') === (ref.space || '');
    const gone = this.schedules.filter((s) => s.module === module && s.scopeKey === scopeKey && same(s.ref));
    if (!gone.length) return [];
    this.schedules = this.schedules.filter((s) => !gone.includes(s));
    this.write(this.schedulesFile, this.schedules);
    return gone.map((s) => s.key);
  }

  // The stored schedule of `module` in `scopeKey` under `key` (a copy), or null; those that say they are about `ref`
  // (copies); and schedules put back as they were: each of `list` ({ key, record }) is replaced by its record, or taken
  // off where the record is null. For a request that is undone whole (server/action-effects.js).
  record(module, scopeKey, key) {
    const s = this.schedules.find((x) => x.id === this.id(module, scopeKey, key));
    return s ? JSON.parse(JSON.stringify(s)) : null;
  }

  about(module, scopeKey, ref) {
    const same = (r) => Boolean(r) && r.module === ref.module && r.kind === ref.kind && r.id === ref.id && r.scope === ref.scope && (r.space || '') === (ref.space || '');
    return this.schedules.filter((s) => s.module === module && s.scopeKey === scopeKey && same(s.ref)).map((s) => JSON.parse(JSON.stringify(s)));
  }

  putBack(module, scopeKey, list) {
    const ids = new Set(list.map((x) => this.id(module, scopeKey, x.key)));
    this.schedules = [...this.schedules.filter((s) => !ids.has(s.id)), ...list.filter((x) => x.record).map((x) => x.record)];
    this.write(this.schedulesFile, this.schedules);
  }

  // Forget everything a module scheduled (on uninstall without keeping data).
  forget(module) {
    this.schedules = this.schedules.filter((s) => s.module !== module);
    this.write(this.schedulesFile, this.schedules);
  }

  tick(now = Date.now()) {
    const due = this.schedules.filter((s) => s.at <= now);
    if (!due.length) return;
    this.schedules = this.schedules.filter((s) => s.at > now);
    this.write(this.schedulesFile, this.schedules);
    for (const s of due) {
      if (s.repeat) this.requeue(s, now);
      if (now - s.at > LIMITS.lateFireMs) continue; // missed while the server was off, and too late to matter
      // One schedule that cannot be carried out does not stop the others that are due.
      try {
        if (s.notify) this.deliver({ module: s.module, scopeKey: s.scopeKey, spaceId: s.spaceId, ref: s.ref || null }, s.notify, { by: 'schedule' });
      } catch (err) {
        console.error(`A scheduled notification from ${s.module} could not be delivered: ${err.stack || err.message}`);
        this.fault('notify', s.module, err);
      }
      this.tell('fire', { module: s.module, scopeKey: s.scopeKey, key: s.key, payload: s.payload, at: s.at, ref: s.ref || null });
    }
    if (due.some((s) => s.repeat)) this.write(this.schedulesFile, this.schedules);
  }

  // A repeating schedule that just fired is scheduled again, at its next time
  // after now (skipping ones the server slept through), unless it has ended.
  requeue(s, now) {
    let at = s.at;
    for (let i = 0; i < 1000 && at <= now; i += 1) at = nextOccurrence(at, s.repeat);
    if (at <= now || (s.repeat.until !== null && at > s.repeat.until)) return;
    this.schedules.push({ ...s, at });
  }

  // --- notifications ------------------------------------------------------

  // ctx: { module, scopeKey, spaceId }; note: { to, title, body }
  deliver(ctx, note, { by = '' } = {}) {
    const title = clean(note.title, LIMITS.title);
    if (!title) throw new StoreError('a notification needs a title');
    return this.put(ctx, this.resolveRecipients(ctx, note.to), { title, body: note.body }, by);
  }

  // The host's own notice (not a module's) to these people: stored on each, then told. `href` is the host page it opens.
  // `spaceId` (optional) ties it to a space, as a module's notice is, so the bell and Today filter it by that space; `group`
  // (optional, see put) makes a newer unread one of the same group and space replace an older one.
  // `quiet`: stored but never shown (the person's bell is off for this kind; only the email queue reads it).
  // `isStale(notice, userKey)` (optional, Chat's): of the notices that share its limit, those go first.
  announce(userKeys, { title, body, href, about, spaceId = null, group, quiet = false, isStale }) {
    return this.put({ module: HOST_SOURCE, scopeKey: 'environment', spaceId }, userKeys, { title: clean(title, LIMITS.title), body, href, about, group, quiet, isStale }, 'host');
  }

  // `note.group` (core's own notices only, server/comments.js): while the person has an unread notice of the same source,
  // space and group, the new one takes its place rather than adding one, and carries `count`, how many it stands for. A
  // grouped note's `title` may be a function of that count ("3 new replies").
  put(ctx, recipients, note, by) {
    const at = Date.now();
    const made = [];
    const group = typeof note.group === 'string' && note.group ? note.group.slice(0, 64) : null;
    for (const userKey of recipients) {
      const list = (this.notifications[userKey] ||= []);
      let count = 1;
      if (group) {
        const i = list.findIndex((x) => !x.read && x.group === group && x.module === ctx.module && x.spaceId === (ctx.spaceId || null));
        if (i >= 0) {
          count = (Number.isInteger(list[i].count) ? list[i].count : 1) + 1;
          list.splice(i, 1);
        }
      }
      const n = {
        id: `${at.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
        module: ctx.module,
        scope: ctx.scopeKey === 'environment' ? 'environment' : 'space',
        spaceId: ctx.spaceId || null,
        title: clean(typeof note.title === 'function' ? note.title(count) : note.title, LIMITS.title),
        body: clean(note.body, LIMITS.body),
        at,
        read: false,
        by,
      };
      if (group) { n.group = group; n.count = count; }
      if (note.quiet === true) n.quiet = true;
      if (note.href) n.href = note.href;
      // A host notice about a bundled module: { kind: 'new' | 'update', id, version }; a comment's (server/comments.js):
      // { kind: 'comment', module, object, thread }.
      if (note.about) n.about = note.about;
      list.unshift(n);
      this.trim(userKey, n, note.isStale);
      made.push({ userKey, notification: n });
    }
    // Stored first, then told: a listener that fails cannot lose a notification.
    if (made.length) this.write(this.notificationsFile, this.notifications);
    for (const m of made) this.tell('notification', m);
    return made.length;
  }

  // Keeps a person's list to its limits after `added` went in: Chat's notices have their own, and every other notice shares one.
  // Past it a stale one goes first, then the oldest; never the one just added.
  trim(userKey, added, isStale = () => false) {
    const list = this.notifications[userKey];
    const isChat = (n) => n.about?.kind === 'chat';
    const alike = list.filter((n) => isChat(n) === isChat(added));
    const over = alike.length - (isChat(added) ? LIMITS.chatNotificationsPerUser : LIMITS.notificationsPerUser);
    if (over <= 0) return;
    const oldest = alike.filter((n) => n !== added).reverse();
    const stale = new Set(oldest.filter((n) => isStale(n, userKey)));
    const gone = new Set([...stale, ...oldest.filter((n) => !stale.has(n))].slice(0, over));
    this.notifications[userKey] = list.filter((n) => !gone.has(n));
  }

  // The record about the bundled modules (module-notices.js `plan`) is replaced; the agents' record kept beside it
  // (`agentActions`, `planAgentActions`) is never lost by it.
  saveAnnounced(value) {
    const agentActions = this.announced?.agentActions;
    this.announced = agentActions && !value.agentActions ? { ...value, agentActions } : value;
    this.write(this.announcedFile, this.announced);
  }

  // The agents' record, kept in the same file; only once the first record exists (the start-up announcement writes it).
  saveAgentActions(agentActions) {
    if (!this.announced) return false;
    this.saveAnnounced({ ...this.announced, agentActions });
    return true;
  }

  saveTokenEnds(record) {
    this.tokenEnds = record;
    this.write(this.tokenEndsFile, record);
  }

  list(userKey) {
    return (this.notifications[userKey] || []).slice();
  }

  markRead(userKey, { module = null, id = null } = {}) {
    let changed = false;
    for (const n of this.notifications[userKey] || []) {
      if (n.read || (n.quiet && !id)) continue; // a quiet one was never seen: "mark all read" leaves it
      if ((module && n.module === module) || (id && n.id === id) || (!module && !id)) {
        n.read = true;
        changed = true;
      }
    }
    if (changed) this.write(this.notificationsFile, this.notifications);
  }

  // The person has seen what these notices are about (Chat's mentions, GitHub #2304): `seen` and read. Opening the bell reads a
  // notice and does not say that. True when something changed.
  markSeen(userKey, ids) {
    let changed = false;
    for (const n of this.notifications[userKey] || []) {
      if (n.seen || !ids.includes(n.id)) continue;
      n.seen = true;
      n.read = true;
      changed = true;
    }
    if (changed) this.write(this.notificationsFile, this.notifications);
    return changed;
  }

  // Takes the host's notices of this person that `test(about)` says a newer one stands in for (an older "added" about the
  // same space, say), read or not, so one that was settled and later fits again never comes back beside the new one.
  withdraw(userKey, test) {
    const list = this.notifications[userKey];
    if (!list) return 0;
    const kept = list.filter((n) => !(n.module === HOST_SOURCE && n.about && test(n.about)));
    const gone = list.length - kept.length;
    if (gone) { this.notifications[userKey] = kept; this.write(this.notificationsFile, this.notifications); }
    return gone;
  }

  // A deleted space: what was scheduled in it and the notifications about it (in every person's list) go.
  forgetSpace(spaceId) {
    const scope = `space:${spaceId}`;
    let gone = 0;
    const kept = this.schedules.filter((s) => s.scopeKey !== scope && s.spaceId !== spaceId);
    if (kept.length !== this.schedules.length) {
      gone += this.schedules.length - kept.length;
      this.schedules = kept;
      this.write(this.schedulesFile, this.schedules);
    }
    let touched = false;
    for (const list of Object.values(this.notifications)) {
      for (let i = list.length - 1; i >= 0; i -= 1) if (list[i].spaceId === spaceId) { list.splice(i, 1); gone += 1; touched = true; }
    }
    if (touched) this.write(this.notificationsFile, this.notifications);
    return gone;
  }

  // Drop a module's notifications (on uninstall).
  dropModule(module) {
    for (const list of Object.values(this.notifications)) {
      for (let i = list.length - 1; i >= 0; i -= 1) if (list[i].module === module) list.splice(i, 1);
    }
    this.write(this.notificationsFile, this.notifications);
  }
}

module.exports = { ModuleHooks, LIMITS, nextOccurrence, HOST_SOURCE };
