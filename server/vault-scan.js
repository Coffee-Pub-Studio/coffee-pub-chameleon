// The checks a library file gets once it is in (documentation/plans/plan-attachments-vault.md, section 1), run in a
// worker thread so the server's main thread never reads a file's bytes: a picture checked and cleaned, a PDF scanned
// (server/pdf-scan.js), an MP3, MP4, WebM or Markdown file's structure looked at (server/vault-types.js). Each check has
// a wall clock (VAULT_SCAN_SECONDS, 5, plus a quarter of a second for each MB of the file, never over
// VAULT_SCAN_MAX_SECONDS, 30; plan-vault-large-pdf.md, decision 4) and a memory limit, the same for every size; one that runs out of either, or stops for any other reason,
// is killed and its file refused as "could not be checked safely". The main thread only waits for the answer. At most
// a few checks run at once (one fewer than the machine's processors, at least one, at most four); the rest wait their
// turn, and their clock starts when their turn does.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');

const WORKER = path.join(__dirname, 'vault-scan-worker.js');
const MEMORY_MB = 256;
const SECONDS_PER_MB = 0.25;

// How long the check of `bytes` may take: `seconds` and a quarter of one for each MB, never over `maxSeconds`. A ceiling
// below `seconds` counts as `seconds`.
const clockFor = (bytes, seconds, maxSeconds) => Math.min(Math.max(seconds, maxSeconds), seconds + (Math.max(0, bytes) / 1048576) * SECONDS_PER_MB);
// The bytes a job is about: a picture held in memory, or the file on disk (0 when it is not there: the check itself fails).
function bytesOf(job) {
  if (job.picture) return job.picture.byteLength;
  try { return fs.statSync(job.file).size; } catch { return 0; }
}

// A scanner: scan({ file, type, keepPosition }) answers what the worker found (see vault-scan-worker.js), or
// { refuse: { code: 'unsafe', why, reason } } when it ran out of time ('time') or memory ('big') or stopped ('stopped');
// `reason` is for the log. Every `refuse` also says `ms`, how long the check took from when its turn started.
// `seconds` is the clock of an empty file and `maxSeconds` the ceiling (clockFor); without a ceiling the clock is `seconds`.
function createScanner({ seconds = 5, maxSeconds = seconds, atOnce = Math.max(1, Math.min(4, (os.availableParallelism ? os.availableParallelism() : os.cpus().length) - 1)) } = {}) {
  const queue = [];
  let running = 0;
  const unsafe = (why, reason) => ({ refuse: { code: 'unsafe', why, reason } });
  function runOne(job) {
    return new Promise((resolve) => {
      let done = false;
      let worker;
      const clock = clockFor(bytesOf(job), seconds, maxSeconds);
      const started = Date.now();
      const end = (r) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (worker) worker.terminate().catch(() => {});
        resolve(r.refuse ? { ...r, refuse: { ...r.refuse, ms: Date.now() - started } } : r);
      };
      const timer = setTimeout(() => end(unsafe('time', `it took more than ${Number(clock.toFixed(3))} seconds`)), clock * 1000);
      try {
        worker = new Worker(WORKER, { workerData: job, resourceLimits: { maxOldGenerationSizeMb: MEMORY_MB, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 } });
      } catch (err) {
        return end(unsafe('stopped', err.message));
      }
      worker.once('message', (m) => end(m && typeof m === 'object' ? m : unsafe('stopped', 'it answered nothing')));
      worker.once('error', (err) => end(err.code === 'ERR_WORKER_OUT_OF_MEMORY' ? unsafe('big', 'it ran out of memory') : unsafe('stopped', err.message)));
      worker.once('exit', (code) => end(unsafe('stopped', `it stopped (${code})`)));
    });
  }
  function pump() {
    while (running < atOnce && queue.length) {
      const { job, resolve } = queue.shift();
      running += 1;
      runOne(job).then((r) => { running -= 1; resolve(r); pump(); });
    }
  }
  return {
    scan(job) { return new Promise((resolve) => { queue.push({ job, resolve }); pump(); }); },
    get waiting() { return queue.length; },
    get running() { return running; },
  };
}

module.exports = { createScanner, clockFor };
