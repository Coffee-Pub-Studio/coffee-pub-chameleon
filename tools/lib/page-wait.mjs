// The one way a browser check waits for the state of a page: polls it until it is what the check wants, and when time runs
// out says what it was waiting for, for how long, where the page was and what it showed, so a flake names itself. It is the
// shared poll of tools/lib/wait.mjs with a page on the other end. Plain Node ESM, no dependencies.
//
//   import { waitForPage, pageWaiter } from './lib/page-wait.mjs';
//   await waitForPage(tab, `!!document.querySelector('dialog[open]')`, { what: 'the dialog' });       // a page expression
//   const rows = await waitForPage(tab, () => rowsOf(tab), { what: 'three rows', test: (r) => r.length === 3 }); // a reader
//   const waitFor = pageWaiter(evaluate);   // the (expr, what, ms) helper most checks had: await waitFor('window.ready', 'the page');
//
// `page` is whatever the check reads its page with. There are three shapes, each read the same way (an expression in, its value out):
//   - a function `(expr) => value`: the checks that speak the debugging protocol themselves have an `evaluate`/`ev` like this;
//   - an object with `.eval(expr)`: the `Tab` of tools/shots.mjs;
//   - an object with `.evaluate(expr)`: a Playwright `page`, or a check's own tab object.
// `condition` is a page expression (a string, read in the page; an error while reading counts as "not yet", since a page that
// is loading has none of its own code) or a function run here (sync or async; one that throws stops the wait with its error).
// Options:
//   what        what is waited for, for the message
//   timeoutMs   the ceiling; 30 s by default, for a slow, busy cloud container
//   intervalMs  the time between two looks; 100 ms by default
//   test        decides whether a value is the one waited for (default: any truthy value)
//   soft        when time runs out, return the last value instead of throwing (for a check that asserts on it itself)
//   onTimeout   when time runs out, call this with the error (its message as it would be thrown) and the last value, and return
//               what it returns (for a check that collects its failures instead of throwing)
// A check that proves something does NOT appear should not wait the default: it passes a short `timeoutMs` with `soft`, and
// says so beside the call.

import { waitFor, DEFAULT_TIMEOUT_MS } from './wait.mjs';

export { DEFAULT_TIMEOUT_MS };
export const PAGE_INTERVAL_MS = 100;
const TEXT_SHOWN = 160;

// The one reader behind the three shapes of page.
export function pageReader(page) {
  if (typeof page === 'function') return page;
  if (page && typeof page.eval === 'function') return (expr) => page.eval(expr);
  if (page && typeof page.evaluate === 'function') return (expr) => page.evaluate(expr);
  throw new Error('waitForPage needs a page: a function (expr) => value, or an object with eval(expr) or evaluate(expr)');
}

// Where the page is and the start of what it shows, as lines for a failure message. Empty when the page cannot be read.
export async function pageDetail(page) {
  const read = pageReader(page);
  const url = await Promise.resolve().then(() => read('location.href')).catch(() => '');
  const text = await Promise.resolve().then(() => read(`(document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').trim().slice(0, ${TEXT_SHOWN})`)).catch(() => '');
  return (url ? `\n  at ${url}` : '') + (text ? `\n  the page shows: ${text}` : '');
}

export async function waitForPage(page, condition, { what, timeoutMs = DEFAULT_TIMEOUT_MS, intervalMs = PAGE_INTERVAL_MS, test = Boolean, soft = false, onTimeout = null } = {}) {
  const read = pageReader(page);
  const isExpr = typeof condition === 'string';
  let last;
  let lastError = null;
  const look = async () => {
    if (isExpr) {
      try { last = await read(condition); lastError = null; } catch (error) { last = undefined; lastError = error; }
    } else {
      last = await condition();
    }
    return test(last) ? { value: last } : null;
  };
  try {
    return (await waitFor(look, { what: what || (isExpr ? condition : 'the page'), timeoutMs, intervalMs })).value;
  } catch (error) {
    if (!/^waited /.test(error.message)) throw error;
    if (soft) return last;
    error.message += await pageDetail(page);
    if (lastError) error.message += `\n  the last read failed: ${String(lastError.message).split('\n')[0]}`;
    if (onTimeout) return onTimeout(error, last);
    throw error;
  }
}

// The helper most checks had as their own: `waitFor(expr, what, ms)` bound to one page.
export function pageWaiter(page, defaults = {}) {
  return (condition, what, timeoutMs) => waitForPage(page, condition, { ...defaults, ...(what ? { what } : {}), ...(timeoutMs ? { timeoutMs } : {}) });
}
