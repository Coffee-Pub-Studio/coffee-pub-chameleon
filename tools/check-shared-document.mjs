// check-shared-document.mjs: the drawing piece of a shared page (public/shared-document.js and .css; documentation/plans/plan-shared-pages-rich.md,
// "The drawing piece and the public page", and step 2's Verify). No app server: a small static server hands out public/, and headless Chromium draws
// one document that holds every block type.
//   1. Every block: headings 1 to 3 below the row, paragraphs with their line breaks, a field grid, lists ordered and not, 3 deep, tasks with "Done"
//      and "Not done" for a screen reader, a table (header cells as headers, alignment, a heavier footer, compact, an empty cell, a long and wide
//      one that scrolls sideways by itself and is reached by the keyboard), a quote, code, a divider, 2 and 3 columns side by side on a wide screen
//      and stacked on a phone, stamps in each tone with their words, a link with marks (rel, target, href only from the run's link).
//   2. Text is text: "<img src=x onerror=...>" and "<b>x</b>" in a paragraph, a table cell, a list entry, a stamp, a link's words, a heading, a field's
//      label, code, a row's title and a section's heading draw as those characters, with no element made and no handler run; a run whose link is
//      not https, http or mailto gets no address.
//   3. keep() drops what the server drops (server/page-share.js, cleanDocument): blocks whose kind is off at every depth, a quote or columns left
//      with nothing, rows left out, rows left with no blocks and no title. The two answers are compared as JSON.
//   4. 1280, 390 and 320 wide: nothing runs past the right edge; print: the table's head repeats, a link prints its address.
// SHARED_DOC_SHOTS=<folder> keeps pictures. Usage: node tools/check-shared-document.mjs. No Chromium: SKIPPED, exit 0 (not a pass).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch } from './shots.mjs';
import { stopBrowser } from './browser-launch.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const require = createRequire(import.meta.url);
const { cleanDocument } = require(path.join(ROOT, 'server/page-share.js'));
const say = (...a) => console.log('check-shared-document:', ...a);
const failures = [];
const expect = (ok, m) => { if (!ok) failures.push(m); };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };

