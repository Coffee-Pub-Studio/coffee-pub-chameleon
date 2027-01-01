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
//   GET    /api/modules/:id/shared-pages?space=&about= 200 { links: [link] }  (ended ones are gone from the list; with
//                                                      `about`, only the links about that)
//   POST   /api/modules/:id/shared-pages?space=        { name, days?, password?, about?, included, leftOut, document }
//                                                      201 { link, token, url: "/shared/<token>" }
//          `days` 7, 30 or 90, or null for Never; 30 when left out. 400 a bad body; 413 over 1 MB; 429 past 20 live links.
//   PUT    /api/modules/:id/shared-pages/:lid?space=   { included, leftOut, document, name?, about? }  its maker only: the stored
//                                                      copy updated, the address the same. 200 { link }
//   DELETE /api/modules/:id/shared-pages/:lid?space=   Turn off: its maker, an owner or a moderator of the space. 200 { ok: true }
//   GET    /api/modules/:id/shared-pages/:lid/address?space=   Copy link: its maker only, while it opens. 200 { url: "/shared/<token>" }
//   link: { id, name, about: <id> | null, by: <person key>, at, updated, ends: <ISO> | null, hasPassword, opened,
//           included: [kind], leftOutCount, canTurnOff, canCopy }  (`canCopy`: this person made it and its address can be copied again)
// The document, as accepted (documentation/plans/plan-shared-pages-rich.md, "The contract": a small block model, checked
// field by field; never HTML; anything else refused rather than ignored):
//   { title, when?, sections: [{ heading, note?, required?, rows: [{ id, time?, icon?, title?, required?, blocks: [block] }] }] }
//   block: { type, kind, ...its own fields }, `kind` one of the kinds of detail (the ids `included` may name):
//     heading { level: 1|2|3, text }   paragraph { text }   field { label?, text }   code { text: <plain, may run over lines> }
//     list { ordered?, items: [{ text, items? }] } (at most 3 deep)   tasks { items: [{ done, text }] }
//     table { head?: [text], rows: [[text]], footer?: [[text]], align?: ['left'|'center'|'right'], compact? } (every row as
//       long as the table is wide)   quote { blocks: [paragraph|list] }   divider {}
//     columns { columns: [[block]] } (2 or 3; no columns inside columns)   stamp { text: <plain, one line>, tone: neutral|ok|warn|danger }
//   text: a string, or runs [{ text, marks?: [bold|italic|strike|code], link?: <absolute https:, http: or mailto:, no user
//     name or password> }]. A "<" is just a character: nothing draws a shared page's text as HTML (public/shared-document.js).
// `required: true` on a section or a row: a `leftOut` naming it (or a row of that section) is refused. `included` the ids of
// the kinds of detail turned on; `leftOut` the ids of rows left out. A block whose kind is not in `included`, and a row in
// `leftOut`, are dropped before the copy is kept, whatever the module sent; a row left with no blocks and no title goes too.
// A link may carry `about` (the module's own id of what it shares, such as an invoice's id); the list takes `&about=` to show
// only those. A copy kept in an older shape (rows of `lines`) is no document of this shape: its link answers as ended.
// Public (the door): GET /api/shared/<token> answers { kind: "page", name, by: <first name>, made: <ISO, the copy's time>,
// ends: <ISO> | null, document }.
// Kept: DATA_DIR/modules/<id>/shared-pages/space-<space id>.json, { <link id>: { id, name, about?, by, at, updated, ends,
// passwordHash?, tokenHash, tokenSealed?, opened, included, leftOut, document } }. Never in the module's data, never in an owner's copy,
// erased with the space, gone when the module is turned off or uninstalled.
'use strict';

const { LinkError, answerAddress } = require('./share-links');

