// How long an aside lasts (GitHub #2244): until everyone in it has left. Leaving is said (POST /api/asides/:id/leave, or an
// invitation declined). Being Away on its call, looking at another space, a reload or a dropped connection are not leaving:
// someone who came and is out of sight is waited for (GRACE_MS) before they count as gone. Someone who was asked and never
// came holds nothing open. One nobody has entered yet is spared while it is young (YOUNG_MS): its people were only just
// told to come.
//
// Per environment and in memory only. Pure: the clock is handed in, nothing here asks the live register or the store; the
// route (sweepAsides, server/index.js) says who is there. After a restart nobody is known to have come, so an aside from
// before it is waited for as long as one whose people dropped off.
'use strict';

// ASIDE_GRACE_TEST_MS shortens it for a check.
const GRACE_MS = Number(process.env.ASIDE_GRACE_TEST_MS) > 0 ? Number(process.env.ASIDE_GRACE_TEST_MS) : 10 * 60 * 1000;
const YOUNG_MS = 20 * 1000;

class AsideLife {
  constructor({ now = Date.now, graceMs = GRACE_MS, youngMs = YOUNG_MS } = {}) {
    this.now = now;
    this.graceMs = graceMs;
    this.youngMs = youngMs;
    this.startedAt = now();
    this.known = new Map(); // aside id -> { seen: Map(key -> when they were last there), left: Set(key) }
    this.timer = null; // the next sweep (server/index.js)
  }

  of(id) {
    if (!this.known.has(id)) this.known.set(id, { seen: new Map(), left: new Set() });
    return this.known.get(id);
  }

  // Someone opened it (their live stream): there, and no longer gone if they had left.
  entered(id, key) {
    const state = this.of(id);
    state.left.delete(key);
    state.seen.set(key, this.now());
  }

  // They left it, or said no to it. Answers false when they had already.
  left(id, key) {
    const state = this.of(id);
    if (state.left.has(key)) return false;
    state.left.add(key);
    return true;
  }

  hasLeft(id, key) {
    return Boolean(this.known.get(id)?.left.has(key));
  }

  // What its own people read of it (GET /api/presence): who has come at least once, and who is gone.
  view(id) {
    const state = this.known.get(id);
    return { came: state ? [...state.seen.keys()] : [], left: state ? [...state.left] : [] };
  }

  // Whether it is over. `isThere(key)`: whether that person is in it, on its call, or on the site with it still open to them.
  over(aside, isThere) {
    const at = this.now();
    const state = this.of(aside.id);
    const madeAt = new Date(aside.createdAt).getTime() || 0;
    const still = aside.members.filter((key) => !state.left.has(key));
    if (!still.length) return true;
    let held = false;
    for (const key of still) {
      if (!state.seen.has(key)) {
        if (!isThere(key, false)) continue;
        state.seen.set(key, at);
      } else if (isThere(key, true)) state.seen.set(key, at);
      if (at - state.seen.get(key) < this.graceMs) held = true;
    }
    if (held) return false;
    if (state.seen.size) return true;
    if (madeAt < this.startedAt) return at - this.startedAt >= this.graceMs;
    return at - madeAt >= this.youngMs;
  }

  // The environment was suspended and is open again: nobody could be there meanwhile, so each aside is waited for from now, as
  // after a restart. Someone who had left is still gone.
  resumed() {
    const at = this.now();
    this.startedAt = at;
    for (const { seen } of this.known.values()) for (const key of seen.keys()) seen.set(key, at);
  }

  forget(id) {
    this.known.delete(id);
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

module.exports = { AsideLife, GRACE_MS, YOUNG_MS };
