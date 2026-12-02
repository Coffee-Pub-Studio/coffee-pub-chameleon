  // ---- whiteboard-lib-v-comments.js: what a comment thread is on, for the shared comments column (host.ui.comments) --------------
  // A thread is on one block. Its anchor is { block: '<id>' }, on the object `board:<board id>` the page shows. The host keeps the
  // comments' words and names; the page only answers where a thread sits and whether its block is still there. Pure: the page asks,
  // then draws (documentation/plans/plan-comments.md, "What each module does").
  // Block types a thread may not be on: a pen stroke or a highlighter stroke is a gesture, not a thing to point at.
  const WB_COMMENT_NOT_ON = new Set(['stroke', 'highlight']);
  // What an anchor names, or '' when it is not one of ours (the host keeps an anchor as given and may hand back any).
  function wbCommentBlock(anchor) {
    return anchor && typeof anchor === 'object' && typeof anchor.block === 'string' ? anchor.block : '';
  }
  // The anchor for what is picked now: exactly one block that may hold a thread, else null (Add comment is then off). `picked`:
  // the picked ids (a group picks all its blocks, so a group has no one block). `get(id)` -> the block or null.
  function wbCommentAnchorAt(picked, get) {
    const ids = [...(picked || [])];
    if (ids.length !== 1) return null;
    const b = get(ids[0]);
    if (!b || WB_COMMENT_NOT_ON.has(b.type)) return null;
    return { block: ids[0] };
  }
  // Whether the block is still on the board (a deleted block's thread is detached; the block's return by undo makes it live again).
  const wbCommentAlive = (anchor, has) => { const id = wbCommentBlock(anchor); return Boolean(id) && Boolean(has(id)); };
  // A plain name for a block with no words, for the quote kept with its thread.
  const WB_COMMENT_NAMES = { note: 'a note', text: 'a text block', table: 'a table', image: 'a picture', picture: 'a picture', frame: 'a frame', connector: 'a connector', line: 'a line', timer: 'a timer', rect: 'a rectangle', ellipse: 'an ellipse' };
  // What the host keeps as the quote (at most 200 characters, plain): the block's words, else its name. `words(b)` -> the plain words.
  function wbCommentQuote(b, words) {
    if (!b) return '';
    const said = String(words(b) || '').replace(/\s+/g, ' ').trim();
    if (said) return said.length > 200 ? `${said.slice(0, 199)}…` : said;
    return WB_COMMENT_NAMES[b.type] || 'a shape';
  }
  // The badges to draw: for each live thread whose block is drawn, { id, count, resolved, current, x, y } with x and y the block's top
  // right on the board. `reach(id)` -> { x1, y0 } or null (not drawn: no badge).
  function wbCommentBadges(threads, current, reach) {
    const out = [];
    for (const t of Array.isArray(threads) ? threads : []) {
      const id = wbCommentBlock(t && t.anchor);
      if (!t || t.alive === false || !id) continue;
      const r = reach(id);
      if (!r) continue;
      out.push({ id: t.id, count: Number(t.count) > 0 ? Math.floor(Number(t.count)) : 0, resolved: Boolean(t.resolved), current: t.id === current, x: r.x1, y: r.y0 });
    }
    return out;
  }
