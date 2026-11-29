'use strict';

// What a browser reports about one of our own pages it blocked (documentation/plans/plan-server-log.md, decision 2 and step 7).
//
// Our pages' framing policies (index.js's NOT_FRAMED and FRAMED_HERE, the sign-in server's pages in oauth.js) name this
// route with `report-uri`, so a browser that blocks one of them from loading in a frame posts what it blocked here
// (application/csp-report), with no script on the page. `report-to` with a Reporting-Endpoints header is not used: in
// Chromium a frame-ancestors block is sent only through `report-uri`, and a policy that has `report-to` as well sends it
// through neither (tried in headless Chromium 158, 2026-11-29). The route still reads the Reporting API's body
// (application/reports+json), which a browser sends for a policy that names `report-to`.
//
// Only three things of a report are kept: its kind (a frame block or another blocked resource, a fixed sentence), the
// directive from a fixed list, and the route shape of our own page (the app's own route words, every other segment ':x').
// Never the query or hash, a host, the referrer, a script sample, a source file or what was blocked beyond its kind (self,
// inline, eval, data, other). A report about a page on another host is read and dropped.

const { scrub } = require('./server-log');

const PATH = '/api/page-report';
const REPORT_URI = `report-uri ${PATH}`;
const NOT_FRAMED_CSP = `frame-ancestors 'none'; ${REPORT_URI}`;
const FRAMED_HERE_CSP = `frame-ancestors 'self'; ${REPORT_URI}`;
const MAX_BYTES = 8 * 1024;
const MAX_REPORTS = 100; // in one reports+json body; 8 KB holds far fewer
const MAX_LINES = 10; // lines one body may write; the rest of it is dropped

const CSP_REPORT = 'application/csp-report';
const REPORTS_JSON = 'application/reports+json';

const SAY = Object.freeze({
  framed: 'A page was blocked from loading in a frame.',
  resource: 'A page could not load a resource its policy blocked.',
});
// The answers: each refusal one plain sentence.
const ANSWER = Object.freeze({
  type: `A page report must be sent as ${CSP_REPORT} or ${REPORTS_JSON}.`,
  tooLarge: `A page report may be at most ${MAX_BYTES / 1024} KB.`,
  unreadable: 'A page report could not be read.',
  tooMany: 'Too many page reports came from this address; try again in a minute.',
});

// The directives a line may name; anything else is "other".
const DIRECTIVES = new Set([
  'default-src', 'script-src', 'script-src-elem', 'script-src-attr', 'style-src', 'style-src-elem', 'style-src-attr', 'img-src',
  'font-src', 'connect-src', 'media-src', 'object-src', 'frame-src', 'child-src', 'worker-src', 'manifest-src', 'fenced-frame-src',
  'form-action', 'frame-ancestors', 'base-uri', 'sandbox', 'trusted-types', 'require-trusted-types-for', 'webrtc',
]);

// The body's kind from its Content-Type (any parameters ignored), or null for one this route does not read.
function typeOf(contentType) {
  const t = String(contentType || '').split(';')[0].trim().toLowerCase();
  return t === CSP_REPORT || t === REPORTS_JSON ? t : null;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : '');

// A body's violations: [{ document, directive, blocked }] (strings as the browser sent them), or null when the body is not a
// report of its kind. A well-formed report of another type (deprecation, intervention, crash...) is no violation.
function read(type, text) {
  if (typeof text !== 'string' || !text) return null;
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  if (type === CSP_REPORT) {
    const r = isObject(body) ? body['csp-report'] : null;
    if (!isObject(r) || typeof r['document-uri'] !== 'string') return null;
    return [{ document: r['document-uri'], directive: str(r['effective-directive']) || str(r['violated-directive']), blocked: str(r['blocked-uri']) }];
  }
  if (!Array.isArray(body) || !body.length || body.length > MAX_REPORTS) return null;
  const out = [];
  for (const r of body) {
    if (!isObject(r) || typeof r.type !== 'string') return null;
    if (r.type !== 'csp-violation') continue;
    const b = r.body;
    if (!isObject(b) || typeof (b.documentURL || r.url) !== 'string') return null;
    out.push({ document: str(b.documentURL) || str(r.url), directive: str(b.effectiveDirective) || str(b.violatedDirective), blocked: str(b.blockedURL) });
  }
  return out;
}

// The directive's name from a fixed list ("img-src 'none'" is img-src), else "other".
function directiveOf(text) {
  const d = String(text || '').trim().split(/\s+/)[0].toLowerCase();
  return DIRECTIVES.has(d) ? d : 'other';
}

// What was blocked, as one word only: self (this page's own host), inline, eval, data, other.
function blockedKind(blocked, host) {
  const b = String(blocked || '').trim().toLowerCase();
  if (b === 'inline') return 'inline';
  if (b === 'eval' || b === 'wasm-eval') return 'eval';
  if (b === 'data' || b.startsWith('data:')) return 'data';
  try { if (new URL(b).hostname === host) return 'self'; } catch { /* not an address */ }
  return 'other';
}

// The lines a body's violations make, about pages on `host` only: [{ reason, route, detail }], at most MAX_LINES, each pair
// once. `shape(path)` is the app's route shape of a path (agent-log's refusedRoute over the app's routes).
function lines(violations, host, shape) {
  const want = String(host || '').toLowerCase();
  const out = new Map();
  for (const v of violations || []) {
    let url;
    try { url = new URL(v.document); } catch { continue; }
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.hostname.toLowerCase() !== want) continue;
    const route = shape(scrub(url.pathname) || '/');
    const directive = directiveOf(v.directive);
    const framed = directive === 'frame-ancestors';
    const detail = framed ? directive : `${directive}, blocked: ${blockedKind(v.blocked, want)}`;
    const key = `${route}|${detail}`;
    if (!out.has(key)) out.set(key, { reason: framed ? SAY.framed : SAY.resource, route, detail });
    if (out.size >= MAX_LINES) break;
  }
  return [...out.values()];
}

module.exports = { PATH, REPORT_URI, NOT_FRAMED_CSP, FRAMED_HERE_CSP, MAX_BYTES, SAY, ANSWER, DIRECTIVES, typeOf, read, directiveOf, blockedKind, lines };
