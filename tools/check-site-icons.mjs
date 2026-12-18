#!/usr/bin/env node
/*
 * check-site-icons.mjs -- the environment's two icons, one for light mode ("icon") and one for dark mode ("icon-dark"),
 * set in Manage > Settings > Name and icon.
 *
 * Live, against a throwaway server (no LiveKit):
 *   - neither set: GET /img/site/icon (and /favicon.ico) answers the product's mark, GET /img/site/icon-dark 404, and
 *     /api/branding says hasIcon, hasIconLight and hasIconDark false;
 *   - only the dark one set: /img/site/icon answers it (the light falls back to the dark), /img/site/icon-dark answers it,
 *     hasIcon true, hasIconLight false, hasIconDark true;
 *   - both set: each route answers its own picture; the light one removed leaves the dark one on both again;
 *   - the pictures are read with no session (the sign-in page shows them); setting or removing one needs an owner
 *     (401/403 signed out), and a name that is no site image is 404 "unknown image".
 * Read as code (public/brand.js): siteIconSrc picks /img/site/icon-dark on a dark page only when a dark one is set, and
 * /img/site/icon otherwise; paintProductMarks repaints <img data-site-icon> as it does the product's mark, on app:theme.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { startServer, tempBase, ROOT } from './lib/booking-live.mjs';

const problems = [];
const must = (ok, msg) => { if (!ok) problems.push(msg); };

// --- brand.js, read as code -----------------------------------------------------------------------------------------
const brand = fs.readFileSync(path.join(ROOT, 'public', 'brand.js'), 'utf8');
const srcLine = brand.match(/export const siteIconSrc = (\(\) => [^\n]+);/);
must(Boolean(srcLine), 'brand.js has no siteIconSrc');
if (srcLine) {
  const pick = (mode, dark) => new Function('modeNow', 'siteIcons', `return (${srcLine[1]})();`)(() => mode, { dark, stamp: '' });
  must(pick('light', false) === '/img/site/icon', 'light page, no dark icon: /img/site/icon');
  must(pick('light', true) === '/img/site/icon', 'light page, a dark icon set: still /img/site/icon (the light one, else the dark one)');
  must(pick('dark', true) === '/img/site/icon-dark', 'dark page, a dark icon set: /img/site/icon-dark');
  must(pick('dark', false) === '/img/site/icon', 'dark page, no dark icon: falls back to /img/site/icon');
}
const paint = brand.match(/function paintProductMarks\(\) \{[\s\S]*?\n\}/);
must(Boolean(paint) && /img\[data-site-icon\]/.test(paint[0]) && /siteIconSrc\(\)/.test(paint[0]), 'paintProductMarks does not repaint the environment\'s icon for the mode showing');
must(/addEventListener\('app:theme', \(\) => paintProductMarks\(\)\)/.test(brand), 'a mode change does not repaint the marks and icons');
must(/hasIconDark/.test(brand), 'brand.js does not read branding.hasIconDark');

// --- live -------------------------------------------------------------------------------------------------------------
// A 1 x 1 PNG of one colour, so the two pictures are told apart by their bytes.
function png(r, g, b) {
  const crcLookup = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcLookup[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.from([0, r, g, b]))), chunk('IEND', Buffer.alloc(0))]);
}
const LIGHT = png(250, 240, 220);
const DARK = png(20, 30, 50);

function call(server, method, urlPath, { cookie, body, type } = {}) {
  return new Promise((resolve) => {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (body) { headers['content-type'] = type || 'application/json'; headers['content-length'] = String(body.length); }
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(bytes.toString()); } catch { /* a picture */ }
        resolve({ status: res.statusCode, headers: res.headers, bytes, json });
      });
    });
    req.on('error', (err) => resolve({ status: 0, error: err.message, headers: {}, bytes: Buffer.alloc(0), json: null }));
    if (body) req.write(body);
    req.end();
  });
}

