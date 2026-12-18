#!/usr/bin/env node
/*
 * check-research-open-link.mjs -- a saved link can be opened from its card (#1802): the card's site name is an anchor that opens
 * in a new tab with rel noopener, it gets its address only from cleanUrl (http and https), and the menu has "Open link".
 * Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8');
const html = read('research.html');
const js = read('research.js');
const lib = read('research-lib.js');

assert.match(html, /<a [^>]*data-slot="site"[^>]*>/, 'the site slot is an anchor');
const a = html.match(/<a [^>]*data-slot="site"[^>]*>/)[0];
assert.match(a, /target="_blank"/);
assert.match(a, /rel="noopener noreferrer"/);
assert.match(js, /cleanUrl\(it\.url\)/, 'the address goes through cleanUrl');
assert.match(js, /siteLink\.href = address/);
assert.match(js, /id: 'open-link', label: 'Open link'/, 'the menu has Open link');
assert.match(js, /window\.open\(address, '_blank', 'noopener,noreferrer'\)/);

assert.match(lib, /function cleanUrl/, 'the lib cleaner is the one used (http and https only; its cases are in check-research.mjs)');
console.log('check-research-open-link: OK');
