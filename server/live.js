// The live register (documentation/plans/plan-realtime-optional-livekit.md, "The presence register"): who is on the
// site, who is in which space, who says they are on the call, and who is away, per environment and in memory only.
// Pure: no timers, no requests, no LiveKit; the clock is handed in, so a check can run every rule on its own. The
// routes in server/index.js (GET /api/live, PATCH /api/spaces/:id/presence, POST and GET /api/presence, GET
// /api/status) keep one register per environment and tell the open streams when something changed.
//
// Seven things are held:
//   - streams: one entry per open live stream, { id, who, name, guest, space, callSpace, layout, openedAt }. `who` is a
//     person's key or a guest's id; `space` is a space's or an aside's id, or null for a page in no space (Home).
//     `callSpace` is the space (or aside) whose call that page is on, or null: a fact of its own, since a person who is Away
//     on a call may be in another space, or in none (GitHub #1929).
//     `layout` is the tab (workspace) that page shows, as it said with PUT /api/spaces/:id/where (plan-workspaces.md,
//     decision 47), 'dashboard' for the space's Dashboard, or null until it says; the route checks the id, the register keeps what it is given.
//   - left: a person whose last stream for a space closed, { who, name, guest, space, layout, openedAt, until, onCall }. They still read
//     as in that space until `until` (the grace), so a reload or a short drop does not read as leaving. Never on the call;
//     `onCall` says the closed stream was on that space's (droppedCalls).
//   - leftCall: the same for a stream that closed while on another space's call: they still read as Away on it, never as in
//     that space.
//   - joins: per person, the order they joined each call in (POST /api/call/join, else the first word of it), so a page that
//     says its call again after a reconnect is not taken for a newer join than the one made meanwhile on another device.
//   - away: per person and space, { away, awayMessage }, kept while they are there or on its call (a stream or the grace).
//   - beats: the page heartbeat (POST /api/presence), per person: on the site for siteMs after the last.
//   - held: nudges (an aside's, a kick's) for someone whose stream was reconnecting, kept for holdMs (30 seconds).
//   - alone: per person and call, since when they have been Away on it with nobody else on it (loneAway, aloneMs).
//
// A person is in the space of their most recently opened stream that is in a space; with none open, the space they
// left last, while its grace runs. They are on a space's call while one of their open streams, wherever it is, says so; a
// stream's word goes with it when it closes. Away belongs to the call's space, never to the space they went to.
'use strict';

const crypto = require('crypto');

const GRACE_MS = 15 * 1000;
const SITE_MS = 75 * 1000;
const AWAY_MESSAGE_MAX = 200;
const NUDGE_HOLD_MS = 30 * 1000;
// A person Away on a call with nobody else on it is taken off it after this long (GitHub #2250). AWAY_ALONE_TEST_MS
// shortens it for a check.
const AWAY_ALONE_MS = Number(process.env.AWAY_ALONE_TEST_MS) > 0 ? Number(process.env.AWAY_ALONE_TEST_MS) : 10 * 60 * 1000;

const pairKey = (who, space) => `${who}\u0000${space}`;

class LiveRegister {
  constructor({ now = Date.now, graceMs = GRACE_MS, siteMs = SITE_MS, holdMs = NUDGE_HOLD_MS, aloneMs = AWAY_ALONE_MS, makeId } = {}) {
    this.now = now;
    this.graceMs = graceMs;
    this.siteMs = siteMs;
    this.holdMs = holdMs;
    this.aloneMs = aloneMs;
    this.alone = new Map(); // pairKey -> since: `space` is the call's
    this.held = []; // nudges for a stream that is reconnecting: { who, space, data, until }
    // A stream's id is a guest's proof that the stream is theirs (PATCH /api/spaces/:id/presence), so it can't be guessed.
    this.makeId = makeId || (() => crypto.randomBytes(12).toString('base64url'));
    this.streams = new Map(); // id -> entry
    this.left = new Map(); // pairKey -> { who, name, guest, space, openedAt, until }
    this.leftCall = new Map(); // pairKey -> { who, name, guest, space, openedAt, until }: `space` is the call's
    this.away = new Map(); // pairKey -> { away, awayMessage }
    this.joins = new Map(); // who -> Map(call's space -> order)
    this.beats = new Map(); // who -> time
    this.order = 0; // ties in openedAt are broken by the order of opening
  }

