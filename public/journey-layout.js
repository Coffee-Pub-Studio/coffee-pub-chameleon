// The phase bar's track (plan-left-nav-layout.md, decision 7, step 2; the Journey bar family, public/design-system/legacy/system-v1/
// proposed-journey.js): journeyLayout(segments, width, opts) says where each segment of the status strip's segmented track goes and
// what it has room to say, in px from the track's left edge. A segment is as wide as its phase is long (every day an equal slice)
// but never under a least width, so a one-day phase or twelve phases still read: a segment that would be narrower than its least
// is given the least (room for what it says while every segment can have that, else a plain least), and the others share what is
// left by their days (and, when even the plain least widths do not fit, every segment takes its share of the whole). A phase with no dates keeps its least; the days no phase covers are a thin empty slice. Each
// segment says as much as fits of its name and its dates (the longest of the words it offers that fits), the name alone, or
// nothing. Pure: no document, so tools/check-nav.mjs runs it in node; space.js draws the strip from it
// (window.JourneyLayout.journeyLayout), and the words come from Phases.phaseTrack (public/phases.js). journeyBands, below, is the
// one drawing of the laid-out segments, for the strip and for Home's space rows (the document is handed in).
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
    // have it, else room for its name whole (with its icon, else without), so the days never cut a name while there is room for all
    // of them, else the least width. This keeps each phase readable while the room allows, and the long phase takes the rest.
    const widthFor = (s, words) => (s.kind === 'gap' ? o.gapMin : Math.max(o.min, o.gap + 2 * o.pad + words));
    const nameW = (s) => textW((s.names || [''])[(s.names || ['']).length - 1], 13); // the shortest of its names
    const tiers = [
      (s) => widthFor(s, Math.max(textW((s.names || [''])[0], 13) + (s.icon ? o.iconW : 0), textW((s.dates || []).find((d) => textW(d, 12) <= 160) || (s.dates || [''])[(s.dates || ['']).length - 1], 12))),
      (s) => widthFor(s, nameW(s) + (s.icon ? o.iconW : 0)),
      (s) => widthFor(s, nameW(s)),
    ];
    let least = null;
    // A thin line (a least under 36: no names are read on it) keeps to the first: the name tiers are for a track with words.
    for (const tier of o.min < 36 ? tiers.slice(0, 1) : tiers) {
      const widths = list.map(tier);
      if (widths.reduce((a, b) => a + b, 0) < width) { least = widths; break; }
    }
    if (!least) least = list.map((s) => (s.kind === 'gap' ? o.gapMin : o.min));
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
      let name = (s.names || []).find((n) => textW(n, 13) + (s.icon ? o.iconW : 0) <= inner);
      // No room for a name and its icon: the name alone, whole, before a cut one.
      const bare = name === undefined && Boolean(s.icon) ? (s.names || []).find((n) => textW(n, 13) <= inner) : undefined;
      if (bare !== undefined) name = bare;
      const dates = name === undefined ? undefined : (s.dates || []).find((d) => textW(d, 12) <= inner);
      let label = { mode: 'none', name: '', dates: '' };
      if (s.kind !== 'gap' && (s.names || []).length) {
        if (name !== undefined) label = dates !== undefined ? { mode: 'full', name, dates } : { mode: 'name', name, dates: '' };
        else if (w >= 36) label = { mode: 'name', name: s.names[s.names.length - 1], dates: '' };
      }
      if (bare !== undefined) label.icon = false;
      return { x, w, label, fill: typeof s.progress === 'number' ? s.progress * w : null };
    });
    return { total, segments: out };
  }
  // journey-layout:end
  // The track's pieces, drawn (the one drawing, the status strip's and Home's space rows'): from Phases.phaseTrack's `segments` and
  // journeyLayout's answer for them (`lay`), one element per segment for `doc`: a band (.sdk-band, its state, its phase's colour as
  // --tint, its name and its dates as fit, the work's fill and the line at today) or a gap (.sdk-gap). `focus: false` leaves the bands
  // out of the keyboard (a space row's thin track, read as the row's words; the strip's bands are each a stop).
  function journeyBands(doc, segments, lay, opts) {
    const o = Object.assign({ focus: true }, opts || {});
    const px = (v) => `${Math.round(v * 100) / 100}px`;
    const out = [];
    lay.segments.forEach((g, k) => {
      const seg = segments[k];
      // How far today is into a segment: the fill's edge is the thin line at today (the one we are in is filled up to it).
      const line = () => {
        const fill = doc.createElement('span');
        fill.className = 'sdk-band-progress';
        fill.setAttribute('aria-hidden', 'true');
        fill.style.setProperty('--p', px(g.fill));
        return fill;
      };
      if (seg.kind === 'gap') {
        const gap = doc.createElement('span');
        gap.className = 'sdk-gap';
        gap.setAttribute('aria-hidden', 'true');
        gap.style.setProperty('--x', px(g.x));
        gap.style.setProperty('--w', px(g.w));
        if (g.fill != null) gap.appendChild(line());
        out.push(gap);
        return;
      }
      const band = doc.createElement('span');
      band.className = 'sdk-band';
      band.dataset.state = seg.state;
      if (seg.kind === 'off') band.dataset.kind = 'off';
      band.style.setProperty('--tint', seg.color); // the phase's own colour (Phases.colorOf), as in the sheet
      band.dataset.label = g.label.mode;
      if (o.focus) {
        band.dataset.tip = seg.tip;
        band.setAttribute('aria-label', seg.tip);
        band.tabIndex = 0;
      } else band.setAttribute('aria-hidden', 'true');
      band.style.setProperty('--x', px(g.x));
      band.style.setProperty('--w', px(g.w));
      // The phase now with work: its fill is the work's share (seg.fill), the line stays at today (plan-phase-pace.md, small choice 3).
      if (typeof seg.fill === 'number') {
        band.dataset.work = '';
        const work = doc.createElement('span');
        work.className = 'sdk-band-work';
        work.setAttribute('aria-hidden', 'true');
        work.style.setProperty('--f', px(Math.min(1, Math.max(0, seg.fill)) * g.w));
        band.appendChild(work);
      }
      if (g.fill != null) band.appendChild(line());
      if (g.label.mode !== 'none') {
        const name = doc.createElement('span');
        name.className = 'sdk-band-name';
        if (seg.icon && g.label.icon !== false) {
          const icon = doc.createElement('i');
          icon.className = `fa-solid fa-${seg.icon} sdk-band-icon`;
          icon.setAttribute('aria-hidden', 'true');
          name.appendChild(icon);
        }
        const text = doc.createElement('span');
        text.className = 'sdk-band-text';
        text.textContent = g.label.name;
        name.appendChild(text);
        band.appendChild(name);
        if (g.label.mode === 'full') {
          const dates = doc.createElement('span');
          dates.className = 'sdk-band-dates';
          dates.textContent = g.label.dates;
          band.appendChild(dates);
        }
      }
      out.push(band);
    });
    return out;
  }
  return { journeyLayout, journeyBands };
}));
