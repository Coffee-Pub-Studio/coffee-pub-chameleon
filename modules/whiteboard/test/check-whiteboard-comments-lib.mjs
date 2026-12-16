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

const lib = new Function(`${fs.readFileSync(path.join(mod, 'src/whiteboard-lib-v-comments.js'), 'utf8')}\nreturn { wbCommentBlock, wbCommentAnchorAt, wbCommentAlive, wbCommentQuote, wbCommentBadges, wbCommentPin, wbCommentPinAt, wbCommentSpot, wbCommentPinQuote, wbCommentWordAt, wbCommentPlainWords, wbCommentGrab, wbCommentTip, wbCommentBlockUnder, wbCommentFrameUnder, wbCommentKey, wbCommentMovesPrune, wbCommentMoved, wbCommentRefind };`)();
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
const badges = lib.wbCommentBadges(threads, 't2', { reach, box: () => null });
check(badges.length === 2 && badges[0].id === 't1' && badges[1].id === 't2', 'a badge for each live thread whose block is drawn, none for a detached one, an unknown anchor or a block not drawn');
check(badges[0].x === 100 && badges[0].y === 20 && badges[0].count === 2 && !badges[0].resolved && !badges[0].current, 'a badge sits at the block\'s top right with the comment count');
check(badges[1].resolved && badges[1].current, 'a resolved thread is marked so, and the open one is current');
check(lib.wbCommentBadges(null, null, { reach, box: () => null }).length === 0, 'no threads: no badges');


// Pins (#1419): a thread on a spot of the board, or on a spot of a block.
const rect = { a: { x0: 100, y0: 100, x1: 300, y1: 200 } };
const box = (id) => rect[id] || null;
const freePin = lib.wbCommentPinAt({ x: 5.04, y: -6.26 }, null, box);
check(JSON.stringify(freePin) === '{"at":{"x":5,"y":-6.3}}', 'a press on the empty board: a free point, to a tenth');
const onBlock = lib.wbCommentPinAt({ x: 150, y: 125 }, { id: 'a', type: 'note' }, box);
check(onBlock.block === 'a' && onBlock.dx === 0.25 && onBlock.dy === 0.25 && onBlock.at.x === 150, 'a press on a block: the point and its share of the block\'s width and height');
check(!('block' in lib.wbCommentPinAt({ x: 150, y: 125 }, { id: 'a', type: 'stroke' }, box)), 'a press on a pen stroke is a free point: a stroke may not hold a thread');
check(!('block' in lib.wbCommentPinAt({ x: 150, y: 125 }, { id: 'gone', type: 'note' }, box)), 'a press on a block that is not drawn is a free point');
const outside = lib.wbCommentPinAt({ x: 500, y: -50 }, { id: 'a', type: 'note' }, box);
check(outside.dx === 1 && outside.dy === 0, 'a press past the block\'s edge keeps its share between 0 and 1');
check(lib.wbCommentPin({ at: { x: 1, y: 2 } }).at.y === 2 && lib.wbCommentPin({ at: { x: 1, y: 2 }, block: 'a', dx: 0.5, dy: 0.5 }).block === 'a', 'a pin\'s anchor is read back as it was kept');
check(lib.wbCommentPin({ block: 'a' }) === null && lib.wbCommentPin({ at: { x: 'one', y: 2 } }) === null && lib.wbCommentPin({ at: { x: 1, y: 2 }, block: 'a', dx: 2, dy: 0 }) === null && lib.wbCommentPin({ at: { x: 1e9, y: 2 } }) === null && lib.wbCommentPin(null) === null, 'a block anchor, bad numbers and a share past 1 are not pins');
check(lib.wbCommentAlive({ at: { x: 1, y: 2 } }, () => false), 'a free pin is always alive');
check(lib.wbCommentAlive(onBlock, (id) => id === 'a') && !lib.wbCommentAlive(onBlock, () => false), 'a pin on a block is alive while the block is on the board (a deleted block: detached; undo: alive again)');
check(lib.wbCommentAlive({ block: 'a' }, (id) => id === 'a'), 'a block\'s thread is alive as before');
const where = { reach: (id) => ({ n: { x1: 100, y0: 20 } }[id] || null), box };
check(JSON.stringify(lib.wbCommentSpot(freePin, where)) === '{"x":5,"y":-6.3,"pin":true}', 'a free pin sits at its point');
check(JSON.stringify(lib.wbCommentSpot(onBlock, where)) === '{"x":150,"y":125,"pin":true}', 'a pin on a block sits at its share of the block\'s box');
const moved = { ...rect, a: { x0: 400, y0: 0, x1: 600, y1: 100 } };
check(JSON.stringify(lib.wbCommentSpot(onBlock, { reach: where.reach, box: (id) => moved[id] || null })) === '{"x":450,"y":25,"pin":true}', 'the block moved or resized: the pin goes with it');
check(lib.wbCommentSpot({ at: { x: 1, y: 1 }, block: 'zz', dx: 0, dy: 0 }, where) === null, 'a pin on a block that is not drawn has no spot');
check(JSON.stringify(lib.wbCommentSpot({ block: 'n' }, where)) === '{"x":100,"y":20,"pin":false}', 'a block\'s thread keeps its badge at the block\'s top right');
const pinBadges = lib.wbCommentBadges([{ id: 'p1', anchor: freePin, count: 3, alive: true }, { id: 'p2', anchor: onBlock, count: 1, resolved: true, alive: true }, { id: 'p3', anchor: onBlock, count: 1, alive: false }, { id: 'b1', anchor: { block: 'n' }, count: 2, alive: true }], 'p2', where);
check(pinBadges.map((b) => `${b.id}:${b.pin}`).join() === 'p1:true,p2:true,b1:false', 'badges: the live pins and block threads, a detached one left out');
check(pinBadges[1].resolved && pinBadges[1].current && pinBadges[0].count === 3, 'a pin\'s badge says its count, and whether it is resolved or open');
// A pin is movable only where the host says this person may move it (`mayMove`); a block's badge is never a pin to drag.
const mv = lib.wbCommentBadges([{ id: 'm1', anchor: freePin, count: 1, alive: true, mayMove: true }, { id: 'm2', anchor: freePin, count: 1, alive: true, mayMove: false }, { id: 'm3', anchor: onBlock, count: 1, alive: true, mayMove: false }, { id: 'm4', anchor: onBlock, count: 1, alive: true, mayMove: true }, { id: 'm5', anchor: { block: 'n' }, count: 1, alive: true, mayMove: true }, { id: 'm6', anchor: freePin, count: 1, alive: true }], null, where);
check(mv.map((b) => `${b.id}:${b.movable}`).join() === 'm1:true,m2:false,m3:false,m4:true,m5:false,m6:false', 'badges: a pin is movable only when mayMove is true; a pin with mayMove false or none, and a block\'s badge, are not');
check(mv[1].pin && mv[1].id === 'm2' && mv[1].thread.mayMove === false, 'a pin that may not be moved is still a pin and still opens its thread');
const words2 = (b) => (b.type === 'note' ? 'Check this' : '');
check(lib.wbCommentPinQuote(null, words2) === 'a spot on the board', 'a free pin is quoted "a spot on the board"');
check(lib.wbCommentPinQuote({ type: 'note' }, words2) === 'Check this' && lib.wbCommentPinQuote({ type: 'image' }, words2) === 'a picture', 'a pin on a block is quoted by the block\'s words, else its name');


