// Whether two secrets are the same, compared in constant time: the one place the server does it (tools/check-access-ends.mjs
// fails on a second). Each is text (read as UTF-8) or a Buffer. Their bytes are counted before they are compared, so a value
// of another length, or of another kind, is simply not the same.
'use strict';

const crypto = require('crypto');

const bytesOf = (v) => (typeof v === 'string' ? Buffer.from(v) : Buffer.isBuffer(v) ? v : null);

function sameBytes(a, b) {
  const x = bytesOf(a);
  const y = bytesOf(b);
  return Boolean(x && y) && x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { sameBytes };
