#!/usr/bin/env node
/*
 * check-sdk-pictures.mjs -- the SDK's one picture preparation (host.uploads.prepare, host.uploads.retry and host.uploads.accept in
 * public/sdk/host.js; issue #1505, plan-documents-pictures.md, decision 4), the piece the Whiteboard, Research and Documents share.
 *
 *   1. Node only, on a stand-in browser (a fake createImageBitmap and a fake canvas that answers the size and type a test sets):
 *      - the kind of picture is read from the first bytes and nothing else: JPEG, PNG, WebP, GIF (87a and 89a) and HEIC are taken;
 *        a PDF, a text file, an SVG, a ZIP and an empty file are refused with the plain sentence, whatever the name or `type` says
 *        (a .png and "image/png" that is a PDF), and the browser is handed the type the bytes say, not the one the file claimed;
 *      - what is sent: the long edge at most 2000 px and the thumbnail 400 (never enlarged), the options `long`, `thumb`, `maxBytes`
 *        and `as`; the type kept (a GIF becomes a PNG, a HEIC a JPEG); `as: 'image/jpeg'` is JPEG on a white background for both;
 *      - too big: a file over 50 MB is refused before a byte of it is read; a picture over `maxBytes` is sent as WebP at a lower
 *        quality and then smaller until it fits, and refused with a sentence when it cannot be made small enough; a browser
 *        that cannot make WebP gives a JPEG thumbnail; no thumbnail (null) when none fits 400 KB;
 *      - a picture the browser cannot decode: "That picture could not be read." (a HEIC: the Save-as-a-JPEG sentence); the
 *        bitmap is closed whatever happens;
 *      - retry: waits the seconds Retry-After names (5 when it names none), at most 8 more tries, tells onBusy, throws any other
 *        refusal at once, and does not sit through a wait over 90 seconds;
 *      - host.uploads still has put, inspect, thumb, list, remove and url, and accept names the four types.
 *   2. Chromium (SKIPPED, said so, when there is none; it is not a pass): the real host.js on a page served here, and real pictures: a
 *      JPEG, a PNG with transparency, a WebP, a GIF, a JPEG turned by its EXIF (the camera's turn applied), a 4000 px picture, a
 *      file that is too big, a PDF under a .png name, a truncated JPEG and a truncated PNG. It checks the real bytes of what comes out
 *      (the type from its first bytes, the size read back by the browser, at most 2000 and 400 px, under 10 MB and 400 KB).
 * Usage: node tools/check-sdk-pictures.mjs. Browser: CHROME_PATH, else a Playwright or system Chromium. Exits 1 on any failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch } from './shots.mjs';
import { stopBrowser } from './browser-launch.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sdk = fs.readFileSync(path.join(ROOT, 'public', 'sdk', 'host.js'), 'utf8');

let passed = 0;
const fails = [];
async function test(name, fn) {
  try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); }
}
const MB = 1024 * 1024;
const head = (...bytes) => Uint8Array.from([...bytes, ...new Array(40).fill(0)]);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const BYTES = {
  jpeg: head(0xff, 0xd8, 0xff, 0xe0),
  png: head(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
  webp: head(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBPVP8 ')),
  gif89: head(...ascii('GIF89a')),
  gif87: head(...ascii('GIF87a')),
  heic: head(0, 0, 0, 24, ...ascii('ftypheic')),
  heif: head(0, 0, 0, 24, ...ascii('ftypmif1')),
  pdf: Uint8Array.from(ascii('%PDF-1.4\n1 0 obj\n')),
  text: Uint8Array.from(ascii('hello, this is not a picture')),
  svg: Uint8Array.from(ascii('<svg xmlns="http://www.w3.org/2000/svg"></svg>')),
  zip: head(0x50, 0x4b, 0x03, 0x04),
  mp4: head(0, 0, 0, 24, ...ascii('ftypisom')), // an ftyp box, but not a picture's brand
  riffWav: head(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVEfmt ')),
  gifLike: Uint8Array.from(ascii('GIF8x')), // GIF8 and then not a version
};
const fileOf = (bytes, name = 'x.png', type = 'image/png') => new File([bytes], name, { type });

// ---- 1. Node: a stand-in browser ------------------------------------------------------------------------------------------
// `plan.size(edge, type, w, h)` is how big the fake canvas says the bytes are; `plan.types` what it can encode (else a PNG comes back).
function standIn(plan = {}) {
  const state = { seen: [], draws: [], closed: 0, fills: [], bitmaps: 0 };
  const win = { addEventListener() {}, location: { search: '' } };
  win.parent = win;
  win.createImageBitmap = async (blob, opts) => {
    state.seen.push({ type: blob.type, size: blob.size, opts });
    state.bitmaps += 1;
    if (plan.decode === false) throw new Error('cannot decode');
    return { width: plan.width || 4000, height: plan.height || 3000, close() { state.closed += 1; } };
  };
  const document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          set fillStyle(v) { canvas.fill = v; },
          fillRect() { state.fills.push({ color: canvas.fill }); },
          drawImage(b, x, y, w, h) { canvas.drawn = { w, h }; },
        }),
        toBlob(cb, type, quality) {
          const can = plan.types || ['image/jpeg', 'image/png', 'image/webp'];
          const made = can.includes(type) ? type : 'image/png';
          const long = Math.max(canvas.width, canvas.height);
          state.draws.push({ w: canvas.width, h: canvas.height, asked: type, made, quality });
          if (plan.nothing && plan.nothing(long, made)) { cb(null); return; }
          const n = plan.size ? plan.size(long, made, canvas.width, canvas.height, quality) : 1000;
          cb(new Blob([new Uint8Array(n)], { type: made }));
        },
      };
      return canvas;
    },
  };
  new Function('window', 'document', sdk)(win, document);
  const host = win.createHost({ call: async () => ({}), root: { appendChild() {} }, rootElement: {} }).host;
  return { host, state };
}
const refused = async (promise, code, sentence) => {
  try { await promise; } catch (err) {
    assert.equal(err.code, code, `code ${err.code}`);
    if (sentence) assert.equal(err.message, sentence);
    assert.ok(/^[A-Z].*\.$/.test(err.message) && err.message.length < 90, `a plain short sentence: ${err.message}`);
    return err;
  }
  throw new Error(`was not refused (wanted ${code})`);
};

await test('the SDK keeps its upload calls and adds prepare, retry and accept', () => {
  const { host } = standIn();
  for (const k of ['put', 'inspect', 'thumb', 'list', 'remove', 'url', 'prepare', 'retry']) assert.equal(typeof host.uploads[k], 'function', k);
  assert.equal(host.uploads.accept, 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif');
});

await test('the kind of picture comes from the first bytes: JPEG, PNG, WebP, GIF and HEIC are taken', async () => {
  const want = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif89: 'image/png', gif87: 'image/png', heic: 'image/jpeg', heif: 'image/jpeg' };
  for (const [kind, type] of Object.entries(want)) {
    const { host } = standIn();
    const got = await host.uploads.prepare(fileOf(BYTES[kind], 'whatever.bin', 'application/octet-stream'));
    assert.equal(got.type, type, kind);
    assert.equal(got.main.type, type, kind);
  }
});

await test('anything else is refused with a plain sentence, whatever its name or type says', async () => {
  for (const kind of ['pdf', 'text', 'svg', 'zip', 'mp4', 'riffWav', 'gifLike']) {
    const { host, state } = standIn();
    await refused(host.uploads.prepare(fileOf(BYTES[kind], 'holiday.png', 'image/png')), 'type', 'Use a JPEG, PNG, WebP or GIF picture.');
    assert.equal(state.bitmaps, 0, `${kind}: never decoded`);
  }
  const { host } = standIn();
  await refused(host.uploads.prepare(fileOf(new Uint8Array(0))), 'none', 'Choose a picture.');
  await refused(host.uploads.prepare(null), 'none', 'Choose a picture.');
  await refused(host.uploads.prepare({ size: 5 }), 'none', 'Choose a picture.');
});

await test('the browser is handed the type the bytes say, never the one the file claims', async () => {
  const { host, state } = standIn();
  await host.uploads.prepare(fileOf(BYTES.jpeg, 'a.png', 'image/png'));
  await host.uploads.prepare(fileOf(BYTES.png, 'b.jpg', ''));
  await host.uploads.prepare(fileOf(BYTES.gif89, 'c.gif', 'image/gif'));
  assert.deepEqual(state.seen.map((s) => s.type), ['image/jpeg', 'image/png', 'image/gif']);
  assert.ok(state.seen.every((s) => s.opts && s.opts.imageOrientation === 'from-image'), "the camera's turn is applied");
});

await test('a file over 50 MB is refused before a byte of it is read', async () => {
  const { host, state } = standIn();
  let read = 0;
  const big = { size: 50 * MB + 1, type: 'image/jpeg', name: 'big.jpg', slice() { read += 1; throw new Error('read'); } };
  await refused(host.uploads.prepare(big), 'big', 'That picture is too big. The most is 50 MB.');
  assert.equal(read, 0);
  assert.equal(state.bitmaps, 0);
  const edge = fileOf(new Uint8Array(50 * MB));
  assert.ok(edge.size === 50 * MB);
  await refused(host.uploads.prepare(edge), 'type', undefined); // exactly 50 MB is allowed in: its bytes are zeros, so it is the type that refuses it
});

await test('the long edge is at most 2000 and the thumbnail 400, never enlarged, the right way round', async () => {
  let { host } = standIn({ width: 4000, height: 3000 });
  let got = await host.uploads.prepare(fileOf(BYTES.jpeg));
  assert.deepEqual([got.width, got.height], [2000, 1500]);
  assert.ok(got.thumb && got.thumb.type === 'image/webp');
  ({ host } = standIn({ width: 1000, height: 3000 }));
  got = await host.uploads.prepare(fileOf(BYTES.png));
  assert.deepEqual([got.width, got.height], [667, 2000], 'a tall picture is cut by its long edge');
  let s = standIn({ width: 300, height: 200 });
  got = await s.host.uploads.prepare(fileOf(BYTES.png));
  assert.deepEqual([got.width, got.height], [300, 200], 'a small picture is not made larger');
  assert.equal(got.thumb, got.main, 'a small picture is its own thumbnail');
  assert.equal(s.state.draws.length, 1);
  s = standIn({ width: 5000, height: 5000 });
  got = await s.host.uploads.prepare(fileOf(BYTES.webp));
  assert.deepEqual(s.state.draws.map((d) => [d.w, d.h]), [[2000, 2000], [400, 400]]);
  assert.equal(got.type, 'image/webp');
  assert.equal(s.state.closed, 1, 'the bitmap is closed');
});

await test('the options: long, thumb, maxBytes and as', async () => {
  let s = standIn({ width: 4000, height: 3000 });
  let got = await s.host.uploads.prepare(fileOf(BYTES.jpeg), { long: 1200, thumb: 100 });
  assert.deepEqual([got.width, got.height], [1200, 900]);
  assert.deepEqual(s.state.draws.map((d) => [d.w, d.h]), [[1200, 900], [100, 75]]);
  // maxBytes: the Whiteboard's 5 MB. The picture is 6 MB at 2000 px and 2 MB at 1500.
  s = standIn({ width: 4000, height: 3000, size: (long) => (long > 1600 ? 6 * MB : 2 * MB) });
  got = await s.host.uploads.prepare(fileOf(BYTES.jpeg), { maxBytes: 5 * MB });
  assert.ok(got.main.size <= 5 * MB);
  assert.equal(got.type, 'image/webp', 'over the limit: sent as WebP');
  assert.deepEqual(s.state.draws.slice(0, 2).map((d) => [d.asked, d.w]), [['image/jpeg', 2000], ['image/webp', 2000]]);
  assert.deepEqual([got.width, got.height], [1500, 1125], 'and smaller, in steps of a quarter');
  // as: a JPEG on white, for main and thumbnail, from a PNG with a transparent background
  s = standIn({ width: 4000, height: 3000 });
  got = await s.host.uploads.prepare(fileOf(BYTES.png), { as: 'image/jpeg' });
  assert.equal(got.type, 'image/jpeg');
  assert.equal(got.thumb.type, 'image/jpeg');
  assert.deepEqual(s.state.fills.map((f) => f.color), ['white', 'white']);
  s = standIn({ width: 4000, height: 3000 });
  await s.host.uploads.prepare(fileOf(BYTES.png));
  assert.equal(s.state.fills.length, 0, 'a PNG kept as a PNG keeps its transparency');
  s = standIn({ width: 4000, height: 3000 });
  got = await s.host.uploads.prepare(fileOf(BYTES.gif89), { as: 'image/jpeg' });
  assert.equal(got.type, 'image/jpeg');
});

await test('a picture that cannot be made small enough is refused; a browser that makes no blob is refused', async () => {
  let s = standIn({ size: () => 20 * MB });
  await refused(s.host.uploads.prepare(fileOf(BYTES.jpeg)), 'small', 'That picture could not be made small enough.');
  assert.equal(s.state.closed, 1);
  s = standIn({ nothing: () => true });
  await refused(s.host.uploads.prepare(fileOf(BYTES.jpeg)), 'small');
  assert.equal(s.state.closed, 1);
});

await test('the thumbnail: JPEG where the browser cannot make WebP; none when none fits 400 KB', async () => {
  // A browser that cannot make WebP answers a PNG; it is kept when it fits, and a JPEG is tried when it does not.
  let s = standIn({ types: ['image/jpeg', 'image/png'] });
  let got = await s.host.uploads.prepare(fileOf(BYTES.jpeg));
  assert.equal(got.thumb.type, 'image/png');
  s = standIn({ types: ['image/jpeg', 'image/png'], size: (long, type) => (type === 'image/png' && long <= 400 ? 900 * 1024 : 1000) });
  got = await s.host.uploads.prepare(fileOf(BYTES.jpeg));
  assert.equal(got.thumb.type, 'image/jpeg');
  assert.deepEqual(s.state.draws.slice(1).map((d) => d.asked), ['image/webp', 'image/jpeg']);
  s = standIn({ size: (long) => (long > 1000 ? 100 : 500 * 1024) });
  got = await s.host.uploads.prepare(fileOf(BYTES.jpeg));
  assert.equal(got.thumb, null);
  assert.ok(got.main);
  // small, but over 400 KB: it is not its own thumbnail, and the thumbnail is made
  s = standIn({ width: 300, height: 200, size: (long, type, w) => 500 * 1024 });
  got = await s.host.uploads.prepare(fileOf(BYTES.png));
  assert.notEqual(got.thumb, got.main);
});

await test('a picture the browser cannot read: the plain sentence, the bitmap never leaks', async () => {
  let s = standIn({ decode: false });
  await refused(s.host.uploads.prepare(fileOf(BYTES.jpeg)), 'read', 'That picture could not be read.');
  s = standIn({ decode: false });
  await refused(s.host.uploads.prepare(fileOf(BYTES.heic, 'IMG.heic', 'image/heic')), 'read', 'This browser cannot read that picture. Save it as a JPEG and add that.');
  s = standIn({ size: () => 20 * MB });
  await refused(s.host.uploads.prepare(fileOf(BYTES.png)), 'small');
  assert.equal(s.state.closed, 1);
});

await test('retry: waits the seconds Retry-After names, then carries on', async () => {
  const { host } = standIn();
  const waits = [];
  const heard = [];
  let n = 0;
  const got = await host.uploads.retry(async () => {
    n += 1;
    if (n < 3) throw Object.assign(new Error('busy'), { status: 429, retryAfter: 7 });
    return { id: 'a' };
  }, { wait: async (ms) => { waits.push(ms); }, onBusy: (err, s) => heard.push([err.status, s]) });
  assert.deepEqual(got, { id: 'a' });
  assert.deepEqual(waits, [7000, 7000]);
  assert.deepEqual(heard, [[429, 7], [429, 7]]);
  assert.equal(n, 3);
});

await test('retry: 5 seconds when none is named, and the real timer waits too', async () => {
  const { host } = standIn();
  const waits = [];
  let n = 0;
  await host.uploads.retry(async () => { n += 1; if (n < 2) throw Object.assign(new Error('busy'), { status: 429 }); return 1; }, { wait: async (ms) => { waits.push(ms); } });
  assert.deepEqual(waits, [5000]);
  const real = standIn().host;
  const t0 = Date.now();
  n = 0;
  await real.uploads.retry(async () => { n += 1; if (n < 2) throw Object.assign(new Error('busy'), { status: 429, retryAfter: 1 }); return 1; });
  const took = Date.now() - t0;
  assert.ok(took >= 900 && took < 3000, `waited ${took} ms`);
});

await test('retry: at most 8 more tries, then the refusal as it is; any other refusal at once', async () => {
  const { host } = standIn();
  let calls = 0;
  const waits = [];
  const busy = Object.assign(new Error('You have sent a lot in the last minute. Wait 3 seconds and try again.'), { status: 429, retryAfter: 3 });
  await assert.rejects(host.uploads.retry(async () => { calls += 1; throw busy; }, { wait: async (ms) => { waits.push(ms); } }), (err) => err === busy);
  assert.equal(calls, 9, 'the call and 8 tries');
  assert.equal(waits.length, 8);
  calls = 0;
  await assert.rejects(host.uploads.retry(async () => { calls += 1; throw Object.assign(new Error('too big'), { status: 400 }); }, { wait: async () => { throw new Error('must not wait'); } }), /too big/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(host.uploads.retry(async () => { calls += 1; throw new Error('no status'); }), /no status/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(host.uploads.retry(async () => { calls += 1; throw busy; }, { tries: 2, wait: async () => {} }));
  assert.equal(calls, 3, 'tries is the number of waits');
  calls = 0;
  await assert.rejects(host.uploads.retry(async () => { calls += 1; throw busy; }, { tries: 0, wait: async () => { throw new Error('must not wait'); } }));
  assert.equal(calls, 1);
});

await test('retry: a wait over 90 seconds is not sat through: the refusal comes back with its own sentence', async () => {
  const { host } = standIn();
  const stalled = Object.assign(new Error('Your last few uploads stalled, so you can add files again in 5 minutes.'), { status: 429, retryAfter: 300 });
  let heard = 0;
  await assert.rejects(host.uploads.retry(async () => { throw stalled; }, { wait: async () => { throw new Error('must not wait'); }, onBusy: () => { heard += 1; } }), (err) => err === stalled);
  assert.equal(heard, 0);
  await host.uploads.retry(async () => 1, {});
});

// ---- 2. Chromium: the real host.js, real pictures ------------------------------------------------------------------------------
const GIF = 'R0lGODlhKAAUAPIAAOQAG5QAa6QAW14AoRsA5AAAAAAAAAAAACH5BAAAAAAAIf8LSW1hZ2VNYWdpY2sOZ2FtbWE9MC40NTQ1NDUALAAAAAAoABQAAANECLrc/jDKSau9OOsthf9gKI5kaZ5oqq5B675wLM90bd/toO987//AoHBILBqPyKRyKSQ4n9CodEqtWq/YrHbL7Xq/1gQAOw==';
const TURNED = '/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAAeADwDAREAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAaEAACAgMAAAAAAAAAAAAAAAAAFmOhBGKR/8QAFwEBAQEBAAAAAAAAAAAAAAAAAAYHCP/EABgRAAMBAQAAAAAAAAAAAAAAAAAUYRUC/9oADAMBAAIRAxEAPwCRp8NHOelTCEIE+GhpUIQJ8NDSoQgT4aGlQhAnw0NKhCBPhoaVCECfDQ0qEIE+GhpUIQt6hHRn+lS3QgUI6GlQhAoR0NKhCBQjoaVCEChHQ0qEIFCOhpUIQKEdDSoQgUI6GlQhC3J8NEFpUtkAnw0NKhAJ8NDSoQCfDQ0qEAnw0NKhAJ8NDSoQCfDQ0qEAnw0NKhAtS1j68IJ7otU+QtY+vA90E+QtY+vA90E+QtY+vA90E+QtY+vA90E+QtY+vA90E+QtY+vA90E+QtY+vA90E+T/2Q==';
// An EXIF block saying "turn it a quarter" (orientation 6), put in after the JPEG's start: the camera's way of saying it was held on its side.
function withOrientation(b64) {
  const jpg = Buffer.from(b64, 'base64');
  const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0x00, 0x22]), Buffer.from('Exif\0\0', 'latin1'), Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])]);
  return Buffer.concat([jpg.subarray(0, 2), exif, jpg.subarray(2)]).toString('base64');
}

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>pictures</title></head><body><script src="/sdk/host.js"></script></body></html>`;
// Runs in the page: makes the real pictures and prepares each, and answers what came out (the bytes are read back there).
const IN_PAGE = `(async () => {
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const host = window.createHost({ call: async () => ({}), root: document, rootElement: document.documentElement }).host;
  const noisy = (w, h, transparent) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    if (!transparent) { x.fillStyle = '#c33'; x.fillRect(0, 0, w, h); }
    for (let i = 0; i < 200; i += 1) { x.fillStyle = 'hsl(' + (i * 37 % 360) + ',70%,50%)'; x.fillRect((i * 97) % w, (i * 53) % h, w / 10, h / 10); }
    return c;
  };
  const blobOf = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));
  const readBack = async (blob) => {
    if (!blob) return null;
    const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const bm = await createImageBitmap(blob);
    const out = { size: blob.size, type: blob.type, w: bm.width, h: bm.height, head: Array.from(bytes) };
    bm.close();
    return out;
  };
  const run = async (name, file, opts) => {
    try {
      const got = await host.uploads.prepare(file, opts);
      return { name, ok: true, type: got.type, width: got.width, height: got.height, main: await readBack(got.main), thumb: await readBack(got.thumb), thumbIsMain: got.thumb === got.main };
    } catch (err) { return { name, ok: false, code: err.code, message: err.message }; }
  };
  const out = {};
  const big = noisy(4000, 3000, false);
  const jpeg = await blobOf(big, 'image/jpeg', 0.95);
  const png = await blobOf(noisy(2500, 1800, true), 'image/png');
  const webp = await blobOf(noisy(3000, 2000, false), 'image/webp', 0.9);
  const small = await blobOf(noisy(300, 200, false), 'image/png');
  const grain = document.createElement('canvas'); grain.width = 1500; grain.height = 1000;
  { const x = grain.getContext('2d'); const d = x.createImageData(1500, 1000); for (let i = 0; i < d.data.length; i += 1) d.data[i] = i % 4 === 3 ? 255 : (Math.random() * 256) | 0; x.putImageData(d, 0, 0); }
  const grainy = await blobOf(grain, 'image/png');
  out.jpeg = await run('jpeg', new File([jpeg], 'a.jpg', { type: 'image/jpeg' }));
  out.png = await run('png', new File([png], 'b.png', { type: 'image/png' }));
  out.webp = await run('webp', new File([webp], 'c.webp', { type: 'image/webp' }));
  out.gif = await run('gif', new File([b64(${JSON.stringify(GIF)})], 'd.gif', { type: 'image/gif' }));
  out.turned = await run('turned', new File([b64(${JSON.stringify(withOrientation(TURNED))})], 'e.jpg', { type: 'image/jpeg' }));
  out.small = await run('small', new File([small], 'f.png', { type: 'image/png' }));
  out.asJpeg = await run('asJpeg', new File([png], 'g.png', { type: 'image/png' }), { as: 'image/jpeg' });
  out.tight = await run('tight', new File([grainy], 'h.png', { type: 'image/png' }), { maxBytes: 700 * 1024 });
  out.wrong = await run('wrong', new File([new TextEncoder().encode('%PDF-1.4 not a picture at all, only a name')], 'holiday.png', { type: 'image/png' }));
  out.truncJpeg = await run('truncJpeg', new File([jpeg.slice(0, Math.floor(jpeg.size / 3))], 'i.jpg', { type: 'image/jpeg' }));
  out.truncPng = await run('truncPng', new File([png.slice(0, Math.floor(png.size / 3))], 'j.png', { type: 'image/png' }));
  out.bigFile = await run('bigFile', new File([new Uint8Array(51 * 1024 * 1024)], 'k.jpg', { type: 'image/jpeg' }));
  out.empty = await run('empty', new File([], 'l.jpg', { type: 'image/jpeg' }));
  return JSON.stringify(out);
})()`;

const kindOf = (head) => {
  const a = head;
  if (a[0] === 0xff && a[1] === 0xd8) return 'image/jpeg';
  if (a[0] === 0x89 && a[1] === 0x50) return 'image/png';
  if (a[0] === 0x52 && a[8] === 0x57) return 'image/webp';
  if (a[0] === 0x47) return 'image/gif';
  return 'unknown';
};

async function chromium() {
  const bin = process.env.SDK_PICTURES_NODE_ONLY ? null : findBrowser();
  if (!bin) { console.log('Chromium: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; no real picture was drawn.'); return false; }
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
    if (u.pathname === '/sdk/host.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(sdk); return; }
    res.writeHead(404); res.end('no');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser = null;
  try {
    browser = await launch(bin);
    const { cdp } = browser;
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => cdp.send(m, p, sessionId);
    await s('Page.enable'); await s('Runtime.enable');
    await s('Page.navigate', { url: `${base}/` });
    for (let i = 0; i < 100; i += 1) {
      const r = await s('Runtime.evaluate', { expression: 'typeof window.createHost', returnByValue: true });
      if (r.result.value === 'function') break;
      await new Promise((r2) => setTimeout(r2, 100));
    }
    const r = await s('Runtime.evaluate', { expression: IN_PAGE, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    const got = JSON.parse(r.result.value);
    const okOf = (name) => { assert.ok(got[name].ok, `${name}: ${got[name].message}`); return got[name]; };
    const inside = (g, edge, thumbEdge = 400) => {
      assert.ok(Math.max(g.main.w, g.main.h) <= edge, `${g.name}: main ${g.main.w}x${g.main.h}`);
      assert.ok(g.main.size <= 10 * MB, `${g.name}: main ${g.main.size} bytes`);
      assert.equal(kindOf(g.main.head), g.main.type, `${g.name}: the bytes say ${kindOf(g.main.head)}, the type ${g.main.type}`);
      assert.deepEqual([g.width, g.height], [g.main.w, g.main.h], `${g.name}: the size it says is the size it is`);
      assert.ok(g.thumb, `${g.name}: a thumbnail`);
      assert.ok(Math.max(g.thumb.w, g.thumb.h) <= thumbEdge, `${g.name}: thumbnail ${g.thumb.w}x${g.thumb.h}`);
      assert.ok(g.thumb.size <= 400 * 1024, `${g.name}: thumbnail ${g.thumb.size} bytes`);
      assert.equal(kindOf(g.thumb.head), g.thumb.type);
      assert.ok(['image/jpeg', 'image/png', 'image/webp'].includes(g.main.type) && ['image/jpeg', 'image/png', 'image/webp'].includes(g.thumb.type), `${g.name}: types the server keeps`);
    };
    await test('real browser: a JPEG 4000 by 3000 comes out 2000 by 1500 as a JPEG with a 400 px thumbnail', () => {
      const g = okOf('jpeg');
      inside(g, 2000);
      assert.equal(g.main.type, 'image/jpeg');
      assert.deepEqual([g.main.w, g.main.h], [2000, 1500]);
      assert.deepEqual([g.thumb.w, g.thumb.h], [400, 300]);
    });
    await test('real browser: a transparent PNG stays a PNG; a WebP stays a WebP', () => {
      const p = okOf('png');
      inside(p, 2000);
      assert.equal(p.main.type, 'image/png');
      assert.deepEqual([p.main.w, p.main.h], [2000, 1440]);
      const w = okOf('webp');
      inside(w, 2000);
      assert.equal(w.main.type, 'image/webp');
      assert.deepEqual([w.main.w, w.main.h], [2000, 1333]);
    });
    await test('real browser: a GIF becomes a PNG of its first frame, not enlarged', () => {
      const g = okOf('gif');
      inside(g, 2000);
      assert.equal(g.main.type, 'image/png');
      assert.deepEqual([g.main.w, g.main.h], [40, 20]);
      assert.ok(g.thumbIsMain, 'a small picture is its own thumbnail');
    });
    await test("real browser: the camera's turn is applied (60 by 30 on its side comes out 30 by 60)", () => {
      const g = okOf('turned');
      assert.deepEqual([g.main.w, g.main.h], [30, 60]);
      assert.equal(g.main.type, 'image/jpeg');
    });
    await test('real browser: a small picture is not made larger', () => {
      const g = okOf('small');
      assert.deepEqual([g.main.w, g.main.h], [300, 200]);
    });
    await test('real browser: as image/jpeg makes both JPEGs', () => {
      const g = okOf('asJpeg');
      inside(g, 2000);
      assert.equal(g.main.type, 'image/jpeg');
      assert.equal(g.thumb.type, 'image/jpeg');
    });
    await test('real browser: a picture over maxBytes is made to fit (WebP, then smaller)', () => {
      const g = okOf('tight');
      assert.ok(g.main.size <= 700 * 1024, `${g.main.size} bytes`);
      assert.equal(g.main.type, 'image/webp');
      assert.ok(Math.max(g.main.w, g.main.h) < 1500, `smaller than the picture's own 1500: ${g.main.w}x${g.main.h}`);
    });
    await test('real browser: the refusals', () => {
      const w = got.wrong;
      assert.equal(w.ok, false);
      assert.equal(w.code, 'type');
      assert.equal(w.message, 'Use a JPEG, PNG, WebP or GIF picture.');
      assert.equal(got.bigFile.code, 'big');
      assert.equal(got.bigFile.message, 'That picture is too big. The most is 50 MB.');
      assert.equal(got.empty.code, 'none');
    });
    await test('real browser: a truncated picture is refused with the plain sentence', () => {
      for (const name of ['truncJpeg', 'truncPng']) {
        const g = got[name];
        assert.equal(g.ok, false, `${name} was taken (${g.ok && `${g.main.w}x${g.main.h}`})`);
        assert.equal(g.code, 'read', name);
        assert.equal(g.message, 'That picture could not be read.');
      }
    });
    return true;
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    server.close();
  }
}

let drew = false;
try { drew = await chromium(); } catch (err) { fails.push(`Chromium: ${err.message}`); }

if (fails.length) {
  for (const f of fails) console.error(`FAIL ${f}`);
  console.error(`check-sdk-pictures: ${fails.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`check-sdk-pictures: ${passed} passed${drew ? '' : ' (no browser: the real-picture part was SKIPPED)'}`);
