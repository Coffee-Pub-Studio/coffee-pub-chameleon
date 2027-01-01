'use strict';
// Preloaded into the server by tools/check-gmail.mjs only (node --require), never by the product: every request to Google is
// turned to the check's own fake on 127.0.0.1 (tools/lib/google-fake.mjs), its real address in a header. Nothing else changes.
const real = globalThis.fetch;
globalThis.fetch = (url, init = {}) => (/(^|\.)google(apis)?\.com$/.test(new URL(url).hostname)
  ? real(`http://127.0.0.1:${process.env.GOOGLE_FIXTURE_PORT}/`, { ...init, headers: { ...init.headers, 'x-real-address': String(url) } })
  : real(url, init));
