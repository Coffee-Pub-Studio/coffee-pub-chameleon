#!/usr/bin/env node
/*
 * build-wordpress-plugin.mjs -- build the Booking Page WordPress plugin's zip (documentation/plans/plan-booking-pages.md, step 9).
 *
 *   node tools/build-wordpress-plugin.mjs [dist folder]      writes <dist>/chameleon-booking-<version>.zip (default tools/.wp-build/)
 *   node tools/build-wordpress-plugin.mjs --update            records the version and fingerprint in tools/wordpress-plugin-version.json
 *
 * The plugin is not a module and never runs on this server; the zip goes on a GitHub release. The plugin folder is the zip's top
 * directory; files are in name order and carry no time, so the same files give the same zip. The version is in the plugin header,
 * in readme.txt's stable tag and in tools/wordpress-plugin-version.json (tools/check-wordpress-plugin.mjs fails when they differ).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { zipFiles } = createRequire(import.meta.url)('../server/module-build.js');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SLUG = 'chameleon-booking';
export const DIR = path.join(ROOT, 'integrations', 'wordpress', SLUG);
export const VERSION_FILE = path.join(ROOT, 'tools', 'wordpress-plugin-version.json');

// Every file of the plugin folder, in name order, as text-normalised bytes (LF, as git stores them).
export function pluginFiles(dir = DIR) {
  const out = [];
  const walk = (rel) => {
    for (const name of fs.readdirSync(path.join(dir, rel)).sort()) {
      const r = rel ? `${rel}/${name}` : name;
      if (fs.statSync(path.join(dir, r)).isDirectory()) walk(r);
      else out.push([r, Buffer.from(fs.readFileSync(path.join(dir, r)).toString('utf8').replace(/\r\n/g, '\n'))]);
    }
  };
  walk('');
  return out;
}
export const fingerprint = (files = pluginFiles()) => {
  const h = crypto.createHash('sha256');
  for (const [name, data] of files) h.update(name).update('\0').update(data);
  return h.digest('hex').slice(0, 16);
};
export const headerVersion = (dir = DIR) => (/^\s*\*\s*Version:\s*(\S+)/m.exec(fs.readFileSync(path.join(dir, `${SLUG}.php`), 'utf8')) || [])[1] || '';
export const buildZip = (dir = DIR) => zipFiles(pluginFiles(dir).map(([name, data]) => [`${SLUG}/${name}`, data]));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  if (arg === '--update') {
    fs.writeFileSync(VERSION_FILE, JSON.stringify({ version: headerVersion(), hash: fingerprint() }, null, 2) + '\n');
    console.log(`build-wordpress-plugin: recorded ${headerVersion()}`);
  } else {
    const outDir = path.resolve(arg || path.join(ROOT, 'tools', '.wp-build'));
    fs.mkdirSync(outDir, { recursive: true });
    const out = path.join(outDir, `${SLUG}-${headerVersion()}.zip`);
    fs.writeFileSync(out, buildZip());
    console.log(`built ${path.relative(process.cwd(), out)} (${pluginFiles().length} files, ${fs.statSync(out).size} bytes)`);
  }
}
