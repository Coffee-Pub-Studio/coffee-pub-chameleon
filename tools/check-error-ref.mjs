#!/usr/bin/env node
/*
 * check-error-ref.mjs -- the server's reference on a failed answer reaches people once, from the shared pieces.
 *
 * Runs on its own, no browser and no server. It imports public/error-ref.js and slices the real api() out of public/brand.js, the
 * SDK's error rebuild out of public/sdk/host.js (and errText), the bridge's reply and issues.describe out of public/module-host.js and
 * start() out of public/shared.js, and runs them against fake answers. What it holds:
 *   - an answer with a good ref ends its text with " Reference: XXXXXX", once, and the Error has .ref;
 *   - an answer without one is unchanged and has no .ref; a ref of the wrong length or alphabet is ignored;
 *   - the bridge hands ref to the frame, the SDK puts it back on the error, and its line helper does not add it twice;
 *   - the share page's generic sentence ends with it too.
 *
 *   node tools/check-error-ref.mjs
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { validRef, withRef } from '../public/error-ref.js';

const rd = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const slice = (src, from, to) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  if (a === -1 || b === -1) { console.error(`check-error-ref: could not find "${from}" ... "${to}"`); process.exit(1); }
  return src.slice(a, b);
};

let failed = 0;
const pending = [];
const test = (name, fn) => pending.push(Promise.resolve().then(fn).catch((err) => { failed += 1; console.error(`check-error-ref: ${name}: ${err.stack || err.message}`); }));

const answer = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k] ?? null }, json: async () => body });

// The words.
test('withRef and validRef', () => {
  assert.equal(validRef('A2B3C4'), 'A2B3C4');
  for (const bad of ['a2b3c4', 'A2B3C', 'A2B3C45', 'A0B3C4', 'A1B3C4', 'AIB3C4', 'AOB3C4', '', null, undefined, 123, {}]) assert.equal(validRef(bad), '', String(bad));
  assert.equal(withRef('server error', 'A2B3C4'), 'server error Reference: A2B3C4');
  assert.equal(withRef('server error Reference: A2B3C4', 'A2B3C4'), 'server error Reference: A2B3C4');
  assert.equal(withRef('server error', 'nope'), 'server error');
  assert.equal(withRef('server error'), 'server error');
});

// The page side: brand.js api().
const apiSrc = slice(rd('public/brand.js'), 'export async function api(', '// Your profile or Manage').replace('export async function', 'async function');
const makeApi = (fakeFetch) => new Function('fetch', 'accessKeyHeaders', 'sameSiteNext', 'validRef', 'withRef', 'location', 'Blob', `${apiSrc}; return api;`)(fakeFetch, () => ({}), (s) => s, validRef, withRef, { pathname: '/', search: '', hash: '' }, Blob);
const failWith = async (status, body) => {
  const api = makeApi(async () => answer(status, body));
  try { await api('GET', '/x'); } catch (err) { return err; }
  throw new Error('api did not throw');
};
test('api(): a good ref ends the text once and sits on the Error', async () => {
  const err = await failWith(500, { error: 'server error', ref: 'K7M2PQ' });
  assert.equal(err.message, 'server error Reference: K7M2PQ');
  assert.equal(err.ref, 'K7M2PQ');
  assert.equal(err.status, 500);
  assert.equal(err.serverSaid, true);
});
test('api(): no ref leaves the text and the Error as they were', async () => {
  const err = await failWith(500, { error: 'server error' });
  assert.equal(err.message, 'server error');
  assert.equal('ref' in err, false);
  const bare = await failWith(502, {});
  assert.equal(bare.message, 'HTTP 502');
  assert.equal('ref' in bare, false);
});
test('api(): a bogus ref is ignored', async () => {
  for (const ref of ['K7M2P', 'K7M2PQR', 'k7m2pq', 'K7M2P0', 'K7M2PI', 42, ['K7M2PQ']]) {
    const err = await failWith(500, { error: 'server error', ref });
    assert.equal(err.message, 'server error', String(ref));
    assert.equal('ref' in err, false, String(ref));
  }
});

// The bridge: the reply carries ref, and issues.describe reads it too.
const bridge = rd('public/module-host.js');
test('the bridge reply passes ref', () => {
  assert.match(slice(bridge, 'reply(m.id, { error: { message: err.message', '\n'), /ref: err\.ref/);
});
test('issues.describe: a good ref is added once, a bogus one ignored, none unchanged', async () => {
  const src = `${slice(bridge, "    async 'issues.describe'", '      throw err;\n    },')}      throw err;\n    }`.replace(/^\s*async 'issues\.describe'/, 'async function describe');
  const run = async (body) => new Function('issuePath', 'fetch', 'accessKeyHeaders', 'validRef', 'withRef', `${src}; return describe;`)(() => '/api/x', async () => answer(500, body), () => ({}), validRef, withRef);
  const tryIt = async (body) => { try { await (await run(body))({ number: 1, text: 't', base: 'b' }); } catch (err) { return err; } throw new Error('did not throw'); };
  const good = await tryIt({ error: 'server error', ref: 'K7M2PQ' });
  assert.equal(good.message, 'server error Reference: K7M2PQ');
  assert.equal(good.ref, 'K7M2PQ');
  const none = await tryIt({ error: 'server error' });
  assert.equal(none.message, 'server error');
  assert.equal('ref' in none, false);
  const bad = await tryIt({ error: 'server error', ref: 'oops' });
  assert.equal(bad.message, 'server error');
  assert.equal('ref' in bad, false);
});

// The SDK side: the error rebuilt in the frame, and its line helper.
const sdk = rd('public/sdk/host.js');
const rebuild = (m) => {
  const src = slice(sdk, "          const err = new Error(m.error.message || 'failed');", '          p.reject(err);');
  return new Function('m', `${src}; return err;`)(m);
};
test('the SDK bridge passes ref through', () => {
  const err = rebuild({ error: { message: 'server error Reference: K7M2PQ', status: 500, ref: 'K7M2PQ' } });
  assert.equal(err.ref, 'K7M2PQ');
  assert.equal(err.message, 'server error Reference: K7M2PQ');
  assert.equal('ref' in rebuild({ error: { message: 'server error', status: 500 } }), false);
  assert.equal('ref' in rebuild({ error: { message: 'server error', status: 500, ref: 'bogus!' } }), false);
});
const errText = new Function(`${slice(sdk, '  function errText(', '  // Text made safe to put in HTML.')}; return errText;`)();
test('the SDK line helper appends the ref once', () => {
  assert.equal(errText(Object.assign(new Error('server error'), { ref: 'K7M2PQ' })), 'server error Reference: K7M2PQ');
  assert.equal(errText(Object.assign(new Error('server error Reference: K7M2PQ'), { ref: 'K7M2PQ' })), 'server error Reference: K7M2PQ');
  assert.equal(errText(new Error('server error')), 'server error');
  assert.equal(errText(Object.assign(new Error('server error'), { ref: 'bad' })), 'server error');
  assert.equal(errText(null, 'Fallback.'), 'Fallback.');
  assert.equal(errText({ ref: 'K7M2PQ' }, 'Fallback.'), 'Fallback. Reference: K7M2PQ');
});

// The share page.
const shared = rd('public/shared.js');
test('the share page ends its generic sentence with the ref', async () => {
  const src = slice(shared, 'async function start() {', '\nstart();');
  const run = async (body) => {
    let said = null;
    const fn = new Function('token', 'api', 'trouble', 'ended', 'password', 'list', 'withRef', `let data, at; ${src}; return start;`);
    await fn('A'.repeat(43), async () => answer(500, body), (t) => { said = t; }, () => {}, () => {}, () => {}, withRef)();
    return said;
  };
  assert.equal(await run({ error: 'server error', ref: 'K7M2PQ' }), 'Something went wrong. Try again in a moment. Reference: K7M2PQ');
  assert.equal(await run({ error: 'server error' }), 'Something went wrong. Try again in a moment.');
  assert.equal(await run({ error: 'server error', ref: 'nope' }), 'Something went wrong. Try again in a moment.');
});

await Promise.all(pending);
if (failed) { console.error(`check-error-ref: ${failed} failed`); process.exit(1); }
console.log('check-error-ref: ok');
