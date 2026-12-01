// Builds a module's zip from its source folder (modules/<id>/): module.json plus src/<id>.html,
// .css and .js, with the CSS and JS inlined into the HTML (a module page loads nothing else; see
// documentation/api/api-module-sdk.md). Used by tools/build-module.mjs to write a zip to upload,
// and by the server to install or update a module that ships with the app without uploading one.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// A small zip writer: deflate, no extras.
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zipFiles(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nameBuf = Buffer.from(name);
    const packed = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, packed);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(8, 10);
    head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(packed.length, 20);
    head.writeUInt32LE(data.length, 24);
    head.writeUInt16LE(nameBuf.length, 28);
    head.writeUInt32LE(offset, 42);
    central.push(head, nameBuf);
    offset += local.length + nameBuf.length + packed.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralBuf, end]);
}

// A module's library as its page carries it (and as the server's action runner loads it, server/module-actions.js, so the
// page and the server run one copy of each rule): { js, css } for `owner` (the module's id, or a page of its own,
// src/<id>-<part>.html) from the source folder `dir`.
// Code more than one of the module's pages shares can live in src/<id>-lib.js, put where the page's script has
// `/*__LIB__*/`. Function replacements throughout, so "$&" and friends in the code are not treated as patterns.
// (or several: src/<id>-lib.js first, then src/<id>-lib-*.js in name order). A page of its own (src/<id>-<part>.html, see
// below) carries its own library the same way, from src/<id>-<part>-lib.js and src/<id>-<part>-lib-*.js, never the module's.
// Plain data a library carries (src/<id>-lib-<name>.json) goes in first as `const LIB_<NAME> = <json>;` (dashes in the name
// become underscores), so the file stays data a check can read and the code finds it as a constant.
// `o.leaveOut`: library files (as `src/<name>`) to leave out of the script, the ones the manifest's actions.pageOnly names,
// which the server's runner does not load; the page always gets every one.
function libraryOf(dir, owner, o = {}) {
  const srcFiles = fs.readdirSync(path.join(dir, 'src'));
  const lib = libraryFrom(srcFiles, owner, (f) => fs.readFileSync(path.join(dir, 'src', f), 'utf8'), o);
  return {
    js: lib.js,
    // Stylesheets of a library the page carries (src/<owner>-lib-*.css, in name order) come before the page's own.
    css: srcFiles.filter((f) => f.startsWith(`${owner}-lib-`) && f.endsWith('.css')).sort().map((f) => fs.readFileSync(path.join(dir, 'src', f), 'utf8')).join('\n'),
    // The library's own files, in the order they are put in (src/<name>), so a caller can say which it holds.
    files: lib.files,
  };
}

// The script of a library from a list of the names in src/ and a reader (`read(name)` answers a file's text): { js, files,
// data } with `files` the script files in the order they are put in (as `src/<name>`) and `data` the data files folded in
// (as `src/<name>`). Pure: libraryOf reads a folder with it, and the module check (server/module-check.js) reads a zip with
// it, so the text the server's runner hashes and loads is made in one place.
function libraryFrom(srcFiles, owner, read, o = {}) {
  const libFile = `${owner}-lib.js`;
  const leaveOut = new Set(Array.isArray(o.leaveOut) ? o.leaveOut : []);
  const isLib = (f) => (f === libFile || (f.startsWith(`${owner}-lib-`) && f.endsWith('.js'))) && !leaveOut.has(`src/${f}`);
  const libNames = srcFiles.filter(isLib).sort((x, y) => (x === libFile ? -1 : y === libFile ? 1 : x.localeCompare(y)));
  const dataNames = srcFiles.filter((f) => f.startsWith(`${owner}-lib-`) && f.endsWith('.json')).sort();
  const dataLib = dataNames.map((f) => {
    const name = f.slice(`${owner}-lib-`.length, -5);
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error(`${f}: the name after "${owner}-lib-" must be lower case letters, digits and dashes`);
    let data;
    try { data = JSON.parse(read(f)); } catch (err) { throw new Error(`${f} is not valid JSON: ${err.message}`); }
    return `const LIB_${name.toUpperCase().replace(/-/g, '_')} = ${JSON.stringify(data)};`;
  });
  return {
    js: [...dataLib, ...libNames.map((f) => read(f))].join('\n'),
    files: libNames.map((f) => `src/${f}`),
    data: dataNames.map((f) => `src/${f}`),
  };
}

// The library a module's server actions run from, in an installed copy or a source folder `dir`, as the runner sends it to its
// worker (server/module-actions.js): { js, files, declared, sha256 } with `declared` the manifest's actions.server and `sha256`
// the hex SHA-256 of `js`, or null when the manifest declares no actions.server or the declared file is not in the library.
// The files only the page needs (actions.pageOnly) are left out. Reads the files each time it is called; throws when they can't
// be read. The module check hashes the same text from a zip (server/module-check.js, libraryFrom), so an admin's approval of a
// hash is an approval of exactly this text (plan-agent-server-actions.md, section 8).
function serverLibraryOf(dir, manifest) {
  const actions = manifest && manifest.actions && typeof manifest.actions === 'object' ? manifest.actions : null;
  const declared = actions && typeof actions.server === 'string' ? actions.server : null;
  if (!declared) return null;
  const lib = libraryOf(dir, manifest.id, { leaveOut: Array.isArray(actions.pageOnly) ? actions.pageOnly : [] });
  if (!lib.files.includes(declared)) return null;
  return { js: lib.js, files: lib.files, declared, sha256: libraryHash(lib.js) };
}
// The hash an approval names: SHA-256 of the library's text as UTF-8, in hex.
const libraryHash = (js) => crypto.createHash('sha256').update(js).digest('hex');

