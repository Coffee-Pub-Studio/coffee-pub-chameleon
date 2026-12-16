#!/usr/bin/env node
/*
 * check-booking-embed.mjs -- a booking page on a person's own website (documentation/plans/plan-booking-pages.md, step 8):
 * GET /embed/<token> and GET /embed.js (server/share-links.js), the `embed` address in the signed-in answers (server/booking.js),
 * the embed page (public/embed.html, public/booking-embed.js) and the resizing script (public/embed.js).
 *   - Read as code: the origin rule (exactly https://host[:port], never a wildcard, a path or another scheme) and the
 *     frame-ancestors list it builds for 0, 1, 5 and more origins; the embed page loads no SDK (host.js, which framed would talk to
 *     the parent), no inline script or style; it posts only { type: 'booking-height', height } and never to '*'; /embed.js accepts
 *     the message only from its own server's origin and from a frame on the page; embed.html is a route-only file.
 *   - Live, against a throwaway server (tools/lib/booking-live.mjs): the exact CSP for a page with 0, 1 and 5 origins, no
 *     X-Frame-Options, no-store, noindex, no referrer, no cookie; /shared/<token> still DENY and frame-ancestors 'none'; create,
 *     address and New address answer { url, embed }; the old address's embed ends with New address; each bad origin is refused
 *     with its sentence; the public answer lists the origins; one answer (404, the same bytes and headers, frame-ancestors 'none')
 *     for an unknown token, a malformed one, a visitor's own booking link, a shared page's link, a Vault files link, a paused
 *     page, an old address, and the switch off; /embed.html is not served by its name; /embed.js is a cacheable script any site
 *     may load.
 *   - In Chromium: a listed origin on another port (https, its page answered by the browser itself) frames the embed: it loads,
 *     draws the page, uses no cookie or storage, has no sideways scroll at 390 and 1280, follows the browser's dark mode, and its
 *     height reaches the parent, where /embed.js sizes the frame. An origin not listed is refused by the browser, and so is
 *     /shared/<token> from a listed one. No Chromium: that part SKIPPED (not a pass), exit 0 when the rest passes.
 * Not checked here: a real outside site over the internet, Safari and Firefox, a site whose own policy blocks /embed.js.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { startServer, send, setUp, tempBase, sleep, dayFromNow, ENDED, OPEN_PAGE, ROOT } from './lib/booking-live.mjs';
import { waitFor } from './lib/wait.mjs';
import { findBrowser } from './shots.mjs';
import { launchBrowser, stopBrowser } from './browser-launch.mjs';

const require = createRequire(import.meta.url);
const { embedOrigin, embedAllowed, frameAncestors, PAGE_CSP } = require('../server/share-links.js');
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n += 1; };
const same = (a, b, msg) => { assert.deepEqual(a, b, msg); n += 1; };
const say = (...a) => console.log('check-booking-embed:', ...a);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const CSP_HEAD = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-src 'none'; worker-src 'none'; object-src 'none'; manifest-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ";
const ORIGIN_SAY = 'A website is the start of its address, such as https://example.com, at most 5.';

// ---- read as code ---------------------------------------------------------------------------------------------------------------------
{
  for (const good of ['https://example.com', 'https://a.b-c.co.uk:8443', 'https://localhost:4431', 'https://xn--bcher-kva.example']) same(embedOrigin(good), good, `${good} is an origin`);
  same([embedOrigin(' https://Example.COM/ '), embedOrigin('https://a.com:443')], ['https://example.com', 'https://a.com:443'], 'trimmed, lowercased, the trailing slash dropped');
  for (const bad of ['*', 'https://*', 'https://*.example.com', '*.example.com', 'http://example.com', 'example.com', 'https://example.com/book', 'https://example.com?x=1', 'https://example.com#x',
    'https://user@example.com', 'https://example.com:0', 'https://example.com:65536', 'https://example.com:080', 'https://-a.com', 'https://a-.com', 'https://a..com', 'https://.a.com',
    "https://a.com 'unsafe-inline'", 'https://a.com;script-src *', 'https://a.com\nhttps://b.com', 'https://[::1]', "'self'", "'none'", 'data:', 'https:', `https://${'a'.repeat(64)}.com`, 42, null]) {
    same(embedOrigin(bad), null, `${JSON.stringify(bad)} is not an origin`);
  }
  same(frameAncestors([]), "'none'", 'no origins: none');
  same(frameAncestors(undefined), "'none'", 'nothing kept: none');
  same(frameAncestors(['https://a.com']), 'https://a.com https://www.a.com', 'one origin, and its www twin');
  const five = ['https://a.com', 'https://b.com:8443', 'https://c.example', 'https://d.example', 'https://e.example'];
  const twins = (l) => l.map((o) => o.replace('https://', 'https://www.'));
  same(frameAncestors(five), [...five, ...twins(five)].join(' '), 'five origins: the five, then their twins (ten sources)');
  same(frameAncestors([...five, 'https://f.example']), [...five, ...twins(five)].join(' '), 'never more than five listed, whatever is kept; the twins are not counted');
  // The www twin, both ways (Thomas, 2026-12-11).
  same(frameAncestors(['https://www.x.test']), 'https://www.x.test https://x.test', 'a listed www host also allows the bare host');
  same(frameAncestors(['https://x.test']), 'https://x.test https://www.x.test', 'a listed bare host also allows the www host');
  same(frameAncestors(['https://x.test:8443']), 'https://x.test:8443 https://www.x.test:8443', 'the twin keeps the port');
  same(frameAncestors(['https://x.test', 'https://www.x.test']), 'https://x.test https://www.x.test', 'both listed: each once');
  same(frameAncestors(['https://www.x.test', 'https://x.test']), 'https://www.x.test https://x.test', 'both listed, the other way: each once');
  same(frameAncestors(['https://blog.x.test']), 'https://blog.x.test https://www.blog.x.test', 'another subdomain is listed as itself (and gets only its own www twin, never the bare host)');
  same(embedAllowed(['https://x.test', 'https://blog.x.test']).includes('https://blog.x.test'), true, 'a listed host is kept');
  same(embedAllowed(['https://x.test']).includes('https://blog.x.test'), false, 'no other subdomain is added');
  for (const none of ['https://localhost', 'https://localhost:4431', 'https://www.localhost', 'https://intranet', 'https://10.8.0.1', 'https://10.8.0.1:8443', 'https://192.168.1.20']) {
    same(frameAncestors([none]), none, `${none}: an IP address, localhost or a single label gets no twin`);
  }
  same(frameAncestors(['https://www.com']), 'https://www.com', 'www.com: the twin would be a single label, so none');
  same(frameAncestors(['*', 'https://a.com; script-src *', 'http://a.com']), "'none'", 'a bad origin kept on disk is never written into the header');
  ok(PAGE_CSP.endsWith("frame-ancestors 'none'"), 'the shared page itself is still never framed');

  const html = read('public/embed.html');
  ok(!/sdk\/host\.js|agreement-redirect/.test(html), 'the embed page loads no SDK and no agreement redirect');
  ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html) && !/\sstyle=|<style/i.test(html), 'the embed page has no inline script or style');
  ok(/<script type="module" src="\/booking-embed\.js"><\/script>/.test(html), 'the embed page runs booking-embed.js');
  const embedPage = noComments(read('public/booking-embed.js'));
  const posts = [...embedPage.matchAll(/postMessage\(([^;]*)\)/g)].map((m) => m[1]);
  same(posts, ["{ type: 'booking-height', height }, origin"], 'the embed page posts one message, its height, to one listed origin at a time');
  ok(!/['"`]\*['"`]/.test(embedPage), 'the embed page never names \'*\'');
  ok(/for \(const origin of origins\)/.test(embedPage) && /body\.origins/.test(embedPage), 'the origins posted to are the page\'s own listed ones');
  ok(!/localStorage|sessionStorage|indexedDB|document\.cookie|addEventListener\('message'/.test(embedPage), 'the embed page keeps nothing and reads no message');
  const resize = noComments(read('public/embed.js'));
  ok(/e\.origin !== origin/.test(resize) && /contentWindow === e\.source/.test(resize), '/embed.js takes the message only from its own origin and from a frame on the page');
  ok(!/postMessage|fetch\(|XMLHttpRequest|localStorage|document\.cookie|innerHTML/.test(resize), '/embed.js sends, fetches, keeps and writes nothing');
  ok(resize.split('\n').filter((l) => l.trim()).length <= 15, '/embed.js stays small enough to copy inline');
  ok(/'embed\.html'/.test(read('server/index.js').match(/const ROUTE_ONLY_FILES = new Set\(\[[^\]]*\]\)/)[0]), 'embed.html is only ever sent by its route');
  const bridge = read('public/module-host.js');
  ok(/title="Book a time" style="border:0;width:100%;min-height:640px" loading="lazy"><\/iframe>/.test(bridge) && /\/embed\.js', location\.origin\)\.href\)\}" async><\/script>/.test(bridge), 'the SDK builds the embed code: the frame, then the script');
}
say(`${n} read as code`);

// ---- live ---------------------------------------------------------------------------------------------------------------------------
let ipN = 0;
const nextIp = () => { ipN += 1; return `10.8.${(ipN >> 8) & 255}.${ipN & 255}`; };
const page = (S, p, o = {}) => send(S, 'GET', p, { headers: { accept: 'text/html' }, ip: nextIp(), ...o });
// What an answer says about itself, for comparing two refusals: everything but the date.
const answerOf = (r) => ({ status: r.status, body: r.bytes.toString('latin1'), headers: Object.fromEntries(Object.entries(r.headers).filter(([k]) => !['date', 'connection', 'keep-alive'].includes(k))) });
function upload(S, urlPath, cookie, body, type) {
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: S.port, method: 'POST', path: urlPath, headers: { cookie: `app_session=${cookie}`, 'content-type': type, 'content-length': String(body.length), accept: 'application/json' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { let json = null; try { json = JSON.parse(Buffer.concat(chunks).toString()); } catch { /* not JSON */ } resolve({ status: res.statusCode, json }); });
    });
    req.end(body);
  });
}

