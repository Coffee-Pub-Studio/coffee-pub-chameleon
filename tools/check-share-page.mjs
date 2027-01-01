#!/usr/bin/env node
/*
 * check-share-page.mjs -- shared pages (documentation/plans/plan-share-link.md, steps 1 and 2; server/page-share.js on the
 * shared link piece, server/share-links.js), live against throwaway servers (DATA_DIR under the temp folder, no LiveKit, no
 * outside service), plus the pieces on their own.
 * The pieces: the document check (cleanDocument, documentation/plans/plan-shared-pages-rich.md step 1) takes every block
 * type at its limits and refuses one over, refuses an unknown type or field, a bad or credentialed link, a 4-deep list,
 * columns in columns, a table row of the wrong length, an unknown tone, control and bidi characters and the old shape;
 * keeps text that reads as HTML as literal text; drops a block whose kind is off (inside columns and quotes too), a row
 * left out and a row left empty; refuses leaving out a required row or a row of a required section; `about`; LinkRecords' end (a link with
 * no end only where the kind allows it, an ended link finds nothing); the owner's copy leaves the shared pages out.
 * Server S, one environment, with the Itinerary (`travel`): its `share` permission off for members, on for moderators,
 * never a guest's or an agent's; the signed-in routes refused for signed out, a guest pass, the access key, an agent's
 * token, someone outside the space and a member without `share`, and 404 for a module that shares no page; every refusal
 * of a body its status and sentence; a link made (the token once, only its SHA-256 kept, never in the server log or the
 * activity), listed, opened with no session and with a stranger's session alike (exact fields, the maker's first name
 * only, the headers); an unknown, a wrong, a malformed and a turned-off link answering the same; a link with no end
 * opening, and a files link refused one; the password and its cookie, and the tries limit; Update the shared copy (its
 * maker only, the address the same); Turn off (an owner may); the cap of 20; the maker losing `share` ending the link and
 * getting it back opening it again; the space deleted and the module turned off removing them.
 * Server H, with BASE_DOMAIN: a page link opens only on its own environment's host.
 * Not checked here: the public page in a browser (steps 3 and 4), a real proxy's TRUST_PROXY_HOPS, a chat app's preview.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { waitFor } from './lib/wait.mjs';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n += 1; };
const same = (a, b, msg) => { assert.deepEqual(a, b, msg); n += 1; };
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

const ENDED = { error: 'This link has ended.', ended: true };
const LOCKED = { error: 'This link needs its password.', password: true };
const TOO_MANY = { error: 'Too many tries. Wait a few minutes.' };

// --- the pieces on their own ------------------------------------------------------------------------------------------
const { cleanDocument, cleanAbout, keptShape, LIMIT } = require('../server/page-share.js');
const { LinkRecords, answerAddress } = require('../server/share-links.js');
const { fileAllowed } = require('../server/environment-export.js');

const field = (kind, text, label) => ({ type: 'field', kind, ...(label ? { label } : {}), text });
const DOC = {
  title: 'Rome in May',
  when: '3 to 9 May',
  sections: [
    { heading: 'Saturday 3 May', note: 'Arrive', rows: [
      { id: 'plan:1', time: '10:40', icon: 'plane', title: 'Fly to Rome', blocks: [field('plan', 'Oslo <b>Gardermoen</b>', 'From'), field('confirm', 'XK3J9', 'Booking'), field('costs', '€240')] },
      { id: 'plan:2', title: 'Hotel Roma', blocks: [{ type: 'paragraph', kind: 'plan', text: 'Check in' }, { type: 'paragraph', kind: 'notes', text: 'Ask for a quiet floor\nnear the back' }] },
    ] },
    { heading: 'Sunday 4 May', rows: [{ id: 'plan:3', time: '09:00', title: 'Vatican', blocks: [] }] },
  ],
};
{
  const kept = cleanDocument(DOC, ['plan'], ['plan:2']);
  same(kept.sections[0].rows.map((r) => r.id), ['plan:1'], 'a row left out is dropped');
  same(kept.sections[0].rows[0].blocks, [field('plan', 'Oslo <b>Gardermoen</b>', 'From')], 'a block whose kind is off is dropped, whatever the module sent; a "<" stays as written');
  same(Object.keys(kept).sort(), ['sections', 'title', 'when'], 'the document keeps only its shape');
  same(kept.sections[1].rows[0], { id: 'plan:3', time: '09:00', title: 'Vatican', blocks: [] }, 'a row with a title and no blocks stays, as it was sent');

  const refused = (doc, msg, label, o = {}) => { assert.throws(() => cleanDocument(doc, o.included || ['plan'], o.leftOut || []), (err) => err.status === (o.status || 400) && msg.test(err.message), label); n += 1; };
  const row = (r) => ({ title: 'T', sections: [{ heading: 'H', rows: [{ id: 'a', title: 'x', blocks: [], ...r }] }] });
  const one = (b) => row({ blocks: [{ kind: 'plan', ...b }] });
  const keep = (b, included = ['plan']) => cleanDocument(one(b), included, []).sections[0].rows[0]?.blocks[0];
  const bad = (b, msg, label) => refused(one(b), msg, label);
  const runs = (count, size, extra = {}) => Array.from({ length: count }, () => ({ text: 'x'.repeat(size), ...extra }));

  // The shape around the blocks.
  refused(row({ src: '/api/modules/vault/library/abc/content' }), /can't take "sections\[0\]\.rows\[0\]\.src"/, 'an unknown field on a row is refused, not ignored');
  refused({ ...DOC, files: [] }, /can't take "document\.files"/, 'an unknown field on the document is refused');
  refused({ ...DOC, pictures: [{ id: 'p1', from: 'upload:abc' }] }, /can't take "document\.pictures"/, 'pictures are not taken yet (step 4)');
  refused(row({ lines: [{ kind: 'plan', text: 'x' }] }), /can't take "sections\[0\]\.rows\[0\]\.lines"/, 'the old shape (rows of lines) is refused');
  refused(row({ blocks: undefined }), /"sections\[0\]\.rows\[0\]\.blocks" must be a list/, 'a row needs its blocks');
  refused({ ...DOC, title: 'x‮y' }, /characters a shared page can't show/, 'a character that turns text around is refused');
  refused({ ...DOC, title: 'x\u0007y' }, /characters a shared page can't show/, 'a control character is refused');
  refused({ ...DOC, title: 'two\nlines' }, /characters a shared page can't show/, 'a title over two lines is refused');
  refused({ ...DOC, title: 'x'.repeat(201) }, /over 200 characters/, 'a title over its limit is refused');
  refused(row({ id: '../x' }), /row's id/, 'a row id that is not one is refused');
  refused(row({ icon: 'x"y' }), /icon's name/, 'an icon that is not a name is refused');
  refused(row({ title: 42 }), /must be text/, 'a title that is not text is refused');
  refused(row({ required: 'yes' }), /"sections\[0\]\.rows\[0\]\.required" must be true or false/, 'required is true or false');
  refused('<html>', /Send the page as a document/, 'a document that is not one is refused');
  refused({ title: 'T', sections: Array.from({ length: 401 }, () => ({ heading: 'h', rows: [] })) }, /at most 400 sections/, 'over 400 sections is refused');
  refused({ title: 'T', sections: [{ heading: 'h', rows: Array.from({ length: 2001 }, (_, i) => ({ id: `r${i}`, title: 'x', blocks: [] })) }] }, /at most 2000 rows/, 'over 2000 rows is refused');

  // Text that reads as HTML is just text: kept exactly, never refused (nothing draws it as HTML).
  const SCRIPT = '<script>alert(1)</script>';
  const literal = cleanDocument({ title: SCRIPT, sections: [{ heading: '<b>H</b>', rows: [{ id: 'a', title: '<img src=x onerror=alert(1)>', blocks: [
    { type: 'paragraph', kind: 'plan', text: [{ text: SCRIPT, marks: ['bold'] }, { text: ' <!-- x -->' }] },
    { type: 'table', kind: 'plan', head: ['<th>'], rows: [['<td>']] },
  ] }] }] }, ['plan'], []);
  same([literal.title, literal.sections[0].heading, literal.sections[0].rows[0].title, literal.sections[0].rows[0].blocks[0].text[0].text, literal.sections[0].rows[0].blocks[0].text[1].text, literal.sections[0].rows[0].blocks[1].head[0]],
    [SCRIPT, '<b>H</b>', '<img src=x onerror=alert(1)>', SCRIPT, ' <!-- x -->', '<th>'], 'a <script>, a tag and a comment are kept as literal text');

  // Inline text: runs, marks, links.
  same(keep({ type: 'paragraph', text: [{ text: 'a', marks: ['code', 'bold'] }, { text: 'b', marks: [] }, { text: 'c', link: 'HTTPS://Example.com/a?b=1#c' }] }).text,
    [{ text: 'a', marks: ['bold', 'code'] }, { text: 'b' }, { text: 'c', link: 'https://example.com/a?b=1#c' }], 'runs: marks kept in one order, none dropped to nothing, a link kept as the browser reads it');
  same(keep({ type: 'paragraph', text: [{ text: 'mail', link: 'mailto:ana@example.com' }, { text: 'web', link: 'http://example.com' }] }).text.map((r) => r.link), ['mailto:ana@example.com', 'http://example.com/'], 'mailto and http links are taken');
  for (const [href, label] of [['javascript:alert(1)', 'javascript:'], ['data:text/html,x', 'data:'], ['/relative', 'a relative address'], ['//example.com/x', 'an address with no scheme'],
    ['ftp://example.com', 'ftp:'], ['https://user:pw@example.com', 'a password in it'], ['https://user@example.com', 'a user name in it'], [' https://example.com', 'a space before it'],
    ['https://example.com/a b', 'a space in it'], ['https://exa‮mple.com', 'a character that turns text around'], ['https://', 'no host'], [42, 'a number'], [`https://example.com/${'a'.repeat(1981)}`, 'over 2000 characters']]) {
    bad({ type: 'paragraph', text: [{ text: 'x', link: href }] }, href === `https://example.com/${'a'.repeat(1981)}` ? /over 2000 characters/ : /must be a whole https, http or mailto address, with no user name or password in it/, `a link that is ${label} is refused`);
  }
  same(keep({ type: 'paragraph', text: [{ text: 'x', link: `https://example.com/${'a'.repeat(1980)}` }] }).text[0].link.length, 2000, 'a link of 2000 characters is taken');
  bad({ type: 'paragraph', text: [{ text: 'x', marks: ['underline'] }] }, /may list only bold, italic, strike and code/, 'an unknown mark is refused');
  bad({ type: 'paragraph', text: [{ text: 'x', marks: ['bold', 'bold'] }] }, /each once/, 'a mark twice is refused');
  bad({ type: 'paragraph', text: [{ text: 'x', colour: 'red' }] }, /can't take ".*text\[0\]\.colour"/, 'an unknown field on a run is refused');
  bad({ type: 'paragraph', text: [{ text: '' }] }, /can't be empty/, 'an empty run is refused');
  bad({ type: 'paragraph', text: [] }, /can't be empty/, 'empty runs are refused');
  bad({ type: 'paragraph', text: [{ text: 'a\u0000b' }] }, /characters a shared page can't show/, 'a control character in a run is refused');
  same(keep({ type: 'paragraph', text: [{ text: 'a', marks: ['bold'] }, { text: ' ' }, { text: 'b', marks: ['italic'] }] }).text[1], { text: ' ' }, 'a run that is only a space is taken (the one between "**a** *b*")');
  bad({ type: 'paragraph', text: [{ text: 'a' }, { text: '' }] }, /text\[1\]\.text" can't be empty/, 'an empty run beside others is still refused');
  bad({ type: 'paragraph', text: [{ text: 'a' }, { text: '\u0007' }] }, /characters a shared page can't show/, 'a run of only a control character is still refused');
  bad({ type: 'paragraph', text: [{ text: '  ' }, { text: ' ', marks: ['bold'] }] }, /can't be empty/, 'runs that are all spaces are refused (the text needs a word)');
  bad({ type: 'paragraph', text: 'a⁦b' }, /characters a shared page can't show/, 'a character that turns text around in a block is refused');
  same(keep({ type: 'paragraph', text: 'x'.repeat(LIMIT.run) }).text.length, 2000, 'a string of 2000 characters is taken');
  bad({ type: 'paragraph', text: 'x'.repeat(LIMIT.run + 1) }, /over 2000 characters/, 'a string over 2000 characters is refused');
  bad({ type: 'paragraph', text: runs(1, 2001) }, /over 2000 characters/, 'a run over 2000 characters is refused');
  same(keep({ type: 'paragraph', text: runs(5, 2000) }).text.length, 5, '10,000 characters in a block are taken');
  bad({ type: 'paragraph', text: [...runs(5, 2000), { text: 'y' }] }, /over 10000 characters/, 'over 10,000 characters in a block is refused');
  same(keep({ type: 'paragraph', text: runs(200, 1) }).text.length, 200, '200 runs are taken');
  bad({ type: 'paragraph', text: runs(201, 1) }, /more than 200 runs/, 'over 200 runs is refused');

  // Each block.
  bad({ type: 'video', src: 'x' }, /"sections\[0\]\.rows\[0\]\.blocks\[0\]\.type" must be one of: heading, paragraph, field, list, tasks, table, quote, code, divider, columns, stamp\./, 'an unknown block type is refused');
  bad({ type: 'paragraph', text: 'x', html: '<b>x</b>' }, /can't take ".*blocks\[0\]\.html"/, 'an unknown field on a block is refused');
  refused(row({ blocks: [{ type: 'paragraph', text: 'x' }] }), /kind of detail/, 'a block with no kind is refused');
  bad({ type: 'paragraph', kind: 'Plan!', text: 'x' }, /kind of detail/, 'a block with no good kind is refused');
  for (const level of [1, 2, 3]) same(keep({ type: 'heading', level, text: 'H' }), { type: 'heading', kind: 'plan', level, text: 'H' }, `a heading of level ${level}`);
  for (const level of [0, 4, '1', undefined]) bad({ type: 'heading', level, text: 'H' }, /must be 1, 2 or 3/, `a heading of level ${level} is refused`);
  same(keep({ type: 'paragraph', text: 'a\nb' }).text, 'a\nb', 'a paragraph may run over lines');
  same(keep(field('plan', 'Oslo', 'From')), field('plan', 'Oslo', 'From'), 'a field');
  bad({ type: 'field', label: 'x'.repeat(81), text: 'y' }, /over 80 characters/, 'a field label over 80 characters is refused');
  bad({ type: 'field', label: 'a' }, /must be text/, 'a field with no text is refused');
  same(keep({ type: 'code', text: 'if (a < b) {\n\treturn;\n}' }).text, 'if (a < b) {\n\treturn;\n}', 'code as written');
  bad({ type: 'code', text: [{ text: 'x' }] }, /must be text/, 'code is a plain string, not runs');
  same(keep({ type: 'code', text: 'x'.repeat(10000) }).text.length, 10000, 'code of 10,000 characters is taken');
  bad({ type: 'code', text: 'x'.repeat(10001) }, /over 10000 characters/, 'code over 10,000 characters is refused');
  same(keep({ type: 'divider' }), { type: 'divider', kind: 'plan' }, 'a divider');
  bad({ type: 'divider', text: 'x' }, /can't take/, 'a divider takes nothing');
  same(keep({ type: 'stamp', text: 'Paid', tone: 'ok' }), { type: 'stamp', kind: 'plan', text: 'Paid', tone: 'ok' }, 'a stamp');
  for (const tone of ['neutral', 'warn', 'danger']) same(keep({ type: 'stamp', text: 'x', tone }).tone, tone, `a ${tone} stamp`);
  bad({ type: 'stamp', text: 'Paid', tone: 'red' }, /must be one of: neutral, ok, warn, danger/, 'a stamp of an unknown tone is refused');
  bad({ type: 'stamp', text: 'Paid' }, /must be one of/, 'a stamp with no tone is refused');
  same(keep({ type: 'stamp', text: 'x'.repeat(40), tone: 'ok' }).text.length, 40, 'a stamp of 40 characters');
  bad({ type: 'stamp', text: 'x'.repeat(41), tone: 'ok' }, /over 40 characters/, 'a stamp over 40 characters is refused');
  bad({ type: 'stamp', text: 'a\nb', tone: 'ok' }, /characters a shared page can't show/, 'a stamp is one line');
  bad({ type: 'stamp', text: [{ text: 'Paid' }], tone: 'ok' }, /must be text/, 'a stamp is plain text');

  // Lists and tasks.
  const deep = (d) => ({ text: `l${d}`, ...(d > 1 ? { items: [deep(d - 1)] } : {}) });
  same(keep({ type: 'list', ordered: true, items: [deep(3)] }), { type: 'list', kind: 'plan', ordered: true, items: [{ text: 'l3', items: [{ text: 'l2', items: [{ text: 'l1' }] }] }] }, 'a list 3 deep');
  same(keep({ type: 'list', ordered: false, items: [{ text: 'a' }] }), { type: 'list', kind: 'plan', items: [{ text: 'a' }] }, 'ordered: false is the same as none');
  bad({ type: 'list', items: [deep(4)] }, /at most 3 deep/, 'a list 4 deep is refused');
  bad({ type: 'list', items: [] }, /at least one/, 'an empty list is refused');
  bad({ type: 'list', items: [{ text: 'a', items: [] }] }, /at least one/, 'an empty inner list is refused');
  bad({ type: 'list', ordered: 'yes', items: [{ text: 'a' }] }, /true or false/, 'ordered is true or false');
  bad({ type: 'list', items: [{ text: 'a', done: true }] }, /can't take/, 'an unknown field on an entry is refused');
  const many = (count) => [{ text: 'a', items: Array.from({ length: count - 1 }, () => ({ text: 'b' })) }];
  same(keep({ type: 'list', items: many(500) }).items[0].items.length, 499, '500 entries in a list, at every depth, are taken');
  bad({ type: 'list', items: many(501) }, /at most 500 entries/, 'over 500 entries in a list is refused');
  same(keep({ type: 'tasks', items: [{ done: true, text: 'Book' }, { done: false, text: [{ text: 'Pack', marks: ['italic'] }] }] }).items, [{ done: true, text: 'Book' }, { done: false, text: [{ text: 'Pack', marks: ['italic'] }] }], 'tasks');
  bad({ type: 'tasks', items: [{ done: 'yes', text: 'x' }] }, /true or false/, 'a task is done or not');
  bad({ type: 'tasks', items: [{ text: 'x' }] }, /true or false/, 'a task says whether it is done');
  same(keep({ type: 'tasks', items: Array.from({ length: 500 }, () => ({ done: false, text: 'x' })) }).items.length, 500, '500 tasks are taken');
  bad({ type: 'tasks', items: Array.from({ length: 501 }, () => ({ done: false, text: 'x' })) }, /at most 500 entries/, 'over 500 tasks is refused');

  // Tables.
  const GRID = { type: 'table', head: ['Description', [{ text: 'Amount', marks: ['bold'] }]], rows: [['Work', '€100'], ['', '']], footer: [['Total', '€100']], align: ['left', 'right'], compact: true };
  same(keep(GRID), { kind: 'plan', ...GRID }, 'a table with a head, rows, a footer, its alignment and compact');
  same(keep({ type: 'table', rows: [['a', 'b', 'c']] }), { type: 'table', kind: 'plan', rows: [['a', 'b', 'c']] }, 'a table with no head is as wide as its first row');
  bad({ ...GRID, rows: [['a']] }, /has 1 cells, but the table is 2 wide/, 'a row of the wrong length is refused');
  bad({ ...GRID, footer: [['a', 'b', 'c']] }, /has 3 cells, but the table is 2 wide/, 'a footer row of the wrong length is refused');
  bad({ ...GRID, align: ['left'] }, /must give each of the 2 columns left, center or right/, 'alignment for the wrong number of columns is refused');
  bad({ ...GRID, align: ['left', 'justify'] }, /left, center or right/, 'an unknown alignment is refused');
  bad({ ...GRID, compact: 1 }, /true or false/, 'compact is true or false');
  bad({ type: 'table', rows: [] }, /at least one column/, 'a table with nothing in it is refused');
  bad({ type: 'table', head: ['a'], rows: [[[{ text: 'x', link: 'javascript:x' }]]] }, /https, http or mailto/, 'a bad link in a cell is refused');
  same(keep({ type: 'table', head: Array.from({ length: 20 }, () => 'h'), rows: [] }).head.length, 20, '20 columns are taken');
  bad({ type: 'table', head: Array.from({ length: 21 }, () => 'h'), rows: [] }, /at most 20 columns/, 'over 20 columns is refused');
  same(keep({ type: 'table', rows: Array.from({ length: 999 }, () => ['x']), footer: [['t']] }).rows.length, 999, '1000 rows, the footer counted, are taken');
  bad({ type: 'table', rows: Array.from({ length: 1000 }, () => ['x']), footer: [['t']] }, /at most 1000 rows/, 'over 1000 rows is refused');

  // Quotes and columns.
  same(keep({ type: 'quote', blocks: [{ type: 'paragraph', kind: 'plan', text: 'a' }, { type: 'list', kind: 'plan', items: [{ text: 'b' }] }] }).blocks.length, 2, 'a quote of a paragraph and a list');
  bad({ type: 'quote', blocks: [{ type: 'heading', kind: 'plan', level: 1, text: 'x' }] }, /holds only paragraphs and lists/, 'a heading in a quote is refused');
  bad({ type: 'quote', blocks: [{ type: 'quote', kind: 'plan', blocks: [{ type: 'paragraph', kind: 'plan', text: 'x' }] }] }, /holds only paragraphs and lists/, 'a quote in a quote is refused');
  bad({ type: 'quote', blocks: [] }, /at least one/, 'an empty quote is refused');
  const COLS = { type: 'columns', columns: [[field('plan', 'Ana', 'From'), { type: 'stamp', kind: 'plan', text: 'Paid', tone: 'ok' }], [{ type: 'table', kind: 'plan', rows: [['a', 'b']] }], []] };
  same(keep(COLS), { kind: 'plan', ...COLS }, 'three columns, a table in one and one empty');
  same(keep({ ...COLS, columns: COLS.columns.slice(0, 2) }).columns.length, 2, 'two columns');
  bad({ ...COLS, columns: [[]] }, /must be 2 or 3 columns/, 'one column is refused');
  bad({ ...COLS, columns: [[], [], [], []] }, /must be 2 or 3 columns/, 'four columns are refused');
  bad({ type: 'columns', columns: [[{ type: 'columns', kind: 'plan', columns: [[], []] }], []] }, /columns inside columns/, 'columns in columns are refused');
  bad({ type: 'columns', columns: [['x'], []] }, /must be a block/, 'a column holds blocks');

  // How many blocks a row holds, those inside counted.
  const paras = (count) => Array.from({ length: count }, () => ({ type: 'paragraph', kind: 'plan', text: 'x' }));
  same(cleanDocument(row({ blocks: paras(100) }), ['plan'], []).sections[0].rows[0].blocks.length, 100, '100 blocks in a row are taken');
  refused(row({ blocks: paras(101) }), /at most 100 blocks/, 'over 100 blocks in a row is refused');
  refused(row({ blocks: [{ type: 'columns', kind: 'plan', columns: [paras(50), paras(50)] }] }), /at most 100 blocks/, 'blocks inside columns count toward the 100');

  // Kinds off and rows left out.
  const mixed = row({ blocks: [field('plan', 'a'), field('costs', 'b'), { type: 'columns', kind: 'plan', columns: [[field('costs', 'c')], [field('plan', 'd')]] },
    { type: 'columns', kind: 'plan', columns: [[field('costs', 'e')], [field('costs', 'f')]] }, { type: 'quote', kind: 'plan', blocks: [{ type: 'paragraph', kind: 'costs', text: 'g' }] }, { type: 'quote', kind: 'costs', blocks: [{ type: 'paragraph', kind: 'plan', text: 'h' }] }] });
  same(cleanDocument(mixed, ['plan'], []).sections[0].rows[0].blocks, [field('plan', 'a'), { type: 'columns', kind: 'plan', columns: [[], [field('plan', 'd')]] }],
    'a block whose kind is off goes, inside columns and quotes too; columns or a quote left empty go; a container whose kind is off goes whole');
  same(cleanDocument({ title: 'T', sections: [{ heading: 'H', rows: [{ id: 'a', blocks: [field('costs', 'x')] }, { id: 'b', blocks: [field('plan', 'y')] }, { id: 'c', blocks: [] }] }] }, ['plan'], []).sections[0].rows.map((r) => r.id), ['b'], 'a row left with no blocks and no title is dropped');
  same(JSON.stringify(cleanDocument(DOC, ['plan'], [])).includes('XK3J9'), false, 'what is switched off is nowhere in the copy');

  // Required: a section or a row that can't be left out (#1652).
  const REQ = { title: 'Invoice', sections: [{ heading: 'Lines', rows: [{ id: 'l1', title: 'Work', required: true, blocks: [] }, { id: 'l2', title: 'More', blocks: [] }] }, { heading: 'Totals', required: true, rows: [{ id: 't1', title: 'Total', blocks: [] }] }] };
  const req = cleanDocument(REQ, ['plan'], ['l2']);
  same([req.sections[0].rows, req.sections[1].required], [[{ id: 'l1', title: 'Work', required: true, blocks: [] }], true], 'required is kept on a row and a section; another row may be left out');
  refused(REQ, /^This part can't be left out\.$/, 'leaving out a required row is refused', { leftOut: ['l1'] });
  refused(REQ, /^This part can't be left out\.$/, 'leaving out a row of a required section is refused', { leftOut: ['t1'] });
  same(cleanDocument({ ...REQ, sections: REQ.sections.map((sec) => ({ ...sec, required: false, rows: sec.rows.map((r) => ({ ...r, required: false })) })) }, ['plan'], ['l1', 't1']).sections.map((sec) => [sec.required, sec.rows.length]), [[undefined, 1], [undefined, 0]], 'required: false is no requirement and is not kept');

  // The copy kept is capped as the request is.
  refused({ title: 'Big', sections: [{ heading: 'h', rows: Array.from({ length: 600 }, (_, i) => ({ id: `r${i}`, blocks: [{ type: 'paragraph', kind: 'plan', text: 'y'.repeat(2000) }] })) }] }, /^A shared page can be at most 1 MB\.$/, 'a copy over 1 MB is refused: 413', { status: 413 });

  // About, and the kept shape.
  same([cleanAbout(undefined), cleanAbout(null), cleanAbout('inv:2026-14')], [null, null, 'inv:2026-14'], 'about: an id, or none');
  for (const v of ['', 'a b', 'x'.repeat(65), 7, '../x']) { assert.throws(() => cleanAbout(v), (err) => err.status === 400 && /^"about" must be an id: letters, digits and _ : \. - only, at most 64\.$/.test(err.message)); n += 1; }
  same([keptShape(cleanDocument(DOC, ['plan'], [])), keptShape({ title: 'T', sections: [{ heading: 'H', rows: [{ id: 'a', title: 'x', lines: [] }] }] })], [true, false], 'a copy in the old shape (lines) is not a kept page');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-share-page-unit-'));
  try {
    const pages = new LinkRecords({ modulesDir: dir, folder: 'shared-pages', never: true });
    const files = new LinkRecords({ modulesDir: dir, folder: 'library', suffix: '.shares.json', never: false });
    const never = pages.add('travel', 'abcd1234', { name: 'x', by: 'k', days: null });
    same([never.link.ends, pages.findByToken('travel', never.token)?.link.id], [null, never.link.id], 'a page link may have no end, and opens');
    assert.throws(() => files.add('vault', 'abcd1234', { name: 'x', by: 'k', days: null }), /needs an end/);
    n += 1;
    const week = pages.add('travel', 'abcd1234', { name: 'y', by: 'k', days: 7 });
    const later = new LinkRecords({ modulesDir: dir, folder: 'shared-pages', never: true, now: () => Date.now() + 8 * 86400000 });
    same([later.findByToken('travel', week.token), later.findByToken('travel', never.token)?.link.id], [null, never.link.id], 'past its end a link finds nothing; one with no end still opens');
    const onDisk = fs.readFileSync(pages.file('travel', 'abcd1234'), 'utf8');
    ok(!onDisk.includes(never.token) && onDisk.includes(sha256(never.token)), 'only the token\'s SHA-256 is kept');
    same(pages.forgetSpace('abcd1234'), 2, 'a deleted space takes its links');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  same([fileAllowed('modules/travel/shared-pages/space-abcd1234.json'), fileAllowed('modules/travel/data/space-abcd1234.json')], [false, true], 'the owner\'s copy leaves the shared pages out');
}

// --- live -------------------------------------------------------------------------------------------------------------
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-share-page-'));
async function startServer(name, env) {
  const dataDir = path.join(base, `${name}-data`);
  if (!env.BASE_DOMAIN) plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, VAULT_DIR: path.join(base, `${name}-vault`), ADMIN_PASSWORD: 'testpass1234', TRUST_PROXY_HOPS: '1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  let exited = null;
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.once('exit', (code) => { exited = code; });
  const port = await waitFor(() => {
    if (exited !== null) throw new Error(`the server stopped (${exited}):\n${out}`);
    const m = /listening on :(\d+)/.exec(out);
    return m ? Number(m[1]) : null;
  }, { what: `server ${name} to start`, timeoutMs: 25000 });
  const stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  return { port, dataDir, stop, out: () => out };
}

function send(server, method, urlPath, { cookie, cookies, headers = {}, body, host, ip, bearer } = {}) {
  return new Promise((resolve) => {
    const h = { accept: 'application/json', ...headers };
    const jar = [cookie ? `app_session=${cookie}` : '', cookies || ''].filter(Boolean).join('; ');
    if (jar) h.cookie = jar;
    if (host) h.host = host;
    if (ip) h['x-forwarded-for'] = ip;
    if (bearer) h.authorization = `Bearer ${bearer}`;
    if (body !== undefined) h['content-length'] = String(body.length);
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(bytes.toString()); } catch { /* bytes */ }
        resolve({ status: res.statusCode, headers: res.headers, bytes, json, text: bytes.toString().slice(0, 400), setCookies: res.headers['set-cookie'] || [] });
      });
    });
    req.on('error', (err) => resolve({ status: 0, error: err.code || err.message, headers: {}, bytes: Buffer.alloc(0), json: null, text: '', setCookies: [] }));
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const bodyOf = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
const JSONH = { 'content-type': 'application/json' };
// Every file under a folder, its text, to look for a token.
function allText(dir) {
  let out = '';
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out += allText(f);
    else if (e.isFile()) out += fs.readFileSync(f, 'latin1');
  }
  return out;
}

