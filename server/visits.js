// When each person was last here (documentation/plans/plan-today.md, "The visits record"): the moment they last saw Home and
// the moment they last entered each space, written by POST /api/today/seen (server/today.js). Today counts what is new
// since then. One file per environment, DATA_DIR/visits.json: the host console's backup, which zips the whole data folder,
// carries it; an owner's copy leaves it out, as personal state (server/environment-export.js):
//
//   { "people": { "<user key>": { "home": <ms> | null, "spaces": { "<space id>": <ms> },
//                                 "buckets": { "<space id>": "hands-on" | "handed-off" } } } }
//
// `buckets` is where the person keeps each space on Home (documentation/plans/plan-home-vision.md, "Three buckets"): hands
// on, keeping an eye on (`watch`, the default, never stored) or handed off. Set by PUT /api/today/bucket (server/today.js).
//
// Dropped with the person (forgetPerson, when an account is deleted) and with the space (forgetSpace, server/space-erase.js).
// Written whole through writeAtomic (server/share-links.js), so a crash leaves the old file or the new one.

'use strict';

const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('./share-links');

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isMoment = (v) => Number.isFinite(v) && v > 0;
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
// The buckets a person may keep a space in; `watch` is the default and is never stored.
const BUCKETS = ['hands-on', 'watch', 'handed-off'];
const STORED_BUCKETS = new Set(['hands-on', 'handed-off']);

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
      const buckets = {};
      for (const [id, b] of Object.entries(isObject(v.buckets) ? v.buckets : {})) if (KEY_RE.test(id) && STORED_BUCKETS.has(b)) buckets[id] = b;
      this.people[key] = { home: isMoment(v.home) ? v.home : null, spaces, buckets };
    }
  }

  save() {
    writeAtomic(this.file, `${JSON.stringify({ people: this.people })}\n`);
  }

  // { home, spaces, buckets } for this person: home is null before their first visit is marked; buckets holds only the
  // spaces kept out of `watch`.
  of(userKey) {
    const p = this.people[userKey];
    return p ? { home: p.home, spaces: { ...p.spaces }, buckets: { ...p.buckets } } : { home: null, spaces: {}, buckets: {} };
  }

  // Keeps a space in a bucket for this person (one of BUCKETS; the route checks it). `watch` removes the stored entry.
  setBucket(userKey, spaceId, bucket) {
    let p = this.people[userKey];
    if (bucket === 'watch') {
      if (!p || p.buckets[spaceId] === undefined) return bucket;
      delete p.buckets[spaceId];
    } else {
      if (!STORED_BUCKETS.has(bucket)) throw new Error(`not a bucket: ${bucket}`);
      p ||= (this.people[userKey] = { home: null, spaces: {}, buckets: {} });
      if (p.buckets[spaceId] === bucket) return bucket;
      p.buckets[spaceId] = bucket;
    }
    this.save();
    return bucket;
  }

  // Marks Home seen now, or (with a space id) that space entered now. Answers the moment marked.
  mark(userKey, spaceId = null) {
    const at = this.now();
    const p = (this.people[userKey] ||= { home: null, spaces: {}, buckets: {} });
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
      if (p.spaces[spaceId] === undefined && p.buckets[spaceId] === undefined) continue;
      delete p.spaces[spaceId];
      delete p.buckets[spaceId];
      changed = true;
    }
    if (changed) this.save();
  }
}

module.exports = { Visits, BUCKETS };
