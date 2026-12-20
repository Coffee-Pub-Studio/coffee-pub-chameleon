// Private data on disk (plan-storage-scheme.md, step 1; release plan, Track 2, "Secure at rest"): every file the server
// writes under DATA_DIR or VAULT_DIR is 0600 and every folder it makes is 0700, so another account on the same machine
// (a NAS's other users, another container mounting the same volume) cannot read them. Every store writes through here.
//
// Only the mode is set; what is stored does not change. A file written before this keeps its mode until it is written
// again (reading is unaffected). On a filesystem that ignores modes (Windows, some network shares) a refused chmod is
// let go: the write itself still happens.

const fs = require('fs');
const path = require('path');

const FILE_MODE = 0o600;
const DIR_MODE = 0o700;

// Sets a file (or, with `mode`, a folder) private; a filesystem that refuses is left as it is.
function keepPrivate(target, mode = FILE_MODE) {
  try { fs.chmodSync(target, mode); } catch { /* a filesystem without modes, or not ours to change */ }
}

// Makes `dir` and any missing parents 0700. A folder that is already there keeps its mode (the data volume's own root,
// say), so an operator's choice for it stands.
function makePrivateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE });
}

// Writes `data` to `file` by way of a temp file beside it (`<file>.tmp`) and a rename, so a crash leaves the old file or
// the new one. The temp file is 0600 before anything is written to it, and the rename keeps that mode. `inPlace`: written
// straight to `file` instead, for a store that finds its files by name prefix (a picture, `<id>.<ext>`), where a left-over
// temp file would be found in its place.
function writePrivate(file, data, { inPlace = false } = {}) {
  makePrivateDir(path.dirname(file));
  if (inPlace) {
    fs.writeFileSync(file, data, { mode: FILE_MODE });
    keepPrivate(file);
    return;
  }
  const tmp = `${file}.tmp`;
  try {
    fs.writeFileSync(tmp, data, { mode: FILE_MODE });
    keepPrivate(tmp); // a mode given to writeFileSync only applies to a file it creates: an old .tmp left by a crash is set too
    fs.renameSync(tmp, file);
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* not a file of ours (a folder in its place): left as it is */ }
    throw err;
  }
}

// Adds `text` to the end of `file` (a log), making it 0600 if it is new.
function appendPrivate(file, text) {
  makePrivateDir(path.dirname(file));
  const isNew = !fs.existsSync(file);
  fs.appendFileSync(file, text, { mode: FILE_MODE });
  if (isNew) keepPrivate(file);
}

// A write stream to `file`, 0600 from the start (an upload's part file).
function privateStream(file) {
  makePrivateDir(path.dirname(file));
  return fs.createWriteStream(file, { mode: FILE_MODE });
}

// Copies `from` to `to` and makes the copy 0600 (it holds what the original does).
function copyPrivate(from, to) {
  makePrivateDir(path.dirname(to));
  fs.copyFileSync(from, to);
  keepPrivate(to);
}

// Moves a file or folder into place, making the destination's parents 0700. The moved thing keeps its own mode.
function movePrivate(from, to) {
  makePrivateDir(path.dirname(to));
  fs.renameSync(from, to);
}

module.exports = { FILE_MODE, DIR_MODE, keepPrivate, makePrivateDir, writePrivate, appendPrivate, privateStream, copyPrivate, movePrivate };
