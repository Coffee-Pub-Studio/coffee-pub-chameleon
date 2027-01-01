#!/usr/bin/env node
/*
 * check-geocode.mjs -- run the place-search collection (server/geocode.js) on its own: reading what an outside service answers,
 * keeping it, finding it again, marking it used and purging by that mark. No network: the answer is a fixture. And the
 * user-agent it sends a service (plan-kind-names.md, step 2): "<product>/<version> (+<the repository's address>)", from the
 * configured name, so the service can identify and reach the app, as the OpenStreetMap services' usage policy asks.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { GeocodeCache, parsePhoton, keyOf, askService, ENOUGH } = require('../server/geocode.js');
const { REPOSITORY_URL } = require('../server/product-name.js');
let n = 0;
const test = (name, fn) => { fn(); n += 1; };
const feat = (name, lat, lng, extra = {}) => ({ geometry: { type: 'Point', coordinates: [lng, lat] }, properties: { name, osm_type: 'N', osm_id: Math.round(lat * 1000), ...extra } });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geocode-'));

test('reading an answer', () => {
  const r = parsePhoton({ features: [
    feat('Praca do Comercio', 38.7, -9.13, { city: 'Lisboa', country: 'Portugal', osm_key: 'tourism', osm_value: 'attraction' }),
    { geometry: { type: 'Point', coordinates: [500, 38.7] }, properties: { name: 'Off the map' } },
    { geometry: { type: 'Polygon', coordinates: [] }, properties: { name: 'Area' } },
    { geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} },
  ] });
  assert.equal(r.length, 1);
  assert.deepEqual({ ...r[0] }, { osmType: 'N', osmId: 38700, name: 'Praca do Comercio', address: 'Lisboa, Portugal', lat: 38.7, lng: -9.13, category: 'tourism:attraction' });
  assert.deepEqual(parsePhoton(null), []);
  assert.equal(keyOf(r[0]), 'N38700');
  assert.match(keyOf({ osmType: '', osmId: 0, name: 'Cafe', lat: 1, lng: 2 }), /^p:1\.00000,2\.00000:cafe$/);
});

test('a rough rectangle, when the service gives one', () => {
  const withExtent = feat('Mexico', 23.6, -102.5, { country: 'Mexico', extent: [-118.4, 32.7, -86.7, 14.5] });
  const r = parsePhoton({ features: [withExtent, feat('Eiffel Tower', 48.85, 2.29, { osm_key: 'tourism' })] });
  assert.deepEqual(r[0].extent, { minLon: -118.4, minLat: 14.5, maxLon: -86.7, maxLat: 32.7 });
  assert.equal(r[1].extent, undefined); // a point result carries no rectangle
  // Never kept: the geocode cache only ever stores a point.
  const c = new GeocodeCache(dir);
  const kept = c.remember('maps', r);
  assert.equal(kept[0].extent, undefined);
  c.purge('maps', 'all', 0);
});

test('keeping, finding, marking and purging', () => {
  const c = new GeocodeCache(dir);
  const found = parsePhoton({ features: ['Cafe Alpha', 'Cafe Beta', 'Bar Gamma'].map((t, i) => feat(t, 10 + i, 20, { city: 'Lisboa' })) });
  const kept = c.remember('maps', found);
  assert.equal(kept.length, 3);
  assert.equal(c.stats('maps').saved, 3);
  assert.equal(c.stats('maps').used, 0);
  c.remember('maps', found.slice(0, 1));
  assert.equal(c.places('maps').get(kept[0].key).seen, 2);
  assert.deepEqual(c.search('maps', 'cafe', null).map((r) => r.name), ['Cafe Alpha', 'Cafe Beta']);
  assert.deepEqual(c.search('maps', 'lisboa bar', null).map((r) => r.name), ['Bar Gamma']);
  assert.deepEqual(c.search('maps', 'nothing', null), []);
  assert.deepEqual(c.search('maps', 'cafe', { lat: 11, lon: 20 }).map((r) => r.name), ['Cafe Beta', 'Cafe Alpha']);
  assert.equal(c.markUsed('maps', kept[2].key), true);
  assert.equal(c.markUsed('maps', 'nope'), false);
  // Never stored: what was asked, or by whom.
  assert.deepEqual(Object.keys(kept[0]).sort(), ['address', 'category', 'firstSeen', 'key', 'lastSeen', 'lat', 'lng', 'name', 'osmId', 'osmType', 'seen', 'used']);
  assert.equal(c.purge('maps', 'unused', 1), 0); // nothing is a day old
  assert.equal(c.purge('maps', 'unused', 0), 2);
  assert.equal(c.stats('maps').saved, 1); // the used one is kept
  assert.equal(c.purge('maps', 'all', 0), 1);
  assert.equal(c.stats('maps').saved, 0);
  assert.ok(ENOUGH >= 1);
});

test('the collection survives a restart', () => {
  const c = new GeocodeCache(dir);
  c.remember('keep', parsePhoton({ features: [feat('Museu', 5, 6)] }));
  c.flush();
  const again = new GeocodeCache(dir);
  assert.equal(again.stats('keep').saved, 1);
  assert.equal(again.search('keep', 'museu', null)[0].name, 'Museu');
});

// A local server stands in for the search service.
{
  const http = require('node:http');
  const { version } = require('../package.json');
  const saved = process.env.PRODUCT_NAME;
  process.env.PRODUCT_NAME = 'Testname';
  let seen = null;
  const server = http.createServer((req, res) => { seen = req.headers['user-agent']; res.setHeader('content-type', 'application/json'); res.end('{"features":[]}'); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await askService(`http://127.0.0.1:${server.address().port}/api`, 'faro', null);
    assert.equal(seen, `Testname/${version} (+${REPOSITORY_URL})`);
    assert.equal(REPOSITORY_URL, 'https://github.com/Coffee-Pub-Studio/coffee-pub-chameleon');
    // A name a header can't carry (above Latin-1) still sends a valid user-agent: printable ASCII kept, spaces as
    // hyphens, the default when nothing is left.
    const { DEFAULT_PRODUCT_NAME } = require('../server/product-name.js');
    for (const [name, shown] of [['Kollab \u2013 Mesa', 'Kollab-Mesa'], ['\u5354\u4f5c', DEFAULT_PRODUCT_NAME], ['Pub \u{1F37A}', 'Pub']]) {
      process.env.PRODUCT_NAME = name;
      seen = null;
      await askService(`http://127.0.0.1:${server.address().port}/api`, 'faro', null);
      assert.equal(seen, `${shown}/${version} (+${REPOSITORY_URL})`, `the user-agent for ${JSON.stringify(name)}`);
    }
    n += 1;
  } finally {
    server.close();
    if (saved === undefined) delete process.env.PRODUCT_NAME; else process.env.PRODUCT_NAME = saved;
  }
}

// Where the search may be asked, how far it may be sent on, and how much of an answer is read.
{
  const http = require('node:http');
  const zlib = require('node:zlib');
  const asked = [];
  const good = JSON.stringify({ features: [feat('Faro', 37, -8)] });
  const packed = zlib.gzipSync(Buffer.alloc(64 * 1024 * 1024, 32)); // about 64 KB
  const answers = {
    '/good': (res) => res.end(good),
    '/same': (res) => { res.writeHead(302, { location: '/good' }); res.end(); },
    '/inside': (res) => { res.writeHead(302, { location: `http://127.0.0.1:${other.address().port}/good` }); res.end(); },
    '/name': (res) => { res.writeHead(302, { location: `http://localhost:${other.address().port}/good` }); res.end(); },
    '/file': (res) => { res.writeHead(302, { location: 'file:///etc/hostname' }); res.end(); },
    '/round': (res) => { res.writeHead(302, { location: '/round' }); res.end(); },
    '/zip': (res) => { res.writeHead(200, { 'content-encoding': 'gzip' }); res.end(packed); },
    '/drip': (res) => { const t = setInterval(() => { sent += 65536; res.write(Buffer.alloc(65536, 32)); }, 2); res.on('close', () => clearInterval(t)); },
  };
  let sent = 0;
  const make = async (name) => {
    const s = http.createServer((req, res) => { const p = new URL(req.url, 'http://x').pathname; asked.push(`${name}${p}`); answers[p](res); });
    await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
    return s;
  };
  const first = await make('first');
  const other = await make('other');
  const at = (p) => `http://127.0.0.1:${first.address().port}${p}`;
  try {
    // A hosted install: an inside address is never connected to, however it is written.
    for (const url of [at('/good'), at('/good').replace('127.0.0.1', 'localhost'), at('/good').replace('127.0.0.1', '[::1]'), at('/good').replace('127.0.0.1', '2130706433'), 'http://169.254.169.254/latest', 'http://10.0.0.1/', 'http://192.168.1.1/']) {
      await assert.rejects(askService(url, 'faro', null, { publicOnly: true }), /not allowed/, url);
    }
    assert.deepEqual(asked, [], 'nothing was asked');
    n += 1;
    // An install of one environment: the chosen address may be its own, a redirect away from it may not go inside.
    assert.equal((await askService(at('/good'), 'faro', null))[0].name, 'Faro');
    assert.equal((await askService(at('/same'), 'faro', null))[0].name, 'Faro', 'a redirect on the chosen address');
    for (const p of ['/inside', '/name', '/file', '/round']) await assert.rejects(askService(at(p), 'faro', null), /not allowed|too many/, p);
    assert.ok(!asked.some((a) => a.startsWith('other')), 'the other address was never asked');
    n += 1;
    // The size is counted as it arrives: a small packed answer is never unpacked, an endless one is left at the limit.
    const before = process.memoryUsage().rss;
    await assert.rejects(askService(at('/zip'), 'faro', null));
    assert.ok(process.memoryUsage().rss - before < 40 * 1024 * 1024, 'a packed answer is not unpacked into memory');
    const from = Date.now();
    await assert.rejects(askService(at('/drip'), 'faro', null), /too much/);
    assert.ok(Date.now() - from < 4000 && sent < 8 * 1024 * 1024, `left at the limit, not at the time limit (${sent} bytes)`);
    n += 1;
  } finally {
    for (const s of [first, other]) { s.closeAllConnections(); s.close(); }
  }
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(`check-geocode: ${n} groups OK`);
