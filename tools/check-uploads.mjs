#!/usr/bin/env node
/*
 * check-uploads.mjs -- run what the server does to an uploaded picture (server/image-clean.js) and the store for uploaded files
 * (server/module-uploads.js) on their own, with pictures built by hand: the position and hidden data go, the orientation stays,
 * a file that is not a picture is refused, and limits and removal hold.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { exifTiff, jpeg, png, webp, progressive, repeated, withProfile, PROFILE, TINY_PARTS } from './lib/photo-makers.mjs';

const require = createRequire(import.meta.url);
const { cleanImage, inspectHead, readTiff, MAX_PARTS } = require('../server/image-clean.js');
const { ModuleUploads } = require('../server/module-uploads.js');
const ALL_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
// Run as `--memory <case> <how many parts>` in a process of its own: how far the check of one picture, as an upload's is run (in
// its worker), takes the process's memory above what it held with the picture in hand, in MB.
if (process.argv[2] === '--memory') {
  const { createScanner } = require('../server/vault-scan.js');
  const [head, part, tail] = TINY_PARTS[process.argv[3]];
  const made = repeated(head, part, tail, 20 * 1024 * 1024, Number(process.argv[4]) || Infinity);
  const picture = new Uint8Array(made.buffer, made.byteOffset, made.length);
  const scanner = createScanner({ seconds: 20 });
  const before = process.memoryUsage().rss;
  const r = await scanner.scan({ picture, allowed: ALL_TYPES, keepPosition: false });
  console.log(JSON.stringify({ grew: Math.round(process.resourceUsage().maxRSS / 1024 - before / 1048576), refused: r.refuse ? r.refuse.message || r.refuse.reason : null, size: made.length }));
  process.exit(0);
}
let n = 0;
const test = (name, fn) => { fn(); n += 1; };

const W = { space: 'space', environment: 'environment', module: 'module' };
const ALL = ['image/jpeg', 'image/png', 'image/webp'];

test('EXIF facts are read', () => {
  const f = readTiff(exifTiff());
  assert.equal(f.camera, 'Acme');
  assert.equal(f.taken, '2026-09-21T14:30:05');
  assert.equal(f.orientation, 6);
  assert.deepEqual(f.position, { lat: 52.5, lng: 13.4 });
});

test('a JPEG loses its position and hidden data, and keeps its orientation', () => {
  const r = cleanImage(jpeg(), ALL, false);
  assert.equal(r.type, 'image/jpeg');
  assert.equal(r.hasPosition, true);
  assert.equal(r.position, null);
  assert.equal(r.taken, '2026-09-21T14:30:05');
  assert.equal(r.camera, 'Acme');
  const text = r.bytes.toString('latin1');
  for (const gone of ['secret comment', 'Photoshop', 'xmp', 'Acme', '2026:09']) assert.ok(!text.includes(gone), gone);
  const again = cleanImage(r.bytes, ALL, false);
  assert.equal(again.hasPosition, false);
  assert.equal(readTiff(r.bytes.subarray(r.bytes.indexOf(Buffer.from('MM')))).orientation, 6);
  assert.ok(r.bytes.subarray(-4).equals(Buffer.from([0x12, 0x34, 0xff, 0xd9])));
});

test('the start of a picture says what it carries', () => {
  const i = inspectHead(jpeg().subarray(0, 300));
  assert.deepEqual({ ...i }, { type: 'image/jpeg', taken: '2026-09-21T14:30:05', camera: 'Acme', hasPosition: true, position: { lat: 52.5, lng: 13.4 } });
  assert.equal(inspectHead(jpeg({ exif: false })).hasPosition, false);
  assert.equal(inspectHead(Buffer.from('nope nope nope')).type, null);
  assert.equal(inspectHead(png()).hasPosition, false);
});

test('a JPEG keeps its position only when the person chose to', () => {
  const r = cleanImage(jpeg(), ALL, true);
  assert.deepEqual(r.position, { lat: 52.5, lng: 13.4 });
  assert.equal(cleanImage(r.bytes, ALL, true).hasPosition, true);
  assert.ok(!r.bytes.toString('latin1').includes('secret comment'));
});

test('a PNG and a WebP lose what rides along', () => {
  const p = cleanImage(png(), ALL, false);
  assert.equal(p.type, 'image/png');
  assert.ok(!p.bytes.toString('latin1').includes('hidden') && !p.bytes.includes(Buffer.from('eXIf')));
  const w = cleanImage(webp(), ALL, false);
  assert.equal(w.type, 'image/webp');
  const wt = w.bytes.toString('latin1');
  assert.ok(!wt.includes('EXIF') && !wt.includes('XMP '));
  assert.equal(w.bytes.readUInt32LE(4), w.bytes.length - 8);
  assert.equal(w.bytes[20] & 0x2c, 0); // the flags for ICC, EXIF and XMP are cleared
});

test('a turned PNG or WebP stays upright, and nothing else of its EXIF is kept', () => {
  for (const [name, bytes] of [['png', png(1, 1, exifTiff())], ['webp', webp(exifTiff())]]) {
    const r = cleanImage(bytes, ALL, false);
    const at = r.bytes.indexOf(Buffer.from('MM\0*'));
    assert.ok(at > 0, `${name}: the turn is kept`);
    assert.deepEqual({ ...readTiff(r.bytes.subarray(at)) }, { orientation: 6 }, name);
    assert.ok(!r.bytes.toString('latin1').includes('Acme'), name);
    assert.ok(cleanImage(r.bytes, ALL, false).bytes.equals(r.bytes), `${name}: cleaning it again changes nothing`);
  }
  const w = cleanImage(webp(exifTiff()), ALL, false).bytes;
  assert.equal(w[20] & 0x2c, 0x08, 'the flag says it has EXIF, and no more');
  assert.equal(w.readUInt32LE(4), w.length - 8);
  const p = cleanImage(png(1, 1, exifTiff()), ALL, false).bytes;
  const c = p.indexOf(Buffer.from('eXIf'));
  const len = p.readUInt32BE(c - 4);
  assert.equal(p.readUInt32BE(c + 4 + len), require('node:zlib').crc32(p.subarray(c, c + 4 + len)), 'the chunk has its checksum');
});

test('a JPEG of several scans is kept whole, and nothing between them or after its end rides along', () => {
  const r = cleanImage(progressive(), ALL, false).bytes;
  const text = r.toString('latin1');
  for (const gone of ['hidden between scans', 'ftypmp42', 'Exif', 'Acme', 'JFIF']) assert.ok(!text.includes(gone), gone);
  assert.ok(r.includes(Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xc4])), 'the first scan, whole, then what the next one needs');
  assert.ok(r.subarray(-4).equals(Buffer.from([0x78, 0x9a, 0xff, 0xd9])), 'the second scan, then the end');
  // One cut off in its picture data is still a picture, as a browser shows it.
  const cut = cleanImage(progressive().subarray(0, 105), ALL, false).bytes;
  assert.ok(cut.subarray(-2).equals(Buffer.from([0xff, 0xd9])));
});

test('a colour profile is kept, and nothing beside it', () => {
  for (const [type, bytes] of withProfile()) {
    const r = cleanImage(bytes, ALL, false);
    assert.equal(r.type, type);
    assert.ok(r.bytes.includes(PROFILE), `${type}: the profile`);
    for (const gone of ['hidden', 'MPF', 'Acme', 'secret', 'XMP ']) assert.ok(!r.bytes.toString('latin1').includes(gone), `${type}: ${gone}`);
    if (type === 'image/webp') {
      assert.equal(r.bytes[20] & 0x2c, 0x28, 'the flags name the profile and the turn, not XMP');
      assert.equal(r.bytes.readUInt32LE(4), r.bytes.length - 8);
    }
    assert.ok(cleanImage(r.bytes, ALL, false).bytes.equals(r.bytes), `${type}: cleaning it again changes nothing`);
  }
});

test('a picture of very many tiny parts takes no more memory than a picture, and too many are refused', () => {
  const run = (name, times) => {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--memory', name, String(times)], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    return JSON.parse(r.stdout);
  };
  for (const name of Object.keys(TINY_PARTS)) {
    const full = run(name, 0); // 20 MB of them
    assert.match(String(full.refused), /too many parts/, name);
    assert.ok(full.grew < 100, `${name}, ${full.size} bytes: ${full.grew} MB`);
    const most = run(name, MAX_PARTS / 2 - 5); // as many as are taken
    assert.equal(most.refused, null, name);
    assert.ok(most.grew < 100, `${name}, as many as are taken: ${most.grew} MB`);
  }
  // What is handed on is a buffer of its own size: nothing larger is held behind it.
  const small = cleanImage(Buffer.concat([jpeg(), Buffer.alloc(1024 * 1024)]), ALL, false).bytes;
  assert.ok(small.length < 400 && small.buffer.byteLength === small.length);
});

test('what is not a whole picture of an allowed type is refused', () => {
  assert.throws(() => cleanImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'), ALL, false), /not accepted/);
  assert.throws(() => cleanImage(Buffer.from('GIF89a' + 'x'.repeat(40)), ALL, false), /not accepted/);
  assert.throws(() => cleanImage(png(), ['image/jpeg'], false), /not accepted/);
  assert.throws(() => cleanImage(jpeg().subarray(0, 40), ALL, false), /whole/);
  assert.throws(() => cleanImage(png().subarray(0, 60), ALL, false), /whole/);
});

test('the store: per scope, limits, thumbnails and removal', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uploads-'));
  const u = new ModuleUploads(dir);
  const rule = { types: ALL, maxBytes: 5000, maxFiles: 2 };
  const a = u.put('research', 'space:abcd1234', rule, { bytes: jpeg(), name: 'a\n.jpg', by: 'u1', keepPosition: false });
  assert.equal(a.name, 'a .jpg');
  assert.equal(a.position, null);
  assert.equal(a.hasPosition, true);
  assert.equal(u.list('research', 'space:abcd1234').length, 1);
  assert.equal(u.list('research', 'space:other123').length, 0);
  assert.equal(u.list('research', 'person:u1u1u1').length, 0);
  assert.equal(u.read('research', 'space:abcd1234', a.id, false).type, 'image/jpeg');
  assert.equal(u.read('research', 'space:other123', a.id, false), null); // another space cannot reach it
  assert.equal(u.read('research', 'space:abcd1234', a.id, true), null);
  u.putThumb('research', 'space:abcd1234', rule, a.id, jpeg({ exif: false, extra: false }));
  assert.equal(u.read('research', 'space:abcd1234', a.id, true).type, 'image/jpeg');
  assert.throws(() => u.put('research', 'space:abcd1234', { ...rule, maxBytes: 100 }, { bytes: jpeg(), by: 'u1' }), /over the limit/);
  u.put('research', 'space:abcd1234', rule, { bytes: png(), by: 'u2' });
  assert.throws(() => u.put('research', 'space:abcd1234', rule, { bytes: png(), by: 'u2', words: W }), /Error: This space already keeps the most files this module may keep \(2\)\.$/);
  assert.throws(() => u.put('research', 'space:abcd1234', rule, { bytes: png(), by: 'u2', words: { ...W, space: 'trip' } }), /Error: This trip already keeps/);
  assert.throws(() => u.put('research', 'person:u1u1u1', { ...rule, maxFiles: 0 }, { bytes: png(), by: 'u2', words: W }), /Error: You already keep the most files/);
  assert.throws(() => u.put('research', 'space:abcd1234', rule, { bytes: png(), by: 'u2' }), /the words from the route are missing/);
  assert.throws(() => u.put('research', 'space:../x', rule, { bytes: png(), by: 'u2' }), /bad scope/);
  assert.equal(u.read('research', 'space:abcd1234', '../../etc/passwd', false), null);
  assert.ok(u.usage('research').bytes > 0);
  assert.equal(u.remove('research', 'space:abcd1234', a.id), true);
  assert.equal(u.list('research', 'space:abcd1234').length, 1);
  assert.equal(u.remove('research', 'space:abcd1234', a.id), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('pixel limit: by the header, before anything is decoded', () => {
  const { MAX_PIXELS } = require('../server/vault-types.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uploads-'));
  const u = new ModuleUploads(dir);
  const rule = { types: ALL, maxBytes: 5000, maxFiles: 50 };
  const sentence = /Error: That picture is too large to show\.$/;
  // Tiny files whose headers claim huge sizes (nothing is allocated for the picture itself).
  assert.throws(() => u.put('research', 'space:abcd1234', rule, { bytes: png(30000, 30000), by: 'u1' }), sentence);
  assert.throws(() => u.put('research', 'space:abcd1234', rule, { bytes: png(12000, 12000), by: 'u1' }), sentence);
  assert.throws(() => u.put('research', 'space:abcd1234', rule, { bytes: png(10001, 10000), by: 'u1' }), sentence);
  assert.equal(u.list('research', 'space:abcd1234').length, 0);
  const small = u.put('research', 'space:abcd1234', rule, { bytes: png(1, 1), by: 'u1' });
  assert.throws(() => u.putThumb('research', 'space:abcd1234', rule, small.id, png(30000, 30000)), sentence);
  assert.equal(u.read('research', 'space:abcd1234', small.id, true), null);
  // Just under the limit, and ordinary pictures of each type, are kept.
  assert.equal(MAX_PIXELS, 100000000);
  u.put('research', 'space:abcd1234', rule, { bytes: png(10000, 10000), by: 'u1' });
  u.put('research', 'space:abcd1234', rule, { bytes: jpeg(), by: 'u1' });
  u.put('research', 'space:abcd1234', rule, { bytes: webp(), by: 'u1' });
  fs.rmSync(dir, { recursive: true, force: true });
});

console.log(`check-uploads: ${n} groups OK`);
