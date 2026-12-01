#!/usr/bin/env node
/*
 * check-wordpress-plugin.mjs -- the Booking Page WordPress plugin (integrations/wordpress/chameleon-booking/,
 * documentation/plans/plan-booking-pages.md, step 9), read as text, built, and run through `php` when it is installed.
 *   - The version in the plugin header equals readme.txt's stable tag, block.asset.php and tools/wordpress-plugin-version.json; the
 *     fingerprint of the files matches that json (a changed file needs a new version, as for modules; then run
 *     node tools/build-wordpress-plugin.mjs --update).
 *   - The header names: Booking Page, requires at least 5.8, GPL-2.0-or-later, a text domain; readme.txt has its sections.
 *   - The zip builds, twice the same, with the plugin folder as its top directory, and lists exactly the plugin's files.
 *   - The PHP, as text: no eval, no remote call, no file write, no request variable at all (nothing the browser sends is read; the
 *     settings are saved by WordPress's options.php with settings_fields' nonce), a capability check on the settings page, every echo
 *     goes through an esc_ function, the frame's values are escaped, no http: address is written, uninstall.php deletes the option.
 *   - The address rules: the token and host patterns are read out of the PHP source and tested with junk, http, javascript:, path
 *     tricks and the three accepted forms; with php installed the plugin's own parse function is run on the same cases.
 *   - `php -l` on every PHP file when php is installed; otherwise it says "php not installed: syntax not checked" and does not fail.
 * Not checked here: a real WordPress site, a real theme, the block editor.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { ROOT, SLUG, DIR, VERSION_FILE, pluginFiles, fingerprint, headerVersion, buildZip } from './build-wordpress-plugin.mjs';

let failed = 0;
let n = 0;
const ok = (c, m) => { n += 1; if (!c) { failed += 1; console.error('FAIL ' + m); } };
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1').replace(/^\s*#.*$/gm, '');

const main = read(`${SLUG}.php`);
const code = { main: noComments(main), uninstall: noComments(read('uninstall.php')), asset: noComments(read('block.asset.php')) };

// ---- versions ------------------------------------------------------------------------------------------------------------------
const version = headerVersion();
const rec = JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8'));
const readme = read('readme.txt');
ok(/^\d+\.\d+\.\d+$/.test(version), `the header has a version (${version})`);
ok((/^Stable tag:\s*(\S+)/m.exec(readme) || [])[1] === version, "readme.txt's stable tag equals the header's version");
ok(new RegExp(`^= ${version.replace(/\./g, '\\.')} =$`, 'm').test(readme), "readme.txt's changelog has this version");
ok((/'version'\s*=>\s*'([^']+)'/.exec(code.asset) || [])[1] === version, "block.asset.php's version equals the header's");
ok(rec.version === version, `tools/wordpress-plugin-version.json says ${rec.version}, the header says ${version}; run node tools/build-wordpress-plugin.mjs --update`);
const now = fingerprint();
if (rec.hash !== now) {
  console.error(`FAIL the plugin's files changed (${rec.hash} to ${now}); bump the version in the header, readme.txt and block.asset.php, then run node tools/build-wordpress-plugin.mjs --update`);
  failed += 1;
}
ok(/^\s*\*\s*Plugin Name:\s*Booking Page\s*$/m.test(main), 'the plugin is named Booking Page');
ok(/^\s*\*\s*Requires at least:\s*5\.8\s*$/m.test(main), 'requires at least 5.8');
ok(/^\s*\*\s*Requires PHP:\s*7\.4\s*$/m.test(main), 'requires PHP 7.4');
ok(/^\s*\*\s*License:\s*GPL-2\.0-or-later\s*$/m.test(main), 'licence GPL-2.0-or-later');
ok(/^\s*\*\s*Text Domain:\s*chameleon-booking\s*$/m.test(main), 'a text domain');
for (const s of ['== Description ==', '== Installation ==', '== Frequently Asked Questions ==', '== Changelog ==']) ok(readme.includes(s), `readme.txt has ${s}`);
ok(/refused box/.test(readme) && /Your website/.test(readme), 'the readme explains the refused box and "Your website"');
const block = JSON.parse(read('block.json'));
ok(block.name === 'chameleon-booking/booking-page' && block.editorScript === 'file:./block.js' && !block.render, 'block.json names the block and its editor script');
ok(/render_callback'\s*=>\s*'chameleon_booking_render'/.test(code.main), 'the block is drawn on the server by the shortcode\'s function');

// ---- the zip ---------------------------------------------------------------------------------------------------------------------
function listZip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    const size = buf.readUInt32LE(p + 24), nameLen = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const packed = buf.readUInt32LE(p + 20), dataAt = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    out.push([name, zlib.inflateRawSync(buf.subarray(dataAt, dataAt + packed)), size]);
    p += 46 + nameLen;
  }
  return out;
}
{
  const expected = pluginFiles().map(([f]) => `${SLUG}/${f}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-wp-'));
  const built = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-wordpress-plugin.mjs'), tmp], { encoding: 'utf8' });
  ok(built.status === 0, `the build tool runs${built.stderr ? ': ' + built.stderr : ''}`);
  const zipPath = path.join(tmp, `${SLUG}-${version}.zip`);
  ok(fs.existsSync(zipPath), `it writes ${SLUG}-${version}.zip into the folder it is given`);
  if (fs.existsSync(zipPath)) {
    const buf = fs.readFileSync(zipPath);
    ok(buf.equals(buildZip()), 'the same files give the same zip bytes');
    const entries = listZip(buf);
    ok(JSON.stringify(entries.map((e) => e[0])) === JSON.stringify(expected), `the zip lists exactly ${expected.join(', ')}`);
    ok(entries.every(([name, data, size]) => name.startsWith(`${SLUG}/`) && data.length === size), 'every file is inside the plugin folder and whole');
    const want = new Set(['chameleon-booking.php', 'readme.txt', 'uninstall.php', 'block.json', 'block.js', 'block.asset.php']);
    ok(expected.length === want.size && expected.every((f) => want.has(f.slice(SLUG.length + 1))), 'the plugin holds only its six files');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---- the PHP, as text -----------------------------------------------------------------------------------------------------------
for (const [label, src] of Object.entries(code)) {
  ok(!/\beval\s*\(|\bassert\s*\(|\bcreate_function\b|\bpreg_replace\s*\(\s*['"][^'"]*\/e['"]/.test(src), `${label}: no eval`);
  ok(!/\bwp_remote_|\bwp_safe_remote_|\bcurl_|\bfile_get_contents\b|\bfsockopen\b|\bstream_context_create\b|\bwp_http_|\bWP_Http\b|\bhttp_request\b/.test(src), `${label}: no remote call`);
  ok(!/\bfopen\b|\bfile_put_contents\b|\bfwrite\b|\bunlink\b|\bmkdir\b|\brename\b|\bcopy\s*\(|\bwp_mkdir_p\b|\bWP_Filesystem\b|\bwp_handle_upload\b|\bmove_uploaded_file\b|\bsystem\s*\(|\bexec\s*\(|\bshell_exec\b|\bpassthru\b|\bproc_open\b|\bpopen\b|`/.test(src), `${label}: no file write, no command`);
  ok(!/\$_(REQUEST|GET|POST|SERVER|COOKIE|FILES|ENV)\b|\$GLOBALS\s*\[\s*['"]_/.test(src), `${label}: reads no request variable`);
  ok(!/http:\/\//.test(src), `${label}: writes no http: address`);
}
ok(/current_user_can\(\s*'manage_options'\s*\)/.test(code.main) && /add_options_page\([^;]*'manage_options'/.test(code.main), 'the settings page needs manage_options, in the menu and when drawn');
ok(/settings_fields\(\s*'chameleon_booking'\s*\)/.test(code.main) && /register_setting\(/.test(code.main) && /action="options\.php"/.test(main), 'the settings save through options.php with settings_fields (its nonce)');
ok(/esc_url_raw\(/.test(code.main) && /sanitize_text_field\(/.test(code.main), 'the setting is sanitised with sanitize_text_field and esc_url_raw');
ok(/delete_option\(\s*'chameleon_booking_server'\s*\)/.test(code.uninstall) && /WP_UNINSTALL_PLUGIN/.test(code.uninstall), 'uninstall.php removes the option');
ok(/define\(\s*'CHAMELEON_BOOKING_OPTION',\s*'chameleon_booking_server'/.test(main), 'the option is the one uninstall.php removes');
ok(/defined\(\s*'ABSPATH'\s*\)/.test(code.main), 'the main file exits when not run by WordPress');
{
  const echoes = [...code.main.matchAll(/\b(echo|print)\b\s*([^;]*?)\s*(?:;|\?>)/g)].map((m) => m[2]);
  ok(echoes.length >= 8, `found the echoes (${echoes.length})`);
  for (const e of echoes) ok(/^(esc_html__|esc_html|esc_attr|esc_url|esc_html_e|wp_kses_post)\(/.test(e) && !/\)\s*\.\s*\$/.test(e), `echo goes through an esc_ function: ${e.slice(0, 60)}`);
  ok(!/\b(printf|print_r|var_dump|vprintf)\b/.test(code.main.replace(/\bsprintf\b/g, '')), 'no printf, print_r or var_dump');
  const frame = /sprintf\(\s*'<iframe[\s\S]*?\n\s*\);/.exec(code.main);
  ok(!!frame, 'the frame is one sprintf');
  if (frame) {
    const args = frame[0].split('\n').slice(2, -1).map((l) => l.trim()).filter(Boolean);
    ok(args.length === 3 && args.every((l) => /^(esc_url|esc_attr__|esc_attr|esc_html__|\(int\))/.test(l)), 'each value in the frame is escaped or an integer');
    ok(/title="%2\$s"/.test(frame[0]) && /loading="lazy"/.test(frame[0]) && /border:0;width:100%%;min-height:%3\$dpx/.test(frame[0]), 'the frame has its title, lazy loading and style');
    ok(/esc_url\(\s*\$src,\s*array\(\s*'https'\s*\)\s*\)/.test(frame[0]), 'the frame address is only ever https');
  }
  const tag = /function chameleon_booking_script_tag[\s\S]*?\n}/.exec(code.main);
  ok(!!tag && /esc_attr\(/.test(tag[0]), 'the script tag\'s data-origin is escaped');
  ok(/wp_enqueue_script\(/.test(code.main) && /'strategy'\s*=>\s*'async'/.test(code.main) && /'\/embed\.js'/.test(code.main), 'embed.js is enqueued through wp_enqueue_script, async');
  const rendered = /return '<p>' \. (esc_html__\(.*?\)) \. '<\/p>';/.exec(code.main);
  ok(!!rendered, 'the editor message is escaped');
  ok(code.main.split('\n').filter((l) => /return '</.test(l) && /\$/.test(l)).length === 0, 'no variable is joined into returned html');
}

// ---- the address rules ---------------------------------------------------------------------------------------------------------
const def = (name) => { const m = new RegExp(`define\\(\\s*'${name}',\\s*'((?:[^'\\\\]|\\\\.)*)'`).exec(main); return m ? m[1].replace(/\\'/g, "'") : ''; };
const TOKEN = def('CHAMELEON_BOOKING_TOKEN');
const HOST = def('CHAMELEON_BOOKING_HOST');
ok(TOKEN === '[A-Za-z0-9_-]{43}', 'the token pattern is the product\'s (server/share-links.js TOKEN_RE)');
const shareRe = fs.readFileSync(path.join(ROOT, 'server', 'share-links.js'), 'utf8');
ok(shareRe.includes(`const TOKEN_RE = /^${TOKEN}$/;`), 'and it is the same text as TOKEN_RE there');
ok(HOST.length > 20, 'host pattern read');
ok(main.includes("'~^(https://[^/?#\\s]+)/(?:shared|embed)/(' . CHAMELEON_BOOKING_TOKEN . ')/?$~iD'") && main.includes("'~^https://' . CHAMELEON_BOOKING_HOST . '$~D'") && main.includes("'~^' . CHAMELEON_BOOKING_TOKEN . '$~D'"), 'the three patterns are anchored and end at the very end (the D flag)');
const tok = 'Ab0_-'.repeat(8) + 'xyz'; // 43
ok(tok.length === 43, 'test token is 43 long');
const host = new RegExp('^https://' + HOST + '$');
const origin = (s) => { s = String(s).trim().toLowerCase().replace(/\/+$/, ''); const m = /:([0-9]+)$/.exec(s); return host.test(s) && s.length <= 270 && !(m && +m[1] > 65535) ? s : ''; };
const parse = (a, server = '') => {
  a = a.trim();
  let m = new RegExp(`^(https://[^/?#\\s]+)/(?:shared|embed)/(${TOKEN})/?$`, 'i').exec(a);
  if (m) { const o = origin(m[1]); return o ? [o, m[2]] : null; }
  if (new RegExp(`^${TOKEN}$`).test(a)) { const o = origin(server); return o ? [o, a] : null; }
  return null;
};
const good = [
  [`https://meet.example.com/shared/${tok}`, '', ['https://meet.example.com', tok]],
  [`https://meet.example.com/embed/${tok}`, '', ['https://meet.example.com', tok]],
  [`  https://Meet.Example.com:8443/shared/${tok}/ `, '', ['https://meet.example.com:8443', tok]],
  [tok, 'https://meet.example.com', ['https://meet.example.com', tok]],
  [tok, 'https://meet.example.com/', ['https://meet.example.com', tok]],
];
const bad = [
  [`http://meet.example.com/shared/${tok}`, ''], [`javascript:alert(1)//shared/${tok}`, ''], [`//meet.example.com/shared/${tok}`, ''],
  [`https://meet.example.com/shared/${tok}x`, ''], [`https://meet.example.com/shared/${tok.slice(1)}`, ''], [`https://meet.example.com/shared/${tok}/extra`, ''],
  [`https://meet.example.com/other/${tok}`, ''], [`https://meet.example.com/../shared/${tok}`, ''], [`https://meet.example.com/shared/../${tok}`, ''],
  [`https://meet.example.com/shared/${tok}?x=1`, ''], [`https://meet.example.com/shared/${tok}#x`, ''],
  [`https://user@meet.example.com/shared/${tok}`, ''], [`https://meet.example.com:0/shared/${tok}`, ''], [`https://meet.example.com:99999/shared/${tok}`, ''],
  [`https://meet.example.com:080/shared/${tok}`, ''], [`https://-a.example.com/shared/${tok}`, ''], [`https://a..com/shared/${tok}`, ''],
  [`https://meet.example.com"onload="x/shared/${tok}`, ''], [`https://meet.example.com'><script>/shared/${tok}`, ''], [`https://[::1]/shared/${tok}`, ''],
  [`ftp://meet.example.com/shared/${tok}`, ''], [`data:text/html,<script>/shared/${tok}`, ''], [`https://a.com\\@b.com/shared/${tok}`, ''],
  [tok, ''], [tok, 'http://meet.example.com'], [tok, 'javascript:alert(1)'], [tok, 'https://meet.example.com/path'], [tok, 'https://meet.example.com:70000'],
  [tok, 'meet.example.com'], [`${tok.slice(0, 42)}!`, 'https://meet.example.com'], ['', 'https://meet.example.com'],
  [`<script>`, 'https://meet.example.com'], ['https://meet.example.com', ''], [`https://meet.example.com/`, ''],
];
for (const [a, s, want] of good) ok(JSON.stringify(parse(a, s)) === JSON.stringify(want), `accepted: ${a.trim()} ${s}`);
for (const [a, s] of bad) ok(parse(a, s) === null, `refused: ${JSON.stringify(a)} ${s}`);

// ---- php, when it is installed -----------------------------------------------------------------------------------------------------
const phpv = spawnSync('php', ['-v'], { encoding: 'utf8' });
if (phpv.error || phpv.status !== 0) {
  console.log('check-wordpress-plugin: php not installed: syntax not checked (and the plugin\'s own parse function was not run)');
} else {
  for (const [f] of pluginFiles()) {
    if (!f.endsWith('.php')) continue;
    const r = spawnSync('php', ['-l', path.join(DIR, f)], { encoding: 'utf8' });
    ok(r.status === 0, `php -l ${f}${r.status ? ': ' + r.stdout + r.stderr : ''}`);
  }
  // The plugin's own functions on the same cases, with WordPress's few functions stood in for.
  const cases = [...good.map(([a, s]) => [a, s]), ...bad.filter(([a]) => !a.includes('\n'))];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-wp-php-'));
  const stub = path.join(tmp, 'run.php');
  fs.writeFileSync(stub, `<?php
define('ABSPATH', '/');
function add_shortcode(...$a) {} function add_filter(...$a) {} function add_action(...$a) {}
function get_option($k, $d = '') { return $d; }
require ${JSON.stringify(path.join(DIR, `${SLUG}.php`))};
$cases = json_decode(file_get_contents($argv[1]), true);
$out = array();
foreach ($cases as $c) { $out[] = chameleon_booking_parse($c[0], $c[1]); }
echo json_encode($out);
`);
  const input = path.join(tmp, 'cases.json');
  fs.writeFileSync(input, JSON.stringify(cases));
  const r = spawnSync('php', [stub, input], { encoding: 'utf8' });
  ok(r.status === 0, `php runs the plugin's parse function${r.status ? ': ' + r.stderr + r.stdout : ''}`);
  if (r.status === 0) {
    const got = JSON.parse(r.stdout);
    cases.forEach(([a, s], i) => ok(JSON.stringify(got[i]) === JSON.stringify(parse(a, s)), `php and the test agree on ${JSON.stringify(a)} ${s}: ${JSON.stringify(got[i])}`));
  }
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failed) { console.error(`check-wordpress-plugin: ${failed} failed`); process.exit(1); }
console.log(`check-wordpress-plugin: OK (${n} checks, version ${version})`);
