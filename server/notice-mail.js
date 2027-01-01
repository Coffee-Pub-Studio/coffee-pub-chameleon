'use strict';

// Notices by email (documentation/plans/plan-added-notices.md, step 6): one queue per environment. A notice of a kind with
// Email on waits 10 minutes; then one plain-text message goes with every such notice of that person still unread. Nothing is
// sent for a notice that was read, taken back or is no longer news, or to an address that is not confirmed.
//
// The queue is DATA_DIR/mail-queue.json: { entries: [{ person, id, kind, base, at, space?, failedAt? }] }. It holds the
// notice's id and the address to link to, never message text or an email address. A restart keeps it.
//
// The limits (one message per person per 10 minutes, 20 a day, 500 per environment) are the mail service's (server/mail.js).
// An entry over a limit waits. A failed send is tried again (no sooner than 10 minutes later) for 24 hours, then dropped
// with a server log line; an entry no limit let through for 48 hours is dropped too.
//
// Everything it reads about the environment comes in as `state`, so a check drives it without a server:
//   person(key)         the account, or null
//   wants(user, kind)   is Email on for this kind?
//   note(key, id)       the stored notice, or null
//   settled(note, key)  is it no longer news?
//   member(space, key)  is the person still in the space? (only for entries that name one)
//   environmentName()   the environment's name
//   fromName()          the message's From name
//   replyTo()           an owner's confirmed address, or null
//   offLink(user, base) the turn-off link
//   log(line)           { level, reason, person } for the server log

const fs = require('fs');
const { writePrivate } = require('./private-files');
const { LOG_SAY } = require('./mail');

const MINUTE = 60 * 1000;
const WAIT_MS = 10 * MINUTE; // how long a notice waits to be read
const RETRY_MS = 24 * 60 * MINUTE; // how long a failing send is tried
const STALE_MS = 48 * 60 * MINUTE; // the most any entry is kept
const SWEEP_MS = 31 * 1000; // how often the queue is looked at
const MAX_ENTRIES = 2000; // per environment; the oldest go first
const PER_MESSAGE = 50; // the most notices one message carries (as many as a bell keeps)

// The address a message links to: a scheme, a host and a port, nothing else.
const BASE = /^https?:\/\/[A-Za-z0-9._\-[\]:]{1,260}$/;
const oneLine = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();

// The message for these notices: { subject, text }.
function noticeMessage({ notes, environmentName, base, offLink }) {
  const where = oneLine(environmentName) || 'this site';
  const lines = [];
  for (const n of notes) {
    lines.push(oneLine(n.title));
    if (n.body) lines.push(oneLine(n.body));
    // Only a path of this site: never another address.
    if (typeof n.href === 'string' && /^\/(?![/\\])[^\s]+$/.test(n.href)) lines.push(`${base}${n.href}`);
    lines.push('');
  }
  lines.push(`Open ${where}: ${base}/`, '', `You get this because email is on in Profile > Notices. Turn it off: ${offLink}`, '');
  return {
    subject: notes.length === 1 ? oneLine(notes[0].title) : `${notes.length} new notices in ${where}`,
    text: lines.join('\n'),
  };
}

function createNoticeQueue({ file, env = '', mail, state, now = Date.now }) {
  let entries = [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(raw?.entries)) entries = raw.entries.filter((e) => e && typeof e.person === 'string' && typeof e.id === 'string' && typeof e.base === 'string' && BASE.test(e.base) && Number.isFinite(e.at));
  } catch { /* none yet, or unreadable: start empty */ }
  const save = () => writePrivate(file, JSON.stringify({ entries }));
  let busy = false;

  // The account a message may go to, or null: a confirmed address, never an agent, the admin's stand-in or a demo account.
  const reachable = (key) => {
    const u = state.person(key);
    return u && !u.agent && !u.hostAdmin && u.demo !== true && u.email && u.emailConfirmed ? u : null;
  };

  // Queues notice `id` of `person`, when email is on and the person would get it. `space`: send only while still a member.
  function add({ person, id, kind, base, space = null }) {
    const user = reachable(person);
    if (!mail.onFor(env) || !user || !state.wants(user, kind) || !BASE.test(String(base))) return false;
    entries.push({ person, id, kind, base, at: now(), ...(space ? { space } : {}) });
    if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
    save();
    return true;
  }

  function drop(person) {
    const kept = entries.filter((e) => e.person !== person);
    if (kept.length === entries.length) return;
    entries = kept;
    save();
  }

  const remove = (gone) => {
    if (!gone.length) return;
    const set = new Set(gone);
    entries = entries.filter((e) => !set.has(e));
    save();
  };

  async function sendFor(person) {
    const mine = entries.filter((e) => e.person === person);
    const user = reachable(person);
    if (!user) return remove(mine);
    const live = [];
    const dead = [];
    let givenUp = false;
    for (const e of mine) {
      const note = state.note(person, e.id);
      const news = note && !note.read && !state.settled(note, person) && state.wants(user, e.kind) && (!e.space || state.member(e.space, person));
      if (!news) dead.push(e);
      else if (e.failedAt ? now() - e.failedAt >= RETRY_MS : now() - e.at >= STALE_MS) { dead.push(e); givenUp = true; } else live.push({ e, note });
    }
    remove(dead);
    if (givenUp) state.log({ level: 'error', reason: LOG_SAY.dropped, person });
    if (!live.some(({ e }) => now() - e.at >= WAIT_MS)) return undefined;
    // A limit is waited out quietly: the entries stay.
    if (mail.refusal({ env, person, kind: 'notices' })) return undefined;
    const taken = live.slice(-PER_MESSAGE);
    const { base } = taken[taken.length - 1].e;
    const offLink = state.offLink(user, base);
    // Off the queue before it goes: a stop in the middle loses a message rather than sending it twice.
    remove(taken.map((x) => x.e));
    const message = noticeMessage({ notes: taken.map((x) => x.note), environmentName: state.environmentName(), base, offLink });
    const sent = await mail.send({ env, person, kind: 'notices', to: user.email, fromName: state.fromName(), replyTo: state.replyTo(), unsubscribe: offLink, ...message });
    if (sent.sent || sent.why === 'bad') return undefined;
    const t = now();
    entries.push(...taken.map((x) => ({ ...x.e, failedAt: x.e.failedAt ?? t })));
    save();
    return undefined;
  }

  // Looks at the whole queue; never two at once, never throws.
  async function sweep() {
    if (busy || !entries.length || !mail.onFor(env)) return;
    busy = true;
    try {
      for (const person of [...new Set(entries.map((e) => e.person))]) await sendFor(person);
    } catch (err) {
      console.error(`The notice emails could not be looked at: ${err.message}`);
    } finally {
      busy = false;
    }
  }

  return { add, drop, sweep, entries: () => entries.map((e) => ({ ...e })) };
}

module.exports = { createNoticeQueue, noticeMessage, WAIT_MS, RETRY_MS, STALE_MS, SWEEP_MS, MAX_ENTRIES };
