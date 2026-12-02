#!/usr/bin/env node
/*
 * check-whiteboard-comments-lib.mjs -- what a comment thread is on (whiteboard-lib-v-comments.js), and that the page uses it.
 * Guards: the anchor is { block: id } for exactly one picked block and null for none, several (a group picks all its blocks), a pen stroke
 * or a highlighter stroke; a thread is alive while its block is on the board; the quote is the block's words (at most 200 characters) or
 * a plain name; the badges are only for live threads whose block is drawn, at the block's top right; and in whiteboard.js: the manifest
 * says comments are on boards' blocks, the adapter is given to host.ui.comments, and the badge layer is off while presenting.
 * Usage: node modules/whiteboard/test/check-whiteboard-comments-lib.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const mod = path.join(root, 'modules/whiteboard');
let passed = 0;
const fails = [];
const check = (ok, what) => { if (ok) passed += 1; else fails.push(what); };

const lib = new Function(`${fs.readFileSync(path.join(mod, 'src/whiteboard-lib-v-comments.js'), 'utf8')}\nreturn { wbCommentBlock, wbCommentAnchorAt, wbCommentAlive, wbCommentQuote, wbCommentBadges };`)();
const blocks = { n: { type: 'note' }, r: { type: 'rect' }, s: { type: 'stroke' }, h: { type: 'highlight' }, c: { type: 'connector' }, f: { type: 'frame' } };
const get = (id) => blocks[id] || null;

check(JSON.stringify(lib.wbCommentAnchorAt(new Set(['n']), get)) === '{"block":"n"}', 'one picked note: the anchor names it');
check(lib.wbCommentAnchorAt(new Set(['r']), get).block === 'r' && lib.wbCommentAnchorAt(new Set(['c']), get).block === 'c' && lib.wbCommentAnchorAt(new Set(['f']), get).block === 'f', 'a shape, a connector and a frame may hold a thread');
check(lib.wbCommentAnchorAt(new Set(), get) === null, 'nothing picked: no anchor, so Add comment is off');
check(lib.wbCommentAnchorAt(new Set(['n', 'r']), get) === null, 'two picked (or a group): no one block, no anchor');
check(lib.wbCommentAnchorAt(new Set(['s']), get) === null && lib.wbCommentAnchorAt(new Set(['h']), get) === null, 'a pen stroke or a highlighter stroke may not hold a thread');
check(lib.wbCommentAnchorAt(new Set(['gone']), get) === null, 'a picked id that is not on the board: no anchor');

check(lib.wbCommentBlock({ block: 'n' }) === 'n' && lib.wbCommentBlock(null) === '' && lib.wbCommentBlock({ doc: 'x' }) === '' && lib.wbCommentBlock({ block: 7 }) === '', 'an anchor of another shape names no block');
const has = (id) => id in blocks;
check(lib.wbCommentAlive({ block: 'n' }, has) && !lib.wbCommentAlive({ block: 'gone' }, has) && !lib.wbCommentAlive({}, has), 'a thread is alive while its block is on the board');
const after = { ...blocks }; delete after.n;
check(!lib.wbCommentAlive({ block: 'n' }, (id) => id in after), 'a deleted block: its thread is detached');
check(lib.wbCommentAlive({ block: 'n' }, has), 'the block back (undo): the same thread is alive again with nothing written');

const words = (b) => ({ note: '  Check   this\nout ' }[b.type] || '');
check(lib.wbCommentQuote(blocks.n, words) === 'Check this out', 'the quote is the block\'s words on one line');
const long = lib.wbCommentQuote(blocks.n, () => 'x'.repeat(500));
check(long.length === 200 && long.endsWith('…'), 'a long quote is cut to 200 characters');
check(lib.wbCommentQuote(blocks.r, words) === 'a rectangle' && lib.wbCommentQuote({ type: 'diamond' }, words) === 'a shape' && lib.wbCommentQuote(blocks.c, words) === 'a connector', 'a block with no words is quoted by a plain name');
check(lib.wbCommentQuote(null, words) === '', 'no block: no quote');

const reach = (id) => ({ n: { x1: 100, y0: 20 }, r: { x1: 300, y0: 50 } }[id] || null);
const threads = [
  { id: 't1', anchor: { block: 'n' }, count: 2, resolved: false, alive: true },
  { id: 't2', anchor: { block: 'r' }, count: 1, resolved: true, alive: true },
  { id: 't3', anchor: { block: 'gone' }, count: 4, resolved: false, alive: false },
  { id: 't4', anchor: { block: 'c' }, count: 1, resolved: false, alive: true },
  { id: 't5', anchor: { doc: 'x' }, count: 1, resolved: false, alive: true },
];
const badges = lib.wbCommentBadges(threads, 't2', reach);
check(badges.length === 2 && badges[0].id === 't1' && badges[1].id === 't2', 'a badge for each live thread whose block is drawn, none for a detached one, an unknown anchor or a block not drawn');
check(badges[0].x === 100 && badges[0].y === 20 && badges[0].count === 2 && !badges[0].resolved && !badges[0].current, 'a badge sits at the block\'s top right with the comment count');
check(badges[1].resolved && badges[1].current, 'a resolved thread is marked so, and the open one is current');
check(lib.wbCommentBadges(null, null, reach).length === 0, 'no threads: no badges');

const manifest = JSON.parse(fs.readFileSync(path.join(mod, 'module.json'), 'utf8'));
check(manifest.comments && manifest.comments.parts && manifest.comments.parts.board === 'block' && Object.keys(manifest.comments.parts).length === 1, 'module.json: comments are on the blocks of a board (until core reads the object parts, server/comments.js objectAlive)');
const page = fs.readFileSync(path.join(mod, 'src/whiteboard.js'), 'utf8');
check(/host\.ui\.comments\(\{[\s\S]*anchorAt: commentAnchorAt[\s\S]*isAlive:[\s\S]*mark: commentDraw[\s\S]*clear:[\s\S]*scrollTo: commentScrollTo/.test(page), 'whiteboard.js: the adapter (anchorAt, isAlive, mark, clear, scrollTo) is given to host.ui.comments');
check(/commentsShow\(\);\s*\n\s*sweepSoon\(\);/.test(page) && /started = true;\s*\n\s*commentsStart\(\);/.test(page), 'whiteboard.js: the board\'s threads are shown when a board opens and when another is shown');
const css = fs.readFileSync(path.join(mod, 'src/whiteboard.css'), 'utf8');
check(/\.app\.wb-presenting \.wb-comment-marks\s*\{\s*display: none/.test(css), 'whiteboard.css: the badges are off while presenting');
check(!/#[0-9a-fA-F]{3,8}\b/.test(css.slice(css.indexOf('comment badges'), css.indexOf('@media print'))), 'whiteboard.css: the badges use theme tokens, no colour of their own');

if (fails.length) {
  for (const f of fails) console.error(`FAIL ${f}`);
  console.error(`check-whiteboard-comments-lib: ${fails.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`check-whiteboard-comments-lib: OK, ${passed} checks`);