// The module in `dir`, built: { manifest, fileCount, zip }. Throws if the folder is not a module.
function buildModule(dir) {
  const manifestPath = path.join(dir, 'module.json');
  if (!fs.existsSync(manifestPath)) throw new Error('that folder has no module.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const read = (name, ext) => fs.readFileSync(path.join(dir, 'src', `${name}.${ext}`), 'utf8');
  const srcFiles = fs.readdirSync(path.join(dir, 'src'));
  const libOf = (owner) => libraryOf(dir, owner);
  const sharedLib = libOf(manifest.id);
  const build = (name, owner = manifest.id) => {
    const lib = owner === manifest.id ? sharedLib : libOf(owner);
    return read(name, 'html')
      .replace('/*__CSS__*/', () => (name === owner ? lib.css + '\n' : '') + read(name, 'css'))
      .replace('/*__JS__*/', () => read(name, 'js').replace('/*__LIB__*/', () => lib.js).replace(/<\/script/gi, '<\\/script'));
  };
  // The page and the panel are one file; a dashboard widget is its own (src/<id>-widget.*), and so is a keyed
  // page (src/<id>-keyed.*) -- a transparent box for something like OBS is a different page from the module's
  // own, not a variant of it. Both share the same lib.
  // Built only when a surface needs it: a service-only module (no surfaces) has no page.
  let sharedPage = null;
  const shared = () => (sharedPage ??= build(manifest.id));
  const files = [['module.json', fs.readFileSync(manifestPath)]];
  const seen = new Set();
  // surfaces.destination is a list of parts (plan-calendar-destination.md), each drawn from the module's own page.
  const entries = Object.entries(manifest.surfaces || {}).flatMap(([surface, def]) => (Array.isArray(def) ? def.map((d) => [surface, d]) : [[surface, def]]));
  for (const [surface, def] of entries) {
    if (!def || typeof def.entry !== 'string' || seen.has(def.entry)) continue;
    seen.add(def.entry);
    // A destination part whose entry is `<part>.html` is its own page when src/<id>-<part>.html exists (Maps' list part, list.html).
    const partPage = surface === 'destination' ? `${manifest.id}-${path.basename(def.entry, '.html')}` : null;
    const own = partPage && partPage !== manifest.id && srcFiles.includes(`${partPage}.html`) ? partPage : null;
    files.push([def.entry, Buffer.from(surface === 'widget' ? build(`${manifest.id}-widget`) : surface === 'keyed' ? build(`${manifest.id}-keyed`) : own ? build(own, own) : shared())]);
  }
  // A module that carries actions on the server (actions.server) carries the library the runner loads, under src/ as it is in the
  // source folder (plan-agent-server-actions.md, sections 8 and 9): the files the runner hashes and loads, without those only the
  // page needs (actions.pageOnly). The module check reads them from the zip.
  if (manifest.actions && typeof manifest.actions.server === 'string') {
    const run = libraryFrom(srcFiles, manifest.id, (f) => fs.readFileSync(path.join(dir, 'src', f), 'utf8'), { leaveOut: Array.isArray(manifest.actions.pageOnly) ? manifest.actions.pageOnly : [] });
    for (const f of [...run.files, ...run.data]) files.push([f, fs.readFileSync(path.join(dir, f))]);
  }
  return { manifest, fileCount: files.length, zip: zipFiles(files) };
}

// A bundled module's build, made once and kept for as long as its source folder stays as it was (GitHub #1343): { manifest,
// fileCount, zip }, the same answer as buildModule(dir). Every environment on this server installs a bundled module from the
// same zip, so the server builds it once, not once per environment, per template apply and per update. Kept in memory only
// (every bundled module together is a few megabytes), keyed by the folder and held to a stamp of module.json and each file in
// src/ (name, size, time changed): a changed, added or removed file builds it again, and a restart starts empty. The answer is
// shared: a caller reads it and never changes it.
const builds = new Map(); // dir -> { stamp, built }
const buildCount = { built: 0, reused: 0 };
function sourceStamp(dir) {
  const one = (file) => { const s = fs.statSync(file); return `${path.basename(file)}:${s.size}:${s.mtimeMs}`; };
  const src = path.join(dir, 'src');
  return [one(path.join(dir, 'module.json')), ...fs.readdirSync(src).sort().map((f) => one(path.join(src, f)))].join('|');
}
function bundledBuild(dir) {
  const key = path.resolve(dir);
  const stamp = sourceStamp(key); // throws, as buildModule does, when the folder is not a module
  const kept = builds.get(key);
  if (kept && kept.stamp === stamp) { buildCount.reused += 1; return kept.built; }
  const built = buildModule(key);
  builds.set(key, { stamp, built });
  buildCount.built += 1;
  return built;
}
// How many bundled builds this process made and how many it answered from the kept ones, for the checks and the log.
const bundledBuildCount = () => ({ ...buildCount });

// The modules that ship with this deployment: a folder under modules/ with a module.json and a src/.
function bundledModules(rootDir) {
  const out = [];
  let names = [];
  try {
    names = fs.readdirSync(rootDir);
  } catch {
    return out;
  }
  for (const name of names.sort()) {
    if (!/^[a-z][a-z0-9-]{1,31}$/.test(name)) continue;
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, name, 'module.json'), 'utf8'));
      if (manifest.id === name && fs.existsSync(path.join(rootDir, name, 'src'))) out.push(manifest);
    } catch {
      // not a module folder
    }
  }
  return out;
}

module.exports = { libraryOf, libraryFrom, serverLibraryOf, libraryHash, buildModule, bundledBuild, bundledBuildCount, bundledModules, zipFiles };