const PAGE_DAYS = [7, 30, 90, null];
const DEFAULT_DAYS = 30;
const LINKS_MAX = 20; // live links of one module in one space
const BODY_BYTES = 1024 * 1024; // a request, and the copy kept of it
const NO_SUCH_LINK = 'There is no such share link.';
// The document's limits, in characters and counts.
const LIMIT = {
  title: 200, when: 200, heading: 200, note: 1000, time: 40, rowTitle: 300, label: 80, about: 64,
  run: 2000, // a run of text (a plain string is one run)
  text: 10000, // one text value: a block's words, a table's cell, a list's entry
  runs: 200, // runs in one text value
  blocks: 100, // blocks in a row, those inside columns and quotes counted too
  gridColumns: 20, gridRows: 1000, // a table block: its columns, and its body and footer rows together
  listItems: 500, listDepth: 3, // entries in one list, at every depth; tasks too
  link: 2000, stamp: 40,
  sections: 400, rows: 2000, included: 30, leftOut: 2000,
};
const ROW_ID_RE = /^[A-Za-z0-9_:.-]{1,100}$/;
const ABOUT_RE = /^[A-Za-z0-9_:.-]{1,64}$/;
const KIND_RE = /^[a-z][a-z0-9-]{0,31}$/;
const ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Control characters (a line break and a tab are allowed only where the text may run over lines) and the invisible ones
// that turn text around.
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩]/;
const LINE_BREAK_RE = /[\r\n\t]/;
// A link: an absolute address of one of three kinds, no white space or control character anywhere in it.
const LINK_START_RE = /^(?:https?:\/\/|mailto:)/i;
const LINK_BAD_RE = /[\s\u0000-\u001F\u007F-\u009F‪-‮⁦-⁩]/;
const MARKS = ['bold', 'italic', 'strike', 'code'];
const ALIGNS = ['left', 'center', 'right'];
const TONES = ['neutral', 'ok', 'warn', 'danger'];
const NOT_LEFT_OUT = 'This part can\'t be left out.';

const BODY_KEYS = { create: ['name', 'days', 'password', 'about', 'included', 'leftOut', 'document'], update: ['included', 'leftOut', 'document', 'name', 'about'] };
const DOC_KEYS = ['title', 'when', 'sections'];
const SECTION_KEYS = ['heading', 'note', 'required', 'rows'];
const ROW_KEYS = ['id', 'time', 'icon', 'title', 'required', 'blocks'];
const RUN_KEYS = ['text', 'marks', 'link'];
// Each block's own fields, beside `type` and `kind`.
const BLOCK_KEYS = {
  heading: ['level', 'text'], paragraph: ['text'], field: ['label', 'text'], list: ['ordered', 'items'], tasks: ['items'],
  table: ['head', 'rows', 'footer', 'align', 'compact'], quote: ['blocks'], code: ['text'], divider: [], columns: ['columns'],
  stamp: ['text', 'tone'],
};
const BLOCK_TYPES = Object.keys(BLOCK_KEYS);
const QUOTE_TYPES = ['paragraph', 'list'];

const isPlain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const refuse = (sentence, status = 400) => { throw new LinkError(sentence, status); };
const where = (at) => (at.length > 80 ? `...${at.slice(-77)}` : at);
const chars = (s) => Array.from(s).length;

function onlyKeys(obj, keys, at) {
  for (const k of Object.keys(obj)) if (!keys.includes(k)) refuse(`A shared page can't take "${where(at ? `${at}.${k}` : k)}".`);
}

// One plain text field: a string, within its limit, with no control character. `many` lets it run over lines; `need`
// refuses it empty. A "<" is a character like any other (the page draws text as text).
function text(v, { at, max, many = false, need = true }) {
  if (v === undefined && !need) return undefined;
  if (typeof v !== 'string') refuse(`"${where(at)}" must be text.`);
  const s = v.normalize('NFC');
  if (need && !s.trim()) refuse(`"${where(at)}" can't be empty.`);
  if (CONTROL_RE.test(s) || (!many && LINE_BREAK_RE.test(s))) refuse(`"${where(at)}" holds characters a shared page can't show.`);
  if (chars(s) > max) refuse(`"${where(at)}" is over ${max} characters.`);
  return s;
}

const flag = (v, at) => {
  if (v === undefined) return false;
  if (typeof v !== 'boolean') refuse(`"${where(at)}" must be true or false.`);
  return v;
};