async function main() {
  const base = tempBase('check-booking-embed');
  let S = null;
  let browser = null;
  try {
    S = await startServer(base, 'e', {});
    const { admin, people, space } = await setUp(S);
    const mk = async (fields, who = people.pat) => {
      const r = await send(S, 'POST', '/api/modules/calendar/booking-pages', { cookie: who.token, body: fields });
      if (r.status !== 201) throw new Error(`a booking page was not made: ${r.text}`);
      return r;
    };
    const tokenOf = (r) => r.json.url.slice('/shared/'.length);

    // --- the signed-in answers --------------------------------------------------------------------------------------------------------
    const FIVE = ['https://a.example', 'https://b.example:8443', 'https://c.example', 'https://d.example', 'https://e.example'];
    const FIVE_ALL = [...FIVE, ...FIVE.map((o) => o.replace('https://', 'https://www.'))];
    const made0 = await mk({ ...OPEN_PAGE });
    const made1 = await mk({ ...OPEN_PAGE, origins: ['https://localhost:4431'] });
    const made5 = await mk({ ...OPEN_PAGE, origins: [' HTTPS://A.example/ ', ...FIVE.slice(1)] });
    const [T0, T1, T5] = [made0, made1, made5].map(tokenOf);
    same(Object.keys(made1.json).sort(), ['embed', 'page', 'url'], 'create answers the page, its address and its embed address');
    same([made1.json.url, made1.json.embed], [`/shared/${T1}`, `/embed/${T1}`], 'the embed address is /embed/<the same token>');
    same([made0.json.page.origins, made1.json.page.origins, made5.json.page.origins], [[], ['https://localhost:4431'], FIVE], 'the origins as kept: none, one, five (trimmed and lowercased)');
    const addr = await send(S, 'GET', `/api/modules/calendar/booking-pages/${made1.json.page.id}/address`, { cookie: people.pat.token });
    same([addr.status, addr.json], [200, { url: `/shared/${T1}`, embed: `/embed/${T1}` }], 'the address again: { url, embed }');
    for (const [label, origins] of [['a wildcard', ['*']], ['a wildcard host', ['https://*.example.com']], ['http', ['http://example.com']], ['a path', ['https://example.com/book']],
      ['a port 0', ['https://example.com:0']], ['six', [...FIVE, 'https://f.example']], ['not a list', 'https://example.com'], ['not text', [42]], ['a second directive', ['https://a.com; script-src *']]]) {
      const r = await send(S, 'POST', '/api/modules/calendar/booking-pages', { cookie: people.pat.token, body: { ...OPEN_PAGE, origins } });
      same([r.status, r.json], [400, { error: ORIGIN_SAY }], `origins with ${label}: 400 "${ORIGIN_SAY}"`);
      const p = await send(S, 'PUT', `/api/modules/calendar/booking-pages/${made0.json.page.id}`, { cookie: people.pat.token, body: { origins } });
      same([p.status, p.json], [400, { error: ORIGIN_SAY }], `and on a change: 400`);
    }
    same((await send(S, 'GET', `/api/shared/${T0}`, { ip: nextIp() })).json.origins, [], 'the public answer: no origins');
    same((await send(S, 'GET', `/api/shared/${T5}`, { ip: nextIp() })).json.origins, FIVE_ALL, 'the public answer lists the origins the embed\'s header names, twins included');

    // --- the headers ------------------------------------------------------------------------------------------------------------------
    const pageHeaders = (r, list, label) => {
      same(r.status, 200, `${label}: 200`);
      same(r.headers['content-security-policy'], `${CSP_HEAD}${list}`, `${label}: the exact policy`);
      same(r.headers['x-frame-options'], undefined, `${label}: no X-Frame-Options`);
      same([r.headers['cache-control'], r.headers['x-robots-tag'], r.headers['referrer-policy'], r.headers['x-content-type-options'], r.headers['set-cookie']],
        ['private, no-store', 'noindex, nofollow', 'no-referrer', 'nosniff', undefined], `${label}: not kept, not indexed, no referrer, no cookie`);
      ok(/^text\/html/.test(r.headers['content-type']) && r.bytes.toString().includes('/booking-embed.js'), `${label}: the embed page`);
    };
    pageHeaders(await page(S, `/embed/${T0}`), "'none'", 'a page with no origins');
    pageHeaders(await page(S, `/embed/${T1}`), 'https://localhost:4431', 'a page with one origin');
    pageHeaders(await page(S, `/embed/${T5}`), FIVE_ALL.join(' '), 'a page with five origins: the five, then their www twins');
    for (const p of [`/shared/${T1}`, `/shared/${T5}`, '/shared.html']) {
      const r = await page(S, p);
      same([r.status, r.headers['x-frame-options'], /frame-ancestors 'none'$/.test(r.headers['content-security-policy'])], [200, 'DENY', true], `${p.slice(0, 8)}: still DENY and frame-ancestors 'none'`);
    }

    // --- one answer for every link that does not embed ------------------------------------------------------------------------------------
    // A visitor's own booking link.
    const D = dayFromNow(3);
    const info = await send(S, 'GET', `/api/shared/${T0}`, { ip: nextIp() });
    const slots = (await send(S, 'GET', `/api/shared/${T0}/slots?from=${D}&to=${D}&length=30`, { ip: nextIp() })).json.slots;
    await sleep(3200);
    const booked = await send(S, 'POST', `/api/shared/${T0}/book`, { ip: nextIp(), body: { start: slots[0], length: 30, name: 'Ana', email: 'ana@example.com', answers: { topic: 'x' }, stamp: info.json.stamp, website: '' } });
    same(booked.status, 201, `a visitor books: ${booked.text}`);
    const visitor = booked.json.manage.slice('/shared/'.length);
    // A module's shared page and a Vault files link.
    same((await send(S, 'POST', '/api/modules/bundled/travel/install', { cookie: admin, body: {} })).status < 300, true, 'the Itinerary installs');
    same((await send(S, 'PATCH', '/api/modules/travel', { cookie: admin, body: { enabled: true } })).status, 200, 'and turns on');
    const doc = { title: 'Rome', when: 'May', sections: [{ heading: 'Day 1', rows: [{ id: 'plan:1', title: 'Fly', blocks: [{ type: 'field', kind: 'plan', text: 'Oslo' }] }] }] };
    const shared = await send(S, 'POST', `/api/modules/travel/shared-pages?space=${space.id}`, { cookie: admin, body: { name: 'Family', included: ['plan'], leftOut: [], document: doc } });
    same(shared.status, 201, `a shared page's link: ${shared.text}`);
    const vault = await send(S, 'POST', '/api/modules/bundled/vault/install', { cookie: admin, body: {} });
    same(vault.status < 300 || /already installed/.test(vault.json?.error || ''), true, 'the Vault installs (the template may have installed it already)');
    same((await send(S, 'PATCH', '/api/modules/vault', { cookie: admin, body: { enabled: true } })).status, 200, 'and turns on');
    const up = await upload(S, `/api/modules/vault/library?space=${space.id}&name=a.md`, admin, Buffer.from('# a\n'), 'text/markdown');
    same(up.status, 201, 'a file in the Vault');
    const files = await send(S, 'POST', `/api/modules/vault/library/shares?space=${space.id}`, { cookie: admin, body: { name: 'x', files: [up.json.file.id], days: 1 } });
    same(files.status, 201, `a Vault files link: ${JSON.stringify(files.json)}`);
    // A paused page and an old address.
    const paused = await mk({ ...OPEN_PAGE, origins: ['https://localhost:4431'] });
    same((await send(S, 'PUT', `/api/modules/calendar/booking-pages/${paused.json.page.id}`, { cookie: people.pat.token, body: { on: false } })).status, 200, 'a page is paused');
    const rotated = await mk({ ...OPEN_PAGE, origins: ['https://localhost:4431'] });
    const fresh = await send(S, 'POST', `/api/modules/calendar/booking-pages/${rotated.json.page.id}/new-address`, { cookie: people.pat.token });
    same(Object.keys(fresh.json).sort(), ['embed', 'url'], 'New address answers { url, embed }');
    same(fresh.json.embed, `/embed/${fresh.json.url.slice('/shared/'.length)}`, 'the new embed address is the new token\'s');
    pageHeaders(await page(S, fresh.json.embed), 'https://localhost:4431', 'the new address');

    const unknown = answerOf(await page(S, `/embed/${'A'.repeat(43)}`));
    same([unknown.status, unknown.body, unknown.headers['content-security-policy'], unknown.headers['x-frame-options'], unknown.headers['cache-control'], unknown.headers['x-robots-tag']],
      [404, ENDED.error, `${CSP_HEAD}'none'`, undefined, 'private, no-store', 'noindex, nofollow'], 'an unknown token: 404 "This link has ended.", framed by no one, not kept, not indexed');
    for (const [label, p] of [['a malformed token', '/embed/abc'], ['a visitor\'s own booking link', `/embed/${visitor}`], ['a shared page\'s link', `/embed/${shared.json.token}`],
      ['a Vault files link', `/embed/${files.json.token}`], ['a paused page', `/embed/${tokenOf(paused)}`], ['an old address', `/embed/${tokenOf(rotated)}`]]) {
      same(answerOf(await page(S, p)), unknown, `${label}: the same answer as an unknown token`);
    }
    // Those links still open where they belong.
    same((await send(S, 'GET', `/api/shared/${visitor}`, { ip: nextIp() })).json.kind, 'booking', 'the visitor\'s link still opens at /shared/');
    same((await send(S, 'GET', `/api/shared/${shared.json.token}`, { ip: nextIp() })).status, 200, 'and the shared page\'s');
    same((await send(S, 'PATCH', '/api/settings', { cookie: admin, body: { bookingPages: false } })).status, 200, 'the switch goes off');
    same(answerOf(await page(S, `/embed/${T1}`)), unknown, 'the switch off: the same answer');
    same((await send(S, 'PATCH', '/api/settings', { cookie: admin, body: { bookingPages: true } })).status, 200, 'and on again');
    pageHeaders(await page(S, `/embed/${T1}`), 'https://localhost:4431', 'on again');

    const byName = await page(S, '/embed.html');
    ok(byName.status === 404 && !byName.bytes.toString().includes('booking-embed.js'), `/embed.html is not served by its name: ${byName.status}`);
    const script = await page(S, '/embed.js');
    same([script.status, script.headers['content-type'], script.headers['cache-control'], script.headers['cross-origin-resource-policy'], script.headers['set-cookie']],
      [200, 'text/javascript; charset=utf-8', 'public, max-age=604800', 'cross-origin', undefined], '/embed.js: a script any site may load, kept a week, no cookie');
    same(script.bytes.toString(), read('public/embed.js'), '/embed.js is the file as it is');
    say(`${n} checks so far, live headers and answers ok`);

    // --- in Chromium --------------------------------------------------------------------------------------------------------------------
    const bin = findBrowser();
    if (!bin) { say('Chromium part SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was framed.'); return; }
    // The parent pages are answered by the browser itself (Fetch), at https origins that are not this machine's network, as a real
    // website is; the embed comes from the throwaway server. Loopback requests from such a page are let through (local network checks off).
    const launched = await launchBrowser(bin, ['--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessForNavigations'], 'embed-chrome-');
    browser = launched;
    const cdp = await connect(launched.url);
    const server = `http://127.0.0.1:${S.port}`;
    const frameAt = async ({ origin, src, width = 1280, mode = 'light', transparent = false }) => {
      const parent = `<!doctype html><meta charset="utf-8"><title>A website</title><h1>My site</h1><iframe id="f" src="${server}${src}${transparent ? '?bg=transparent' : ''}" title="Book a time" style="border:0;width:100%;min-height:200px" loading="lazy"></iframe>`
        + `<script src="${server}/embed.js" async></script><script>window.got=[];addEventListener('message',(e)=>got.push({origin:e.origin,data:e.data}));</script>`;
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p, sid = sessionId) => cdp.send(m, p, sid);
      const logs = [];
      const frames = [];
      const hook = (m) => {
        if (m.method === 'Fetch.requestPaused' && m.sessionId === sessionId) {
          s('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }], body: Buffer.from(parent).toString('base64') }).catch(() => {});
        } else if ((m.method === 'Log.entryAdded' || m.method === 'Runtime.exceptionThrown') && m.sessionId) {
          logs.push({ frame: m.sessionId !== sessionId, level: m.params.entry?.level || 'error', text: `${m.params.entry?.text || m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || ''} ${m.params.entry?.url || ''}` });
        } else if (m.method === 'Target.attachedToTarget' && m.sessionId === sessionId) {
          frames.push(m.params.sessionId);
          const fs2 = m.params.sessionId;
          Promise.all([s('Log.enable', {}, fs2), s('Runtime.enable', {}, fs2), s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] }, fs2)])
            .then(() => s('Runtime.runIfWaitingForDebugger', {}, fs2)).catch(() => {});
        }
      };
      cdp.listeners.push(hook);
      await s('Page.enable'); await s('Runtime.enable'); await s('Log.enable');
      await s('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] });
      await s('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
      await s('Fetch.enable', { patterns: [{ urlPattern: `${origin}/*` }] }); // paused before the request is sent (the default)
      await s('Page.navigate', { url: `${origin}/site` });
      const evalIn = async (expr, sid = sessionId) => {
        const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sid);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      const close = async () => {
        cdp.listeners = cdp.listeners.filter((f) => f !== hook);
        await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
        await cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
      };
      return { evalIn, logs, frames, close };
    };
    // A condition that throws (the frame not there yet) counts as not yet.
    const until = (fn, what) => waitFor(async () => { try { return await fn(); } catch { return null; } }, { what, intervalMs: 150 });

    // A listed origin: it loads, draws, keeps nothing, and its height sizes the frame.
    for (const [width, mode] of [[1280, 'light'], [390, 'dark']]) {
      const t = await frameAt({ origin: 'https://localhost:4431', src: `/embed/${T1}`, width, mode, transparent: mode === 'dark' });
      try {
        const got = await until(async () => { const g = await t.evalIn('window.got'); return g && g.length ? g : null; }, 'the height message');
        same(got.map((m) => [m.origin, Object.keys(m.data).sort(), m.data.type, typeof m.data.height]), got.map(() => [server, ['height', 'type'], 'booking-height', 'number']), `${width}: only { type: 'booking-height', height }, from the embed's own origin`);
        const frameSid = await until(async () => t.frames[0], 'the frame to attach');
        const drawn = await until(async () => {
          const v = await t.evalIn(`(() => { const h = document.querySelector('h1.sh-title'); const d = document.querySelector('.bk-day:not(:disabled)'); return h && d ? { title: h.textContent, cookie: document.cookie, mode: document.documentElement.dataset.themeMode, clear: document.body.classList.contains('is-clear'), bg: getComputedStyle(document.body).backgroundColor, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, height: Math.ceil(document.body.getBoundingClientRect().height) } : null; })()`, frameSid);
          return v;
        }, 'the embedded page to draw its days');
        same([drawn.title, drawn.cookie, drawn.mode, drawn.clear], ['Talk', '', mode, mode === 'dark'], `${width} ${mode}: the page drew, no cookie, the browser's mode${mode === 'dark' ? ', ?bg=transparent' : ''}`);
        if (mode === 'dark') same(drawn.bg, 'rgba(0, 0, 0, 0)', 'transparent: the website\'s background shows');
        ok(drawn.sideways <= 0, `${width}: no sideways scroll in the frame (${drawn.sideways}px)`);
        await sleep(600);
        const sized = await until(async () => {
          const v = await t.evalIn('({ h: document.getElementById("f").style.height, last: (window.got.at(-1) || {}).data })');
          return v.h && v.last && v.h === `${Math.max(200, Math.min(4000, v.last.height))}px` ? v : null;
        }, '/embed.js to size the frame');
        ok(Number.parseInt(sized.h, 10) >= 200, `${width}: /embed.js sized the frame to its content (${sized.h})`);
        const blocked = t.logs.filter((l) => /Content Security Policy|Refused|violates/i.test(l.text));
        same(blocked, [], `${width}: nothing refused, in the website or the frame`);
        const errors = t.logs.filter((l) => l.frame && l.level === 'error' && !/favicon/i.test(l.text));
        same(errors, [], `${width}: no error in the frame`);
      } finally { await t.close(); }
    }
    say('a listed origin on another port frames the embed: it draws, keeps no cookie, follows dark mode, and /embed.js sizes the frame');

    // An origin not listed, and /shared/ from a listed one: refused by the browser.
    for (const [label, origin, src, directive] of [['an origin not listed', 'https://localhost:4432', `/embed/${T1}`, 'frame-ancestors https://localhost:4431'], ['/shared/ from a listed origin', 'https://localhost:4431', `/shared/${T1}`, "frame-ancestors 'none'"], ['a page with no origins', 'https://localhost:4431', `/embed/${T0}`, "frame-ancestors 'none'"]]) {
      const t = await frameAt({ origin, src });
      try {
        const refused = await until(async () => t.logs.find((l) => l.text.includes('violates') && l.text.includes(directive)), `the browser to refuse ${label}`);
        ok(refused, `${label}: the browser refuses it ("${refused.text.trim().slice(0, 90)}...")`);
        await sleep(1500);
        same(await t.evalIn('window.got'), [], `${label}: nothing reaches the website`);
      } finally { await t.close(); }
    }
    say('an origin not listed, a page with none, and /shared/ are refused by the browser');
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir).catch(() => {});
    if (S) await S.stop();
    try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* left behind */ }
  }
}

// A small DevTools client: send(method, params, sessionId) and the events to `listeners`.
async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', () => rej(new Error('cannot reach the browser'))); });
  const pending = new Map();
  let id = 0;
  const cdp = {
    listeners: [],
    send(method, params = {}, sessionId) {
      id += 1;
      const my = id;
      ws.send(JSON.stringify({ id: my, method, params, sessionId }));
      return new Promise((res, rej) => {
        pending.set(my, { res, rej });
        setTimeout(() => { if (pending.delete(my)) rej(new Error(`timeout: ${method}`)); }, 30000);
      });
    },
  };
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method) for (const f of cdp.listeners) f(m);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); }
  });
  return cdp;
}

try {
  await main();
  say(`OK (${n} checks)`);
  process.exit(0);
} catch (err) {
  console.error(`check-booking-embed: FAIL ${err.stack || err.message}`);
  process.exit(1);
}