// Moving a pin by dragging it (#1419).
const grab = lib.wbCommentGrab({ x: 205, y: 118 }, { x: 200, y: 130 });
check(grab.dx === 5 && grab.dy === -12, 'the grab is how far the press was from the pin\'s tip');
check(JSON.stringify(lib.wbCommentTip({ x: 305, y: 218 }, grab)) === '{"x":300,"y":230}', 'the tip follows the pointer by the grab, not the pointer itself');
const stack = [{ id: 'frame', type: 'frame', z: 0 }, { id: 'pic', type: 'image', z: 3 }, { id: 'stroke', type: 'stroke', z: 9 }, { id: 'none', type: 'note', z: 8 }, { id: 'conn', type: 'connector', z: 4 }];
const boxes = { frame: { x0: 0, y0: 0, x1: 500, y1: 400 }, pic: { x0: 100, y0: 100, x1: 300, y1: 200 }, stroke: { x0: 0, y0: 0, x1: 500, y1: 400 }, none: { x0: 10, y0: 10, x1: 10, y1: 50 }, conn: null };
const boxOf = (id) => boxes[id] || null;
check(JSON.stringify(lib.wbCommentBlockUnder({ x: 150, y: 150 }, stack, boxOf)) === '{"id":"pic","type":"image"}', 'under a point: the topmost block whose box holds it (the picture in the frame)');
check(JSON.stringify(lib.wbCommentBlockUnder({ x: 400, y: 300 }, stack, boxOf)) === '{"id":"frame","type":"frame"}', 'under a point only the frame holds: the frame; a stroke over everything is never the block');
check(lib.wbCommentBlockUnder({ x: 600, y: 300 }, stack, boxOf) === null && lib.wbCommentBlockUnder({ x: 10, y: 20 }, [stack[3]], boxOf) === null, 'no block under it, or only a block with no area: none');
const nested = [{ id: 'outer', type: 'frame', z: 9 }, { id: 'inner', type: 'frame', z: 1 }, { id: 'note', type: 'note', z: 2 }];
const nestedBoxes = { outer: { x0: 0, y0: 0, x1: 500, y1: 400 }, inner: { x0: 50, y0: 50, x1: 250, y1: 250 }, note: { x0: 60, y0: 60, x1: 100, y1: 100 } };
const nb = (id) => nestedBoxes[id] || null;
check(lib.wbCommentBlockUnder({ x: 70, y: 70 }, nested, nb).id === 'note', 'a block in a frame is the deeper one even when a frame has the higher z');
check(lib.wbCommentBlockUnder({ x: 200, y: 200 }, nested, nb).id === 'inner' && lib.wbCommentBlockUnder({ x: 400, y: 300 }, nested, nb).id === 'outer', 'with no block, the smallest frame that holds the point');
check(lib.wbCommentFrameUnder({ x: 70, y: 70 }, nested, nb).id === 'inner' && lib.wbCommentFrameUnder({ x: 700, y: 70 }, nested, nb) === null, 'a press on a frame\'s empty inside is on the smallest frame there; outside every frame, none');
const oldAnchor = { at: { x: 5, y: 6 } };
const newAnchor = { at: { x: 50, y: 60 } };
const moves = new Map([['t', { anchor: newAnchor, until: 1000 }]]);
const held = [{ id: 't', anchor: oldAnchor, count: 1 }, { id: 'u', anchor: { block: 'a' }, count: 1 }];
const drawn = lib.wbCommentMoved(held, moves, 500);
check(JSON.stringify(drawn[0].anchor) === JSON.stringify(newAnchor), 'a moved pin is drawn where it was dropped');
check(JSON.stringify(drawn[1].anchor) === '{"block":"a"}', 'a thread that was not moved is drawn as it is');
check(lib.wbCommentMoved(held, moves, 1500)[0].anchor.at.x === 5, 'past its time (the save did not happen) the pin is drawn where the host has it');
check(JSON.stringify(lib.wbCommentRefind(moves, held, oldAnchor, 500)) === JSON.stringify(newAnchor), 'the host asking for a fresher anchor is told where the pin was dropped');
check(lib.wbCommentRefind(moves, held, oldAnchor, 1500) === null && lib.wbCommentRefind(moves, held, { block: 'a' }, 500) === null, 'nothing for a pin past its time, or one that was not moved');
lib.wbCommentMovesPrune(moves, held, 500);
check(moves.size === 1, 'a move waiting to be saved is kept');
lib.wbCommentMovesPrune(moves, [{ id: 't', anchor: newAnchor }], 500);
check(moves.size === 0, 'once a thread holds the new anchor (it was saved) the move is dropped');
const moves2 = new Map([['t', { anchor: newAnchor, until: 100 }]]);
lib.wbCommentMovesPrune(moves2, held, 500);
check(moves2.size === 0, 'a move past its time is dropped');
const moves3 = new Map([['t', { anchor: newAnchor, until: 1000 }]]);
lib.wbCommentMovesPrune(moves3, [{ id: 'u', anchor: oldAnchor }], 500);
check(moves3.size === 0, 'a move whose thread is gone is dropped');
check(lib.wbCommentWordAt('Meet at the harbour gate', 12) === 'harbour' && lib.wbCommentWordAt('Meet at the harbour gate', 7) === 'at', 'the word at a place in text is the run around it');
check(lib.wbCommentWordAt('Meet at the harbour gate', 3) === 'Meet' && lib.wbCommentWordAt('Meet at', 7) === 'at', 'at a word\'s end it is that word; at the end of the text, the last word');
check(lib.wbCommentWordAt('one  two', 3) === 'one' && lib.wbCommentWordAt('one  two', 4) === '' && lib.wbCommentWordAt('   ', 1) === '' && lib.wbCommentWordAt('', 0) === '', 'just after a word it is that word; further into a gap, no word');
check(lib.wbCommentWordAt("don't - go", 3) === "don't" && lib.wbCommentWordAt('x'.repeat(100), 5).length === 80, 'an apostrophe stays in a word; a very long run is cut');
const plain = lib.wbCommentPlainWords;
check(plain('Plan the **route** and *check* `it`') === 'Plan the route and check it', 'bold, italic and code marks come off');
check(plain('- one\n- two\n1. three\n## Head\n> quote') === 'one two three Head quote', 'list, heading and quote marks at a line start come off, on one line');
check(plain('see [the map](https://example.com/x) now') === 'see the map now', 'a link is kept as its words');
check(plain('2 * 3 = 6 and snake_case stays') === '2 * 3 = 6 and snake_case stays', 'a lone star and an underscore inside a word stay');
check(plain('') === '' && plain(null) === '', 'nothing, nothing');
check(pinBadges.every((b) => b.thread && b.thread.id === b.id), 'each badge carries its thread');

const manifest = JSON.parse(fs.readFileSync(path.join(mod, 'module.json'), 'utf8'));
check(manifest.comments === true && manifest.refs.produces.some((p) => p.kind === 'board' && p.parts.includes('block')), 'module.json: comments are on, and a board\'s blocks are the parts of the board (refs.produces), so a board with blocks is alive with no record');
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