// A link on a run: kept as the address the browser would read it as.
function link(v, at) {
  const bad = () => refuse(`"${where(at)}" must be a whole https, http or mailto address, with no user name or password in it.`);
  if (typeof v !== 'string' || !LINK_START_RE.test(v) || LINK_BAD_RE.test(v)) bad();
  if (chars(v) > LIMIT.link) refuse(`"${where(at)}" is over ${LIMIT.link} characters.`);
  let u;
  try { u = new URL(v); } catch { bad(); }
  if (!['https:', 'http:', 'mailto:'].includes(u.protocol) || u.username || u.password) bad();
  if (u.protocol !== 'mailto:' && !u.hostname) bad();
  if (u.href.length > LIMIT.link) refuse(`"${where(at)}" is over ${LIMIT.link} characters.`);
  return u.href;
}

// Inline text: a string, or a list of runs. `need` refuses it empty (a table's cell may be).
function inline(v, { at, need = true }) {
  if (typeof v === 'string') {
    const s = text(v, { at, max: LIMIT.run, many: true, need });
    return s;
  }
  if (!Array.isArray(v)) refuse(`"${where(at)}" must be text, or a list of runs of text.`);
  if (v.length > LIMIT.runs) refuse(`"${where(at)}" holds more than ${LIMIT.runs} runs.`);
  if (need && !v.length) refuse(`"${where(at)}" can't be empty.`);
  let total = 0;
  const runs = v.map((r, i) => {
    const rat = `${at}[${i}]`;
    if (!isPlain(r)) refuse(`"${where(rat)}" must be a run: its text, and its marks or link if any.`);
    onlyKeys(r, RUN_KEYS, rat);
    // A run may be only spaces (the one between "**a** *b*"), never empty; the text as a whole still needs a word.
    const run = { text: text(r.text, { at: `${rat}.text`, max: LIMIT.run, many: true, need: false }) };
    if (run.text === undefined || run.text === '') refuse(`"${where(`${rat}.text`)}" can't be empty.`);
    total += chars(run.text);
    if (r.marks !== undefined) {
      if (!Array.isArray(r.marks) || r.marks.some((m) => !MARKS.includes(m)) || new Set(r.marks).size !== r.marks.length) refuse(`"${where(`${rat}.marks`)}" may list only bold, italic, strike and code, each once.`);
      if (r.marks.length) run.marks = MARKS.filter((m) => r.marks.includes(m));
    }
    if (r.link !== undefined) run.link = link(r.link, `${rat}.link`);
    return run;
  });
  if (total > LIMIT.text) refuse(`"${where(at)}" is over ${LIMIT.text} characters.`);
  if (need && runs.every((r) => !r.text.trim())) refuse(`"${where(at)}" can't be empty.`);
  return runs;
}

