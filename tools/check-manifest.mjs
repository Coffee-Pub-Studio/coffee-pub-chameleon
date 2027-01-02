#!/usr/bin/env node
/*
 * check-manifest.mjs -- the installable web app (documentation/plans/plan-phone-app.md, step 9: plan-phone-experience step 10,
 * plan-ios-app Stage 0).
 *
 * Read as code (the pages): every page a signed-in person reaches, and the sign-in pages, link the manifest, the home-screen
 * icon and a theme-color; a guest's pages and the host console link no manifest (a guest installs nothing, the host has no
 * environment); and a new page must say which it is (INSTALL or NOT below), so none is left out by accident.
 *
 * Live, against a throwaway server (no LiveKit): GET /manifest.webmanifest answers application/manifest+json with
 *   - id, start_url and scope "/", display standalone, the environment's name;
 *   - background_color and theme_color taken from the live theme's page and top bar colours for the default mode (not a fixed one);
 *   - icons with a maskable one at 192 and 512 (the product's mark) and the "any" ones, and, once the environment sets its own
 *     icon, that icon first and no maskable one;
 *   - shortcuts that point inside the app;
 *   and every icon the manifest names (and every shortcut's icon) is served, a PNG at the size it says.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { startServer, tempBase, ROOT } from './lib/booking-live.mjs';

const require = createRequire(import.meta.url);
const { DEFAULT_THEME } = require('../server/store.js');
const problems = [];
const must = (ok, msg) => { if (!ok) problems.push(msg); };

// --- the pages ------------------------------------------------------------------------------------------------------
const INSTALL = ['admin', 'connect-app', 'destination', 'login-first-password', 'login-step', 'login', 'members', 'module-config', 'module', 'profile', 'register', 'space'];
const NOT = ['guest', 'host', 'bad-link', 'shared', 'embed', 'keyed', 'popout', 'start', 'diag']; // guests, the host console, public and framed pages, the product's own host, a measuring page
const pagesDir = path.join(ROOT, 'public');
const pages = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.html')).map((f) => f.replace(/\.html$/, ''));
for (const p of pages) must(INSTALL.includes(p) || NOT.includes(p), `public/${p}.html is in neither INSTALL nor NOT in tools/check-manifest.mjs: say whether it installs`);
for (const p of [...INSTALL, ...NOT]) must(pages.includes(p), `tools/check-manifest.mjs names public/${p}.html, which is not there`);
for (const p of INSTALL) {
  const html = fs.readFileSync(path.join(pagesDir, `${p}.html`), 'utf8');
  must(/<link rel="manifest" href="\/manifest\.webmanifest">/.test(html), `public/${p}.html does not link /manifest.webmanifest`);
  must(/<link rel="apple-touch-icon" href="[^"]+">/.test(html), `public/${p}.html has no apple-touch-icon`);
  must(/<meta name="theme-color" content="#[0-9a-fA-F]{6}">/.test(html), `public/${p}.html has no theme-color`);
}
// iOS 26 blurs whatever runs under a see-through status bar, so the home-screen app's top bar was soft (#2363): no page asks for one.
for (const p of pages.filter((x) => x !== 'diag')) must(!/black-translucent/.test(fs.readFileSync(path.join(pagesDir, `${p}.html`), 'utf8')), `public/${p}.html asks for a see-through status bar (black-translucent): iOS blurs the top bar under it; use "default"`);
for (const p of ['guest', 'host']) must(!/rel="manifest"/.test(fs.readFileSync(path.join(pagesDir, `${p}.html`), 'utf8')), `public/${p}.html links a manifest`);
const brand = fs.readFileSync(path.join(pagesDir, 'brand.js'), 'utf8');
must(/meta\[name="theme-color"\]/.test(brand) && /--surface-bar-top/.test(brand), 'brand.js does not set the theme-color from the bar token');
must(/addEventListener\('app:theme', paintThemeColour\)/.test(brand), 'brand.js does not repaint the theme-color when light or dark changes: the status bar strip would keep the other mode\'s colour');

// --- live -------------------------------------------------------------------------------------------------------------
function png(w, h) {
  const crcLookup = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcLookup[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.alloc(h * (1 + w * 3)))), chunk('IEND', Buffer.alloc(0))]);
}

const base = tempBase('manifest');
const server = await startServer(base, 'a');
const url = (p) => `http://127.0.0.1:${server.port}${p}`;
try {
  const login = await fetch(url('/api/login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'admin', password: 'testpass1234' }) });
  assert.equal(login.status, 200, `sign-in answered ${login.status}`);
  const cookie = `app_session=${(await login.json()).token}`;
  const branding = await (await fetch(url('/api/branding'))).json();
  const mode = branding.themeMode === 'light' ? 'light' : 'dark';

  const read = async () => {
    const res = await fetch(url('/manifest.webmanifest'));
    must(res.status === 200, `the manifest answered ${res.status}`);
    must(/^application\/manifest\+json/.test(res.headers.get('content-type') || ''), `the manifest's type is ${res.headers.get('content-type')}`);
    return res.json();
  };
  const served = async (m) => {
    for (const icon of [...m.icons, ...m.shortcuts.flatMap((s) => s.icons || [])]) {
      const res = await fetch(url(icon.src));
      must(res.status === 200, `icon ${icon.src} answered ${res.status}`);
      const type = (res.headers.get('content-type') || '').split(';')[0];
      must(type === icon.type, `icon ${icon.src}: the manifest says ${icon.type}, the server sends ${type}`);
      if (icon.type === 'image/png' && /^\d+x\d+$/.test(icon.sizes)) {
        const b = Buffer.from(await res.arrayBuffer());
        const [w, h] = icon.sizes.split('x').map(Number);
        must(b.readUInt32BE(16) === w && b.readUInt32BE(20) === h, `icon ${icon.src} is ${b.readUInt32BE(16)}x${b.readUInt32BE(20)}, the manifest says ${icon.sizes}`);
      }
    }
  };

  // The defaults.
  let m = await read();
  must(m.id === '/' && m.start_url === '/' && m.scope === '/', `id, start_url and scope are ${m.id}, ${m.start_url}, ${m.scope}, not "/"`);
  must(m.display === 'standalone', `display is ${m.display}`);
  must(m.name === branding.environmentName && m.short_name && m.short_name.length <= 12, `name and short_name: ${m.name} / ${m.short_name}`);
  const theme = DEFAULT_THEME[mode];
  must(m.background_color === theme['surface-page'], `background_color ${m.background_color} is not the theme's surface-page ${theme['surface-page']}`);
  must(m.theme_color === (theme['surface-bar-top'] || theme['surface-page']), `theme_color ${m.theme_color} is not the theme's bar colour`);
  for (const size of [192, 512]) {
    must(m.icons.some((i) => i.purpose === 'maskable' && i.sizes === `${size}x${size}` && i.type === 'image/png'), `no maskable icon at ${size}`);
    must(m.icons.some((i) => i.purpose === 'any' && i.sizes === `${size}x${size}` && i.type === 'image/png'), `no "any" icon at ${size}`);
  }
  must(Array.isArray(m.shortcuts) && m.shortcuts.length >= 1 && m.shortcuts.length <= 4, 'shortcuts are missing');
  for (const s of m.shortcuts || []) must(typeof s.name === 'string' && s.name && /^\/(?!\/)/.test(s.url || ''), `shortcut ${JSON.stringify(s)} has no name or does not point inside the app`);
  must(m.shortcuts?.some((s) => s.name === 'Today'), 'no Today shortcut');
  await served(m);

  // The environment's own icon comes first and needs no maskable one.
  const put = await fetch(url('/api/settings/icon'), { method: 'PUT', headers: { cookie, 'content-type': 'image/png' }, body: png(64, 64) });
  must(put.status === 200, `setting the icon answered ${put.status}`);
  m = await read();
  must(m.icons[0]?.src.startsWith('/img/site/icon') && m.icons[0].type === 'image/png', `the environment's icon is not first: ${JSON.stringify(m.icons[0])}`);
  must(!m.icons.some((i) => i.purpose === 'maskable'), 'an environment with its own icon still gets the product\'s maskable one');
  await served(m);
} finally {
  await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

assert.deepEqual(problems, [], problems.join('\n'));
console.log('check-manifest: OK');
