#!/usr/bin/env node
/*
 * build-towns.mjs -- builds server/towns.br, the town list server/towns.js reads (documentation/plans/plan-weather-places.md,
 * step 1), from GeoNames (download.geonames.org/export/dump, CC BY 4.0).
 *
 * Kept: every town of 500 people or more, with its name, position (3 decimals, about 100 m), country, region, county, people
 * and its other names in the Latin alphabet. Dropped: names in other alphabets, sections of a town (PPLX), and places nobody
 * lives in any more. Countries also get their name in the common European languages, from Node's own Intl data.
 *
 * GeoNames changes its files every day and keeps no old ones, so the source cannot be pinned: the sha256 of each file read
 * and the day are written in server/towns-LICENSE, beside the licence notice. Rebuild only on purpose, look at the counts it
 * prints, run `node tools/check-towns.mjs` and commit both files.
 *
 *   node tools/build-towns.mjs                 download the files (about 17 MB)
 *   node tools/build-towns.mjs --from <dir>    read cities500.txt, admin1CodesASCII.txt, admin2Codes.txt and countryInfo.txt from
 *                                              a folder instead (no network); cities500.txt is cities500.zip unpacked
 *   --least <people>                           keep only towns with at least this many people
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { fold } = require('../server/towns.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://download.geonames.org/export/dump';
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : ''; };
const LEAST = Number(arg('--least')) || 0;
const SKIP = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH']);

// The one file in a zip (GeoNames' have exactly one), by its central directory.
function unzipOne(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const dir = buf.readUInt32LE(end + 16);
  const at = buf.readUInt32LE(dir + 42);
  const from = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
  return zlib.inflateRawSync(buf.subarray(from, from + buf.readUInt32LE(dir + 20)));
}
const shas = [];
async function read(name, zip) {
  const dir = arg('--from');
  let data;
  if (dir) data = fs.readFileSync(path.join(path.resolve(dir), name));
  else {
    const res = await fetch(`${BASE}/${zip || name}`, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error(`${zip || name}: the source answered ${res.status}`);
    data = Buffer.from(await res.arrayBuffer());
    if (zip) data = unzipOne(data);
  }
  shas.push(`${name} ${crypto.createHash('sha256').update(data).digest('hex')}`);
  return data.toString('utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.replace(/\r$/, '').split('\t'));
}

const cities = await read('cities500.txt', 'cities500.zip');
const admin1 = await read('admin1CodesASCII.txt');
const admin2 = await read('admin2Codes.txt');
const info = await read('countryInfo.txt');

const LATIN = /^[\p{Script=Latin}\p{M}\d\s'’‘ʻʼ`´.()/-]+$/u;
const oneLine = (s, n) => String(s || '').replace(/[\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// Countries: the English name first, then the other words a person may type for it.
const LANGUAGES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'da', 'sv', 'nb', 'fi', 'pl', 'cs', 'hu', 'ro', 'tr', 'hr', 'is'];
const MORE = { US: ['U.S.', 'USA', 'U.S.A.', 'United States of America', 'America'], GB: ['UK', 'U.K.', 'Great Britain', 'Britain'], AE: ['UAE'], CZ: ['Czech Republic'], NL: ['Holland'], KR: ['South Korea'], TR: ['Turkey'] };
const display = LANGUAGES.map((l) => new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }));
const countries = {};
for (const r of info) {
  const [cc, iso3] = r;
  if (!/^[A-Z]{2}$/.test(cc)) continue;
  const name = oneLine(r[4], 60);
  const seen = new Set([fold(name)]);
  countries[cc] = [name];
  for (const w of [iso3, ...(MORE[cc] || []), ...display.map((d) => d.of(cc))]) {
    if (!w || !LATIN.test(w) || seen.has(fold(w))) continue;
    seen.add(fold(w));
    countries[cc].push(w);
  }
}

// Regions: the name, and the short form people write where the list's own code is not it.
const SHORT = {
  CA: { AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon' },
  AU: { ACT: 'Australian Capital Territory', NSW: 'New South Wales', NT: 'Northern Territory', QLD: 'Queensland', SA: 'South Australia', TAS: 'Tasmania', VIC: 'Victoria', WA: 'Western Australia' },
};
const regions = {};
for (const [code, name, ascii] of admin1) {
  const cc = code.slice(0, 2);
  const words = [oneLine(name, 60)];
  if (ascii && fold(ascii) !== fold(name)) words.push(oneLine(ascii, 60));
  if (cc === 'US') words.push(code.slice(3));
  for (const [s, full] of Object.entries(SHORT[cc] || {})) if (fold(full) === fold(name)) words.push(s);
  regions[code] = words;
}
for (const cc of Object.keys(SHORT)) {
  const got = Object.entries(regions).filter(([c]) => c.startsWith(`${cc}.`)).flatMap(([, w]) => w);
  for (const s of Object.keys(SHORT[cc])) if (!got.includes(s)) throw new Error(`no region of ${cc} is ${s}`);
}
const counties = new Map(admin2.map(([code, name]) => [code, oneLine(name, 60)]));

const kept = cities.filter((c) => c[6] === 'P' && !SKIP.has(c[7]) && Number(c[14]) >= LEAST && Number.isFinite(Number(c[4])) && oneLine(c[1], 1))
  .sort((a, b) => Number(a[0]) - Number(b[0]));
const names = new Map();
const rows = kept.map((c, i) => {
  // A short all-capitals other name is an airport or a region code, not a name.
  const called = [c[1], c[2], ...c[3].split(',').filter((w) => !/^[A-Z\d]{1,3}$/.test(w.trim()) && LATIN.test(w))];
  for (const w of called) {
    const k = fold(w);
    if (k.length < (w === c[1] || w === c[2] ? 2 : 3) || k.length > 80 || /\d/.test(k)) continue;
    if (!names.has(k)) names.set(k, new Set());
    names.get(k).add(i);
  }
  const county = counties.get(`${c[8]}.${c[10]}.${c[11]}`) || '';
  return [Number(c[0]), oneLine(c[1], 80), Number(c[4]).toFixed(3), Number(c[5]).toFixed(3), c[8], c[10] === '00' ? '' : oneLine(c[10], 20), county, Number(c[14]) || 0].join('\t');
});
const byBytes = (a, b) => Buffer.compare(a[2], b[2]);
const index = [...names].map(([k, s]) => [k, [...s].map((n) => n.toString(36)).join(','), Buffer.from(`${k}\t`)]).sort(byBytes);

const townPart = Buffer.from(`${rows.join('\n')}\n`);
const namePart = Buffer.from(`${index.map(([k, s]) => `${k}\t${s}`).join('\n')}\n`);
const head = Buffer.from(`${JSON.stringify({ towns: rows.length, townBytes: townPart.length, names: index.length, countries, regions })}\n`);
const all = Buffer.concat([head, townPart, namePart]);
const packed = zlib.brotliCompressSync(all, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_LGWIN]: 24, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: all.length } });
const out = path.resolve(arg('--out') || path.join(ROOT, 'server'));
fs.writeFileSync(path.join(out, 'towns.br'), packed);
fs.writeFileSync(path.join(out, 'towns-LICENSE'), `server/towns.br is built by tools/build-towns.mjs from the GeoNames geographical database
(https://www.geonames.org/, files from ${BASE}/, read ${new Date().toISOString().slice(0, 10)}).

GeoNames is licensed under a Creative Commons Attribution 4.0 License:
https://creativecommons.org/licenses/by/4.0/
"The Data is provided "as is" without warranty or any representation of accuracy, timeliness or completeness."

Changed here: cut to inhabited towns${LEAST ? ` of ${LEAST} people or more` : ''}, their positions rounded to 3 decimals, and their other names cut to those in the
Latin alphabet; names are also kept in a folded form for searching.

The files read (sha256):
${shas.map((s) => `  ${s}`).join('\n')}
`);
console.log(`server/towns.br: ${rows.length} towns, ${index.length} names, ${all.length} bytes, ${packed.length} packed`);