// One block, checked against its type's shape. `count` counts the row's blocks; `inColumns` refuses columns in columns;
// `inQuote` lets in only what a quote may hold. Answers the block as kept, or null when its kind is off (or a container is
// left with nothing in it).
function block(b, at, ctx) {
  if (!isPlain(b)) refuse(`"${where(at)}" must be a block: its type, its kind and its content.`);
  ctx.count.n += 1;
  if (ctx.count.n > LIMIT.blocks) refuse(`A row holds at most ${LIMIT.blocks} blocks.`);
  if (typeof b.type !== 'string' || !BLOCK_TYPES.includes(b.type)) refuse(`"${where(`${at}.type`)}" must be one of: ${BLOCK_TYPES.join(', ')}.`);
  if (ctx.inQuote && !QUOTE_TYPES.includes(b.type)) refuse(`"${where(at)}" is in a quote, which holds only paragraphs and lists.`);
  if (ctx.inColumns && b.type === 'columns') refuse(`"${where(at)}" is columns inside columns, which a shared page can't hold.`);
  onlyKeys(b, ['type', 'kind', ...BLOCK_KEYS[b.type]], at);
  if (typeof b.kind !== 'string' || !KIND_RE.test(b.kind)) refuse(`"${where(`${at}.kind`)}" must name the kind of detail it is.`);
  const out = { type: b.type, kind: b.kind };
  switch (b.type) {
    case 'heading':
      if (![1, 2, 3].includes(b.level)) refuse(`"${where(`${at}.level`)}" must be 1, 2 or 3.`);
      out.level = b.level;
      out.text = inline(b.text, { at: `${at}.text` });
      break;
    case 'paragraph':
      out.text = inline(b.text, { at: `${at}.text` });
      break;
    case 'field': {
      const label = text(b.label, { at: `${at}.label`, max: LIMIT.label, need: false });
      if (label !== undefined) out.label = label;
      out.text = inline(b.text, { at: `${at}.text` });
      break;
    }
    case 'code':
      out.text = text(b.text, { at: `${at}.text`, max: LIMIT.text, many: true });
      break;
    case 'divider':
      break;
    case 'stamp':
      out.text = text(b.text, { at: `${at}.text`, max: LIMIT.stamp });
      if (!TONES.includes(b.tone)) refuse(`"${where(`${at}.tone`)}" must be one of: ${TONES.join(', ')}.`);
      out.tone = b.tone;
      break;
    case 'list': {
      if (flag(b.ordered, `${at}.ordered`)) out.ordered = true;
      const seen = { n: 0 };
      const items = (list, lat, depth) => {
        if (!Array.isArray(list) || !list.length) refuse(`"${where(lat)}" must be a list of entries, at least one.`);
        return list.map((it, i) => {
          const iat = `${lat}[${i}]`;
          seen.n += 1;
          if (seen.n > LIMIT.listItems) refuse(`A list holds at most ${LIMIT.listItems} entries.`);
          if (!isPlain(it)) refuse(`"${where(iat)}" must be an entry: its text, and its own entries if any.`);
          onlyKeys(it, ['text', 'items'], iat);
          const item = { text: inline(it.text, { at: `${iat}.text` }) };
          if (it.items !== undefined) {
            if (depth >= LIMIT.listDepth) refuse(`A list goes at most ${LIMIT.listDepth} deep.`);
            item.items = items(it.items, `${iat}.items`, depth + 1);
          }
          return item;
        });
      };
      out.items = items(b.items, `${at}.items`, 1);
      break;
    }
    case 'tasks':
      if (!Array.isArray(b.items) || !b.items.length) refuse(`"${where(`${at}.items`)}" must be a list of tasks, at least one.`);
      if (b.items.length > LIMIT.listItems) refuse(`A list holds at most ${LIMIT.listItems} entries.`);
      out.items = b.items.map((it, i) => {
        const iat = `${at}.items[${i}]`;
        if (!isPlain(it)) refuse(`"${where(iat)}" must be a task: done or not, and its text.`);
        onlyKeys(it, ['done', 'text'], iat);
        if (typeof it.done !== 'boolean') refuse(`"${where(`${iat}.done`)}" must be true or false.`);
        return { done: it.done, text: inline(it.text, { at: `${iat}.text` }) };
      });
      break;
    case 'table': {
      const lines = (v, lat) => {
        if (!Array.isArray(v)) refuse(`"${where(lat)}" must be a list of rows.`);
        return v;
      };
      const body = lines(b.rows, `${at}.rows`);
      const foot = b.footer === undefined ? [] : lines(b.footer, `${at}.footer`);
      if (b.head !== undefined && !Array.isArray(b.head)) refuse(`"${where(`${at}.head`)}" must be a list of headings.`);
      const first = b.head || body[0] || foot[0];
      if (!Array.isArray(first) || !first.length) refuse(`"${where(at)}" must have at least one column.`);
      const width = first.length;
      if (width > LIMIT.gridColumns) refuse(`A table holds at most ${LIMIT.gridColumns} columns.`);
      if (body.length + foot.length > LIMIT.gridRows) refuse(`A table holds at most ${LIMIT.gridRows} rows.`);
      const cells = (row, rat) => {
        if (!Array.isArray(row)) refuse(`"${where(rat)}" must be a row: a list of cells.`);
        if (row.length !== width) refuse(`"${where(rat)}" has ${row.length} cells, but the table is ${width} wide.`);
        return row.map((c, i) => inline(c, { at: `${rat}[${i}]`, need: false }));
      };
      if (b.head !== undefined) out.head = cells(b.head, `${at}.head`);
      out.rows = body.map((r, i) => cells(r, `${at}.rows[${i}]`));
      if (b.footer !== undefined) out.footer = foot.map((r, i) => cells(r, `${at}.footer[${i}]`));
      if (b.align !== undefined) {
        if (!Array.isArray(b.align) || b.align.length !== width || b.align.some((a) => !ALIGNS.includes(a))) refuse(`"${where(`${at}.align`)}" must give each of the ${width} columns left, center or right.`);
        out.align = [...b.align];
      }
      if (flag(b.compact, `${at}.compact`)) out.compact = true;
      break;
    }
    case 'quote': {
      if (!Array.isArray(b.blocks) || !b.blocks.length) refuse(`"${where(`${at}.blocks`)}" must be a list of blocks, at least one.`);
      out.blocks = b.blocks.map((x, i) => block(x, `${at}.blocks[${i}]`, { ...ctx, inQuote: true })).filter(Boolean);
      if (!out.blocks.length) return null;
      break;
    }
    case 'columns': {
      if (!Array.isArray(b.columns) || b.columns.length < 2 || b.columns.length > 3) refuse(`"${where(`${at}.columns`)}" must be 2 or 3 columns.`);
      out.columns = b.columns.map((col, i) => {
        const cat = `${at}.columns[${i}]`;
        if (!Array.isArray(col)) refuse(`"${where(cat)}" must be a list of blocks.`);
        return col.map((x, j) => block(x, `${cat}[${j}]`, { ...ctx, inColumns: true })).filter(Boolean);
      });
      if (out.columns.every((col) => !col.length)) return null;
      break;
    }
    default:
      break;
  }
  return ctx.on.has(out.kind) ? out : null;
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

// What a link is about: the module's own id of the thing it shares, or null for none.
function cleanAbout(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string' || !ABOUT_RE.test(raw)) refuse(`"about" must be an id: letters, digits and _ : . - only, at most ${LIMIT.about}.`);
  return raw;
}

// The document a module built, checked field by field against the one shape, then with every block whose kind is not in
// `included` and every row in `leftOut` dropped (a required row may not be left out). Answers the document as it will be
// kept and shown; throws one sentence.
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
    const sectionRequired = flag(sec.required, `${at}.required`);
    if (sectionRequired) section.required = true;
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
      const title = text(r.title, { at: `${rat}.title`, max: LIMIT.rowTitle, need: false });
      if (title !== undefined) row.title = title;
      const required = flag(r.required, `${rat}.required`);
      if (required) row.required = true;
      if ((required || sectionRequired) && out.has(r.id)) refuse(NOT_LEFT_OUT);
      if (!Array.isArray(r.blocks)) refuse(`"${rat}.blocks" must be a list.`);
      if (r.blocks.length > LIMIT.blocks) refuse(`A row holds at most ${LIMIT.blocks} blocks.`);
      const ctx = { on, count: { n: 0 } };
      row.blocks = r.blocks.map((b, k) => block(b, `${rat}.blocks[${k}]`, ctx)).filter(Boolean);
      return row;
    }).filter((row) => !out.has(row.id) && (row.blocks.length || row.title !== undefined));
    return section;
  });
  if (Buffer.byteLength(JSON.stringify(doc)) > BODY_BYTES) refuse(`A shared page can be at most ${BODY_BYTES / 1048576} MB.`, 413);
  return doc;
}

