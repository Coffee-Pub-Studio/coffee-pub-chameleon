  // ---- documents-lib-z-comments.js: where a comment is on a document (plan-comments; no page, no host) -----------------------------------
  //
  // The host keeps a thread's words, names and replies. The module keeps only WHERE it points, as an anchor the host stores without reading
  // (at most 1 KB of plain data). A document is shown three ways (the reading view, the rich editor, the Markdown box) and each has its own text
  // (Markdown marks in the box, none in the others), so a place cannot be a number in one of them. It is the words: the quote with its letters and
  // digits only, in lower case, plus the same kind of words just before and just after it. Found again, those stand in any view and survive an
  // edit elsewhere in the document. When the quote itself is changed, the place is gone (the thread shows as detached).
  //
  //   blocks   the text of each paragraph, heading, row and so on, in order: ['First line', 'Second']
  //   index    dlCmtIndex(blocks) -> { norm, map }: `norm` the blocks' letters and digits run together, in lower case; map[k] = { b, i, e }
  //            the block and the offsets (from i, up to e) of norm's k-th character in the original text
  //   range    { k0, k1 }: norm from k0 up to k1
  //   anchor   { q, h, t?, l, p, s, y? }: q the quote as a person reads it (200 characters at most); h the first 60 letters of the quote
  //            (all of it when it has 120 or fewer, and then no t); t its last 60; l how many letters it has; p the 30 before and s the 30 after; y, in a shared document, the two ends as Yjs relative positions
  //            { a, h } (they follow the words as others edit; used first when they still hold the same words)
  const DL_CMT = Object.freeze({ quoteMax: 200, head: 60, whole: 120, context: 30, bytes: 900 });
  function dlCmtIndex(blocks) {
    let norm = '';
    const map = [];
    (Array.isArray(blocks) ? blocks : []).forEach((text, b) => {
      const s = String(text == null ? '' : text);
      let i = 0;
      for (const ch of s) {
        const e = i + ch.length;
        if (/[\p{L}\p{N}]/u.test(ch)) {
          const low = ch.toLowerCase();
          for (let u = 0; u < low.length; u += 1) { norm += low[u]; map.push({ b, i, e }); }
        }
        i = e;
      }
    });
    return { norm, map };
  }
  // The range of norm that a selection covers: from (b0, i0) up to (b1, i1), offsets in the blocks' own text. null when no letter is in it.
  function dlCmtRangeOf(index, b0, i0, b1, i1) {
    const { map } = index;
    const before = (m, b, i) => m.b < b || (m.b === b && m.i < i);
    let k0 = -1;
    let k1 = -1;
    for (let k = 0; k < map.length; k += 1) {
      const m = map[k];
      if (k0 < 0 && !(before(m, b0, i0))) k0 = k;
      if (before(m, b1, i1)) k1 = k + 1;
    }
    return k0 >= 0 && k1 > k0 ? { k0, k1 } : null;
  }
  const dlCmtLine = (t) => String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  // The anchor for a range. `text` is the words as a person reads them (the selection), for the quote the column shows.
  function dlCmtMake(index, range, text, y) {
    if (!range || !(range.k1 > range.k0)) return null;
    const { norm } = index;
    const l = range.k1 - range.k0;
    const q = dlCmtLine(text);
    const shown = q.length > DL_CMT.quoteMax ? `${q.slice(0, DL_CMT.quoteMax - 1)}…` : q;
    const full = norm.slice(range.k0, range.k1);
    const a = { q: shown, h: l <= DL_CMT.whole ? full : full.slice(0, DL_CMT.head), l, p: norm.slice(Math.max(0, range.k0 - DL_CMT.context), range.k0), s: norm.slice(range.k1, range.k1 + DL_CMT.context) };
    if (l > DL_CMT.whole) a.t = full.slice(-DL_CMT.head);
    const plain = y && typeof y === 'object' && y.a && y.h ? y : null;
    const fit = dlCmtFit(a, plain);
    return fit;
  }
  // At most DL_CMT.bytes of JSON (the host takes 1 KB): the shown quote gives way first, then the context.
  function dlCmtFit(a, y) {
    const size = () => { let n = 0; for (const ch of JSON.stringify(a)) { const c = ch.codePointAt(0); n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; } return n; }; // UTF-8 bytes, without TextEncoder (the runner's sandbox has none)
    while (size() > DL_CMT.bytes && a.q.length > 20) a.q = `${a.q.slice(0, Math.max(19, Math.floor(a.q.length * 0.8)) - 1)}…`;
    while (size() > DL_CMT.bytes && (a.p || a.s)) { a.p = a.p.slice(Math.ceil(a.p.length / 2)); a.s = a.s.slice(0, Math.floor(a.s.length / 2)); }
    if (size() > DL_CMT.bytes) return null;
    if (y) { a.y = y; if (size() > DL_CMT.bytes) delete a.y; } // the positions go in whole or not at all; the words come first
    return a;
  }
  const dlCmtOk = (a) => Boolean(a && typeof a === 'object' && typeof a.h === 'string' && a.h && Number.isInteger(a.l) && a.l >= a.h.length && (a.l <= DL_CMT.whole ? !a.t : typeof a.t === 'string' && a.t));
  // Where the anchor is now: { k0, k1 } or null. Every place the quote's first words stand is a candidate (and, for a long quote, its last words
  // stand at the right distance); the one with the most of the same words around it wins, the first on a tie.
  // `hint` is a range from the Yjs positions ({ k0, k1 } or null): it is the place when the same words still stand there.
  function dlCmtLocate(index, a, hint) {
    if (!dlCmtOk(a)) return null;
    const { norm } = index;
    if (hint && Number.isInteger(hint.k0) && hint.k1 - hint.k0 === a.l && norm.startsWith(a.h, hint.k0) && (a.l <= DL_CMT.whole || norm.slice(hint.k1 - a.t.length, hint.k1) === a.t)) return { k0: hint.k0, k1: hint.k1 };
    const p = typeof a.p === 'string' ? a.p : '';
    const s = typeof a.s === 'string' ? a.s : '';
    let best = null;
    let bestScore = -1;
    for (let at = norm.indexOf(a.h); at >= 0; at = norm.indexOf(a.h, at + 1)) {
      const end = at + a.l;
      if (end > norm.length) break;
      if (a.l > DL_CMT.whole && norm.slice(end - a.t.length, end) !== a.t) continue;
      let score = 0;
      while (score < p.length && at - 1 - score >= 0 && norm[at - 1 - score] === p[p.length - 1 - score]) score += 1;
      let after = 0;
      while (after < s.length && end + after < norm.length && norm[end + after] === s[after]) after += 1;
      score += after;
      if (score > bestScore) { bestScore = score; best = { k0: at, k1: end }; }
    }
    return best;
  }
  // The pieces of the text a range covers, one for each block it touches: [{ b, from, to }] (offsets in the block's own text, `to` after the last letter).
  function dlCmtSegments(index, range) {
    const out = [];
    if (!range) return out;
    for (let k = range.k0; k < range.k1; k += 1) {
      const m = index.map[k];
      const last = out[out.length - 1];
      if (last && last.b === m.b) last.to = Math.max(last.to, m.e); else out.push({ b: m.b, from: m.i, to: m.e });
    }
    return out;
  }
  // What to draw for a view: the threads that are still there, each with its pieces, and which are not (alive false). Two that overlap are both given;
  // a view that cannot draw overlaps (a copy of the text behind the box, wrapped words in the reading view) keeps the first of them.
  function dlCmtPlace(index, threads, current, hintOf) {
    const alive = [];
    const gone = [];
    for (const t of Array.isArray(threads) ? threads : []) {
      const range = t && dlCmtLocate(index, t.anchor, typeof hintOf === 'function' ? hintOf(t.anchor) : null);
      if (range) alive.push({ id: t.id, resolved: Boolean(t.resolved), count: Number(t.count) || 0, current: t.id === current, range, segs: dlCmtSegments(index, range) });
      else if (t) gone.push(t.id);
    }
    alive.sort((x, y) => x.range.k0 - y.range.k0 || x.range.k1 - y.range.k1);
    return { alive, gone };
  }
  // The same, without a thread that overlaps an earlier one (for a view that wraps or fills the words once).
  function dlCmtFlat(placed) {
    const out = [];
    let end = -1;
    for (const t of placed) if (t.range.k0 >= end) { out.push(t); end = t.range.k1; }
    return out;
  }
