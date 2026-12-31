  // ---- whiteboard-lib-actions.js: what an agent may ask of the Whiteboard (documentation/plans/plan-agent-documents-whiteboard.md) ----
  // One copy of each rule, run by the server's runner for an agent's request (server/module-actions.js) and by the page. No page in it:
  // each handler reads the board through `ctx` and answers what to write ({ writes, ref, data }); a throw is the refusal, its message
  // the sentence the agent reads. It uses the block libraries (lib-a, lib-e-block-*, lib-k, lib-m, lib-s), which run here without a
  // page: every block is cleaned by wbClean, as the page cleans it, and written as the agent's (`by`), on top (`z`).
  // Not here: strokes, highlights, the eraser (a drawing by hand is not an agent's tool), Clear, a board's delete or purge, the
  // background, Present and pointers.

  const WB_ACT_BLOCK_TYPES = ['note', 'text', 'shape', 'frame', 'timer'];
  const WB_ACT_SHAPES = ['rect', 'ellipse', 'rounded', 'diamond', 'pill', 'parallelogram'];
  const WB_ACT_GAP = 40;
  const WB_ACT_COMMENT_MAX = 2000; // a comment's words (core's comment rules)
  const WB_ACT_FILES_MOST = 250; // the files one board links (server/module-links.js LIMITS.perItem); a plain sentence before the server's
  const WB_ACT_PICTURES = ['JPEG', 'PNG', 'WebP', 'GIF']; // the Vault's words for the pictures host.files.src draws (server/index.js FILE_WORDS)
  const WB_ACT_REMOVE_MAX = 10; // the keys one request may write or remove (server/module-actions.js LIMITS.writes)
  const WB_ACT_ARRANGE = ['align-left', 'align-center', 'align-right', 'align-top', 'align-middle', 'align-bottom', 'distribute-horizontal', 'distribute-vertical', 'group', 'ungroup', 'lock', 'unlock', 'front', 'back'];

  const wbActGiven = (v) => v !== undefined && v !== null && v !== '';
  // The board an action is about: its id (`main` when left out), and the sentence when it is not one that is here.
  function wbActBoard(input, ctx) {
    const id = wbActGiven(input.board) ? String(input.board) : 'main';
    if (!WB_BOARD_ID_RE.test(id)) throw new Error('that board is not here');
    if (id !== 'main') {
      const rec = wbCleanBoardRecord(ctx.read(`board:${id}`));
      if (!rec || wbBoardTrashed(rec)) throw new Error('that board is not here');
    } else {
      const rec = ctx.read('board:main');
      if (rec && wbBoardTrashed(wbCleanBoardRecord(rec))) throw new Error('that board is not here');
    }
    return id;
  }
  // A board's name, as the comment keeps it (`where`): from its record, "Board 1" for the first when it has none.
  function wbActBoardName(id, ctx) {
    const records = ctx.list('board:').map((r) => wbCleanBoardRecord(r.value)).filter(Boolean);
    const found = wbBoardList(records).find((r) => r.id === id);
    return found && found.name ? found.name : 'Board 1';
  }
  const wbActRef = (id, ctx) => ({ module: 'whiteboard', kind: 'board', id, scope: 'space', space: ctx.space.id });
  // The board's blocks as the page would read them: [block], each cleaned.
  function wbActBlocks(board, ctx) {
    const out = [];
    for (const row of ctx.list(wbBlockPrefix(board))) {
      const b = wbClean(row.value);
      if (b) out.push(b);
    }
    return out;
  }
  const wbActKey = (board, id) => `${wbBlockPrefix(board)}${id}`;
  const wbActWho = (ctx) => ({ by: typeof ctx.byKey === 'string' ? ctx.byKey : '', at: new Date(typeof ctx.now === 'number' ? ctx.now : Date.now()).toISOString() });
  function wbActNum(v, name, lo, hi) {
    if (!wbActGiven(v)) return null;
    const n = typeof v === 'number' ? v : NaN;
    if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${name} must be a number from ${lo} to ${hi}.`);
    return Math.round(n * 10) / 10;
  }
  function wbActColour(v, name) {
    if (!wbActGiven(v)) return null;
    if (v === 'none' || v === 'auto' || wbIsColour(v)) return v;
    throw new Error(`${name} is not a colour the board has.`);
  }
  // Where a new block goes when no place is given: to the right of what is on the board, at its top.
  function wbActFree(blocks, w) {
    const placed = blocks.filter((b) => { const d = blockTypes.get(b.type); return d && !d.attached; });
    if (!placed.length) return { x: 80, y: 80 };
    const right = Math.max(...placed.map((b) => b.x + (typeof b.w === 'number' ? b.w : 0)));
    return { x: Math.round(right + WB_ACT_GAP), y: Math.round(Math.min(...placed.map((b) => b.y))) };
  }
  const wbActTop = (blocks) => blocks.reduce((m, b) => Math.max(m, typeof b.z === 'number' ? b.z : 0), 0) + 1;
  const wbActWords = (v, name, max) => {
    if (!wbActGiven(v)) return null;
    const t = String(v);
    if (t.length > max) throw new Error(`${name} can be ${max} characters at most.`);
    return t;
  };
  // The fields a request may set on a note, text block, shape or frame, checked, as the raw block fields.
  function wbActFields(input, type) {
    const f = {};
    const text = wbActWords(input.text, 'text', WB_LIMITS.text);
    if (text !== null) f[type === 'frame' ? 'title' : 'text'] = type === 'frame' ? text.replace(/\s+/g, ' ').trim().slice(0, 120) : text;
    for (const k of ['w', 'h']) { const n = wbActNum(input[k], k, 20, WB_LIMITS.size); if (n !== null) f[k] = n; }
    for (const k of ['fill', 'stroke', 'ink']) { const c = wbActColour(input[k], k); if (c !== null) f[k] = c; }
    if (wbActGiven(input.size)) {
      if (!WB_SIZE_BY_ID.has(input.size)) throw new Error(`size must be one of ${[...WB_SIZE_BY_ID.keys()].join(', ')}.`);
      f.size = input.size;
    }
    return f;
  }
  // The block's raw fields for a new one of `type` (shape: which), or the sentence.
  function wbActNewBlock(input, blocks, ctx) {
    const type = String(input.type || '');
    if (!WB_ACT_BLOCK_TYPES.includes(type)) throw new Error(`type must be one of ${WB_ACT_BLOCK_TYPES.join(', ')}.`);
    let kind = type;
    if (type === 'shape') {
      kind = wbActGiven(input.shape) ? String(input.shape) : 'rect';
      if (!WB_ACT_SHAPES.includes(kind)) throw new Error(`shape must be one of ${WB_ACT_SHAPES.join(', ')}.`);
    } else if (wbActGiven(input.shape)) throw new Error('shape is only for a block of type shape.');
    const def = blockTypes.get(kind);
    if (!def) throw new Error(`type ${type} is not here`);
    const usual = def.create();
    const f = wbActFields(input, type);
    const w = typeof f.w === 'number' ? f.w : typeof usual.w === 'number' ? usual.w : 180;
    const at = wbActGiven(input.x) || wbActGiven(input.y) ? { x: wbActNum(input.x, 'x', -WB_LIMITS.coord, WB_LIMITS.coord) ?? 0, y: wbActNum(input.y, 'y', -WB_LIMITS.coord, WB_LIMITS.coord) ?? 0 } : wbActFree(blocks, w);
    const z = type === 'frame' ? wbFrameZ(blocks) : wbActTop(blocks);
    return { ...usual, ...f, type: kind, id: ctx.util.id(), x: at.x, y: at.y, z, ...wbActWho(ctx) };
  }
  // A block a request names, on this board, or the sentence.
  function wbActBlock(board, id, ctx, blocks) {
    const b = blocks.find((x) => x.id === id);
    if (!b) throw new Error('that block is not on the board');
    return b;
  }
  const wbActWrite = (board, block) => ({ key: wbActKey(board, block.id), value: block });
  // The Vault file a request points at, as the asker may see it (the request's facts, ctx.refs): { file: { module, id }, picture } or the
  // sentence. The pointer must be a file of THIS space; a picture is a file whose fact says group image (else, a fact with no group: the type word at the end of the
  // summary's subtitle, "12 KB \u00b7 PNG"), any other file is a card. Nothing here reads the file itself: the board keeps only the pointer.
  function wbActFile(v, ctx) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Name a file of the Vault: its pointer, as it was answered when the file was added.');
    const file = wbFileOf(v);
    if (!file || v.kind !== 'file' || v.scope !== 'space') throw new Error('That is not a file of the Vault.');
    if (v.space !== ctx.space.id) throw new Error(`That file is not in this ${ctx.util.word('space')}.`);
    const seen = (ctx.refs || {})[ctx.util.objectKey({ module: file.module, kind: 'file', id: file.id, scope: 'space', space: ctx.space.id })];
    if (!seen || seen.error === 'unavailable') throw new Error(`That file is not in this ${ctx.util.word('space')}.`);
    if (seen.error === 'gone') throw new Error('That file was removed from the Vault.');
    if (seen.error) throw new Error('That file is not shared with you.');
    if (seen.kind !== 'file') throw new Error('That is not a file of the Vault.');
    // The summary's group (image, audio, video or document) decides; only a fact without one falls back to the type word.
    if (typeof seen.group === 'string' && seen.group) return { file, picture: seen.group === 'image' };
    const type = String(seen.subtitle || '').split('\u00b7').pop().trim();
    return { file, picture: WB_ACT_PICTURES.includes(type) };
  }

  const ACTION_HANDLERS = {
    // One note, text block, shape, frame or timer. Placed to the right of what is there when no x and y are given.
    addBlock(input, ctx) {
      const board = wbActBoard(input, ctx);
      const blocks = wbActBlocks(board, ctx);
      const raw = wbActNewBlock(input, blocks, ctx);
      const block = wbClean(raw);
      if (!block) throw new Error('that block could not be made');
      return { writes: [wbActWrite(board, block)], ref: wbActRef(board, ctx), data: { note: `Added ${(blockTypes.get(block.type) || { label: 'a block' }).label.toLowerCase()}`, block: block.id } };
    },
    // A file of the Vault, as the block a person's drop makes: a picture block for a JPEG, PNG, WebP or GIF, else a file card. The block holds
    // only the file's pointer (the bytes stay in the Vault), and the board is linked to the file (the `links` effect, as a drop's take does).
    // A picture is 320 by 240 unless w and h say otherwise (the module can't see the picture's own shape: a different one is stretched).
    addFile(input, ctx) {
      const board = wbActBoard(input, ctx);
      const blocks = wbActBlocks(board, ctx);
      const { file, picture } = wbActFile(input.file, ctx);
      const held = new Set(blocks.filter((b) => (b.type === 'image' || b.type === 'file') && b.file).map((b) => `${b.file.module}|${b.file.id}`));
      if (!held.has(`${file.module}|${file.id}`) && held.size >= WB_ACT_FILES_MOST) throw new Error(`A board can hold ${WB_ACT_FILES_MOST} different files at most.`);
      const def = blockTypes.get(picture ? 'image' : 'file');
      const usual = def.create();
      let w = usual.w;
      let h = usual.h;
      let alt = '';
      if (picture) {
        const gw = wbActNum(input.w, 'w', 24, WB_LIMITS.size);
        const gh = wbActNum(input.h, 'h', 24, WB_LIMITS.size);
        // Only one given: the other follows at the usual 4 by 3.
        w = gw !== null ? gw : gh !== null ? Math.min(WB_LIMITS.size, Math.round(gh * 4 / 3 * 10) / 10) : w;
        h = gh !== null ? gh : gw !== null ? Math.max(24, Math.round(gw * 3 / 4 * 10) / 10) : h;
        alt = (wbActWords(input.alt, 'alt', 300) || '').replace(/[\r\n\t]+/g, ' ').trim();
      }
      const at = wbActGiven(input.x) || wbActGiven(input.y) ? { x: wbActNum(input.x, 'x', -WB_LIMITS.coord, WB_LIMITS.coord) ?? 0, y: wbActNum(input.y, 'y', -WB_LIMITS.coord, WB_LIMITS.coord) ?? 0 } : wbActFree(blocks, w);
      const block = wbClean({ ...usual, id: ctx.util.id(), type: def.type, x: at.x, y: at.y, w, h, file, ...(alt ? { alt } : {}), z: wbActTop(blocks), ...wbActWho(ctx) });
      if (!block || !block.file) throw new Error('that file could not be put on the board');
      const to = { module: file.module, kind: 'file', id: file.id, scope: 'space', space: ctx.space.id };
      const writes = [wbActWrite(board, block)];
      return { writes, ref: wbActRef(board, ctx), links: [{ add: { from: wbActRef(board, ctx), to } }], data: { note: picture ? 'Added a picture from the Vault' : 'Added a file from the Vault', block: block.id } };
    },
    // Only the fields given. A locked block refuses.
    updateBlock(input, ctx) {
      const board = wbActBoard(input, ctx);
      const blocks = wbActBlocks(board, ctx);
      const was = wbActBlock(board, String(input.block || ''), ctx, blocks);
      if (was.locked === true) throw new Error('that block is locked');
      if (was.type === 'connector' || was.type === 'table' || was.type === 'image' || was.type === 'file' || was.type === 'stroke' || was.type === 'highlight') throw new Error('that kind of block is changed another way');
      const f = wbActFields(input, was.type);
      for (const k of ['x', 'y']) { const n = wbActNum(input[k], k, -WB_LIMITS.coord, WB_LIMITS.coord); if (n !== null) f[k] = n; }
      if (input.locked !== undefined && input.locked !== null) {
        if (typeof input.locked !== 'boolean') throw new Error('locked must be true or false.');
        f.locked = input.locked;
      }
      if (!Object.keys(f).length) throw new Error('Say what to change.');
      const next = wbClean({ ...was, ...f, ...(f.locked === false ? { locked: false } : {}), ...wbActWho(ctx) });
      if (!next) throw new Error('that change could not be made');
      return { writes: [wbActWrite(board, next)], ref: wbActRef(board, ctx), data: { note: 'Changed a block', block: next.id } };
    },
    // A connector between two blocks.
    connect(input, ctx) {
      const board = wbActBoard(input, ctx);
      const blocks = wbActBlocks(board, ctx);
      const from = wbActBlock(board, String(input.from || ''), ctx, blocks);
      const to = wbActBlock(board, String(input.to || ''), ctx, blocks);
      if (from.id === to.id) throw new Error('a connector joins two different blocks');
      const raw = { type: 'connector', id: ctx.util.id(), from: { block: from.id }, to: { block: to.id }, z: wbActTop(blocks), ...wbActWho(ctx) };
      if (wbActGiven(input.label)) raw.label = String(input.label);
      if (wbActGiven(input.style)) raw.style = input.style;
      if (wbActGiven(input.head)) raw.head = input.head;
      const block = wbClean(raw);
      if (!block) throw new Error('that connector could not be made');
      return { writes: [wbActWrite(board, block)], ref: wbActRef(board, ctx), data: { note: 'Joined two blocks', block: block.id } };
    },
    // A table from tab-separated rows, within the table's own limits.
    addTable(input, ctx) {
      const board = wbActBoard(input, ctx);
      const blocks = wbActBlocks(board, ctx);
      const text = wbActWords(input.cells, 'cells', 100000);
      if (!text || !text.trim()) throw new Error('A table needs some cells: rows on lines, columns separated by tabs.');
      const grid = wbParseTsv(text);
      const t = wbTableFromGrid(grid);
      const usual = blockTypes.get('table').create();
      const w = t.cols.reduce((s, c) => s + c, 0);
      const at = wbActGiven(input.x) || wbActGiven(input.y) ? { x: wbActNum(input.x, 'x', -WB_LIMITS.coord, WB_LIMITS.coord) ?? 0, y: wbActNum(input.y, 'y', -WB_LIMITS.coord, WB_LIMITS.coord) ?? 0 } : wbActFree(blocks, w);
      const block = wbClean({ ...usual, cols: t.cols, rows: t.rows, cells: t.cells, head: t.head, w, type: 'table', id: ctx.util.id(), x: at.x, y: at.y, z: wbActTop(blocks), ...wbActWho(ctx) });
      if (!block) throw new Error('that table could not be made');
      return { writes: [wbActWrite(board, block)], ref: wbActRef(board, ctx), data: { note: `Added a table of ${block.rows.length} rows`, block: block.id } };
    },
    // Replaces a table's words (its columns follow).
    setCells(input, ctx) {
      const board = wbActBoard(input, ctx);
      const blocks = wbActBlocks(board, ctx);
      const was = wbActBlock(board, String(input.block || ''), ctx, blocks);
      if (was.type !== 'table') throw new Error('that block is not a table');
      if (was.locked === true) throw new Error('that block is locked');
      const text = wbActWords(input.cells, 'cells', 100000);
      if (!text || !text.trim()) throw new Error('A table needs some cells: rows on lines, columns separated by tabs.');
      const t = wbTableFromGrid(wbParseTsv(text));
      const next = wbClean({ ...was, cols: t.cols, rows: t.rows, cells: t.cells, head: t.head, w: t.cols.reduce((s, c) => s + c, 0), ...wbActWho(ctx) });
      if (!next) throw new Error('that change could not be made');
      return { writes: [wbActWrite(board, next)], ref: wbActRef(board, ctx), data: { note: 'Replaced a table\'s words', block: next.id } };
    },
    // The arrange library's own moves on some blocks (at most the request's writes).
    arrange(input, ctx) {
      const board = wbActBoard(input, ctx);
      const blocks = wbActBlocks(board, ctx);
      const how = String(input.how || '');
      if (!WB_ACT_ARRANGE.includes(how)) throw new Error(`how must be one of ${WB_ACT_ARRANGE.join(', ')}.`);
      const ids = [...new Set(String(input.blocks || '').split(',').map((s) => s.trim()).filter(Boolean))];
      if (!ids.length) throw new Error('Name the blocks to arrange, their ids separated by commas.');
      const picked = ids.map((id) => wbActBlock(board, id, ctx, blocks));
      const byId = new Map(blocks.map((b) => [b.id, b]));
      let changes = [];
      if (how === 'group') changes = wbGroupChanges(ids, blocks, { newGroup: () => { const g = String(ctx.util.id()).toLowerCase(); return WB_GROUP_RE.test(g) ? g : wbGroupId(); } }).changes;
      else if (how === 'ungroup') changes = wbUngroupChanges(ids, blocks).changes;
      else if (how === 'lock') changes = picked.filter((b) => b.locked !== true).map((b) => ({ id: b.id, fields: { locked: true } }));
      else if (how === 'unlock') changes = picked.filter((b) => b.locked === true).map((b) => ({ id: b.id, fields: { locked: undefined } }));
      else if (how === 'front' || how === 'back') {
        const free = picked.filter((b) => b.locked !== true);
        const top = wbActTop(blocks);
        const low = blocks.reduce((m, b) => Math.min(m, typeof b.z === 'number' ? b.z : 0), 0) - 1;
        changes = free.map((b, i) => ({ id: b.id, fields: { z: how === 'front' ? top + i : low - i } }));
      } else changes = wbArrangeChanges(picked, how.replace(/^(align|distribute)-/, '')).changes;
      if (!changes.length) throw new Error('Nothing to change: locked blocks stay, and aligning needs two blocks, distributing three.');
      const writes = changes.map((c) => {
        const was = byId.get(c.id);
        const next = wbClean({ ...was, ...c.fields, ...wbActWho(ctx) });
        if (!next) throw new Error('that change could not be made');
        return wbActWrite(board, next);
      });
      return { writes, ref: wbActRef(board, ctx), data: { note: `Arranged ${writes.length} blocks` } };
    },
    // Takes blocks off the board: only blocks this agent added itself and nobody has changed since (plan option 2B); anyone else's needs
    // a person's approval. The server carries out each delete only for a part the agent wrote and nobody changed since, with Undo, all
    // or nothing. A connector this agent drew to a removed block goes with it; a connector someone else drew stays, and the answer says so.
    // Only an agent's request does this: the page's adapter refuses any delete.
    removeBlocks(input, ctx) {
      const board = wbActBoard(input, ctx);
      const blocks = wbActBlocks(board, ctx);
      const ids = [...new Set(String(input.blocks || '').split(',').map((x) => x.trim()).filter(Boolean))];
      if (!ids.length) throw new Error('Name the blocks to remove, their ids separated by commas.');
      const mine = (b) => typeof ctx.byKey === 'string' && ctx.byKey !== '' && b.by === ctx.byKey;
      for (const id of ids) {
        const b = wbActBlock(board, id, ctx, blocks);
        if (b.locked === true) throw new Error('that block is locked');
        if (!mine(b)) throw new Error('That block was added or changed by someone else, so taking it off needs a person\'s approval.');
      }
      const gone = new Set(ids);
      const joined = blocks.filter((b) => b.type === 'connector' && !gone.has(b.id) && [b.from, b.to].some((e) => e && typeof e.block === 'string' && gone.has(e.block)));
      const own = joined.filter(mine);
      const keys = [...ids, ...own.map((b) => b.id)];
      if (keys.length > WB_ACT_REMOVE_MAX) throw new Error(`A request can take ${WB_ACT_REMOVE_MAX} blocks off at most, with the connectors that go with them.`);
      const left = joined.length - own.length;
      const note = `Took ${ids.length} block${ids.length === 1 ? '' : 's'} off the board${own.length ? `, and ${own.length} connector${own.length === 1 ? '' : 's'} it drew` : ''}${left ? `; left ${left} connector${left === 1 ? '' : 's'} someone else drew` : ''}`;
      return { writes: keys.map((id) => ({ key: wbActKey(board, id), delete: true })), ref: wbActRef(board, ctx), data: { note, removed: keys.length, left } };
    },
    // A comment thread started by the agent on a block or on a spot of a board, for the host to keep (core's `comment` effect; plan contract 7).
    // The module checks the place, in the anchors the page's comments use (whiteboard-lib-v-comments.js): `block` alone is on that block; `x` and
    // `y` are a spot on the board, on the deepest block whose box holds it when there is one that has a box of its own, else a free point. A
    // pen or highlighter stroke is never pointed at. The thread is not a write of the board, so it never changes a block.
    comment(input, ctx) {
      const board = wbActBoard(input, ctx);
      const text = typeof input.text === 'string' ? input.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim() : '';
      if (!text) throw new Error('Say what the comment says.');
      if (text.length > WB_ACT_COMMENT_MAX) throw new Error(`A comment is at most ${WB_ACT_COMMENT_MAX.toLocaleString('en-US')} characters.`);
      const blocks = wbActBlocks(board, ctx);
      // A block's own box, or null when it has none the module can know here (a connector; a block whose height follows its words).
      const rects = new Map(blocks.map((b) => { const r = wbRect(b); return [b.id, r && r.x1 > r.x0 && r.y1 > r.y0 ? r : null]; }));
      const box = (id) => rects.get(id) || null;
      const hasBlock = wbActGiven(input.block);
      const hasSpot = wbActGiven(input.x) || wbActGiven(input.y);
      if (!hasBlock && !hasSpot) throw new Error('Say where: a block, or the x and y of a spot on the board.');
      let anchor;
      let on = null;
      if (hasSpot) {
        const x = wbActNum(input.x, 'x', -WB_LIMITS.coord, WB_LIMITS.coord);
        const y = wbActNum(input.y, 'y', -WB_LIMITS.coord, WB_LIMITS.coord);
        if (x === null || y === null) throw new Error('A spot needs both x and y.');
        if (hasBlock) {
          // A spot on a named block: it must be inside the block's own box, so it keeps its place on the block.
          const b = wbActBlock(board, String(input.block), ctx, blocks);
          if (WB_COMMENT_NOT_ON.has(b.type)) throw new Error('A comment can not be on a pen stroke or a highlighter stroke.');
          const r = box(b.id);
          if (!r) throw new Error('that block has no place of its own to point at; comment on the block itself');
          if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) throw new Error('that spot is not on that block');
          on = b;
        } else {
          const hit = wbCommentBlockUnder({ x, y }, blocks, box);
          on = hit ? blocks.find((b) => b.id === hit.id) : null;
        }
        anchor = wbCommentPinAt({ x, y }, on ? { id: on.id, type: on.type } : null, box);
      } else {
        on = wbActBlock(board, String(input.block), ctx, blocks);
        if (WB_COMMENT_NOT_ON.has(on.type)) throw new Error('A comment can not be on a pen stroke or a highlighter stroke.');
        anchor = { block: on.id };
      }
      const words = (b) => wbCommentPlainWords(wbFindWords(b)); // no page here to read the markup
      const quote = hasSpot ? wbCommentPinQuote(on, words) : wbCommentQuote(on, words);
      const named = (hasSpot && !anchor.block) ? 'a spot on the board' : `"${quote.length > 60 ? `${quote.slice(0, 59)}…` : quote}"`;
      return { comment: { object: `board:${board}`, text, anchor, quote, where: wbActBoardName(board, ctx) }, ref: wbActRef(board, ctx), data: { note: `Started a comment on ${named}`, board } };
    },
    // A new board, with the page's name rules and the board limit.
    addBoard(input, ctx) {
      const records = ctx.list('board:').map((r) => wbCleanBoardRecord(r.value)).filter(Boolean);
      const list = wbBoardList(records);
      if (!wbCanCreateBoard(list)) throw new Error(`A ${ctx.util.word('space')} can have ${WB_BOARD_MAX} boards at most.`);
      const name = wbCleanBoardName(input.name);
      const problem = wbBoardNameProblem(name, list);
      if (problem) throw new Error(problem);
      const known = wbKnownBoardIds(records);
      const given = String(ctx.util.id());
      const id = WB_BOARD_ID_RE.test(given) && !known.has(given) ? given : wbNewBoardId(Math.random, known);
      const who = wbActWho(ctx);
      const rec = { id, type: 'board-record', name, order: wbNextOrder(list), ...who, madeBy: who.by, madeByName: ctx.credit && typeof ctx.credit.name === 'string' ? ctx.credit.name : '' }; // the agent made it: it is the author
      return { writes: [{ key: `board:${id}`, value: rec }], ref: wbActRef(id, ctx), data: { note: `Added the board "${name}"`, board: id } };
    },
    // Tags of the space's shared list put on or taken off a board. They are kept in their own record (`tags:<id>`), so this never touches
    // the drawing, the name or the author. An agent never makes a tag: a name that is not in the list is refused.
    setTags(input, ctx) {
      if (!wbActGiven(input.add) && !wbActGiven(input.remove)) throw new Error('Say at least one tag to add or to remove.');
      const id = wbActBoard(input, ctx);
      const tags = ctx.util.tags;
      const delta = { add: tags.named(input.add, ctx.tags, 'add'), remove: tags.named(input.remove, ctx.tags, 'remove') };
      const before = wbCleanTags(ctx.read(wbTagsKey(id)), id, tags.clean);
      const out = tags.apply(before ? before.tags : [], delta, ctx.tags);
      if (out.full) throw new Error(`A board holds at most ${tags.max} tags.`);
      const same = before && before.tags.length === out.ids.length && before.tags.every((t, i) => t === out.ids[i]);
      if (same || (!before && !out.ids.length)) return { ref: wbActRef(id, ctx), data: { note: 'Its tags are already as asked; nothing changed.', board: id } };
      const who = wbActWho(ctx);
      const names = out.ids.map((t) => (ctx.tags.find((x) => x.id === t) || {}).name).filter(Boolean);
      return { writes: [{ key: wbTagsKey(id), value: wbTagsRecord(id, out.ids, who.by, who.at) }], ref: wbActRef(id, ctx), data: { note: names.length ? `Its tags are now: ${names.join(', ')}.` : 'Took all its tags off.', board: id } };
    },
    // A board's new name, by the page's rules.
    renameBoard(input, ctx) {
      const id = wbActBoard(input, ctx);
      const records = ctx.list('board:').map((r) => wbCleanBoardRecord(r.value)).filter(Boolean);
      const list = wbBoardList(records);
      const was = records.find((r) => r.id === id) || list.find((r) => r.id === id);
      if (!was) throw new Error('that board is not here');
      const name = wbCleanBoardName(input.name);
      const problem = wbBoardNameProblem(name, list, id);
      if (problem) throw new Error(problem);
      const rec = { ...was, id, type: 'board-record', name, ...wbActWho(ctx) };
      return { writes: [{ key: `board:${id}`, value: rec }], ref: wbActRef(id, ctx), data: { note: `Renamed the board to "${name}"`, board: id } };
    },
  };