const EVIL = '<img src=x onerror="window.__pwned=(window.__pwned||0)+1">';
const BOLD = '<b>x</b>';
const HOSTILE = `${EVIL} ${BOLD}`;
const k = 'plan';
const cells = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const DOC = {
  title: 'Every block',
  when: '3 to 9 May 2027',
  sections: [
    { heading: `Section ${HOSTILE}`, note: 'A note.', rows: [
      { id: 'r:text', time: '10:40', icon: 'plane', title: `Row ${HOSTILE}`, blocks: [
        { type: 'heading', kind: k, level: 1, text: 'Heading one' },
        { type: 'heading', kind: k, level: 2, text: 'Heading two' },
        { type: 'heading', kind: k, level: 3, text: `Heading three ${HOSTILE}` },
        { type: 'paragraph', kind: k, text: `First line\nSecond line ${HOSTILE}` },
        { type: 'paragraph', kind: k, text: [{ text: 'Go to ' }, { text: 'the site', marks: ['bold', 'italic'], link: 'https://example.org/a' }, { text: ' or ' }, { text: HOSTILE, link: 'mailto:a@b.example' }, { text: ' or ' }, { text: 'bad', link: 'javascript:alert(1)' }, { text: ' and ' }, { text: 'gone', marks: ['strike'] }, { text: ' with ' }, { text: 'code', marks: ['code'] }] },
        { type: 'field', kind: k, label: 'From', text: 'Oslo' },
        { type: 'field', kind: k, label: `To ${BOLD}`, text: 'Fiumicino' },
        { type: 'field', kind: k, text: 'A field with no label' },
        { type: 'stamp', kind: k, text: 'Draft', tone: 'neutral' },
        { type: 'stamp', kind: k, text: 'Paid', tone: 'ok' },
        { type: 'stamp', kind: k, text: 'Due soon', tone: 'warn' },
        { type: 'stamp', kind: k, text: HOSTILE.slice(0, 40), tone: 'danger' },
      ] },
      { id: 'r:lists', title: 'Lists', blocks: [
        { type: 'list', kind: k, items: [{ text: 'One', items: [{ text: 'Two', items: [{ text: 'Three' }, { text: HOSTILE }] }] }, { text: 'Back' }] },
        { type: 'list', kind: k, ordered: true, items: [{ text: 'First' }, { text: 'Second' }] },
        { type: 'tasks', kind: k, items: [{ done: true, text: 'Packed' }, { done: false, text: 'Book a taxi' }] },
        { type: 'quote', kind: k, blocks: [{ type: 'paragraph', kind: k, text: 'Said once.' }, { type: 'list', kind: k, items: [{ text: 'In a quote' }] }] },
        { type: 'code', kind: k, text: `const a = 1;\n  ${HOSTILE}` },
        { type: 'divider', kind: k },
      ] },
      { id: 'r:tables', title: 'Tables', blocks: [
        { type: 'table', kind: k, head: ['Item', 'Qty', 'Cost'], rows: [['Tea', '2', '3.00'], ['', '1', HOSTILE]], footer: [['Subtotal', '', '3.00'], ['Total', '', '6.00']], align: ['left', 'center', 'right'] },
        { type: 'table', kind: k, compact: true, rows: [['a', 'b']] },
        { type: 'table', kind: k, head: cells(12, (i) => `Column ${i + 1}`), rows: cells(200, (r) => cells(12, (c) => `r${r}c${c} value`)) },
      ] },
      { id: 'r:cols', title: 'Columns', blocks: [
        { type: 'columns', kind: k, columns: [[{ type: 'heading', kind: k, level: 2, text: 'From us' }, { type: 'field', kind: k, label: 'Name', text: 'Coffee Pub' }], [{ type: 'heading', kind: k, level: 2, text: 'Billed to' }, { type: 'paragraph', kind: k, text: 'Someone\nSomewhere' }]] },
        { type: 'columns', kind: k, columns: [[{ type: 'paragraph', kind: k, text: 'One' }], [{ type: 'paragraph', kind: k, text: 'Two' }], [{ type: 'paragraph', kind: k, text: 'Three' }]] },
      ] },
      { id: 'r:notitle', blocks: [{ type: 'paragraph', kind: k, text: 'A row with no title.' }] },
    ] },
  ],
};
// For keep(): kinds off at every depth.
const KEEP_DOC = {
  title: 'Keep',
  sections: [
    { heading: 'S', required: true, rows: [
      { id: 'a', title: 'Title only', blocks: [{ type: 'paragraph', kind: 'off', text: 'gone' }] },
      { id: 'b', blocks: [{ type: 'paragraph', kind: 'off', text: 'gone' }] },
      { id: 'c', required: true, blocks: [
        { type: 'quote', kind: 'on', blocks: [{ type: 'paragraph', kind: 'off', text: 'x' }] },
        { type: 'quote', kind: 'on', blocks: [{ type: 'paragraph', kind: 'off', text: 'x' }, { type: 'paragraph', kind: 'on', text: 'kept' }] },
        { type: 'columns', kind: 'on', columns: [[{ type: 'paragraph', kind: 'off', text: 'x' }], [{ type: 'stamp', kind: 'off', text: 'x', tone: 'ok' }]] },
        { type: 'columns', kind: 'on', columns: [[{ type: 'paragraph', kind: 'off', text: 'x' }], [{ type: 'paragraph', kind: 'on', text: 'right' }]] },
        { type: 'columns', kind: 'off', columns: [[{ type: 'paragraph', kind: 'on', text: 'x' }], [{ type: 'paragraph', kind: 'on', text: 'y' }]] },
        { type: 'quote', kind: 'off', blocks: [{ type: 'paragraph', kind: 'on', text: 'x' }] },
      ] },
    ] },
    { heading: 'T', rows: [{ id: 'left', title: 'Left out', blocks: [{ type: 'paragraph', kind: 'on', text: 'x' }] }, { id: 'd', title: 'D', blocks: [{ type: 'divider', kind: 'on' }] }] },
  ],
};

