// Shared pages (documentation/plans/plan-share-link.md, step 2): a module that declares `"share": { "page": true }` lets
// the people given its `share` permission send a read-only copy of a page of it out by a link that needs no account. The
// module builds the page as a plain document; this file checks it against the one shape it accepts, keeps the copy, and
// is the page kind of link for the public door (server/share-links.js, mountSharedDoor). The link mechanics (the token
// and its hash, the end, Turn off, the opened count, the password, the limits, the headers, "This link has ended.") are
// the shared piece's; nothing of them is written again here.
//
// --- The seam, for the share sheet and the list of links -----------------------------------------------------------------
// Signed in (`:id` the module, `?space=` the space). Each needs the module's `share` permission in that space (off for
// members by default, never a guest's); never a guest pass, the access key or an agent. A module without `share.page`
// answers 404 as one that is not there.
//   GET    /api/modules/:id/shared-pages?space=        200 { links: [link] }  (ended ones are gone from the list)
//   POST   /api/modules/:id/shared-pages?space=        { name, days?, password?, included, leftOut, document }
//                                                      201 { link, token, url: "/shared/<token>" }  (the token only here, once)
//          `days` 7, 30 or 90, or null for Never; 30 when left out. 400 a bad body; 413 over 256 KB; 429 past 20 live links.
//   PUT    /api/modules/:id/shared-pages/:lid?space=   { included, leftOut, document, name? }  its maker only: the stored
//                                                      copy updated, the address the same. 200 { link }
//   DELETE /api/modules/:id/shared-pages/:lid?space=   Turn off: its maker, an owner or a moderator of the space. 200 { ok: true }
//   link: { id, name, by: <person key>, at, updated, ends: <ISO> | null, hasPassword, opened, included: [kind], leftOutCount,
//           canTurnOff }
// The document, as accepted (text only, every field with a limit, anything else refused rather than ignored):
//   { title, when?, sections: [{ heading, note?, rows: [{ id, time?, icon?, title, lines: [{ kind, label?, text }] }] }] }
// `included` the ids of the kinds of detail turned on; `leftOut` the ids of rows left out. A line whose kind is not in
// `included`, and a row in `leftOut`, are dropped before the copy is kept, whatever the module sent.
// Public (the door): GET /api/shared/<token> answers { kind: "page", name, by: <first name>, made: <ISO, the copy's time>,
// ends: <ISO> | null, document }.
// Kept: DATA_DIR/modules/<id>/shared-pages/space-<space id>.json, { <link id>: { id, name, by, at, updated, ends,
// passwordHash?, tokenHash, opened, included, leftOut, document } }. Never in the module's data, never in an owner's copy,
// erased with the space, gone when the module is turned off or uninstalled.
'use strict';

const { LinkError } = require('./share-links');

const PAGE_DAYS = [7, 30, 90, null];
const DEFAULT_DAYS = 30;
const LINKS_MAX = 20; // live links of one module in one space
const BODY_BYTES = 256 * 1024;
const NO_SUCH_LINK = 'There is no such share link.';
// The document's limits, in characters and counts.
const LIMIT = {
  title: 200, when: 200, heading: 200, note: 1000, time: 40, rowTitle: 300, label: 80, text: 2000,
  sections: 400, rows: 2000, lines: 20, included: 30, leftOut: 2000,
};
const ROW_ID_RE = /^[A-Za-z0-9_:.-]{1,100}$/;
const KIND_RE = /^[a-z][a-z0-9-]{0,31}$/;
const ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Control characters (a line break and a tab are allowed only where the text may run over lines) and the invisible ones
// that turn text around; and anything that reads as an HTML tag, a comment or a declaration.
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩]/;
const LINE_BREAK_RE = /[\r\n\t]/;
const HTML_RE = /<\s*(?:[/?]?\s*[A-Za-z]|!)/;

const BODY_KEYS = { create: ['name', 'days', 'password', 'included', 'leftOut', 'document'], update: ['included', 'leftOut', 'document', 'name'] };
const DOC_KEYS = ['title', 'when', 'sections'];
const SECTION_KEYS = ['heading', 'note', 'rows'];
const ROW_KEYS = ['id', 'time', 'icon', 'title', 'lines'];
const LINE_KEYS = ['kind', 'label', 'text'];

const isPlain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const refuse = (sentence) => { throw new LinkError(sentence); };
const where = (at) => (at.length > 80 ? `${at.slice(0, 77)}...` : at);

