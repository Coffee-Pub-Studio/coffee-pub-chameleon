#!/usr/bin/env node
/*
 * check-calendar-dayscroll.mjs -- the Day view opens at its first hour once per day (#336). A frame with no height yet cannot scroll, so
 * the day must not be marked as opened until it did (else it stays at midnight for good); after it, a redraw keeps the place and
 * never scrolls again.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../src/calendar.js', import.meta.url), 'utf8');
const at = src.indexOf('function scrollDay() {');
assert.ok(at > 0, 'scrollDay exists');
const body = src.slice(at, src.indexOf('\n  }\n', at));
const guard = body.indexOf('!body.clientHeight');
const mark = body.indexOf('scrolledFor = k;');
assert.ok(guard > 0 && mark > guard, 'a frame with no height returns before the day is marked as opened');
assert.match(body, /if \(scrolledFor === k\) return;/, 'a day already opened is not scrolled again');
const render = src.slice(src.indexOf('function render() {'));
assert.match(render, /const keep = \$\('body'\)\.scrollTop;[\s\S]{0,200}if \(scrolledFor === ymd\(anchor\)\) \$\('body'\)\.scrollTop = keep;\n\s+else scrollDay\(\);/, 'a redraw of the same day keeps the place');
console.log('check-calendar-dayscroll: OK');
