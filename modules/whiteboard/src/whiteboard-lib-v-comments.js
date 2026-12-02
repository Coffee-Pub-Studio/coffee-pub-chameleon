  // ---- whiteboard-lib-v-comments.js: what a comment thread is on, for the shared comments column (host.ui.comments) --------------
  // A thread is on a block or on a spot, on the object `board:<board id>` the page shows. A block's anchor is { block: '<id>' }; a pin's
  // is { at: { x, y }, block?: '<id>', dx?, dy? }: a point on the board, and, when the click landed on a block, that block and the point
  // as a share (0 to 1) of its width and height, so the pin moves and resizes with it. The host keeps the comments' words and names; the
  // page only answers where a thread sits and whether what it is on is still there. Pure: the page asks, then draws
  // (documentation/plans/plan-comments.md, "What each module does"; issue #1419).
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
  // A pin's anchor as it is kept, or null when it is not one: a point on the board and, with a block, its share across and down.
  function wbCommentPin(anchor) {
    if (!anchor || typeof anchor !== 'object' || !anchor.at || typeof anchor.at !== 'object') return null;
    const { x, y } = anchor.at;
    const lim = (n) => Number.isFinite(n) && Math.abs(n) <= 1000000;
    if (!lim(x) || !lim(y)) return null;
    const pin = { at: { x, y } };
    if (typeof anchor.block === 'string' && anchor.block) {
      const share = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
      if (!share(anchor.dx) || !share(anchor.dy)) return null;
      pin.block = anchor.block; pin.dx = anchor.dx; pin.dy = anchor.dy;
    }
    return pin;
  }
  // The anchor for a click at `point` ({ x, y } on the board) on the board or on `hit` (the block under it, { id, type }, or null):
  // with a block that may hold a thread, the point and the block with the point as a share of its box (`box(id)` -> { x0, y0, x1, y1 }
  // or null); otherwise a free point.
  function wbCommentPinAt(point, hit, box) {
    const tenth = (n) => Math.round(n * 10) / 10;
    const at = { x: tenth(point.x), y: tenth(point.y) };
    if (hit && hit.id && !WB_COMMENT_NOT_ON.has(hit.type)) {
      const r = box(hit.id);
      if (r && r.x1 > r.x0 && r.y1 > r.y0) {
        const share = (n) => Math.min(1, Math.max(0, Math.round(n * 1000) / 1000));
        return { at, block: hit.id, dx: share((point.x - r.x0) / (r.x1 - r.x0)), dy: share((point.y - r.y0) / (r.y1 - r.y0)) };
      }
    }
    return { at };
  }
  // Whether what the thread is on is still there: a free pin always; a pin on a block, or a block's thread, while the block is on the
  // board (a deleted block's thread is detached; the block's return by undo makes it live again).
  function wbCommentAlive(anchor, has) {
    const pin = wbCommentPin(anchor);
    if (pin) return pin.block ? Boolean(has(pin.block)) : true;
    const id = wbCommentBlock(anchor);
    return Boolean(id) && Boolean(has(id));
  }
  // A plain name for a block with no words, for the quote kept with its thread.
  const WB_COMMENT_NAMES = { note: 'a note', text: 'a text block', table: 'a table', image: 'a picture', picture: 'a picture', frame: 'a frame', connector: 'a connector', line: 'a line', timer: 'a timer', rect: 'a rectangle', ellipse: 'an ellipse' };
  // What the host keeps as the quote (at most 200 characters, plain): the block's words, else its name. `words(b)` -> the plain words.
  function wbCommentQuote(b, words) {
    if (!b) return '';
    const said = String(words(b) || '').replace(/\s+/g, ' ').trim();
    if (said) return said.length > 200 ? `${said.slice(0, 199)}…` : said;
    return WB_COMMENT_NAMES[b.type] || 'a shape';
  }
  // The quote of a pin: the words of the block it is on, else the block's name, else "a spot on the board".
  const wbCommentPinQuote = (b, words) => (b ? wbCommentQuote(b, words) : 'a spot on the board');
  // Where a thread sits on the board, { x, y, pin }, or null when what it is on is not drawn: a block's thread at the block's top right
  // (`reach(id)` -> { x1, y0 } or null), a pin at its point, or at its share of its block's box (`box(id)` -> { x0, y0, x1, y1 } or null)
  // when it is on one, so it follows the block.
  function wbCommentSpot(anchor, { reach, box }) {
    const pin = wbCommentPin(anchor);
    if (pin && !pin.block) return { x: pin.at.x, y: pin.at.y, pin: true };
    if (pin) {
      const r = box(pin.block);
      return r ? { x: r.x0 + pin.dx * (r.x1 - r.x0), y: r.y0 + pin.dy * (r.y1 - r.y0), pin: true } : null;
    }
    const id = wbCommentBlock(anchor);
    const r = id ? reach(id) : null;
    return r ? { x: r.x1, y: r.y0, pin: false } : null;
  }
  // The badges to draw: for each live thread that is on something drawn, { id, count, resolved, current, x, y, pin }, at wbCommentSpot.
  function wbCommentBadges(threads, current, where) {
    const out = [];
    for (const t of Array.isArray(threads) ? threads : []) {
      if (!t || t.alive === false) continue;
      const spot = wbCommentSpot(t.anchor, where);
      if (!spot) continue;
      out.push({ id: t.id, count: Number(t.count) > 0 ? Math.floor(Number(t.count)) : 0, resolved: Boolean(t.resolved), current: t.id === current, x: spot.x, y: spot.y, pin: spot.pin });
    }
    return out;
  }
