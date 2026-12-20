'use strict';

// The nightly demo reset (GitHub #1821, part 3; Thomas, 2026-12-20): a switch per environment in the host console, off by default.
// While it is on, once a night at DEMO_RESET_HOUR (the server's local time; 3 when unset) the server resets every demo in that
// environment by the same run as the console's Reset demo (server/index.js, resetDemosOf), with the loader's own fences: only
// the space and people a demo marked, never a real space or account. One line in the host's server log for each run.
//
// This file is the schedule only, with every outside thing handed in, so a check can drive it with its own clock:
//   createNightlyDemoReset({ hour, now, due, busy, mark, run, log }) -> { tick, start, stop, hour }
//   hour   the hour of the night, 0 to 23 (readHour reads it from the environment)
//   now()  the clock: a Date
//   due()  the environments whose switch is on: [{ slug, lastDay }] (lastDay: the local day of the last nightly run, or null)
//   busy(slug)  whether a demo run (add, reset or remove) is going there now; a busy environment is tried again on the next tick
//   mark(slug, day)  keeps the day of this night's run before it starts, so a run that fails, or a restart, never runs twice a night
//   run(slug, day)   resets that environment's demos; answers { reset: [label], none?: true }, or throws with a sentence
//   log(slug, { ok, detail })  one line a run
// tick() looks once: in the hour, an environment not yet run on this local day is run (one at a time). Outside the hour it
// does nothing, so a server that is off through the hour skips that night.

const DEFAULT_HOUR = 3;
const TICK_MS = 60 * 1000;

// DEMO_RESET_HOUR: a whole hour from 0 to 23. Unset is the default; anything else is the default too, and `bad` says so.
function readHour(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return { hour: DEFAULT_HOUR, bad: false };
  const s = String(raw).trim();
  if (!/^\d{1,2}$/.test(s) || Number(s) > 23) return { hour: DEFAULT_HOUR, bad: true };
  return { hour: Number(s), bad: false };
}

// The local day of a Date, YYYY-MM-DD (the hour is local, so the night is too).
function localDay(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function createNightlyDemoReset({ hour, now = () => new Date(), due, busy = () => false, mark, run, log = () => {} }) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error('hour must be a whole hour from 0 to 23');
  let ticking = null;
  let timer = null;

  async function look() {
    const at = now();
    if (at.getHours() !== hour) return [];
    const day = localDay(at);
    const done = [];
    for (const e of due()) {
      if (!e || typeof e.slug !== 'string' || e.lastDay === day) continue;
      if (busy(e.slug)) continue; // a run by hand is going: the next tick in the hour tries again
      mark(e.slug, day);
      try {
        const r = await run(e.slug, day);
        log(e.slug, { ok: true, detail: r && r.reset && r.reset.length ? `Reset ${r.reset.join(', ')}.` : 'No demo to reset.' });
      } catch (err) {
        log(e.slug, { ok: false, detail: String((err && err.message) || err) });
      }
      done.push(e.slug);
    }
    return done;
  }

  // One look at a time: a tick while one is running waits for it and answers nothing new.
  function tick() {
    if (ticking) return ticking.then(() => []);
    ticking = look().finally(() => { ticking = null; });
    return ticking;
  }

  return {
    hour,
    tick,
    // Looks at once, then every minute; the timer never keeps the process alive.
    start(everyMs = TICK_MS) {
      if (timer) return;
      tick().catch(() => {});
      timer = setInterval(() => { tick().catch(() => {}); }, everyMs);
      if (timer.unref) timer.unref();
    },
    stop() { if (timer) clearInterval(timer); timer = null; },
  };
}

module.exports = { createNightlyDemoReset, readHour, localDay, DEFAULT_HOUR };
