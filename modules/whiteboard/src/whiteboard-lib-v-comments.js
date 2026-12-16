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
  // The word at a place in some text, for the quote of a pin dropped on a word: `offset` is a character position in `text`; the word is
  // the run of letters, digits and marks around it (or just before it, when it is at a word's end), at most 80 characters; '' if none.
  function wbCommentWordAt(text, offset) {
    const s = String(text || '');
    const word = /[\p{L}\p{N}\p{M}_'’-]/u;
    let i = Math.max(0, Math.min(s.length, Math.floor(Number(offset) || 0)));
    if (i === s.length || !word.test(s[i])) i -= 1;
    if (i < 0 || !word.test(s[i])) return '';
    let a = i;
    let z = i + 1;
    while (a > 0 && word.test(s[a - 1])) a -= 1;
    while (z < s.length && word.test(s[z])) z += 1;
    const w = s.slice(a, z).replace(/^[-'’]+|[-'’]+$/g, '');
    return w.length > 80 ? `${w.slice(0, 79)}…` : w;
  }
  // A block's words with their markup taken off, for a quote kept where there is no page to read them (an agent's request on the server):
  // bold, italic, strike and code marks, list and heading marks at the start of a line, and a link kept as its words. One line, as the
  // page's own plain text is.
  function wbCommentPlainWords(text) {
    return String(text == null ? '' : text)
      .replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
      .replace(/^[ \t]*(?:#{1,6}[ \t]+|[-*+][ \t]+|\d+[.)][ \t]+|>[ \t]?)/gm, '')
      .replace(/(\*\*|__|~~|`)/g, '')
      .replace(/(^|[\s(])[*_]+(?=\S)/g, '$1')
      .replace(/(?<=\S)[*_]+(?=$|[\s).,;:!?])/g, '')
      .replace(/\s+/g, ' ')
      .trim();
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
  // The badges to draw: for each live thread that is on something drawn, { id, count, resolved, current, x, y, pin, movable }, at
  // wbCommentSpot. `movable`: a pin this person may drag (the host says so with the thread's `mayMove`: its starter, or someone who
  // manages comments); any other pin, and a block's badge, opens its thread and does not move.
  function wbCommentBadges(threads, current, where) {
    const out = [];
    for (const t of Array.isArray(threads) ? threads : []) {
      if (!t || t.alive === false) continue;
      const spot = wbCommentSpot(t.anchor, where);
      if (!spot) continue;
      out.push({ id: t.id, count: Number(t.count) > 0 ? Math.floor(Number(t.count)) : 0, resolved: Boolean(t.resolved), current: t.id === current, x: spot.x, y: spot.y, pin: spot.pin, movable: spot.pin && t.mayMove === true, thread: t });
    }
    return out;
  }

  // ---- moving a pin by dragging it (#1419) -------------------------------------------------------------------------------------
  // The pin's own tip is what moves, not the point the pointer pressed on the badge: `grab` is how far the press was from the tip.
  const wbCommentGrab = (press, tip) => ({ dx: press.x - tip.x, dy: press.y - tip.y });
  const wbCommentTip = (point, grab) => ({ x: point.x - grab.dx, y: point.y - grab.dy });
  // The block under a board point, { id, type }, or null, the deepest one: a block that is not a frame comes first (the topmost, by z,
  // of those whose box holds the point), else the smallest frame whose box holds it (a frame inside a frame is the deeper), else none.
  // Never a pen or highlighter stroke and never a block with no box. `blocks`: [{ id, type, z }]; `box(id)` -> { x0, y0, x1, y1 } or null.
  function wbCommentBlockUnder(point, blocks, box) {
    let hit = null;
    let frame = null;
    for (const b of blocks || []) {
      if (!b || WB_COMMENT_NOT_ON.has(b.type)) continue;
      const r = box(b.id);
      if (!r || !(r.x1 > r.x0) || !(r.y1 > r.y0)) continue;
      if (point.x < r.x0 || point.x > r.x1 || point.y < r.y0 || point.y > r.y1) continue;
      if (b.type === 'frame') {
        const area = (r.x1 - r.x0) * (r.y1 - r.y0);
        if (!frame || area < frame.area) frame = { id: b.id, type: b.type, area };
      } else if (!hit || (Number(b.z) || 0) >= hit.z) {
        hit = { id: b.id, type: b.type, z: Number(b.z) || 0 };
      }
    }
    const found = hit || frame;
    return found && { id: found.id, type: found.type };
  }
  // The frame under a board point, { id, type }, or null: the smallest whose box holds it. A frame is pressed by its edge only, so a
  // press on its empty inside lands on no block; this is the block such a press is on.
  const wbCommentFrameUnder = (point, blocks, box) => wbCommentBlockUnder(point, (blocks || []).filter((b) => b && b.type === 'frame'), box);
  // A moved pin stays where it was dropped while the host saves it (the module suggests the new anchor, `refind`; the host keeps it once
  // things are quiet): `moves` is a Map from the thread's id to { anchor, until } (a time in ms). An entry is dropped when its time has
  // passed (the save did not happen: the pin goes back to where the host has it), when its thread is gone, or when the thread holds the
  // dropped anchor (it was saved).
  const wbCommentKey = (anchor) => JSON.stringify(anchor);
  function wbCommentMovesPrune(moves, threads, now) {
    const byId = new Map((Array.isArray(threads) ? threads : []).map((t) => [t && t.id, t]));
    for (const [id, m] of [...moves]) {
      const t = byId.get(id);
      if (!(m.until > now) || !t || wbCommentKey(t.anchor) === wbCommentKey(m.anchor)) moves.delete(id);
    }
  }
  // The threads as drawn: a moved pin's anchor is where it was dropped.
  const wbCommentMoved = (threads, moves, now) => (Array.isArray(threads) ? threads : []).map((t) => {
    const m = t && moves.get(t.id);
    return m && m.until > now ? { ...t, anchor: m.anchor } : t;
  });
  // The module's answer to the host asking for a fresher anchor for the thread that holds `anchor`: the dropped place of a pin moved and
  // not yet saved, else null.
  function wbCommentRefind(moves, threads, anchor, now) {
    const t = (Array.isArray(threads) ? threads : []).find((x) => x && wbCommentKey(x.anchor) === wbCommentKey(anchor));
    const m = t && moves.get(t.id);
    return m && m.until > now ? m.anchor : null;
  }
