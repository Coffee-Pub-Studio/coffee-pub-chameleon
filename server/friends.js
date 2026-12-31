// Friends, friend requests and blocks between the people of one environment (documentation/plans/plan-members.md): kept in
// app.json as `friends`: { pairs: [[key, key]], requests: [{ from, to, at }], blocks: [{ by, who }] }. The rules only: who may
// ask whom, and what anyone is told, is the route's (server/index.js).
//
// A pair of people has at most one request open, whoever asked, and no request once they are friends. A block is one way and
// is never told: it ends a friendship and the blocker's own request; a request of the person blocked stays as they left it, so
// they see nothing, and the blocker is not shown it.
'use strict';

const KEY = /^[a-z0-9]{4,16}$/;
const list = (v) => (Array.isArray(v) ? v : []);

// The stored record in its shape, holding only people `isPerson` knows; no pair twice, nobody with themselves.
function cleanFriends(raw, isPerson = () => true) {
  const known = (k) => typeof k === 'string' && KEY.test(k) && isPerson(k);
  const two = (a, b) => known(a) && known(b) && a !== b;
  const once = () => { const seen = new Set(); return (id) => !seen.has(id) && Boolean(seen.add(id)); };
  const idOf = (a, b) => [a, b].sort().join(' ');
  const pairNew = once();
  const pairs = list(raw?.pairs).filter((p) => Array.isArray(p) && two(p[0], p[1]) && pairNew(idOf(p[0], p[1]))).map((p) => [p[0], p[1]]);
  const askNew = once();
  const friends = new Set(pairs.map((p) => idOf(p[0], p[1])));
  const requests = list(raw?.requests).filter((r) => r && two(r.from, r.to) && !friends.has(idOf(r.from, r.to)) && askNew(idOf(r.from, r.to)))
    .map((r) => ({ from: r.from, to: r.to, at: typeof r.at === 'string' ? r.at : new Date(0).toISOString() }));
  const blockNew = once();
  const blocks = list(raw?.blocks).filter((b) => b && two(b.by, b.who) && blockNew(`${b.by} ${b.who}`)).map((b) => ({ by: b.by, who: b.who }));
  return { pairs, requests, blocks };
}

// `read()`: the record now; `save()`: writes it.
class Friends {
  constructor({ read, save }) {
    this.read = read;
    this.save = save;
  }

  are(a, b) {
    return this.read().pairs.some((p) => p.includes(a) && p.includes(b));
  }

  // Whether `by` blocked `who`.
  blocked(by, who) {
    return this.read().blocks.some((b) => b.by === by && b.who === who);
  }

  // The open request from one to the other, or null.
  request(from, to) {
    return this.read().requests.find((r) => r.from === from && r.to === to) || null;
  }

  // What `other` is to `me`: 'blocked' (I blocked them), 'friend', 'sent', 'asked' (they asked me) or 'none'.
  stateOf(me, other) {
    if (this.blocked(me, other)) return 'blocked';
    if (this.are(me, other)) return 'friend';
    if (this.request(me, other)) return 'sent';
    return this.request(other, me) ? 'asked' : 'none';
  }

  ask(from, to) {
    this.read().requests.push({ from, to, at: new Date().toISOString() });
    this.save();
  }

  // The request between two people goes, whoever asked. Answers whether there was one.
  dropRequest(a, b) {
    const data = this.read();
    const kept = data.requests.filter((r) => !((r.from === a && r.to === b) || (r.from === b && r.to === a)));
    if (kept.length === data.requests.length) return false;
    data.requests = kept;
    this.save();
    return true;
  }

  // `me` says yes to what `from` asked. Answers whether they had asked.
  accept(me, from) {
    if (!this.request(from, me)) return false;
    const data = this.read();
    data.requests = data.requests.filter((r) => !(r.from === from && r.to === me));
    data.pairs.push([from, me]);
    this.save();
    return true;
  }

  remove(a, b) {
    const data = this.read();
    const kept = data.pairs.filter((p) => !(p.includes(a) && p.includes(b)));
    if (kept.length === data.pairs.length) return false;
    data.pairs = kept;
    this.save();
    return true;
  }

  block(by, who) {
    const data = this.read();
    if (this.blocked(by, who)) return;
    data.blocks.push({ by, who });
    data.pairs = data.pairs.filter((p) => !(p.includes(by) && p.includes(who)));
    data.requests = data.requests.filter((r) => !(r.from === by && r.to === who));
    this.save();
  }

  unblock(by, who) {
    const data = this.read();
    data.blocks = data.blocks.filter((b) => !(b.by === by && b.who === who));
    this.save();
  }
}

module.exports = { Friends, cleanFriends };