const pageHtml = () => `<!DOCTYPE html><html lang="en" data-theme-mode="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/fa/css/all.min.css"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/sdk/system.css"><link rel="stylesheet" href="/shared-document.css">
</head><body class="sh-body"><main id="m" class="sh-page"></main>
<script type="module">
import { drawDocument, keep } from '/shared-document.js';
window.__draw = (doc) => { const m = document.getElementById('m'); m.replaceChildren(drawDocument(doc, { level: 1 })); return true; };
window.__keep = keep;
window.__ready = true;
</script></body></html>`;

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was drawn.'); return; }
  // The fixture is a document the server accepts as it is.
  // (All but the one run whose link is javascript:, there to show the drawing piece gives it no address even if it came.)
  const accepted = JSON.parse(JSON.stringify(DOC));
  accepted.sections[0].rows[0].blocks[4].text = accepted.sections[0].rows[0].blocks[4].text.filter((r) => !/^javascript:/.test(r.link || ''));
  try { cleanDocument(accepted, [k], []); } catch (err) { failures.push(`the fixture is not a document the server accepts: ${err.message}`); }
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/__doc') { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(pageHtml()); return; }
    // The icons come from the Font Awesome package, as the server hands them out (server/index.js, /fa/css and /fa/webfonts).
    const FA = path.join(ROOT, 'node_modules/@fortawesome/fontawesome-free');
    const from = u.pathname.startsWith('/fa/') ? FA : PUBLIC;
    const file = path.normalize(path.join(from, decodeURIComponent(u.pathname.replace(/^\/fa\//, '/'))));
    if (!file.startsWith(from + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser = null;
  const shots = process.env.SHARED_DOC_SHOTS;
  if (shots) fs.mkdirSync(shots, { recursive: true });
  try {
    browser = await launch(bin);
    const { cdp } = browser;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const open = async (width) => {
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p) => cdp.send(m, p, sessionId);
      await s('Page.enable'); await s('Runtime.enable');
      const phone = width < 600;
      await s('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: phone });
      await s('Page.navigate', { url: `${base}/__doc` });
      const ev = async (expr) => {
        const r = await s('Runtime.evaluate', { expression: `(async () => (${expr}))()`, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
        return r.result.value;
      };
      for (let i = 0; i < 100 && !(await ev('window.__ready === true').catch(() => false)); i++) await sleep(100);
      return { s, ev, close: () => cdp.send('Target.closeTarget', { targetId }) };
    };
    const shot = async (p, name) => { if (!shots) return; const { data } = await p.s('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(data, 'base64')); };

    // ---- 1 and 2: every block, and text as text, at 1280 ----
    let p = await open(1280);
    try {
      await p.ev(`window.__draw(${JSON.stringify(DOC)})`);
      await sleep(400);
      const g = await p.ev(`(() => {
        const d = document.querySelector('.sd-doc');
        const q = (sel) => d.querySelectorAll(sel).length;
        const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
        const cols2 = [...d.querySelectorAll('.sd-columns-2 > .sd-column')].map(box);
        const cols3 = [...d.querySelectorAll('.sd-columns-3 > .sd-column')].map(box);
        const wraps = [...d.querySelectorAll('.sd-table-wrap')];
        const big = wraps[2];
        const firstTable = d.querySelector('.sd-table');
        const link = d.querySelector('a.sd-link');
        const tones = [...d.querySelectorAll('.sd-stamp')].map((s) => ({ tone: s.dataset.tone, text: s.innerText.trim(), color: getComputedStyle(s).color, border: getComputedStyle(s).borderTopColor }));
        const foot = firstTable.querySelector('tfoot tr:last-child td');
        const body = firstTable.querySelector('tbody td');
        return {
          h: [q('h4.sd-h1'), q('h5.sd-h2'), q('h6.sd-h3')],
          title: [q('h1.sd-doc-title'), q('h2.sd-heading'), q('h3.sd-title')],
          noTitleRow: [...d.querySelectorAll('.sd-row')].pop().querySelector('.sd-title') === null && [...d.querySelectorAll('.sd-row')].pop().innerText.includes('A row with no title.'),
          para: { ws: getComputedStyle(d.querySelector('.sd-p')).whiteSpace, lines: Math.round(d.querySelector('.sd-p').getBoundingClientRect().height / parseFloat(getComputedStyle(d.querySelector('.sd-p')).lineHeight)) },
          fields: { grids: q('dl.sd-fields'), dt: q('dl.sd-fields dt'), dd: q('dl.sd-fields dd'), labelFirst: (() => { const f = d.querySelector('.sd-field'); return f.firstElementChild.tagName === 'DT' && box(f.firstElementChild).x < box(f.lastElementChild).x; })(), cols: getComputedStyle(d.querySelector('dl.sd-fields')).gridTemplateColumns.split(' ').length },
          lists: { ul: q('ul.sd-list.sd-depth-1'), deep: q('ul.sd-depth-1 > li > ul.sd-depth-2 > li > ul.sd-depth-3 > li'), ol: q('ol.sd-list') },
          tasks: { n: q('.sd-tasks > .sd-task'), done: q('.sd-task.is-done'), sr: [...d.querySelectorAll('.sd-task .sd-sr')].map((e) => e.textContent), srHidden: d.querySelector('.sd-sr').getBoundingClientRect().width <= 1, boxes: q('.sd-task-box i[aria-hidden="true"]') },
          table: { th: q('.sd-table thead th[scope="col"]'), right: q('.sd-table td.is-right, .sd-table th.is-right'), center: q('.sd-table .is-center'), rightAlign: getComputedStyle(firstTable.querySelector('tbody td:last-child')).textAlign, foot: q('tfoot.sd-foot'), footWeight: Number(getComputedStyle(foot).fontWeight), bodyWeight: Number(getComputedStyle(body).fontWeight), compact: q('.sd-table.is-compact'), empty: firstTable.querySelector('tbody tr:nth-child(2) td').textContent === '' && firstTable.querySelector('tbody tr:nth-child(2) td').childNodes.length === 0, region: wraps.every((w) => w.tabIndex === 0 && w.getAttribute('role') === 'region'), bigScrolls: big.scrollWidth > big.clientWidth, bigRows: big.querySelectorAll('tbody tr').length },
          quote: { n: q('blockquote.sd-quote'), inner: q('blockquote.sd-quote > .sd-p') + q('blockquote.sd-quote > .sd-list') },
          code: { n: q('pre.sd-code > code'), text: d.querySelector('pre.sd-code').textContent },
          hr: q('hr.sd-divider'),
          cols2, cols3,
          stamps: tones,
          link: link && { href: link.getAttribute('href'), rel: link.rel, target: link.target, strong: !!link.querySelector('strong em, em strong'), links: q('a'), hrefs: [...d.querySelectorAll('a')].map((a) => a.getAttribute('href')) },
          marks: { s: q('s.sd-m-strike'), code: q('code.sd-m-code') },
          kinds: [...d.querySelectorAll('[data-kind]')].every((e) => e.dataset.kind === 'plan') && q('[data-kind]') > 20,
          wide: document.documentElement.scrollWidth - window.innerWidth,
        };
      })()`);
      expect(JSON.stringify(g.h) === '[1,3,1]', `block headings 1, 2 and 3 are not h4, h5 and h6 under an h3 row title: ${JSON.stringify(g.h)}`);
      expect(JSON.stringify(g.title) === '[1,1,4]', `the title, section heading and row titles are ${JSON.stringify(g.title)}`);
      expect(g.noTitleRow, 'a row with no title draws a title, or not its words');
      expect(g.para.ws === 'pre-wrap' && g.para.lines >= 2, `a paragraph's line break does not show: ${JSON.stringify(g.para)}`);
      expect(g.fields.grids === 2 && g.fields.dt === 3 && g.fields.dd === 4 && g.fields.labelFirst && g.fields.cols === 2, `fields that follow each other are not a label and value grid: ${JSON.stringify(g.fields)}`);
      expect(g.lists.ul === 2 && g.lists.deep === 2 && g.lists.ol === 1, `lists: ${JSON.stringify(g.lists)}`);
      expect(g.tasks.n === 2 && g.tasks.done === 1 && JSON.stringify(g.tasks.sr) === '["Done: ","Not done: "]' && g.tasks.srHidden && g.tasks.boxes === 2, `tasks: ${JSON.stringify(g.tasks)}`);
      const t = g.table;
      expect(t.th === 15 && t.right >= 5 && t.center >= 4 && t.rightAlign === 'right' && t.foot === 1 && t.footWeight > t.bodyWeight && t.compact === 1 && t.empty && t.region && t.bigRows === 200, `tables: ${JSON.stringify(t)}`);
      expect(g.quote.n === 1 && g.quote.inner === 2, `the quote: ${JSON.stringify(g.quote)}`);
      expect(g.code.n === 1 && g.code.text === `const a = 1;\n  ${HOSTILE}`, `code is not as written: ${JSON.stringify(g.code)}`);
      expect(g.hr === 1, 'no divider');
      expect(g.cols2.length === 2 && g.cols2[0].y === g.cols2[1].y && g.cols2[1].x > g.cols2[0].x, `2 columns are not side by side at 1280: ${JSON.stringify(g.cols2)}`);
      expect(g.cols3.length === 3 && new Set(g.cols3.map((c) => c.y)).size === 1, `3 columns are not side by side at 1280: ${JSON.stringify(g.cols3)}`);
      expect(g.stamps.length === 4 && g.stamps.map((s) => s.tone).join() === 'neutral,ok,warn,danger' && g.stamps[1].text.toLowerCase() === 'paid', `stamps: ${JSON.stringify(g.stamps)}`);
      expect(new Set(g.stamps.map((s) => s.color)).size >= 3, `the stamps' tones are not told apart by colour: ${JSON.stringify(g.stamps.map((s) => s.color))}`);
      expect(g.link && g.link.href === 'https://example.org/a' && g.link.rel === 'noopener noreferrer nofollow' && g.link.target === '_blank' && g.link.strong, `the link with marks: ${JSON.stringify(g.link)}`);
      expect(g.link && g.link.links === 2 && JSON.stringify(g.link.hrefs) === '["https://example.org/a","mailto:a@b.example"]', `a javascript: link got an address, or a link is missing: ${JSON.stringify(g.link && g.link.hrefs)}`);
      expect(g.marks.s === 1 && g.marks.code === 1, `strike and code marks: ${JSON.stringify(g.marks)}`);
      expect(g.kinds, 'blocks do not carry their kind');
      expect(g.wide <= 0, `1280: the page scrolls sideways by ${g.wide}px`);
      say('every block drawn at 1280: headings, paragraphs, fields, lists 3 deep, tasks, tables, quote, code, divider, columns, stamps, links');
      // Text is text.
      await sleep(600); // a picture that was made would have failed to load by now
      const x = await p.ev(`(() => {
        const d = document.querySelector('.sd-doc');
        return { made: d.querySelectorAll('img, b, script, iframe, object, embed, svg').length, pwned: window.__pwned || 0, text: d.textContent, handlers: [...d.querySelectorAll('*')].some((e) => [...e.attributes].some((a) => /^on/i.test(a.name))) };
      })()`);
      expect(x.made === 0, `${x.made} elements were made from the text`);
      expect(x.pwned === 0, `a handler in the text ran ${x.pwned} times`);
      expect(!x.handlers, 'an element carries an on... attribute');
      const shown = (x.text.match(/<img src=x onerror=/g) || []).length;
      expect(shown >= 9, `the hostile text shows as characters ${shown} times, not in every place it was put (paragraph, cell, list entry, stamp, link, heading, code, row title, section heading)`);
      expect(x.text.includes('To <b>x</b>'), 'a field label with <b> is not drawn as text');
      say('text is text: no element made, no handler run, the characters shown in every place');
      await shot(p, 'doc-1280');
      // Print: the table's head repeats, a link prints its address.
      await p.s('Emulation.setEmulatedMedia', { media: 'print' });
      const pr = await p.ev(`({ head: getComputedStyle(document.querySelector('.sd-table thead')).display, after: getComputedStyle(document.querySelector('a.sd-link'), '::after').content, row: getComputedStyle(document.querySelector('.sd-table tbody tr')).breakInside })`);
      expect(pr.head === 'table-header-group' && /example\.org/.test(pr.after) && pr.row === 'avoid', `print: ${JSON.stringify(pr)}`);
      await p.s('Emulation.setEmulatedMedia', { media: '' });
      say('print: the head of a table repeats, rows are not split, links print their address');

      // ---- 3: keep() against the server ----
      for (const [inc, out] of [[['on'], ['left']], [['on', 'off'], []], [[], []]]) {
        const mine = await p.ev(`window.__keep(${JSON.stringify(KEEP_DOC)}, ${JSON.stringify(inc)}, ${JSON.stringify(out)})`);
        let theirs;
        try { theirs = cleanDocument(KEEP_DOC, inc, out); } catch (err) { theirs = `refused: ${err.message}`; }
        expect(JSON.stringify(mine) === JSON.stringify(theirs), `keep(${JSON.stringify(inc)}, ${JSON.stringify(out)}) is not the server's answer:\n  keep:   ${JSON.stringify(mine)}\n  server: ${JSON.stringify(theirs)}`);
      }
      const kept = await p.ev(`window.__keep(${JSON.stringify(KEEP_DOC)}, ['on'], ['left'])`);
      const rows = kept.sections.flatMap((s) => s.rows.map((r) => r.id));
      expect(JSON.stringify(rows) === '["a","c","d"]', `keep() kept the rows ${JSON.stringify(rows)}, not a (title only), c and d`);
      const c = kept.sections[0].rows.find((r) => r.id === 'c');
      expect(c && c.blocks.length === 2 && c.blocks[0].type === 'quote' && c.blocks[1].type === 'columns' && c.blocks[1].columns[0].length === 0, `keep() row c: ${JSON.stringify(c && c.blocks)}`);
      say('keep(): the same document as the server keeps, kinds off at every depth, empty quotes and columns, rows left out and left empty');
    } finally { await p.close(); }

    // ---- 4: a phone and a narrow phone ----
    for (const width of [390, 320]) {
      p = await open(width);
      try {
        await p.ev(`window.__draw(${JSON.stringify(DOC)})`);
        await sleep(300);
        const g = await p.ev(`(() => {
          const d = document.querySelector('.sd-doc');
          const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), right: Math.round(r.right), h: Math.round(r.height) }; };
          const big = d.querySelectorAll('.sd-table-wrap')[2];
          return {
            wide: document.documentElement.scrollWidth - window.innerWidth,
            past: [...d.querySelectorAll('.sd-body, .sd-table-wrap, .sd-columns, .sd-code, .sd-fields, .sd-stamp')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length,
            cols2: [...d.querySelectorAll('.sd-columns-2 > .sd-column')].map(box),
            cols3: [...d.querySelectorAll('.sd-columns-3 > .sd-column')].map(box),
            bigScrolls: big.scrollWidth > big.clientWidth,
          };
        })()`);
        expect(g.wide <= 0, `${width}: the page scrolls sideways by ${g.wide}px`);
        expect(g.past === 0, `${width}: ${g.past} blocks run past the right edge`);
        expect(g.cols2.length === 2 && g.cols2[1].y >= g.cols2[0].y + g.cols2[0].h && g.cols2[0].x === g.cols2[1].x, `${width}: 2 columns do not stack: ${JSON.stringify(g.cols2)}`);
        expect(g.cols3.length === 3 && g.cols3[2].y > g.cols3[1].y && g.cols3[1].y > g.cols3[0].y, `${width}: 3 columns do not stack: ${JSON.stringify(g.cols3)}`);
        expect(g.bigScrolls, `${width}: the wide table does not scroll in its own box`);
        await shot(p, `doc-${width}`);
      } finally { await p.close(); }
    }
    say('390 and 320: columns stack, the wide table scrolls in its own box, nothing runs past the edge');
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await new Promise((r) => server.close(r));
  }
}

try { await main(); } catch (err) { console.error(err); failures.push(`the check stopped: ${err.message}`); }
if (failures.length) {
  for (const f of failures) console.error(`check-shared-document: FAIL ${f}`);
  process.exit(1);
}
say('ok');
