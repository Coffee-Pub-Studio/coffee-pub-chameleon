// The one way a check waits for something: polls a condition until it is truthy, and when time runs out says what it was
// waiting for and for how long, so a flake names itself. Plain Node ESM, no dependencies.
//
//   import { waitFor, waitForOutput } from './lib/wait.mjs';
//   await waitForOutput(server, '[dice] Applied the "games" template');
//   const row = await waitFor(() => rows().find((r) => r.id === id), { what: 'the new row' });
//
// The default ceiling (30 s) is for a slow, busy cloud container; a check that proves something does NOT happen
// should not use this (it waits a fixed short time and asserts absence), and is listed in tools/check-wait-helper.mjs.

export const DEFAULT_TIMEOUT_MS = 30000;
export const DEFAULT_INTERVAL_MS = 50;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const seconds = (ms) => `${Number((ms / 1000).toFixed(2))} s`;

// Polls `condition` (sync or async) until it returns something truthy and resolves with that value. A condition that throws
// stops the wait with its error. On timeout throws: "waited <n> s for <what>".
export async function waitFor(condition, { what = 'the condition', timeoutMs = DEFAULT_TIMEOUT_MS, intervalMs = DEFAULT_INTERVAL_MS } = {}) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await condition();
    if (value) return value;
    if (Date.now() >= end) throw new Error(`waited ${seconds(timeoutMs)} for ${what}`);
    await sleep(intervalMs);
  }
}

// Waits until the server handle's `output()` (everything it has printed) includes `text`. On timeout the error also carries
// what it did print.
export async function waitForOutput(server, text, { what, ...options } = {}) {
  try {
    return await waitFor(() => server.output().includes(text), { what: what || `the server to print ${JSON.stringify(text)}`, ...options });
  } catch (error) {
    if (!/^waited /.test(error.message)) throw error;
    error.message += `\n${server.output()}`;
    throw error;
  }
}