  // A live stream opened: its id.
  open({ who, name = '', guest = false, space = null }) {
    const id = this.makeId();
    const at = this.now();
    this.order += 1;
    if (space) this.left.delete(pairKey(who, space));
    this.streams.set(id, { id, who, name, guest: Boolean(guest), space: space || null, callSpace: null, layout: null, layoutSeq: 0, openedAt: at, seq: this.order });
    return id;
  }

  // A live stream closed: { who, space, until } (until: when its grace ends, or 0 when another stream still holds the
  // person there), or null when no such stream was open. Its word about the call goes with it; `callSpace` is in the answer
  // when that call was another space's, whose people are to be told, now and when the grace ends (`callUntil`).
  close(id) {
    const entry = this.streams.get(id);
    if (!entry) return null;
    this.streams.delete(id);
    const until = this.now() + this.graceMs;
    let call = {};
    if (entry.callSpace && entry.callSpace !== entry.space) {
      const key = pairKey(entry.who, entry.callSpace);
      const held = this.streamsFor(entry.who, entry.callSpace).length > 0;
      if (!held) this.leftCall.set(key, { who: entry.who, name: entry.name, guest: entry.guest, space: entry.callSpace, openedAt: entry.openedAt, until });
      call = { callSpace: entry.callSpace, callUntil: held ? 0 : until };
    }
    if (!entry.space) return { who: entry.who, space: null, until: 0, ...call };
    if (this.openFor(entry.who, entry.space).length) return { who: entry.who, space: entry.space, until: 0, ...call };
    this.order += 1; // among graces, the one left last is where they were
    this.left.set(pairKey(entry.who, entry.space), { who: entry.who, name: entry.name, guest: entry.guest, space: entry.space, layout: entry.layout, openedAt: entry.openedAt, seq: this.order, until, onCall: entry.callSpace === entry.space });
    return { who: entry.who, space: entry.space, until, ...call };
  }

  // The page heartbeat (POST /api/presence).
  beat(who) {
    this.beats.set(who, this.now());
  }

  stream(id) {
    return this.streams.get(id) || null;
  }

  openFor(who, space) {
    return [...this.streams.values()].filter((e) => e.who === who && e.space === space);
  }

  // Every space whose call a page of theirs says it is on: one, but for the moment they join another on another device.
  callsOf(who) {
    return [...new Set([...this.streams.values()].filter((e) => e.who === who && e.callSpace).map((e) => e.callSpace))];
  }

  // They join the call of `space` now (POST /api/call/join): newer than any call of theirs before it. A kick from it kept
  // for a page that was reconnecting is over with that.
  joined(who, space) {
    this.noteJoin(who, space);
    this.held = this.held.filter((h) => !(h.who === who && h.space === space && h.data.type === 'call-ended'));
    // Someone coming: whoever was Away alone on it is not.
    for (const key of this.alone.keys()) if (key.endsWith(`\u0000${space}`) && key !== pairKey(who, space)) this.alone.delete(key);
  }

  // Whether a page of anyone but `who` says it is on the call of `space`, or did when it dropped (its grace running).
  othersOnCall(who, space) {
    return [...this.streams.values()].some((e) => e.who !== who && e.callSpace === space)
      || [...this.leftCall.values()].some((l) => l.who !== who && l.space === space)
      || [...this.left.values()].some((l) => l.who !== who && l.space === space && l.onCall);
  }

  // Keeps `alone`. Run at every change to a call or to away, so someone who comes and goes between two looks still
  // starts the time again.
  noteAlone() {
    for (const key of this.alone.keys()) if (!this.away.get(key)?.away) this.alone.delete(key);
    for (const [key, a] of this.away) {
      if (!a.away) continue;
      const [who, space] = key.split('\u0000');
      if (this.othersOnCall(who, space)) this.alone.delete(key);
      else if (!this.alone.has(key) && this.callsOf(who).includes(space)) this.alone.set(key, this.now());
    }
  }

  // Who has been Away on a call with nobody else on it for aloneMs: [{ who, space }].
  loneAway() {
    this.sweep();
    this.noteAlone();
    return [...this.alone]
      .filter(([, since]) => this.now() - since >= this.aloneMs)
      .map(([key]) => { const [who, space] = key.split('\u0000'); return { who, space }; })
      .filter(({ who, space }) => this.callsOf(who).includes(space));
  }

  // They turned out not to be alone (the call service's word): the time starts again.
  notAlone(who, space) {
    this.alone.set(pairKey(who, space), this.now());
  }

  noteJoin(who, space) {
    this.order += 1;
    if (!this.joins.has(who)) this.joins.set(who, new Map());
    this.joins.get(who).set(space, this.order);
  }