function onlyKeys(obj, keys, at) {
  for (const k of Object.keys(obj)) if (!keys.includes(k)) refuse(`A shared page can't take "${where(at ? `${at}.${k}` : k)}".`);
}

// One text field: a string, within its limit, plain. `many` lets it run over lines; `need` refuses it empty.
function text(v, { at, max, many = false, need = true }) {
  if (v === undefined && !need) return undefined;
  if (typeof v !== 'string') refuse(`"${where(at)}" must be text.`);
  const s = v.normalize('NFC');
  if (need && !s.trim()) refuse(`"${where(at)}" can't be empty.`);
  if (CONTROL_RE.test(s) || (!many && LINE_BREAK_RE.test(s))) refuse(`"${where(at)}" holds characters a shared page can't show.`);
  if (HTML_RE.test(s)) refuse('A shared page is plain text: it can\'t hold HTML.');
  if (Array.from(s).length > max) refuse(`"${where(at)}" is over ${max} characters.`);
  return s;
}

// The kinds of detail turned on: a list of distinct ids.
function cleanIncluded(raw) {
  if (!Array.isArray(raw) || raw.length > LIMIT.included || raw.some((k) => typeof k !== 'string' || !KIND_RE.test(k))) refuse(`"included" must list the kinds of detail to share, at most ${LIMIT.included}.`);
  return [...new Set(raw)];
}

// The rows left out: a list of distinct row ids.
function cleanLeftOut(raw) {
  if (!Array.isArray(raw) || raw.length > LIMIT.leftOut || raw.some((k) => typeof k !== 'string' || !ROW_ID_RE.test(k))) refuse(`"leftOut" must list the ids of the things to leave out, at most ${LIMIT.leftOut}.`);
  return [...new Set(raw)];
}

// The document a module built, checked field by field against the one shape, then with every line whose kind is not in
// `included` and every row in `leftOut` dropped. Answers the document as it will be kept and shown; throws one sentence.
function cleanDocument(raw, included, leftOut) {
  if (!isPlain(raw)) refuse('Send the page as a document: a title and its sections.');
  onlyKeys(raw, DOC_KEYS, 'document');
  const on = new Set(included);
  const out = new Set(leftOut);
  const doc = { title: text(raw.title, { at: 'document.title', max: LIMIT.title }) };
  const when = text(raw.when, { at: 'document.when', max: LIMIT.when, need: false });
  if (when !== undefined) doc.when = when;
  if (!Array.isArray(raw.sections)) refuse('"document.sections" must be a list.');
  if (raw.sections.length > LIMIT.sections) refuse(`A shared page holds at most ${LIMIT.sections} sections.`);
  let rows = 0;
  doc.sections = raw.sections.map((sec, i) => {
    const at = `sections[${i}]`;
    if (!isPlain(sec)) refuse(`"${at}" must be a section: a heading and its rows.`);
    onlyKeys(sec, SECTION_KEYS, at);
    const section = { heading: text(sec.heading, { at: `${at}.heading`, max: LIMIT.heading }) };
    const note = text(sec.note, { at: `${at}.note`, max: LIMIT.note, many: true, need: false });
    if (note !== undefined) section.note = note;
    if (!Array.isArray(sec.rows)) refuse(`"${at}.rows" must be a list.`);
    rows += sec.rows.length;
    if (rows > LIMIT.rows) refuse(`A shared page holds at most ${LIMIT.rows} rows.`);
    section.rows = sec.rows.map((r, j) => {
      const rat = `${at}.rows[${j}]`;
      if (!isPlain(r)) refuse(`"${rat}" must be a row.`);
      onlyKeys(r, ROW_KEYS, rat);
      if (typeof r.id !== 'string' || !ROW_ID_RE.test(r.id)) refuse(`"${rat}.id" must be the row's id: letters, digits and _ : . - only.`);
      const row = { id: r.id };
      const time = text(r.time, { at: `${rat}.time`, max: LIMIT.time, need: false });
      if (time !== undefined) row.time = time;
      if (r.icon !== undefined) {
        if (typeof r.icon !== 'string' || !ICON_RE.test(r.icon)) refuse(`"${rat}.icon" must be an icon's name, such as plane.`);
        row.icon = r.icon;
      }
      row.title = text(r.title, { at: `${rat}.title`, max: LIMIT.rowTitle });
      if (!Array.isArray(r.lines)) refuse(`"${rat}.lines" must be a list.`);
      if (r.lines.length > LIMIT.lines) refuse(`A row holds at most ${LIMIT.lines} lines.`);
      row.lines = r.lines.map((l, k) => {
        const lat = `${rat}.lines[${k}]`;
        if (!isPlain(l)) refuse(`"${lat}" must be a line: its kind and its text.`);
        onlyKeys(l, LINE_KEYS, lat);
        if (typeof l.kind !== 'string' || !KIND_RE.test(l.kind)) refuse(`"${lat}.kind" must name the kind of detail it is.`);
        const line = { kind: l.kind };
        const label = text(l.label, { at: `${lat}.label`, max: LIMIT.label, need: false });
        if (label !== undefined) line.label = label;
        line.text = text(l.text, { at: `${lat}.text`, max: LIMIT.text, many: true });
        return line;
      }).filter((line) => on.has(line.kind));
      return row;
    }).filter((row) => !out.has(row.id));
    return section;
  });
  return doc;
}