const base = tempBase('site-icons');
const server = await startServer(base, 'a');
try {
  const login = await call(server, 'POST', '/api/login', { body: Buffer.from(JSON.stringify({ login: 'admin', password: 'testpass1234' })) });
  assert.equal(login.status, 200, `sign-in answered ${login.status}`);
  const cookie = [].concat(login.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
  const branding = async () => (await call(server, 'GET', '/api/branding')).json;
  const same = (res, buf) => res.status === 200 && Buffer.compare(res.bytes, buf) === 0;
  const put = (name, buf, who = cookie) => call(server, 'PUT', `/api/settings/${name}`, { cookie: who, body: buf, type: 'image/png' });
  const del = (name, who = cookie) => call(server, 'DELETE', `/api/settings/${name}`, { cookie: who });

  // Neither set.
  let b = await branding();
  must(b.hasIcon === false && b.hasIconLight === false && b.hasIconDark === false, `neither set: branding says ${JSON.stringify([b.hasIcon, b.hasIconLight, b.hasIconDark])}`);
  let r = await call(server, 'GET', '/img/site/icon');
  must(r.status === 200 && /svg/.test(r.headers['content-type'] || ''), `neither set: /img/site/icon answered ${r.status} ${r.headers['content-type']}, not the product's mark`);
  must((await call(server, 'GET', '/img/site/icon-dark')).status === 404, 'neither set: /img/site/icon-dark is not 404');

  // Signed out: no setting or removing.
  for (const res of [await put('icon-dark', DARK, ''), await del('icon-dark', '')]) must([401, 403].includes(res.status), `signed out, a site icon change answered ${res.status}`);
  r = await put('icon-night', DARK);
  must(r.status === 404 && r.json?.error === 'unknown image', `an unknown site image answered ${r.status} ${JSON.stringify(r.json)}`);

  // Only the dark one.
  r = await put('icon-dark', DARK);
  must(r.status === 200, `setting the dark icon answered ${r.status} ${JSON.stringify(r.json)}`);
  b = await branding();
  must(b.hasIcon === true && b.hasIconLight === false && b.hasIconDark === true, `only dark: branding says ${JSON.stringify([b.hasIcon, b.hasIconLight, b.hasIconDark])}`);
  must(same(await call(server, 'GET', '/img/site/icon-dark'), DARK), 'only dark: /img/site/icon-dark is not the dark icon');
  must(same(await call(server, 'GET', '/img/site/icon'), DARK), 'only dark: /img/site/icon does not fall back to the dark icon');
  must(same(await call(server, 'GET', '/favicon.ico'), DARK), 'only dark: /favicon.ico does not fall back to the dark icon');

  // Both.
  r = await put('icon', LIGHT);
  must(r.status === 200, `setting the light icon answered ${r.status}`);
  b = await branding();
  must(b.hasIcon === true && b.hasIconLight === true && b.hasIconDark === true, `both: branding says ${JSON.stringify([b.hasIcon, b.hasIconLight, b.hasIconDark])}`);
  must(same(await call(server, 'GET', '/img/site/icon'), LIGHT), 'both: /img/site/icon is not the light icon');
  must(same(await call(server, 'GET', '/img/site/icon-dark'), DARK), 'both: /img/site/icon-dark is not the dark icon');

  // Only the light one: the dark route has nothing.
  must((await del('icon-dark')).status === 200, 'removing the dark icon failed');
  b = await branding();
  must(b.hasIcon === true && b.hasIconLight === true && b.hasIconDark === false, `only light: branding says ${JSON.stringify([b.hasIcon, b.hasIconLight, b.hasIconDark])}`);
  must((await call(server, 'GET', '/img/site/icon-dark')).status === 404, 'only light: /img/site/icon-dark is not 404');
  must(same(await call(server, 'GET', '/img/site/icon'), LIGHT), 'only light: /img/site/icon is not the light icon');

  // Neither again.
  must((await del('icon')).status === 200, 'removing the light icon failed');
  b = await branding();
  must(b.hasIcon === false, 'both removed: hasIcon is still true');
} finally {
  await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

assert.deepEqual(problems, [], problems.join('\n'));
console.log('check-site-icons: OK');