  // Whether another call they are on was joined after the one of `space`.
  joinedLaterElsewhere(who, space) {
    const order = (of) => this.joins.get(who)?.get(of) || 0;
    return this.callsOf(who).some((other) => other !== space && order(other) > order(space));
  }

  // The spaces whose call they were on when a stream closed, while its grace runs: the page finds its way back, and the
  // call itself may never have stopped. The latest first.
  droppedCalls(who) {
    this.sweep();
    return [...this.leftCall.values(), ...[...this.left.values()].filter((l) => l.onCall)].filter((l) => l.who === who).sort((a, b) => b.until - a.until).map((l) => l.space);
  }

  // Their streams a nudge about `space` goes to: those in it, and those on its call from elsewhere.
  streamsFor(who, space) {
    return [...this.streams.values()].filter((e) => e.who === who && (e.space === space || e.callSpace === space));
  }

  // Whether `who` is here at all (a stream open for `space`, or its grace still running).
  isThere(who, space) {
    this.sweep();
    return this.openFor(who, space).length > 0 || this.left.has(pairKey(who, space));
  }

  // The page's word about `who` and `space`: { away?, awayMessage?, onCall? }. `onCall` is about that space's call and goes
  // on the stream `streamId` when one is named (theirs, wherever it is: a page Away on this call may be in another space),
  // else on every stream of theirs in that space. A stream is on one call: saying another replaces it. Away needs them in
  // that space or on its call. Answers whether anything changed, or null when no such stream of theirs is.
  set(who, space, patch, streamId = null) {
    let targets = patch.onCall === true && !streamId ? this.openFor(who, space) : this.streamsFor(who, space);
    if (streamId) {
      const e = this.streams.get(streamId);
      targets = e && e.who === who && (patch.onCall === true || targets.includes(e)) ? [e] : [];
    }
    if (!targets.length) return null;
    let changed = false;
    if (typeof patch.onCall === 'boolean') {
      // The first word of a call nobody asked to join, or a page going straight from one call to another: a join.
      if (patch.onCall && (!this.joins.get(who)?.has(space) || targets.some((e) => e.callSpace && e.callSpace !== space))) this.noteJoin(who, space);
      for (const e of targets) {
        if ((e.callSpace === space) !== patch.onCall) changed = true;
        if (patch.onCall) e.callSpace = space;
        else if (e.callSpace === space) e.callSpace = null;
      }
      // Said by a page now, on or off: what a dropped stream left on that call is over.
      this.dropCall(who, space);
      if (!patch.onCall) this.alone.delete(pairKey(who, space));
    }
    if (typeof patch.away === 'boolean' || typeof patch.awayMessage === 'string') {
      const key = pairKey(who, space);
      const was = this.away.get(key) || { away: false, awayMessage: '' };
      const next = {
        away: typeof patch.away === 'boolean' ? patch.away : was.away,
        awayMessage: typeof patch.awayMessage === 'string' ? cleanAwayMessage(patch.awayMessage) : was.awayMessage,
      };
      if (!next.away && typeof patch.awayMessage !== 'string') next.awayMessage = '';
      if (next.away !== was.away || next.awayMessage !== was.awayMessage) changed = true;
      if (next.away || next.awayMessage) this.away.set(key, next);
      else this.away.delete(key);
    }
    this.noteAlone();
    return changed;
  }

  // The tab `who` shows in `space` (PUT /api/spaces/:id/where): on the stream `streamId` when one is named (theirs, in
  // that space), else on every stream of theirs there. A string, or null for none. Answers whether what the others read
  // changed (layoutOf), or null when they have no such stream there.
  setLayout(who, space, layout, streamId = null) {
    let targets = this.openFor(who, space);
    if (streamId) targets = targets.filter((e) => e.id === streamId);
    if (!targets.length) return null;
    const was = this.layoutOf(who, space);
    this.order += 1;
    for (const e of targets) {
      e.layout = typeof layout === 'string' && layout ? layout : null;
      e.layoutSeq = this.order;
    }
    return this.layoutOf(who, space) !== was;
  }

  // The tab `who` shows in `space`: the one their stream there said last (one person may have the space open twice),
  // the one they had when their last stream closed while its grace runs, else null.
  layoutOf(who, space) {
    const open = this.openFor(who, space).filter((e) => e.layout);
    if (open.length) return open.reduce((best, e) => (e.layoutSeq > best.layoutSeq ? e : best)).layout;
    if (this.openFor(who, space).length) return null;
    return this.left.get(pairKey(who, space))?.layout || null;
  }