// Whether a kept copy is of this shape (rows of blocks). A copy kept before the block model is not: its link answers as
// ended and leaves the list (the product is not released; nothing reads the old shape).
function keptShape(doc) {
  return isPlain(doc) && Array.isArray(doc.sections) && doc.sections.every((s) => isPlain(s) && Array.isArray(s.rows) && s.rows.every((r) => isPlain(r) && Array.isArray(r.blocks)));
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
  // Who may, before any of the body is read; then the body, up to 1 MB, as JSON.
  const access = (req, res, next) => {
    const ctx = pageAccess(req, res);
    if (!ctx) return dropUploadBody(req);
    req.pageCtx = ctx;
    next();
  };
  const body = (req, res, next) => ownJson(req, res, (err) => {
    if (!err) return next();
    if (err.type === 'entity.too.large') return res.status(413).json({ error: `A shared page can be at most ${BODY_BYTES / 1048576} MB.` });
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
    id: s.id, name: s.name, about: s.about || null, by: s.by, at: s.at, updated: s.updated, ends: s.ends, hasPassword: Boolean(s.passwordHash),
    opened: Number(s.opened) || 0, included: [...(s.included || [])], leftOutCount: (s.leftOut || []).length, canTurnOff: Boolean(mayTurnOff(ctx, s)),
    canCopy: pageLinks.canCopy(s, ctx.by),
  });

  app.get('/api/modules/:id/shared-pages', (req, res) => {
    const ctx = pageAccess(req, res);
    if (!ctx) return;
    let about = null;
    try { about = cleanAbout(req.query.about === undefined ? undefined : req.query.about); } catch (err) { return res.status(err.status).json({ error: err.message }); }
    const links = pageLinks.list(ctx.manifest.id, ctx.spaceId).filter((s) => keptShape(s.document) && (about === null || s.about === about));
    res.json({ links: links.map((s) => view(ctx, s)) });
  });

  app.get('/api/modules/:id/shared-pages/:lid/address', (req, res) => {
    const ctx = pageAccess(req, res);
    if (!ctx) return;
    answerAddress(res, { records: pageLinks, moduleId: ctx.manifest.id, holderId: ctx.spaceId, id: req.params.lid, by: ctx.by, opens: (token) => Boolean(open(token)), missing: NO_SUCH_LINK });
  });

  app.post('/api/modules/:id/shared-pages', access, body, (req, res) => {
    const ctx = req.pageCtx;
    try {
      const b = bodyOf(req, BODY_KEYS.create);
      const name = linkName(b.name, cleanName);
      const days = b.days === undefined ? DEFAULT_DAYS : b.days;
      if (!PAGE_DAYS.includes(days)) refuse('A link ends after 7, 30 or 90 days, or never.');
      if (b.password !== undefined && b.password !== null && typeof b.password !== 'string') refuse('A password is text.');
      const about = cleanAbout(b.about);
      const included = cleanIncluded(b.included);
      const leftOut = cleanLeftOut(b.leftOut);
      const document = cleanDocument(b.document, included, leftOut);
      pageLinks.dropEnded(ctx.manifest.id, ctx.spaceId);
      if (pageLinks.map(ctx.manifest.id, ctx.spaceId).size >= LINKS_MAX) throw new LinkError(`There are already ${LINKS_MAX} links here. Turn one off first.`, 429);
      const now = new Date().toISOString();
      const made = pageLinks.add(ctx.manifest.id, ctx.spaceId, { name, by: ctx.by, days, password: b.password || '', fields: { ...(about ? { about } : {}), updated: now, included, leftOut, document } });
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
      if (b.about !== undefined) changes.about = cleanAbout(b.about) || undefined;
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
    if (!keptShape(found.link.document)) return null;
    return { moduleId: found.moduleId, spaceId: found.spaceId, link: found.link };
  }

  function answer(req, res, found) {
    const { moduleId, spaceId, link } = found;
    pageLinks.noteOpened(moduleId, spaceId, link.id);
    res.json({ kind: 'page', name: link.name, by: firstName(link.by), made: link.updated || link.at, ends: link.ends, document: link.document });
  }

  return { name: 'page', open, answer };
}

module.exports = { mountPageShares, cleanDocument, cleanAbout, keptShape, PAGE_DAYS, LINKS_MAX, BODY_BYTES, LIMIT };
