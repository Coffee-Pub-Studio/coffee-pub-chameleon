// An OBS viewer's pass for a call, and which viewers belong to an access key that has been replaced.
// A viewer's name at the call service carries when its pass was made (`obs-<time>-<random>`), so a pass made up to the
// moment the key was replaced is told from one made with the new key, and nothing is stored.
'use strict';

const PREFIX = 'obs-';
// Long enough to connect with. The page asks for a pass just before it connects, and for a new one whenever it has lost the
// call (watchMedia, public/module-host.js); while it is connected the call service renews it.
const VIEWER_PASS_TTL = '2m';
// How long a pass the call service renewed can still open a call: 10 minutes, and a minute for clocks that differ.
const PASS_LIFE_MS = 11 * 60000;
const LOOK_EVERY_MS = 10000;

const viewerName = (random, now = Date.now()) => `${PREFIX}${now.toString(36)}-${random}`;
const isViewer = (name) => typeof name === 'string' && name.startsWith(PREFIX);

// One environment's (kept by server/index.js, endViewersOfOldKey): after a replace, its calls are looked at until a whole pass's life has gone by with no earlier viewer there.
class ReplacedKey {
  constructor() {
    this.at = 0;
    this.until = 0;
  }

  replaced(now = Date.now()) {
    this.at = now;
    this.until = now + PASS_LIFE_MS;
  }

  looking(now = Date.now()) {
    return now < this.until;
  }

  // One was there, or the call service could not say: the wait starts again.
  again(now = Date.now()) {
    this.until = now + PASS_LIFE_MS;
  }

  isEarlier(name) {
    if (!isViewer(name)) return false;
    const made = parseInt(name.slice(PREFIX.length).split('-')[0], 36);
    return !(made > this.at); // a time that can't be read counts as earlier
  }
}

module.exports = { ReplacedKey, viewerName, VIEWER_PASS_TTL, PASS_LIFE_MS, LOOK_EVERY_MS };
