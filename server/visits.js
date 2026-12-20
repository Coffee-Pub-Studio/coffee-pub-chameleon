// When each person was last here (documentation/plans/plan-today.md, "The visits record"): the moment they last saw Home and
// the moment they last entered each space, written by POST /api/today/seen (server/today.js). Today counts what is new
// since then. One file per environment, DATA_DIR/visits.json: the host console's backup, which zips the whole data folder,
// carries it; an owner's copy leaves it out, as personal state (server/environment-export.js):
//
//   { "people": { "<user key>": { "home": <ms> | null, "spaces": { "<space id>": <ms> } } } }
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
      this.people[key] = { home: isMoment(v.home) ? v.home : null, spaces };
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

  // Marks Home seen now, or (with a space id) that space entered now. Answers the moment marked.
  mark(userKey, spaceId = null) {
    const at = this.now();
    const p = (this.people[userKey] ||= { home: null, spaces: {} });
    if (spaceId) p.spaces[spaceId] = at;
    else p.home = at;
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
      if (p.spaces[spaceId] === undefined) continue;
      delete p.spaces[spaceId];
      changed = true;
    }
    if (changed) this.save();
  }
}

module.exports = { Visits };
