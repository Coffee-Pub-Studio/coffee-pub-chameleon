// When each person was last here (documentation/plans/plan-today.md, "The visits record"; plan-project-dashboard.md, "Since
// you left: the mark"): the moment they last saw Home, the moment they last entered each space and the moment they last left
// it, written by POST /api/today/seen (server/today.js). Today counts what is new since then, and a space's Dashboard counts
// from `sinceOf`. One file per environment, DATA_DIR/visits.json: the host console's backup, which zips the whole data folder,
// carries it; an owner's copy leaves it out, as personal state (server/environment-export.js):
//
//   { "people": { "<user key>": { "home": <ms> | null, "spaces": { "<space id>": <ms> }, "left"?: { "<space id>": <ms> } } } }
//
// `left` is left off while the person has none. A leave mark can be lost (a crash, a phone that killed the page), so entering
// a space settles it first: when `left` is missing or older than the entry before this one, it becomes that entry. So `left`
// is always the last moment the person is known to have been in the space before this visit, and the Dashboard's `since`
// is read from it alone; no read moves a mark.
//
// Dropped with the person (forgetPerson, when an account is deleted) and with the space (forgetSpace, server/space-erase.js).
// Written whole through writePrivate (server/private-files.js), so a crash leaves the old file or the new one.

'use strict';

const fs = require('fs');
const path = require('path');
const { writePrivate } = require('./private-files');

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isMoment = (v) => Number.isFinite(v) && v > 0;
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;

class Visits {
  constructor(dir, now = () => Date.now()) {
    this.file = path.join(dir, 'visits.json');
    this.now = now;
    this.people = {};
    let raw = null;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      // nothing yet
    }
    for (const [key, v] of Object.entries(isObject(raw?.people) ? raw.people : {})) {
      if (!KEY_RE.test(key) || !isObject(v)) continue;
      const spaces = {};
      for (const [id, at] of Object.entries(isObject(v.spaces) ? v.spaces : {})) if (KEY_RE.test(id) && isMoment(at)) spaces[id] = at;
      const left = {};
      for (const [id, at] of Object.entries(isObject(v.left) ? v.left : {})) if (KEY_RE.test(id) && isMoment(at)) left[id] = at;
      this.people[key] = { home: isMoment(v.home) ? v.home : null, spaces, ...(Object.keys(left).length ? { left } : {}) };
    }
  }

  save() {
    writePrivate(this.file, `${JSON.stringify({ people: this.people })}\n`);
  }

  // { home, spaces } for this person: home is null before their first visit is marked.
  of(userKey) {
    const p = this.people[userKey];
    return p ? { home: p.home, spaces: { ...p.spaces } } : { home: null, spaces: {} };
  }

  // The moment the person last left each space: { <space id>: ms }, {} with none.
  leftOf(userKey) {
    const p = this.people[userKey];
    return p && p.left ? { ...p.left } : {};
  }

  // A space's "since you left" (plan-project-dashboard.md, decision 14): the last moment the person is known to have been in
  // it before now, as ms, or null on a first visit. Reading it moves nothing.
  sinceOf(userKey, spaceId) {
    const at = this.people[userKey]?.left?.[spaceId];
    return isMoment(at) ? at : null;
  }

  // Marks Home seen now, or (with a space id) that space entered now. Entering settles a lost leave mark first (above).
  // Answers the moment marked.
  mark(userKey, spaceId = null) {
    const at = this.now();
    const p = (this.people[userKey] ||= { home: null, spaces: {} });
    if (spaceId) {
      const before = p.spaces[spaceId];
      if (isMoment(before) && !(p.left?.[spaceId] >= before)) (p.left ||= {})[spaceId] = before;
      p.spaces[spaceId] = at;
    } else p.home = at;
    this.save();
    return at;
  }

  // Marks a space left now (the person went Home, to another space, signed out or closed the page). Answers the moment marked.
  markLeft(userKey, spaceId) {
    const at = this.now();
    const p = (this.people[userKey] ||= { home: null, spaces: {} });
    (p.left ||= {})[spaceId] = at;
    this.save();
    return at;
  }

  forgetPerson(userKey) {
    if (!this.people[userKey]) return;
    delete this.people[userKey];
    this.save();
  }

  forgetSpace(spaceId) {
    let changed = false;
    for (const p of Object.values(this.people)) {
      if (p.spaces[spaceId] !== undefined) {
        delete p.spaces[spaceId];
        changed = true;
      }
      if (p.left && p.left[spaceId] !== undefined) {
        delete p.left[spaceId];
        if (!Object.keys(p.left).length) delete p.left;
        changed = true;
      }
    }
    if (changed) this.save();
  }
}

module.exports = { Visits };
