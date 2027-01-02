// The server's own town list (documentation/plans/plan-weather-places.md, steps 1 and 2): which town a typed place or address
// names, worked out on this machine, so nothing typed goes to any service. Made by tools/build-towns.mjs from GeoNames
// (geonames.org, CC BY 4.0; the notice is server/towns-LICENSE): every town of 500 people or more, with its other names in the
// Latin alphabet.
//
// It finds a town, never a street: an answer says "this is the town those words name" and nothing about whether the address in
// it is right or exists.
//
// server/towns.br, unpacked on first use (never on a server that shows no weather) into one Buffer and searched there by
// halves, so the list adds no objects to the heap: a line of JSON (the length of each part, the countries and the first-level
// regions with their names), the towns (one a line, by GeoNames id) and the names (one folded name a line, in byte order, with
// the lines of its towns).
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const FILE = path.join(__dirname, 'towns.br');
const CREDIT = 'Town names: GeoNames, CC BY 4.0';
const SAME_KM = 10; // two entries with one name this close are one town (the list has both a town and its municipality)
const KEY = /^geonames:(\d{1,10})$/;

// --- words -------------------------------------------------------------------------------------------------------------

const LETTERS = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', ł: 'l', ı: 'i', þ: 'th', ħ: 'h', ŋ: 'n', ə: 'e' };
// A name as it is compared: small letters with no accents, no apostrophes, single spaces; St for Saint, Mt for Mount, Ft for Fort.
// tools/build-towns.mjs folds the list with this same function.
function fold(text) {
  return String(text == null ? '' : text).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/[ßæœøđðłıþħŋə]/g, (c) => LETTERS[c])
    .replace(/['’‘ʻʼ`´.]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/^saint(?= )/, 'st').replace(/^mount(?= )/, 'mt').replace(/^fort(?= )/, 'ft');
}

// --- the list ----------------------------------------------------------------------------------------------------------

let list = null;
function load() {
  if (list) return list;
  const all = zlib.brotliDecompressSync(fs.readFileSync(FILE));
  const end = all.indexOf(10);
  const head = JSON.parse(all.toString('utf8', 0, end));
  const towns = all.subarray(end + 1, end + 1 + head.townBytes);
  const names = all.subarray(end + 1 + head.townBytes);
  const lines = (buf, count) => {
    const at = new Uint32Array(count + 1);
    for (let i = 0, p = 0; i < count; i += 1) { p = buf.indexOf(10, p) + 1; at[i + 1] = p; }
    return at;
  };
  // What a country or region is called -> the countries ("US") and regions ("US.IN") called that.
  const regions = new Map();
  const call = (word, code) => { const k = fold(word); if (!k) return; if (!regions.has(k)) regions.set(k, []); if (!regions.get(k).includes(code)) regions.get(k).push(code); };
  for (const [cc, words] of Object.entries(head.countries)) for (const w of [cc, ...words]) call(w, cc);
  for (const [code, words] of Object.entries(head.regions)) for (const w of words) call(w, code);
  list = { towns, townAt: lines(towns, head.towns), names, nameAt: lines(names, head.names), count: head.towns, nameCount: head.names, countries: head.countries, regionNames: head.regions, regions };
  return list;
}

function town(l, i) {
  const [id, name, lat, lon, country, region, county, people] = l.towns.toString('utf8', l.townAt[i], l.townAt[i + 1] - 1).split('\t');
  return { key: `geonames:${id}`, name, lat: Number(lat), lon: Number(lon), country, region: region ? `${country}.${region}` : '', county, people: Number(people) };
}

// Every town with this folded name, the most people first. Entries of one town count once, and a town that only has it as
// another (often a former) name counts only when no bigger town of its country has it ("Chicago" is not Willard, Ohio).
function named(key) {
  const l = load();
  const want = Buffer.from(`${key}\t`);
  let lo = 0;
  let hi = l.nameCount - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = l.names.compare(want, 0, want.length, l.nameAt[mid], Math.min(l.nameAt[mid] + want.length, l.nameAt[mid + 1]));
    if (c === 0) {
      const found = l.names.toString('latin1', l.nameAt[mid] + want.length, l.nameAt[mid + 1] - 1).split(',').map((n) => town(l, parseInt(n, 36)));
      found.sort((a, b) => b.people - a.people || (a.key < b.key ? -1 : 1));
      const out = [];
      for (const t of found) {
        if (out.some((o) => o.country === t.country && (km(o, t) <= SAME_KM || fold(t.name) !== key))) continue;
        out.push(t);
      }
      return out;
    }
    if (c < 0) lo = mid + 1; else hi = mid - 1;
  }
  return [];
}