let failed = false;
const servers = [];
try {
  // --- server S ----------------------------------------------------------------------------------------------------
  const S = await startServer('s', { SHARE_UNLOCKS_PER_MINUTE: '100000', AGENT_TOKENS: 'true' });
  servers.push(S);
  const json = (method, urlPath, cookie, value, o = {}) => send(S, method, urlPath, { cookie, ...o, headers: { ...JSONH, ...(o.headers || {}) }, body: bodyOf(value) });
  const login = async (who, password) => { const r = await json('POST', '/api/login', null, { login: who, password }); assert.equal(r.status, 200, `${who} signs in: ${r.text}`); return r.json.token; };
  const admin = await login('admin', 'testpass1234');
  same((await json('PATCH', '/api/settings', admin, { agents: true })).status, 200, 'Agents on');
  const people = {};
  for (const [who, role, name] of [['pat', 'member', 'Pat Lee'], ['mo', 'member', 'Morgan Ray'], ['max', 'member', 'Max Moe'], ['lou', 'member', 'Lou'], ['ola', 'owner', 'Ola Nord']]) {
    const r = await json('POST', '/api/users', admin, { login: who, displayName: name, role, password: 'memberpass1234' });
    assert.equal(r.status, 201, r.text);
    people[who] = { key: r.json.user.key, token: await login(who, 'memberpass1234') };
  }
  const agent = (await json('POST', '/api/users', admin, { agent: true })).json.user;
  const agentToken = (await json('POST', `/api/users/${agent.key}/token`, admin, {})).json.token;
  const members = ['pat', 'mo', 'max'].map((w) => people[w].key);
  const trip = (await json('POST', '/api/spaces', admin, { name: 'Rome Secret Trip', members: [...members, agent.key] })).json.space;
  const other = (await json('POST', '/api/spaces', admin, { name: 'Oslo', members: [people.lou.key, people.mo.key] })).json.space;
  for (const w of ['mo', 'max']) same((await json('PATCH', `/api/users/${people[w].key}/spaces/${trip.id}`, admin, { level: 'moderator' })).status, 200, `${w} moderates the trip`);
  same((await json('POST', '/api/modules/bundled/travel/install', admin, {})).status < 300, true, 'the bundled Itinerary installs');
  same((await json('PATCH', '/api/modules/travel', admin, { enabled: true })).status, 200, 'the Itinerary turns on');
  same((await json('POST', '/api/modules/bundled/vault/install', admin, {})).status < 300, true, 'the bundled Vault installs');
  same((await json('PATCH', '/api/modules/vault', admin, { enabled: true })).status, 200, 'the Vault turns on');
  const rolesAnswer = (await send(S, 'GET', '/api/roles', { cookie: admin })).json;
  const { roles } = rolesAnswer;
  same([roles.member['module.travel.share'], roles.moderator['module.travel.share'], roles.guest['module.travel.share']], [false, true, false], 'share: off for members, on for moderators, off for guests (decision 4)');
  ok(rolesAnswer.never.guest.includes('module.travel.share') && rolesAnswer.never.agent.includes('module.travel.share'), 'and never a guest\'s or an agent\'s');
  const roleOn = await json('PATCH', '/api/roles/guest', admin, { 'module.travel.share': true });
  ok(roleOn.status === 400 && /^Guests can never have ".+"\.$/.test(roleOn.json?.error), `Roles can't turn it on for guests: ${roleOn.status} ${roleOn.json?.error}`);

  const pages = (space, lid = '', id = 'travel') => `/api/modules/${id}/shared-pages${lid ? `/${lid}` : ''}?space=${space}`;
  const make = (cookie, value, space = trip.id, o = {}) => json('POST', pages(space), cookie, value, o);
  const good = { name: 'Family', included: ['plan', 'places'], leftOut: ['plan:2'], document: DOC };

  // --- who may -----------------------------------------------------------------------------------------------------
  const guestToken = (await json('POST', `/api/spaces/${trip.id}/guest-link`, admin, {})).json.space.guestToken;
  const streamKey = (await send(S, 'GET', '/api/me', { cookie: admin })).json.streamKey;
  for (const [label, o, status, error] of [
    ['signed out', {}, 401, 'Sign in first.'],
    ['a guest pass', { q: `&guest=${guestToken}` }, 403, 'Guests can\'t share from Itinerary.'],
    ['the access key', { q: `&s=${streamKey}` }, 403, 'The access key can\'t share from Itinerary.'],
    ['someone outside the space', { cookie: people.lou.token }, 404, 'There is no such space.'],
    ['a member without share', { cookie: people.pat.token }, 403, 'Your role can\'t do that in Itinerary.'],
  ]) {
    const q = o.q || '';
    const list = await send(S, 'GET', `${pages(trip.id)}${q}`, { cookie: o.cookie });
    same([list.status, list.json], [status, { error }], `GET, ${label}: ${status} "${error}"`);
    const made = await send(S, 'POST', `${pages(trip.id)}${q}`, { cookie: o.cookie, headers: JSONH, body: bodyOf(good) });
    same([made.status, made.json], [status, { error }], `POST, ${label}: ${status}`);
    const put = await send(S, 'PUT', `${pages(trip.id, 'aaaaaaaaaaaaaaaaaa')}${q}`, { cookie: o.cookie, headers: JSONH, body: bodyOf(good) });
    same([put.status, put.json], [status, { error }], `PUT, ${label}: ${status}`);
    const off = await send(S, 'DELETE', `${pages(trip.id, 'aaaaaaaaaaaaaaaaaa')}${q}`, { cookie: o.cookie });
    same([off.status, off.json], [status, { error }], `DELETE, ${label}: ${status}`);
  }
  for (const method of ['GET', 'POST']) {
    const r = await send(S, method, pages(trip.id), { bearer: agentToken, headers: JSONH, ...(method === 'POST' ? { body: bodyOf(good) } : {}) });
    ok(r.status >= 400 && r.status < 500 && !r.json?.token, `an agent's token can't ${method === 'GET' ? 'list' : 'make'} one: ${r.status} ${r.text}`);
  }
  const noShare = await send(S, 'GET', pages(trip.id, '', 'vault'), { cookie: admin });
  same([noShare.status, noShare.json], [404, { error: 'There is no such module.' }], 'a module that shares no page: 404');

  // --- a bad body --------------------------------------------------------------------------------------------------
  for (const [label, value, status, error] of [
    ['an end that is not 7, 30, 90 or never', { ...good, days: 1 }, 400, 'A link ends after 7, 30 or 90 days, or never.'],
    ['an end as text', { ...good, days: '30' }, 400, 'A link ends after 7, 30 or 90 days, or never.'],
    ['no name', { ...good, name: ' \u0000 ' }, 400, 'Give the link a name.'],
    ['a password under 8 characters', { ...good, password: 'short12' }, 400, 'A password needs at least 8 characters.'],
    ['a password that is not text', { ...good, password: 1234 }, 400, 'A password is text.'],
    ['a password over 200 characters', { ...good, password: 'x'.repeat(201) }, 400, 'That password is too long.'],
    ['an unknown field', { ...good, files: ['x'] }, 400, 'A shared page can\'t take "files".'],
    ['included that is not a list', { ...good, included: 'plan' }, 400, '"included" must list the kinds of detail to share, at most 30.'],
    ['leftOut that is not a list', { ...good, leftOut: 'plan:2' }, 400, '"leftOut" must list the ids of the things to leave out, at most 2000.'],
    ['no document', { ...good, document: undefined }, 400, 'Send the page as a document: a title and its sections.'],
    ['a javascript: link', { ...good, document: { ...DOC, sections: [{ heading: 'H', rows: [{ id: 'a', blocks: [{ type: 'paragraph', kind: 'plan', text: [{ text: 'x', link: 'javascript:alert(1)' }] }] }] }] } }, 400, '"sections[0].rows[0].blocks[0].text[0].link" must be a whole https, http or mailto address, with no user name or password in it.'],
    ['the old shape', { ...good, document: { ...DOC, sections: [{ heading: 'H', rows: [{ id: 'a', title: 'x', lines: [] }] }] } }, 400, 'A shared page can\'t take "sections[0].rows[0].lines".'],
    ['a required row left out', { ...good, leftOut: ['plan:1'], document: { ...DOC, sections: [{ ...DOC.sections[0], required: true }] } }, 400, 'This part can\'t be left out.'],
    ['an about that is no id', { ...good, about: 'a b' }, 400, '"about" must be an id: letters, digits and _ : . - only, at most 64.'],
    ['a body that is a list', [good], 400, 'Send the link as JSON.'],
  ]) {
    const r = await make(people.mo.token, value);
    same([r.status, r.json], [status, { error }], `a link with ${label}: ${status} "${error}"`);
  }
  same((await send(S, 'POST', pages(trip.id), { cookie: people.mo.token, headers: JSONH, body: Buffer.from('{"name":') })).json, { error: 'That request is not JSON.' }, 'a body that is not JSON: 400');
  const bigDoc = (rows) => ({ title: 'Big', sections: [{ heading: 'h', rows: Array.from({ length: rows }, (_, i) => ({ id: `r${i}`, blocks: [{ type: 'paragraph', kind: 'plan', text: 'y'.repeat(1990) }] })) }] });
  const tooBig = await make(people.mo.token, { ...good, document: bigDoc(540) });
  same([tooBig.status, tooBig.json], [413, { error: 'A shared page can be at most 1 MB.' }], 'over 1 MB: 413');
  same((await send(S, 'GET', pages(trip.id), { cookie: people.mo.token })).json, { links: [] }, 'nothing refused was kept');
  const large = await make(people.mo.token, { ...good, name: 'Large', document: bigDoc(450), leftOut: [] });
  same([large.status, large.json?.link?.leftOutCount], [201, 0], `a page of about 900 KB, over the old 256 KB, is taken: ${large.status}`);
  same((await send(S, 'DELETE', pages(trip.id, large.json.link.id), { cookie: people.mo.token })).json, { ok: true }, 'and turned off again');

  // --- made, listed, opened ----------------------------------------------------------------------------------------
  const made = await make(people.mo.token, good);
  same(made.status, 201, `a moderator makes a link: ${made.text}`);
  const T = made.json.token;
  same(Object.keys(made.json).sort(), ['link', 'token', 'url'], 'it answers the link, the token and the address');
  same(made.json.url, `/shared/${T}`, 'the address is /shared/<token>');
  same(Object.keys(made.json.link).sort(), ['about', 'at', 'by', 'canCopy', 'canTurnOff', 'ends', 'hasPassword', 'id', 'included', 'leftOutCount', 'name', 'opened', 'updated'], 'the link as its maker sees it');
  const L = made.json.link;
  same([L.about, L.by, L.hasPassword, L.opened, L.included, L.leftOutCount, L.canTurnOff], [null, people.mo.key, false, 0, ['plan', 'places'], 1, true], 'its fields');
  ok(Math.abs(Date.parse(L.ends) - Date.now() - 30 * 86400000) < 60000, '30 days when no end is given');
  const stored = JSON.parse(fs.readFileSync(path.join(S.dataDir, 'modules', 'travel', 'shared-pages', `space-${trip.id}.json`), 'utf8'))[L.id];
  same(Object.keys(stored).sort(), ['at', 'by', 'document', 'ends', 'id', 'included', 'leftOut', 'name', 'opened', 'tokenHash', 'tokenSealed', 'updated'], 'kept: the link and its copy, the token only as its hash and sealed');
  ok(/^aesgcm\$/.test(stored.tokenSealed), 'sealed with the secrets key');
  same(stored.tokenHash, sha256(T), 'the SHA-256 of the token');
  same(stored.document.sections[0].rows.map((r) => r.id), ['plan:1'], 'the row left out is not in the kept copy');
  same(stored.document.sections[0].rows[0].blocks, [{ type: 'field', kind: 'plan', label: 'From', text: 'Oslo <b>Gardermoen</b>' }], 'the kept copy holds the blocks as checked, a "<b>" as written');
  ok(!JSON.stringify(stored.document).includes('XK3J9') && !JSON.stringify(stored.document).includes('quiet floor') && !JSON.stringify(stored.document).includes('€240'), 'nor a booking reference, a note or a cost the person left off');
  ok(!fs.existsSync(path.join(S.dataDir, 'modules', 'travel', 'data', `space-${trip.id}.json`)) || !fs.readFileSync(path.join(S.dataDir, 'modules', 'travel', 'data', `space-${trip.id}.json`), 'utf8').includes('tokenHash'), 'never in the module\'s data');

  const listed = await send(S, 'GET', pages(trip.id), { cookie: people.max.token });
  same([listed.status, listed.json.links.map((l) => [l.id, l.canTurnOff])], [200, [[L.id, true]]], 'another moderator sees it in the list, and may turn it off');
  ok(!JSON.stringify(listed.json).includes(T) && !/hash|sealed/i.test(JSON.stringify(listed.json)), 'the list holds neither the token, sealed or not, nor a hash');

  // --- Copy link: the address again, for its maker only, while it opens ----------------------------------------------
  const addressUrl = (space, lid) => pages(space, `${lid}/address`);
  const addressOf = (cookie, lid = L.id, space = trip.id, q = '') => send(S, 'GET', `${addressUrl(space, lid)}${q}`, { cookie });
  {
    const mine = await addressOf(people.mo.token);
    same([mine.status, mine.json, mine.headers['cache-control']], [200, { url: `/shared/${T}` }, 'private, no-store'], 'its maker copies the address again, and nothing keeps the answer');
    const ownList = (await send(S, 'GET', pages(trip.id), { cookie: people.mo.token })).json.links;
    same([ownList[0].canCopy, listed.json.links[0].canCopy], [true, false], 'the list offers it to its maker only');
    ok(!JSON.stringify(ownList).includes(T), 'and holds no token for its maker either');
    for (const [who, cookie] of [['another moderator', people.max.token], ['an owner', people.ola.token], ['the admin', admin]]) {
      const r = await addressOf(cookie);
      same([r.status, r.json], [403, { error: 'Only the person who made this link can copy it.' }], `${who} can't copy it`);
    }
    for (const [label, cookie, q, status] of [['signed out', undefined, '', 401], ['a guest pass', undefined, `&guest=${guestToken}`, 403], ['the access key', undefined, `&s=${streamKey}`, 403], ['outside the space', people.lou.token, '', 404], ['a member without share', people.pat.token, '', 403]]) {
      const r = await addressOf(cookie, L.id, trip.id, q);
      ok(r.status === status && !r.text.includes(T), `${label}: ${status}, no address (${r.status})`);
    }
    const asAgent = await send(S, 'GET', addressUrl(trip.id, L.id), { headers: { authorization: `Bearer ${agentToken}` } });
    ok(asAgent.status === 403 && !asAgent.text.includes(T), `an agent: 403, no address (${asAgent.status})`);
    same([(await addressOf(people.mo.token, 'a'.repeat(18))).status, (await addressOf(people.ola.token, L.id, other.id)).status], [404, 404], 'an unknown link, and one asked for in another space: 404');
  }

  const pub = (token, rest = '', o = {}) => send(S, o.method || 'GET', `/api/shared/${token}${rest}`, o);
  const open = await pub(T, '', { ip: '10.0.0.1' });
  same(open.status, 200, `the link opens with no session: ${open.text}`);
  same(Object.keys(open.json).sort(), ['by', 'document', 'ends', 'kind', 'made', 'name'], 'the answer: kind, name, by, made, ends and the document, nothing else');
  same([open.json.kind, open.json.name, open.json.by, open.json.ends, open.json.made], ['page', 'Family', 'Morgan', L.ends, L.updated], 'a page, the maker\'s first name only, when it was made and when it ends');
  same(open.json.document, stored.document, 'exactly the copy that was kept');
  same(open.json.document.sections[0].rows[0].blocks[0].text, 'Oslo <b>Gardermoen</b>', 'and the answer carries the "<b>" verbatim');
  ok(!open.text.includes('Rome Secret Trip') && !JSON.stringify(open.json).includes(people.mo.key), 'no space name and no person\'s key');
  for (const [h, v] of [['x-robots-tag', 'noindex, nofollow'], ['cache-control', 'private, no-store'], ['referrer-policy', 'no-referrer'], ['x-content-type-options', 'nosniff']]) same(open.headers[h], v, `the answer's ${h}`);
  const asStranger = await pub(T, '', { ip: '10.0.0.2', cookie: people.lou.token });
  const asMember = await pub(T, '', { ip: '10.0.0.3', cookie: people.pat.token });
  same([asStranger.status, asStranger.json, asMember.json], [200, open.json, open.json], 'a stranger\'s session and a member\'s answer the same as none');
  const page = await send(S, 'GET', `/shared/${T}`, { headers: { accept: 'text/html' } });
  const pageOther = await send(S, 'GET', `/shared/${crypto.randomBytes(32).toString('base64url')}`, { headers: { accept: 'text/html' } });
  same([page.status, page.headers['x-robots-tag'], page.headers['x-frame-options'], page.headers['referrer-policy'], page.headers['cache-control']], [200, 'noindex, nofollow', 'DENY', 'no-referrer', 'private, no-store'], 'the page: not indexed, not framed, no referrer, not kept');
  same(page.bytes.equals(pageOther.bytes), true, 'the same page for every token, good or not');
  ok(!page.bytes.toString().includes('Rome in May'), 'the page names nothing of the plan before its script asks');

  // Every link that doesn't open answers the same.
  const wrong = `${T.slice(0, -1)}${T.endsWith('A') ? 'B' : 'A'}`;
  for (const [label, token] of [['unknown', crypto.randomBytes(32).toString('base64url')], ['one character wrong', wrong], ['malformed', 'short'], ['a path', '..%2F..%2Fapp.json']]) {
    const r = await pub(token, '', { ip: '10.0.1.1' });
    same([r.status, r.json, r.headers['x-robots-tag']], [404, ENDED, 'noindex, nofollow'], `${label}: "This link has ended."`);
  }
  same((await pub(T, '/files/abc/content', { ip: '10.0.1.2' })).json, ENDED, 'a files route on a page link answers as ended');
  same((await pub(T, '/anything', { ip: '10.0.1.2' })).json, ENDED, 'and so does anything else under it');

  // The token never written down: not in the server log, the activity, or anywhere in the data folder.
  await waitFor(() => fs.existsSync(path.join(S.dataDir, 'modules', 'activity.json')) && fs.readFileSync(path.join(S.dataDir, 'modules', 'activity.json'), 'utf8').includes('made a share link'), { what: 'the activity to be written', timeoutMs: 15000 });
  ok(!allText(S.dataDir).includes(T), 'the token is nowhere in the data folder (records, server log, activity)');
  ok(!S.out().includes(T), 'nor in the server\'s output');
  ok(fs.readFileSync(path.join(S.dataDir, 'modules', 'activity.json'), 'utf8').includes('made a share link'), 'making it is in the activity');

  // --- update, turn off, never, the cap ----------------------------------------------------------------------------
  const newer = { included: ['plan', 'notes'], leftOut: [], document: { ...DOC, title: 'Rome in June' } };
  same((await json('PUT', pages(trip.id, L.id), people.max.token, newer)).json, { error: 'Only the person who made this link can update it.' }, 'another moderator can\'t update it: 403');
  same((await json('PUT', pages(trip.id, L.id), people.ola.token, newer)).status, 403, 'nor can an owner');
  same((await json('PUT', pages(trip.id, L.id), people.mo.token, { included: ['plan'] })).json, { error: 'Send "leftOut" with the update.' }, 'an update sends the whole copy');
  same((await json('PUT', pages(trip.id, L.id), people.mo.token, { ...newer, days: 90 })).json, { error: 'A shared page can\'t take "days".' }, 'and only what it may change');
  const up = await json('PUT', pages(trip.id, L.id), people.mo.token, newer);
  same([up.status, up.json.link.id, up.json.link.included, up.json.link.leftOutCount], [200, L.id, ['plan', 'notes'], 0], `its maker updates the shared copy: ${up.text}`);
  const after = await pub(T, '', { ip: '10.0.0.4' });
  same([after.json.document.title, after.json.document.sections[0].rows.length, after.json.document.sections[0].rows[1].blocks.map((l) => l.kind)], ['Rome in June', 2, ['plan', 'notes']], 'the same address shows the new copy');
  ok(Date.parse(after.json.made) >= Date.parse(L.updated), 'with its new time');
  same((await json('PUT', pages(trip.id, 'bbbbbbbbbbbbbbbbbb'), people.mo.token, newer)).json, { error: 'There is no such share link.' }, 'an unknown link: 404');

  // About: the links of one page (an invoice, a document).
  const aboutOne = await make(people.mo.token, { ...good, name: 'About one', about: 'inv:14' });
  same([aboutOne.status, aboutOne.json?.link?.about], [201, 'inv:14'], `a link about one thing: ${aboutOne.text}`);
  const ids = async (q) => (await send(S, 'GET', `${pages(trip.id)}${q}`, { cookie: people.mo.token })).json.links.map((l) => l.id);
  same(await ids('&about=inv:14'), [aboutOne.json.link.id], '?about= lists only the links about that');
  same(await ids('&about=inv:15'), [], 'and none about another');
  same(await ids(''), [L.id, aboutOne.json.link.id], 'without it, every link, as before');
  const badAbout = await send(S, 'GET', `${pages(trip.id)}&about=a%20b`, { cookie: people.mo.token });
  same([badAbout.status, badAbout.json], [400, { error: '"about" must be an id: letters, digits and _ : . - only, at most 64.' }], 'an about that is no id: 400');
  const moved = await json('PUT', pages(trip.id, aboutOne.json.link.id), people.mo.token, { ...newer, about: 'inv:15' });
  same([moved.status, moved.json?.link?.about, await ids('&about=inv:15')], [200, 'inv:15', [aboutOne.json.link.id]], 'an update may change what it is about');
  same((await json('PUT', pages(trip.id, aboutOne.json.link.id), people.mo.token, { ...newer, about: null })).json?.link?.about, null, 'or clear it');

  const forever = await make(people.mo.token, { ...good, name: 'Grandma', days: null });
  same([forever.status, forever.json.link.ends], [201, null], 'Never: a link with no end');
  same((await pub(forever.json.token, '', { ip: '10.0.0.5' })).json.ends, null, 'it opens, and says it has no end');
  const filesNever = await json('POST', `/api/modules/vault/library/shares?space=${trip.id}`, admin, { name: 'x', files: ['a'.repeat(24)], days: null });
  same([filesNever.status, filesNever.json], [400, { error: 'A share link ends after 1, 7 or 30 days.' }], 'Never is refused for a files link');

  const offByPat = await send(S, 'DELETE', pages(trip.id, forever.json.link.id), { cookie: people.pat.token });
  same(offByPat.status, 403, 'a member without share can\'t turn it off');
  same((await send(S, 'DELETE', pages(trip.id, forever.json.link.id), { cookie: people.ola.token })).json, { ok: true }, 'an owner turns it off');
  same((await pub(forever.json.token, '', { ip: '10.0.0.6' })).json, ENDED, 'a turned-off link answers as ended');
  same((await send(S, 'DELETE', pages(trip.id, forever.json.link.id), { cookie: people.ola.token })).json, { error: 'There is no such share link.' }, 'and is gone');

  // The password, its cookie and the tries limit.
  const locked = await make(people.mo.token, { ...good, name: 'Locked', password: 'open sesame', days: 7 });
  const LT = locked.json.token;
  same([locked.json.link.hasPassword, (await pub(LT, '', { ip: '10.0.2.1' })).json], [true, LOCKED], 'a link with a password asks for it');
  const unlock = (password, ip, o = {}) => send(S, 'POST', `/api/shared/${LT}/unlock`, { ...o, ip, headers: JSONH, body: bodyOf({ password }) });
  same((await unlock('nope nope', '10.0.2.1')).json, { error: 'That password isn\'t right.' }, 'a wrong one: 401');
  const right = await unlock('open sesame', '10.0.2.1');
  same(right.status, 200, 'the right one opens it');
  const cookie = right.setCookies[0];
  ok(/^share_unlock=/.test(cookie) && /HttpOnly/i.test(cookie) && /SameSite=Strict/i.test(cookie) && cookie.includes(`Path=/api/shared/${LT}`), `its cookie: ${cookie}`);
  same((await pub(LT, '', { ip: '10.0.2.1', cookies: cookie.split(';')[0] })).status, 200, 'and with it the link opens');
  same((await pub(T, '', { ip: '10.0.2.1', cookies: `share_unlock=${cookie.split(';')[0].split('=')[1]}` })).status, 200, 'a link with no password opens whatever cookie comes');
  const statuses = [];
  for (let i = 0; i < 6; i += 1) statuses.push((await unlock('wrong one!', '10.0.2.9')).status);
  same(statuses, [401, 401, 401, 401, 401, 429], `five wrong ones per link and address, then wait (${statuses.join(' ')})`);
  same((await unlock('wrong one!', '10.0.2.9')).json, TOO_MANY, 'with the one sentence');

  // The cap: 20 live links in a space.
  const have = (await send(S, 'GET', pages(trip.id), { cookie: people.mo.token })).json.links.length;
  for (let i = have; i < 20; i += 1) same((await make(people.mo.token, { ...good, name: `L${i}` })).status, 201, `link ${i + 1} of 20`);
  const over = await make(people.mo.token, { ...good, name: 'one too many' });
  same([over.status, over.json], [429, { error: 'There are already 20 links here. Turn one off first.' }], 'the 21st: 429');
  same((await make(people.mo.token, { ...good, name: 'elsewhere' }, other.id)).status, 403, 'mo has no share in Oslo (a member there)');

  // --- the link is its maker's -------------------------------------------------------------------------------------
  same((await json('PATCH', '/api/roles/moderator', admin, { 'module.travel.share': false })).status, 200, 'Roles takes share from moderators');
  same((await pub(T, '', { ip: '10.0.3.1' })).json, ENDED, 'the maker no longer may share: the link has ended');
  same((await json('PATCH', '/api/roles/moderator', admin, { 'module.travel.share': true })).status, 200, 'and gives it back');
  same((await pub(T, '', { ip: '10.0.3.1' })).status, 200, 'so it opens again before its end');
  same((await json('PATCH', `/api/spaces/${trip.id}`, admin, { members: ['pat', 'max'].map((w) => people[w].key) })).status, 200, 'the maker is taken out of the space');
  same((await pub(T, '', { ip: '10.0.3.2' })).json, ENDED, 'the link has ended');
  same((await json('PATCH', `/api/spaces/${trip.id}`, admin, { members })).status, 200, 'and put back');
  same((await json('PATCH', `/api/users/${people.mo.key}/spaces/${trip.id}`, admin, { level: 'moderator' })).status, 200, 'a moderator again');
  same((await pub(T, '', { ip: '10.0.3.3' })).status, 200, 'it opens again');

  // A link made before tokens were sealed, one sealed for another token, and one that no longer opens: no address.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'share-copy-'));
    const seal = (x) => `aesgcm$${x}`;
    const opts = { modulesDir: dir, folder: 'shared-pages', never: true };
    const old = new LinkRecords(opts).add('travel', 'abcd1234', { name: 'Old', by: 'mo', days: 7 });
    const records = new LinkRecords({ ...opts, seal, open: (x) => x.slice(7) });
    const fresh = records.add('travel', 'abcd1234', { name: 'New', by: 'mo', days: 7 });
    const ask = (id, o = {}) => { const res = { code: 200, set() { return res; }, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; } }; answerAddress(res, { records, moduleId: 'travel', holderId: 'abcd1234', id, by: 'mo', opens: () => true, ...o }); return [res.code, res.body]; };
    same([records.canCopy(records.get('travel', 'abcd1234', old.link.id), 'mo'), records.canCopy(fresh.link, 'mo'), records.canCopy(fresh.link, 'max')], [false, true, false], 'canCopy: its maker, and only a sealed one');
    same(ask(fresh.link.id), [200, { url: `/shared/${fresh.token}` }], 'a sealed one is answered');
    same(ask(old.link.id), [409, { error: 'This link can\'t be copied again. Make a new link to get one you can copy.' }], 'one made before has no address to copy: 409');
    same(ask(fresh.link.id, { opens: () => false }), [409, { error: 'This link doesn\'t open right now, so it can\'t be copied.' }], 'one that does not open: 409');
    fresh.link.ends = new Date(Date.now() - 1000).toISOString();
    same(ask(fresh.link.id), [404, { error: 'There is no such share link.' }], 'one past its end: 404');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // --- the space deleted, the module turned off ---------------------------------------------------------------------
  const gone = (await json('POST', '/api/spaces', admin, { name: 'Short trip', members: [people.ola.key] })).json.space;
  const goneLink = await make(people.ola.token, { ...good, name: 'Soon gone' }, gone.id);
  same(goneLink.status, 201, `an owner makes one in another space: ${goneLink.text}`);
  same((await send(S, 'DELETE', `/api/spaces/${gone.id}`, { cookie: admin })).status, 200, 'that space is deleted');
  same([(await pub(goneLink.json.token, '', { ip: '10.0.4.1' })).json, fs.existsSync(path.join(S.dataDir, 'modules', 'travel', 'shared-pages', `space-${gone.id}.json`))], [ENDED, false], 'its link has ended and its file is gone');
  same((await json('PATCH', '/api/modules/travel', admin, { enabled: false })).status, 200, 'the Itinerary is turned off');
  same((await pub(T, '', { ip: '10.0.4.2' })).json, ENDED, 'its links have ended');
  same((await json('PATCH', '/api/modules/travel', admin, { enabled: true })).status, 200, 'and on again');
  same([(await pub(T, '', { ip: '10.0.4.3' })).json, (await send(S, 'GET', pages(trip.id), { cookie: people.mo.token })).json], [ENDED, { links: [] }], 'no old link comes back');

  // --- server H: environments (BASE_DOMAIN) -------------------------------------------------------------------------
  {
    const BASE = 'share.test';
    const H = await startServer('h', { BASE_DOMAIN: BASE, ADMIN_LOGIN: 'host', ADMIN_PASSWORD: 'hostpass1234' });
    servers.push(H);
    const at = (sub) => `${sub ? `${sub}.` : ''}${BASE}:${H.port}`;
    const hsend = (method, sub, urlPath, o = {}) => send(H, method, urlPath, { ...o, host: at(sub) });
    const hjson = (method, sub, urlPath, value, o = {}) => hsend(method, sub, urlPath, { ...o, headers: { ...(o.headers || {}), ...JSONH }, body: bodyOf(value) });
    const hostLogin = await hjson('POST', 'admin', '/api/host/login', { login: 'host', password: 'hostpass1234' });
    same(hostLogin.status, 200, `the host admin signs in: ${hostLogin.text}`);
    const hostCookie = hostLogin.setCookies.map((c) => c.split(';')[0]).join('; ');
    const envs = {};
    for (const slug of ['aaa', 'bbb']) {
      same((await hjson('POST', 'admin', '/api/host/environments', { slug, name: `Env ${slug}`, template: 'project', owner: { login: `own${slug}`, password: 'ownerpass1234' } }, { cookies: hostCookie })).status, 201, `environment ${slug}`);
      const owner = (await hjson('POST', slug, '/api/login', { login: `own${slug}`, password: 'ownerpass1234' })).json.token;
      const asHost = (await hjson('POST', slug, '/api/login', { login: 'host', password: 'hostpass1234' })).json.token;
      same((await hjson('POST', slug, '/api/modules/bundled/travel/install', {}, { cookie: asHost })).status < 300, true, `the Itinerary installs in ${slug}`);
      same((await hjson('PATCH', slug, '/api/modules/travel', { enabled: true }, { cookie: asHost })).status, 200, `and is on in ${slug}`);
      const space = (await hjson('POST', slug, '/api/spaces', { name: 'Trip' }, { cookie: owner })).json.space;
      const sh = await hjson('POST', slug, `/api/modules/travel/shared-pages?space=${space.id}`, good, { cookie: owner });
      same(sh.status, 201, `a page link in ${slug}: ${sh.text}`);
      envs[slug] = { token: sh.json.token };
    }
    same((await hsend('GET', 'aaa', `/api/shared/${envs.aaa.token}`, { ip: '10.1.0.1' })).json?.kind, 'page', 'a page link opens on its own environment\'s host');
    same((await hsend('GET', 'bbb', `/api/shared/${envs.aaa.token}`, { ip: '10.1.0.1' })).json, ENDED, 'on another environment\'s host it has ended');
    for (const host of ['', 'admin', 'nope']) {
      const r = await hsend('GET', host, `/api/shared/${envs.aaa.token}`, { ip: '10.1.0.4' });
      ok(r.status === 404 && !r.text.includes('Rome'), `the ${host || 'product'} host: 404, nothing about the link`);
    }
  }
  console.log(`check-share-page: ${n} checks passed`);
} catch (err) {
  failed = true;
  console.error(err);
  for (const s of servers) console.error(`--- server output (last 2000) ---\n${s.out().slice(-2000)}`);
} finally {
  for (const s of servers) await s.stop();
  fs.rmSync(base, { recursive: true, force: true });
}
if (failed) process.exit(1);
