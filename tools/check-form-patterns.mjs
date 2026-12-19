#!/usr/bin/env node
/*
 * check-form-patterns.mjs -- every form `pattern` attribute in the product compiles the way a browser compiles it (GitHub #25).
 * A browser wraps the attribute as ^(?:pattern)$ and compiles it with the v flag, where a bare "-" at the end of a class
 * ([a-z0-9-]) or an unescaped ( ) [ ] { } | / - inside one is a syntax error, and the field then accepts anything.
 * Reads the pages (public/*.html), the pages' scripts and templates (public/*.js, public/parts, public/sdk/*.js) and every bundled
 * module's own html and scripts for pattern="..." in markup and setAttribute('pattern', '...') calls, and compiles each.
 * Vendored and minified files are not read. Server-side checks (a JSON schema's `pattern`) are not browser patterns and are not read.
 * No server, no network.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIR = new Set(['node_modules', 'vendor', 'vendored', 'pdfjs', 'test', '.wiki-build']);

const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walk(path.join(dir, e.name), out); continue; }
    if (/\.(html|js|mjs)$/.test(e.name) && !/\.min\./.test(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
};

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const compiles = (p) => { try { new RegExp(`^(?:${p})$`, 'v'); return null; } catch (e) { return e.message; } };

// Every pattern written in a file's text: pattern="..." / pattern='...' and setAttribute('pattern', '...').
export function patternsIn(text) {
  const found = [];
  for (const m of text.matchAll(/\bpattern=(?:"([^"]*)"|'([^']*)')/g)) found.push(decode(m[1] ?? m[2]));
  for (const m of text.matchAll(/setAttribute\(\s*(['"])pattern\1\s*,\s*(['"])((?:\\.|(?!\2).)*)\2/g)) found.push(m[3].replace(/\\(['"\\])/g, '$1'));
  return found.filter((p) => !p.includes('${'));
}

let n = 0;
let failed = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); } };

test('the check itself: it reads a pattern and tells a v-flag failure from a good one', () => {
  assert.deepEqual(patternsIn('<input pattern="[a-z0-9\\-]+"> <input pattern=\'[0-9]{6}\'>'), ['[a-z0-9\\-]+', '[0-9]{6}']);
  assert.deepEqual(patternsIn(`el.setAttribute('pattern', '[a-z]+')`), ['[a-z]+']);
  assert.ok(compiles('[a-z0-9-]+'), 'a trailing - in a class fails under v');
  assert.ok(compiles('[a-z(]'), 'an unescaped ( in a class fails under v');
  assert.equal(compiles('[a-z0-9\\-]+'), null);
});

const files = [...walk(path.join(ROOT, 'public')), ...walk(path.join(ROOT, 'modules'))];
let seen = 0;
for (const file of files) {
  const rel = path.relative(ROOT, file);
  for (const p of patternsIn(fs.readFileSync(file, 'utf8'))) {
    seen += 1;
    test(`${rel}: pattern ${JSON.stringify(p)} compiles with the v flag`, () => {
      const why = compiles(p);
      assert.equal(why, null, `${rel}: pattern "${p}" does not compile with the v flag (${why}); a browser would ignore it`);
    });
  }
}
test('the product has form patterns to read (the scan is not blind)', () => assert.ok(seen >= 4, `only ${seen} found`));

if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log(`check-form-patterns: ${n} ok (${seen} patterns in ${files.length} files)`);
