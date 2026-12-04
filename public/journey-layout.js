// The phase bar's track (plan-left-nav-layout.md, decision 7, step 2; the Journey bar family, public/design-system/legacy/system-v1/
// proposed-journey.js): journeyLayout(segments, width, opts) says where each segment of the status strip's segmented track goes and
// what it has room to say, in px from the track's left edge. A segment is as wide as its phase is long (every day an equal slice)
// but never under a least width, so a one-day phase or twelve phases still read: a segment that would be narrower than its least
// is given the least (room for what it says while every segment can have that, else a plain least), and the others share what is
// left by their days (and, when even the plain least widths do not fit, every segment takes its share of the whole). A phase with no dates keeps its least; the days no phase covers are a thin empty slice. Each
// segment says as much as fits of its name and its dates (the longest of the words it offers that fits), the name alone, or
// nothing. Pure: no document, so tools/check-nav.mjs runs it in node; space.js draws the strip from it
// (window.JourneyLayout.journeyLayout), and the words come from Phases.phaseTrack (public/phases.js).
//   segments: [{ kind: 'phase' | 'gap' | 'off', days (0 for 'off'), icon ('' or a Font Awesome name: 19px before the name), names: [longest first], dates: [longest first], progress: 0 to 1 | null, state }]
//   width: the track's width in px; opts: { min (52: a segment's least), gapMin (8), pad (8: the room inside a segment's side), gap (2: between segments), iconW (19) }.
// Answers { total, segments: [{ x, w, label: { mode: 'full' | 'name' | 'none', name, dates }, fill }] }: `fill` is how far today is into the
// segment (px from its left, by its `progress`; null when today is not in it): the thin line at today stands at its edge, and the segment
// we are in (`state` current) is filled up to it.
// The text between the markers is the Proposed page's own, word for word: tools/check-nav.mjs fails when the two differ.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.JourneyLayout = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // journey-layout:start (the Proposed page's public/design-system/legacy/system-v1/proposed-journey.js holds the same text)
  const textW = (str, size) => Math.round(String(str).length * (size >= 13 ? 7.2 : 6.6) + 1); // 13px names and 12px dates, an estimate; the check measures the real boxes
  function journeyLayout(segments, width, opts) {
    const o = Object.assign({ min: 52, gapMin: 8, pad: 8, gap: 2, iconW: 19 }, opts || {});
    const list = Array.isArray(segments) ? segments : [];
    const total = Math.max(0, width);
    // A segment's least: room for what it says (its name and its dates, the longest of them within 160px) when every segment can
    // have it, else the least width. This keeps each phase readable while the room allows, and the long phase takes the rest.
    const read = list.map((s) => (s.kind === 'gap' ? o.gapMin : Math.max(o.min, o.gap + 2 * o.pad + Math.max(textW((s.names || [''])[0], 13) + (s.icon ? o.iconW : 0), textW((s.dates || []).find((d) => textW(d, 12) <= 160) || (s.dates || [''])[(s.dates || ['']).length - 1], 12)))));
    const least = read.reduce((a, b) => a + b, 0) < width ? read : list.map((s) => (s.kind === 'gap' ? o.gapMin : o.min));
    const weight = list.map((s) => (s.kind === 'off' ? 0 : Math.max(1, s.days || 1)));
    const slot = list.map(() => null);
    if (least.reduce((a, b) => a + b, 0) >= total) {
      const all = least.reduce((a, b) => a + b, 0) || 1;
      list.forEach((s, i) => { slot[i] = (total * least[i]) / all; });
    } else {
      list.forEach((s, i) => { if (!weight[i]) slot[i] = least[i]; }); // no dates: the least
      for (;;) {
        const free = list.map((s, i) => i).filter((i) => slot[i] === null);
        if (!free.length) break;
        const spare = total - slot.reduce((a, b) => a + (b === null ? 0 : b), 0);
        const days = free.reduce((a, i) => a + weight[i], 0);
        const tight = free.filter((i) => (spare * weight[i]) / days < least[i]);
        if (!tight.length) { free.forEach((i) => { slot[i] = (spare * weight[i]) / days; }); break; }
        tight.forEach((i) => { slot[i] = least[i]; });
      }
    }
    let at = 0;
    const out = list.map((s, i) => {
      const x = at + o.gap / 2; const w = Math.max(2, slot[i] - o.gap); at += slot[i];
      const inner = w - 2 * o.pad;
      const name = (s.names || []).find((n) => textW(n, 13) + (s.icon ? o.iconW : 0) <= inner);
      const dates = name === undefined ? undefined : (s.dates || []).find((d) => textW(d, 12) <= inner);
      let label = { mode: 'none', name: '', dates: '' };
      if (s.kind !== 'gap' && (s.names || []).length) {
        if (name !== undefined) label = dates !== undefined ? { mode: 'full', name, dates } : { mode: 'name', name, dates: '' };
        else if (w >= 36) label = { mode: 'name', name: s.names[s.names.length - 1], dates: '' };
      }
      return { x, w, label, fill: typeof s.progress === 'number' ? s.progress * w : null };
    });
    return { total, segments: out };
  }
  // journey-layout:end
  return { journeyLayout };
}));