  // Take `who` out of `space` now, with no grace (a kick): their away there goes too. Their streams there are ended by
  // the caller; this is for the grace that closing them leaves.
  leave(who, space) {
    this.left.delete(pairKey(who, space));
    this.away.delete(pairKey(who, space));
  }

  // Take `who` off the call of `space`, whichever pages said it (a kick, access gone, a call joined on another device): their
  // away on it goes too. Where they are does not change. Answers whether anything said they were on it.
  endCall(who, space) {
    let was = false;
    for (const e of this.streams.values()) if (e.who === who && e.callSpace === space) { e.callSpace = null; was = true; }
    this.dropCall(who, space);
    this.away.delete(pairKey(who, space));
    this.noteAlone();
    return was;
  }

  // What a closed stream of theirs left on the call of `space` is over.
  dropCall(who, space) {
    this.leftCall.delete(pairKey(who, space));
    const left = this.left.get(pairKey(who, space));
    if (left) left.onCall = false;
  }

  // A nudge (an aside's pull, return or recall, or a kick's `removed`) for `who` in `space` whose stream there is
  // reconnecting: kept for NUDGE_HOLD_MS and handed to the next stream they open there (takeHeld). Only while they are
  // still there (the grace); answers whether it was kept.
  hold(who, space, data) {
    this.sweep();
    if (!this.left.has(pairKey(who, space)) && !this.leftCall.has(pairKey(who, space))) return false;
    this.held.push({ who, space, data, until: this.now() + this.holdMs });
    return true;
  }

  // The nudges kept for `who` in `space`, oldest first, taken (each is handed over once).
  takeHeld(who, space) {
    this.sweep();
    const mine = this.held.filter((h) => h.who === who && h.space === space);
    if (mine.length) this.held = this.held.filter((h) => !mine.includes(h));
    return mine.map((h) => h.data);
  }

  // Graces that ran out go, with the away state of whoever is no longer there; so do nudges kept too long.
  sweep() {
    const now = this.now();
    if (this.held.length) this.held = this.held.filter((h) => h.until > now);
    for (const map of [this.left, this.leftCall]) for (const [key, l] of map) if (l.until <= now) map.delete(key);
    for (const key of this.away.keys()) {
      const [who, space] = key.split('\u0000');
      if (!this.left.has(key) && !this.leftCall.has(key) && !this.streamsFor(who, space).length) { this.away.delete(key); this.alone.delete(key); }
    }
    for (const [who, at] of this.beats) if (now - at >= this.siteMs) this.beats.delete(who);
    if (this.joins.size) {
      const here = new Set([...this.streams.values(), ...this.left.values(), ...this.leftCall.values()].map((e) => e.who));
      for (const who of this.joins.keys()) if (!here.has(who) && !this.beats.has(who)) this.joins.delete(who);
    }
  }

  // On the site: a live stream open (in a space or not), a grace running, or a heartbeat within siteMs.
  onSite(who) {
    this.sweep();
    if ([...this.streams.values()].some((e) => e.who === who)) return true;
    if ([...this.left.values()].some((l) => l.who === who)) return true;
    return this.beats.has(who);
  }

  // The call `who` is on, wherever they are: { space, away, awayMessage, since, name, guest }, or null when on none.
  callOf(who) {
    this.sweep();
    const from = [...this.streams.values()].filter((e) => e.who === who && e.callSpace).reduce((best, e) => (!best || e.seq > best.seq ? e : best), null);
    if (!from) return null;
    const away = this.away.get(pairKey(who, from.callSpace)) || { away: false, awayMessage: '' };
    return { space: from.callSpace, away: away.away, awayMessage: away.awayMessage, since: from.openedAt, name: from.name, guest: from.guest };
  }

  // Where `who` is: { space, onCall, callSpace, away, awayMessage, layout, since, name, guest }, or null when in no space.
  // `callSpace` is the call they are on, whichever space's it is; `onCall` that it is this space's.
  placeOf(who) {
    this.sweep();
    const latest = (list) => list.reduce((best, e) => (!best || e.seq > best.seq ? e : best), null);
    const open = latest([...this.streams.values()].filter((e) => e.who === who && e.space));
    const from = open || latest([...this.left.values()].filter((l) => l.who === who));
    if (!from) return null;
    const callSpace = this.callOf(who)?.space || null;
    const away = this.away.get(pairKey(who, from.space)) || { away: false, awayMessage: '' };
    return { space: from.space, onCall: callSpace === from.space, callSpace, away: away.away, awayMessage: away.awayMessage, layout: this.layoutOf(who, from.space), since: from.openedAt, name: from.name, guest: from.guest };
  }