// The town a confirmed key names ("geonames:4921402"), or null.
function byKey(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  if (!m) return null;
  const l = load();
  const id = Number(m[1]);
  let lo = 0;
  let hi = l.count - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const got = parseInt(l.towns.toString('latin1', l.townAt[mid], l.townAt[mid] + 11), 10);
    if (got === id) return town(l, mid);
    if (got < id) lo = mid + 1; else hi = mid - 1;
  }
  return null;
}

// The distance between two positions in kilometres.
function km(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// A town as a person reads it: "Highland, Lake County, Indiana"; elsewhere "Porto, Porto District, Portugal" without the
// repeat of its own name.
function label(t) {
  const l = load();
  const region = (l.regionNames[t.region] || [''])[0];
  const country = (l.countries[t.country] || [t.country])[0];
  const parts = t.country === 'US' ? [t.county, region] : [region, country];
  return [t.name, ...parts.filter((p, i) => p && fold(p) !== fold(t.name) && parts.indexOf(p) === i)].join(', ');
}
// Several towns, each told apart: where two read the same, the county goes in.
function labels(towns) {
  const plain = towns.map(label);
  return towns.map((t, i) => {
    if (!t.county || plain.filter((p) => p === plain[i]).length < 2 || t.country === 'US') return plain[i];
    const [first, ...rest] = plain[i].split(', ');
    return [first, t.county, ...rest].join(', ');
  });
}

// --- an address ----------------------------------------------------------------------------------------------------------

// Words people write for a stay or a stop that are also, somewhere, a town (Home, Washington; Beach, North Dakota). Standing
// alone they are not read as one; with a state or a country after them they are.
const PLAIN = new Set(['home', 'house', 'hotel', 'hostel', 'cabin', 'lodge', 'camp', 'beach', 'market', 'park', 'museum', 'airport', 'station', 'harbor', 'harbour', 'port', 'office', 'work', 'school',
  'university', 'downtown', 'center', 'centre', 'central', 'church', 'castle', 'hilton', 'marriott', 'hyatt', 'sheraton', 'westin', 'ritz', 'plaza', 'best', 'friends', 'family']);
const BIG = 100000; // people: a town this big with a region's name in that region's own country is meant as itself (Buenos Aires, Washington)

// One part of an address (between commas) without its postcode, or '' for a street part: one that starts or ends with a house
// number. `first`: nothing stands before it, so a short leading number is a house number.
function partName(part, first) {
  let s = part
    .replace(/\b\d{5}-\d{3,4}\b/g, ' ') // 46322-1234, 01310-100
    .replace(/\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/gi, ' ') // LS1 4AB
    .replace(/\b[A-Z]\d[A-Z] ?\d[A-Z]\d\b/gi, ' ') // M5V 2T6
    .replace(/^\d{4} ?[A-Z]{2}\b(?= )/, ' ') // 1012 AB Amsterdam
    .replace(/^(?:[A-Z]{1,2}-)?\d{5,6}\b/, ' ')
    .replace(/\b\d{5,6}$/, ' ');
  if (!first) s = s.replace(/^\s*(?:[A-Z]{1,2}-)?\d{4}\b|\b\d{4}\s*$/, ' ').replace(/^\s*\d{3} \d{2}(?= )/, ' ');
  return /\d/.test(s) ? '' : s.replace(/\s+/g, ' ').trim();
}

const inRegion = (t, code) => (code.includes('.') ? t.region === code : t.country === code);
const county = (s) => fold(s).replace(/ (county|parish|district|province|borough)$/, '');

// The towns these words can mean: { name (the part of the words that was matched), towns }, `towns` empty when none is known.
// The words are split at commas and read from the end: countries, regions and counties narrow what stands before them, and a part
// must be a whole town name ("Hotel Roma" is not Rome). The name of a country or region is not taken for a small town
// somewhere else that has it ("Italy" is not Italy, Texas; "Indiana, USA" is not Indiana, Pennsylvania).
function find(text) {
  const { regions } = load();
  const parts = [];
  String(text == null ? '' : text).replace(/\p{Cc}/gu, ' ').slice(0, 300).split(/[,;]/).map((p) => p.trim()).filter(Boolean).slice(-10).forEach((p, i) => {
    const said = partName(p, i === 0);
    const key = fold(said);
    if (key.length < 2) return;
    // "Highland IN", "Paris France": the region with no comma before it. It only narrows: "Hotel Singapore" is not Singapore.
    const words = said.split(' ');
    if (words.length > 1 && !regions.has(key) && !named(key).length) {
      for (const n of [3, 2, 1]) {
        const tail = fold(words.slice(-n).join(' '));
        if (words.length <= n || !regions.has(tail)) continue;
        parts.push({ said: words.slice(0, -n).join(' '), key: fold(words.slice(0, -n).join(' ')) }, { said: '', key: tail, narrows: true });
        return;
      }
    }
    parts.push({ said, key });
  });
  const codesOf = (i) => regions.get(parts[i].key) || [];

  // The towns part `i` names, narrowed by the parts after it.
  const narrowed = (i) => {
    let towns = named(parts[i].key);
    let settled = false; // a part after it was true of some
    let against = false; // a country or region after it was true of none
    const after = [];
    for (let j = i + 1; j < parts.length && towns.length; j += 1) {
      const codes = codesOf(j);
      const inside = towns.filter((t) => codes.some((c) => inRegion(t, c)) || (t.county && county(t.county) === county(parts[j].key)));
      if (inside.length) { towns = inside; settled = true; after.push(...codes); } else if (codes.length) {
        // Two letters may be a province's own ("Milano, MI, Italia"): against only when nothing else settles where it is.
        if (parts[j].key.length > 2) return [];
        against = true;
      }
    }
    if (against && !settled) return [];
    if (!settled && PLAIN.has(parts[i].key)) return [];
    const own = codesOf(i);
    if (!own.length) return towns;
    // It is a country's or a region's name too. Alone, it is a town only when a town of that very name is there (Luxembourg, Porto)
    // or a big one of that country has it (Buenos Aires, Washington); Kazakhstan, a village in Kazakhstan, is not.
    if (!settled) {
      const meant = (t) => own.some((c) => (t.country === c.slice(0, 2) && t.people >= BIG) || (inRegion(t, c) && fold(t.name) === parts[i].key && (c.includes('.') || t.people >= BIG / 5)));
      return towns.some(meant) ? towns : [];
    }
    if (towns.some((t) => own.some((c) => inRegion(t, c)))) return towns;
    return towns.filter((t) => t.people >= BIG || !after.some((r) => inRegion(t, r) && own.some((c) => c.startsWith(`${r}.`))));
  };
  const isRegion = (i) => codesOf(i).length > 0 || (i > 0 && named(parts[i - 1].key).some((t) => t.county && county(t.county) === county(parts[i].key)));
  const order = parts.map((p, i) => i).filter((i) => !parts[i].narrows);
  // Towns from the end back; then, when there is none, the parts that are also a region's name, from the start.
  for (const i of [...order.filter((n) => !isRegion(n)).reverse(), ...order.filter(isRegion)]) {
    const towns = narrowed(i);
    if (towns.length) return { name: parts[i].said, towns };
  }
  return { name: '', towns: [] };
}

module.exports = { find, byKey, named, label, labels, fold, km, load, CREDIT, SAME_KM, FILE };
