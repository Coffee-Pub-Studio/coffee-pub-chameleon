#!/usr/bin/env node
/*
 * check-whiteboard-board-list.mjs -- the list of boards the Whiteboard opens on (plan-organise-objects.md, step 4, part 1).
 * Guards, with no browser: the author fields a board record keeps (made once, cleaned, kept through a rename); the stats read
 * from a board's blocks (count, last change); the objects the list is given (live boards, then deleted ones with the days left,
 * only for someone who may bring them back; "Someone" for a board with no author); the words under a board; the tool hold that
 * takes the board's own switch and buttons away while the list shows and makes them again in the same order; the agent's addBoard
 * (the agent is the author); and, read from the page's source, that the page opens on the list, a link opens its board, Back is in
 * the title bar, and the list is host.ui.objectList (not hand-drawn).
 * Usage: node modules/whiteboard/test/check-whiteboard-board-list.mjs [path to the module's src folder]. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const src = path.resolve(process.argv[2] || path.join(root, 'modules/whiteboard/src'));
let passed = 0;
const fails = [];
const ok = (c, m) => { if (c) passed += 1; else fails.push(m); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const NAMES = ['wbBoardPicture', 'wbPictureColour', 'wbPictureGround', 'wbClean', 'WB_BOARDPIC', 'wbCleanTags', 'wbTagsKey', 'wbTagsRecord', 'wbPurgeOwns', 'wbCleanBoardRecord', 'wbBoardList', 'wbBoardStats', 'wbBoardAuthor', 'wbBoardObjects', 'wbBlocksWord', 'wbToolHold', 'WB_NO_AUTHOR', 'WB_BOARD_WHO_NAME_MAX'];
let L = {};
let parts = [];
try {
  parts = fs.readdirSync(src).filter((f) => /^whiteboard-lib-[a-z]-.*\.js$/.test(f)).sort().map((f) => fs.readFileSync(path.join(src, f), 'utf8'));
  const grab = NAMES.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ');
  L = new Function('window', 'document', `${parts.join('\n')}\nreturn { ${grab} };`)({ devicePixelRatio: 1 }, undefined);
} catch (err) { fails.push(`the libs do not load: ${err.message}`); }
for (const n of NAMES) if (typeof L[n] === 'undefined') fails.push(`the libs have no ${n}`);

if (!fails.length) {
  const rec = (id, extra = {}) => ({ id, type: 'board-record', name: `Board ${id}`, order: 1, by: 'u1', at: '2026-11-12T10:00:00.000Z', ...extra });
  // ---- the author fields
  const a = L.wbCleanBoardRecord(rec('b2', { madeBy: 'u7', madeByName: '  Ana  ' }));
  ok(a.madeBy === 'u7' && a.madeByName === 'Ana', 'a record keeps who made it and the name, cleaned');
  const long = L.wbCleanBoardRecord(rec('b3', { madeBy: 'x'.repeat(200), madeByName: 'y'.repeat(200) }));
  ok(long.madeBy.length <= 64 && long.madeByName.length <= L.WB_BOARD_WHO_NAME_MAX, 'the author fields are cut to their limits');
  const none = L.wbCleanBoardRecord(rec('b4'));
  ok(none.madeBy === '' && none.madeByName === '', 'a record from before has no author (no migration)');
  const odd = L.wbCleanBoardRecord(rec('b5', { madeBy: 5, madeByName: { x: 1 } }));
  ok(odd.madeBy === '' && odd.madeByName === '', 'a field that is not text is dropped');
  ok(L.wbBoardList([]).every((r) => r.madeBy === '' && r.madeByName === ''), 'the implicit first board has no author');
  // ---- tags
  const clean = (ids) => (Array.isArray(ids) ? ids.filter((x) => typeof x === 'string').slice(0, 8) : []);
  ok(L.wbTagsKey('b2') === 'tags:b2', 'a board\'s tags live at tags:<id>');
  const tr = L.wbCleanTags({ id: 'b2', type: 'tags', tags: ['a', 'b'], by: 'u1', at: '2026-12-01T00:00:00.000Z' }, 'b2', clean);
  ok(tr && tr.tags.join() === 'a,b' && tr.by === 'u1', 'a tags record is read');
  ok(L.wbCleanTags({ id: 'b3', type: 'tags', tags: ['a'] }, 'b2', clean) === null && L.wbCleanTags({ id: 'b2', type: 'board-record' }, 'b2', clean) === null && L.wbCleanTags(null, 'b2', clean) === null, 'a record for another board, of another type or empty is not one');
  ok(same(L.wbTagsRecord('b2', ['a'], 'u1', 'T'), { id: 'b2', type: 'tags', tags: ['a'], by: 'u1', at: 'T' }), 'a record is made');
  ok(L.wbPurgeOwns('b2', 'tags:b2') && !L.wbPurgeOwns('b2', 'tags:b20') && !L.wbPurgeOwns('b2', 'tags:main'), 'a purge owns its board\'s tags record and no other');
  // ---- the picture of a board
  const blk = (o) => L.wbClean({ id: 'x', by: 'u', at: '2026-12-01T00:00:00.000Z', z: 1, ...o });
  const pic = L.wbBoardPicture([
    blk({ id: 'a', type: 'rect', x: 0, y: 0, w: 100, h: 60, fill: 'gold', stroke: 'auto' }),
    blk({ id: 'b', type: 'note', x: 200, y: 100, w: 180, h: 180, text: 'words never drawn', fill: 'rose' }),
    blk({ id: 'c', type: 'rect', x: 50, y: 300, w: 40, h: 40, fill: '#336699', stroke: 'auto' }),
    blk({ id: 'd', type: 'rect', x: 400, y: 0, w: 40, h: 40, fill: 'none', stroke: 'auto' }),
  ]);
  ok(pic.items.length === 4 && pic.bounds && pic.bounds.x0 <= 0 && pic.bounds.x1 >= 440 && pic.bounds.y1 >= 340, 'the picture holds every block and the box round them');
  ok(!JSON.stringify(pic).includes('words never drawn'), 'the picture has no words');
  ok(pic.items.find((r) => r.x0 === 50).fill === '#336699', 'a custom colour is used as it is');
  ok(/^var\(/.test(pic.items.find((r) => r.x0 === 0).fill) && pic.items.find((r) => r.x0 === 400).fill === '', 'a theme colour is a token; none is an outline');
  ok(L.wbBoardPicture([]).bounds === null && L.wbBoardPicture(null).items.length === 0, 'an empty board is no blocks and no box (its background alone)');
  const many = Array.from({ length: 900 }, (_x, i) => blk({ id: `m${i}`, type: 'rect', x: i * 10, y: 0, w: 8, h: 8, fill: 'gold', stroke: 'auto', z: i }));
  ok(L.wbBoardPicture(many).items.length === L.WB_BOARDPIC.cap, 'a very full board draws at most the cap');
  ok(typeof L.wbPictureGround('default') === 'string' && L.wbPictureGround('#112233') === '#112233' && L.wbPictureGround('nonsense') === L.wbPictureGround('default'), 'the background reads as CSS; a custom one as it is; an unknown one as the default');
  // ---- stats
  ok(same(L.wbBoardStats([]), { count: 0, last: '' }) && same(L.wbBoardStats(null), { count: 0, last: '' }), 'no blocks: count 0, no change');
  const st = L.wbBoardStats([{ key: 'k1', updatedAt: '2026-11-01T10:00:00.000Z' }, { key: 'k2', updatedAt: '2026-11-05T10:00:00.000Z' }, { key: 'k3', updatedAt: Date.parse('2026-11-03T10:00:00.000Z') }, null, { updatedAt: 'x' }]);
  ok(st.count === 3 && st.last === '2026-11-05T10:00:00.000Z', `count and the newest change are read (${JSON.stringify(st)})`);
  // ---- the objects
  const day = 86400000;
  const now = Date.parse('2026-11-20T10:00:00.000Z');
  const recs = [rec('main', { order: 0, madeBy: 'u1', madeByName: 'Thomas' }), rec('b2', { order: 1 }),
    rec('b9', { order: 2, deleted: true, trashedAt: new Date(now - 2 * day).toISOString(), madeByName: 'Ana' })];
  const stats = new Map([['main', { count: 4, last: '2026-11-19T09:00:00.000Z' }], ['b9', { count: 1, last: '' }]]);
  const objs = L.wbBoardObjects(recs, stats, now, true);
  ok(objs.map((o) => o.id).join() === 'main,b2,b9', 'live boards first, then the deleted one');
  ok(objs[0].author === 'Thomas' && objs[1].author === 'Someone', 'the author is shown, else Someone');
  ok(objs[0].at === '2026-11-19T09:00:00.000Z' && objs[1].at === '2026-11-12T10:00:00.000Z', 'the change time is the last block change, else the time the record was saved');
  ok(objs[0].blocks === 4 && objs[1].blocks === null, 'a board with no read yet has no count');
  ok(objs[2].trashed && objs[2].trashed.left === 5 && objs[2].blocks === 1, 'a deleted board shows the days left (7 minus 2)');
  ok(L.wbBoardObjects(recs, stats, now, false).map((o) => o.id).join() === 'main,b2', 'a viewer does not get the deleted boards');
  ok(L.wbBoardObjects(recs, null, now, true).length === 3, 'no stats at all still lists every board');
  ok(L.wbBlocksWord(0) === 'Empty' && L.wbBlocksWord(1) === '1 block' && L.wbBlocksWord(12) === '12 blocks' && L.wbBlocksWord(null) === '', 'the words under a board');
  // ---- the tool hold, with a fake host
  const log = [];
  let n = 0;
  const fake = {
    ui: {
      toolbarButton: (o) => { const id = `btn-${o.id}-${++n}`; log.push(`make ${id}`); return { set: (x) => log.push(`set ${id} ${JSON.stringify(x)}`), destroy: () => log.push(`destroy ${id}`) }; },
      viewSwitch: (o) => { const id = `sw-${o.id}-${++n}`; log.push(`make ${id}`); return { set: (v) => log.push(`set ${id} ${v}`), destroy: () => log.push(`destroy ${id}`) }; },
    },
    toolbar: { set: (items) => { log.push(`own ${items.map((i) => i.id).join('+')}`); return Promise.resolve(true); } },
  };
  const hold = L.wbToolHold(fake);
  const sw = hold.switch({ id: 'tool', value: 'hand', options: [] });
  const b1 = hold.button({ id: 'cut' });
  const b2 = hold.button({ id: 'copy' });
  await hold.own([{ id: 'zoom' }]);
  ok(log.filter((l) => l.startsWith('make')).length === 3 && log.includes('own zoom'), 'made while the board shows: the SDK makes them at once');
  log.length = 0;
  hold.park();
  ok(hold.parked && log.filter((l) => l.startsWith('destroy')).length === 3 && log.includes('own '), 'park takes every switch and button away and empties the title bar');
  log.length = 0;
  sw.set('pen'); b1.set({ disabled: true });
  ok(log.length === 0, 'a change made while parked is not sent to the SDK');
  await hold.own([{ id: 'zoom2' }]);
  ok(log.length === 0, 'the title bar items made while parked wait');
  b2.destroy();
  hold.resume();
  const made = log.filter((l) => l.startsWith('make'));
  ok(made.length === 2 && /sw-tool/.test(made[0]) && /btn-cut/.test(made[1]), 'resume makes the ones that are left again, in the order they were made');
  ok(log.includes('own zoom2') && !hold.parked, 'and puts the latest title bar items back');
  log.length = 0;
  hold.park(); hold.park(); hold.resume(); hold.resume();
  ok(log.filter((l) => l === 'own ').length === 1 && log.filter((l) => l === 'own zoom2').length === 1, 'park and resume twice do the work once');
}

// ---- the page, read as source
const page = fs.readFileSync(path.join(src, 'whiteboard.js'), 'utf8');
const html = fs.readFileSync(path.join(src, 'whiteboard.html'), 'utf8');
const actionsSrc = fs.readFileSync(path.join(src, 'whiteboard-lib-actions.js'), 'utf8');
ok(/madeBy: who\.by/.test(actionsSrc) && /madeByName: ctx\.credit/.test(actionsSrc), 'an agent\'s addBoard writes the agent as the author');
ok(/groups: \['alpha', 'tag', 'author', 'date'\]/.test(page) && /tags: b\.tags/.test(page), 'Organise offers Tag and a board\'s tag ids reach the list');
ok(/looks: \['list', 'thumbs'\]/.test(page) && /thumb: drawThumb/.test(page), 'the list offers List and Thumbnails, and draws a board\'s picture');
ok(/host\.ui\.objectList\(boardsEl/.test(page) && !/createElement\('li'\)/.test(page.slice(page.indexOf('the list of boards'))), 'the list is host.ui.objectList, not drawn by hand');
ok(/\n {2}showList\(\);\n {2}landingChance = true;/.test(page), 'the page starts on the list');
ok(/host\.objects\.onOpen\([\s\S]{0,500}showBoard\(ref\.id\)/.test(page), 'a link or search result opens its board');
ok(/id: 'back', title: 'Back to all boards', icon: 'arrow-left', zone: 'start'/.test(page) && /e\.id === 'back'/.test(page), 'Back is in the title bar, as Documents has it');
ok(/landingChance\) showBoard\(\)/.test(page), 'a presentation to everyone on the last board, heard as the page starts, opens that board');
ok(!/label: 'Manage boards/.test(page) && !/label: 'Manage boards/.test(parts.join('\n')), 'there is no Manage boards entry any more');
ok(/<div id="boards" class="wb-boards" hidden><\/div>/.test(html) && /data-view="board"/.test(html), 'the page has the list\'s place');
const manifest = JSON.parse(fs.readFileSync(path.join(src, '..', 'module.json'), 'utf8'));
ok(Boolean(manifest.version), 'the module has a version');

if (fails.length) { for (const f of fails) console.error(`FAIL ${f}`); console.error(`check-whiteboard-board-list: ${fails.length} failed, ${passed} passed`); process.exit(1); }
console.log(`check-whiteboard-board-list: OK, ${passed} checks`);