// The name a person gave the link: one line, at most 120 characters (the library's cleanName).
function linkName(raw, cleanName) {
  const name = typeof raw === 'string' ? cleanName(raw) : '';
  if (!name) refuse('Give the link a name.');
  return name;
}

function mountPageShares(app, deps) {
  const { express, pageLinks, modules, store, word, pageAccess, dropUploadBody, noteActivity, makerCan, firstName, cleanName } = deps;
  const faultLine = typeof deps.faultLine === 'function' ? deps.faultLine : () => null;
  const ownJson = express.json({ limit: BODY_BYTES });

  const refuseSave = (res, err) => {
    if (err && err.status && err.message) return res.status(err.status).json({ error: err.message });
    console.error(`A shared page could not be saved: ${err && err.message}`);
    const ref = faultLine(res.req, 500, err);
    return res.status(500).json({ error: 'The link could not be saved. Try again, or ask the admin if it keeps happening.', ...(ref ? { ref } : {}) });
  };
  // Who may, before any of the body is read; then the body, up to 256 KB, as JSON.
  const access = (req, res, next) => {
    const ctx = pageAccess(req, res);
    if (!ctx) return dropUploadBody(req);
    req.pageCtx = ctx;
    next();
  };
  const body = (req, res, next) => ownJson(req, res, (err) => {
    if (!err) return next();
    if (err.type === 'entity.too.large') return res.status(413).json({ error: `A shared page can be at most ${BODY_BYTES / 1024} KB.` });
    return res.status(400).json({ error: 'That request is not JSON.' });
  });
  const bodyOf = (req, keys) => {
    const b = req.body;
    if (!isPlain(b)) refuse('Send the link as JSON.');
    onlyKeys(b, keys, '');
    return b;
  };

  const mayTurnOff = (ctx, s) => s.by === ctx.by || ctx.owner || ctx.moderator;
  const view = (ctx, s) => ({
    id: s.id, name: s.name, by: s.by, at: s.at, updated: s.updated, ends: s.ends, hasPassword: Boolean(s.passwordHash),
    opened: Number(s.opened) || 0, included: [...(s.included || [])], leftOutCount: (s.leftOut || []).length, canTurnOff: Boolean(mayTurnOff(ctx, s)),
  });

  app.get('/api/modules/:id/shared-pages', (req, res) => {
    const ctx = pageAccess(req, res);
    if (!ctx) return;
    res.json({ links: pageLinks.list(ctx.manifest.id, ctx.spaceId).map((s) => view(ctx, s)) });
  });

  app.post('/api/modules/:id/shared-pages', access, body, (req, res) => {
    const ctx = req.pageCtx;
    try {
      const b = bodyOf(req, BODY_KEYS.create);
      const name = linkName(b.name, cleanName);
      const days = b.days === undefined ? DEFAULT_DAYS : b.days;
      if (!PAGE_DAYS.includes(days)) refuse('A link ends after 7, 30 or 90 days, or never.');
      if (b.password !== undefined && b.password !== null && typeof b.password !== 'string') refuse('A password is text.');
      const included = cleanIncluded(b.included);
      const leftOut = cleanLeftOut(b.leftOut);
      const document = cleanDocument(b.document, included, leftOut);
      pageLinks.dropEnded(ctx.manifest.id, ctx.spaceId);
      if (pageLinks.map(ctx.manifest.id, ctx.spaceId).size >= LINKS_MAX) throw new LinkError(`There are already ${LINKS_MAX} links here. Turn one off first.`, 429);
      const now = new Date().toISOString();
      const made = pageLinks.add(ctx.manifest.id, ctx.spaceId, { name, by: ctx.by, days, password: b.password || '', fields: { updated: now, included, leftOut, document } });
      noteActivity(ctx.manifest.id, 'made a share link', ctx.by, `space:${ctx.spaceId}`);
      res.status(201).json({ link: view(ctx, made.link), token: made.token, url: `/shared/${made.token}` });
    } catch (err) {
      refuseSave(res, err);
    }
  });

  app.put('/api/modules/:id/shared-pages/:lid', access, body, (req, res) => {
    const ctx = req.pageCtx;
    const s = pageLinks.get(ctx.manifest.id, ctx.spaceId, req.params.lid);
    if (!s || !pageLinks.live(s)) return res.status(404).json({ error: NO_SUCH_LINK });
    if (s.by !== ctx.by) return res.status(403).json({ error: 'Only the person who made this link can update it.' });
    try {
      const b = bodyOf(req, BODY_KEYS.update);
      for (const k of ['included', 'leftOut', 'document']) if (b[k] === undefined) refuse(`Send "${k}" with the update.`);
      const changes = {};
      if (b.name !== undefined) changes.name = linkName(b.name, cleanName);
      changes.included = cleanIncluded(b.included);
      changes.leftOut = cleanLeftOut(b.leftOut);
      changes.document = cleanDocument(b.document, changes.included, changes.leftOut);
      changes.updated = new Date().toISOString();
      const saved = pageLinks.change(ctx.manifest.id, ctx.spaceId, s.id, changes, NO_SUCH_LINK);
      noteActivity(ctx.manifest.id, 'updated a share link', ctx.by, `space:${ctx.spaceId}`);
      res.json({ link: view(ctx, saved) });
    } catch (err) {
      refuseSave(res, err);
    }
  });

  app.delete('/api/modules/:id/shared-pages/:lid', (req, res) => {
    const ctx = pageAccess(req, res);
    if (!ctx) return;
    const s = pageLinks.get(ctx.manifest.id, ctx.spaceId, req.params.lid);
    if (!s || !pageLinks.live(s)) return res.status(404).json({ error: NO_SUCH_LINK });
    if (!mayTurnOff(ctx, s)) return res.status(403).json({ error: `Only the person who made this link, ${word('owner', { a: true })} or a ${word('moderator')} of this ${word('space')} can turn it off.` });
    if (!pageLinks.revoke(ctx.manifest.id, ctx.spaceId, s.id)) return res.status(404).json({ error: NO_SUCH_LINK });
    noteActivity(ctx.manifest.id, 'turned off a share link', ctx.by, `space:${ctx.spaceId}`);
    res.json({ ok: true });
  });

  // --- the page kind of link, for the public door ----------------------------------------------------------------------
  // The link a token opens here: { moduleId, spaceId, link } or null. It opens only while its module is on, still shares
  // pages and is on in its space, the space is there, and its maker still may share there (plan, "A link is its maker's").
  function open(token) {
    let found = null;
    for (const moduleId of pageLinks.modulesWith()) {
      const f = pageLinks.findByToken(moduleId, token);
      if (f && !found) found = { moduleId, ...f };
    }
    if (!found) return null;
    const on = modules.enabled(found.moduleId);
    if (!on || !on.manifest.share || !on.manifest.share.page || !modules.isOnIn(found.moduleId, found.spaceId) || !store.spaceById(found.spaceId)) return null;
    if (!makerCan(found.link.by, found.spaceId, found.moduleId, ['share'])) return null;
    return { moduleId: found.moduleId, spaceId: found.spaceId, link: found.link };
  }

  function answer(req, res, found) {
    const { moduleId, spaceId, link } = found;
    pageLinks.noteOpened(moduleId, spaceId, link.id);
    res.json({ kind: 'page', name: link.name, by: firstName(link.by), made: link.updated || link.at, ends: link.ends, document: link.document });
  }

  return { name: 'page', open, answer };
}

module.exports = { mountPageShares, cleanDocument, PAGE_DAYS, LINKS_MAX, BODY_BYTES, LIMIT };