  // Everyone in a space or on a call: who -> placeOf(who), with `space` null for someone on a call and in no space (Away on it,
  // on Home).
  places() {
    this.sweep();
    const whos = new Set([...[...this.streams.values()].filter((e) => e.space || e.callSpace).map((e) => e.who), ...[...this.left.values()].map((l) => l.who)]);
    const out = new Map();
    for (const who of whos) {
      const place = this.placeOf(who);
      if (place) { out.set(who, place); continue; }
      const call = this.callOf(who);
      if (call) out.set(who, { space: null, onCall: false, callSpace: call.space, away: false, awayMessage: '', layout: null, since: call.since, name: call.name, guest: call.guest });
    }
    return out;
  }

  // The people in `space`, as the live stream's presence event lists them: [{ key, name, guest, onCall, away,
  // awayMessage, layout }], in the order they came. Someone on this space's call from elsewhere is among them, with the away
  // they said for this call and nothing of where they are (`layout` null), also while their dropped stream's grace runs.
  people(space) {
    const there = [];
    const places = this.places();
    for (const [key, p] of places) {
      if (p.space === space) there.push([key, p]);
      else if (p.callSpace === space) there.push([key, { ...p, onCall: true, ...(this.away.get(pairKey(key, space)) || { away: false, awayMessage: '' }), layout: null }]);
    }
    for (const l of this.leftCall.values()) {
      if (l.space !== space || there.some(([key]) => key === l.who)) continue;
      there.push([l.who, { name: l.name, guest: l.guest, since: l.openedAt, onCall: false, ...(this.away.get(pairKey(l.who, space)) || { away: false, awayMessage: '' }), layout: null }]);
    }
    return there
      .sort((a, b) => a[1].since - b[1].since)
      .map(([key, p]) => ({ key, name: p.name, guest: p.guest, onCall: p.onCall, away: p.away, awayMessage: p.awayMessage, layout: p.layout }));
  }
}

function cleanAwayMessage(text) {
  return String(text).replace(/\s+/g, ' ').trim().slice(0, AWAY_MESSAGE_MAX);
}

// Who is where, for GET /api/presence and GET /api/status: the register's places, with the call service's list merged
// in. `places` is LiveRegister.places(); `call` is the call service's participants ([{ key, name, space, call, joinedAt,
// inCall, micOn, cameraOn }], or [] with no call service). Answers key -> { key, name, space, callSpace, call, joinedAt,
// inCall, micOn, cameraOn }, the shape presenceView() and GET /api/status read. `callSpace` is the space whose call they are
// on, or null; `inCall` that it is the call of the space they are in.
//   - The register says where a person is and which call they are on. They are on a call when their page says so, or when
//     the call service has them on the call of the space they are in; the microphone and camera come from the call service
//     only for that call.
//   - Someone the call service has and the register does not (on the call, with their page's live stream gone past its
//     grace) reads as the call service says.
function mergeCall(places, call = []) {
  const byKey = new Map(); // key -> theirs at the call service: more than one while they move from one call to another
  for (const p of call) byKey.set(p.key, [...(byKey.get(p.key) || []), p]);
  const out = new Map();
  for (const [key, place] of places) {
    const same = (byKey.get(key) || []).find((p) => p.space === (place.callSpace || place.space)) || null;
    const callSpace = place.callSpace || (same && same.inCall ? same.space : null);
    out.set(key, {
      key,
      name: (same && same.name) || place.name,
      space: place.space,
      callSpace,
      call: same ? same.call : undefined,
      joinedAt: same ? same.joinedAt : place.since,
      inCall: Boolean(callSpace) && callSpace === place.space,
      micOn: Boolean(callSpace && same && same.micOn),
      cameraOn: Boolean(callSpace && same && same.cameraOn),
    });
  }
  for (const [key, [p]] of byKey) if (!out.has(key)) out.set(key, { ...p, callSpace: p.inCall ? p.space : null });
  return out;
}

module.exports = { LiveRegister, mergeCall, cleanAwayMessage, GRACE_MS, SITE_MS, AWAY_MESSAGE_MAX, NUDGE_HOLD_MS, AWAY_ALONE_MS };
