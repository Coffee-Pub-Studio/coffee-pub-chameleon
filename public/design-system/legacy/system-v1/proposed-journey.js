/* The Journey bar family (proposed): the status strip (the phase chip, the journey bar, the countdown, the facts and the attention pill), the Set up phase band and
   the Planner's phase caps and rail. Loaded by proposed.html through proposed-families.json; it registers one family through window.DS_PROPOSED.families.push and
   draws it with the rules in proposed-journey.css. Nothing here is a style of the product: markup, words and tables only. How to add a family: README.md in this folder. */
window.DS_PROPOSED = window.DS_PROPOSED || { families: [] };
(() => {
  const PM_CSS = window.DS_PROPOSED.pmCss; // the shared example-page rules, from the page engine
  const h = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fa = (n, x) => `<i class="fa-solid fa-${n}${x ? ' ' + x : ''}" aria-hidden="true"></i>`;

  // Layout of the example pages only (not a style of the product).
  const JR_CSS = `
.pm-jr-cap { display: block; margin: 12px 0 5px; color: var(--text-dim); font-size: 11px; font-weight: 600; letter-spacing: 0.08em; line-height: 12px; text-transform: uppercase; }
.pm-jr-cap:first-child { margin-top: 0; }
.pm-jr-head { box-sizing: border-box; padding: 8px 12px; border: 1px solid var(--border); border-radius: var(--radius-medium); background: var(--header-bg); color: var(--header-text); }
.pm-jr-row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
.pm-jr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px 16px; align-items: start; }
.pm-jr-panel { box-sizing: border-box; padding: 16px; border: 1px solid var(--border); border-radius: var(--radius-large); background: var(--bg-section); }
.pm-jr-note { margin: 8px 0 0; color: var(--text-dim); font-size: 12px; }
.pm-jr-plan { width: 460px; max-width: 100%; }
.pm-jr-ct { border-collapse: collapse; width: 100%; font-size: 12px; }
.pm-jr-ct th, .pm-jr-ct td { padding: 4px 8px 4px 0; text-align: left; border-bottom: 1px solid var(--border); }
.pm-jr-ct th { color: var(--text-dim); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; }
.pm-jr-pass { color: var(--ok); font-weight: 600; }
.pm-jr-fail { color: var(--danger); font-weight: 600; }
.pm-jr-list { display: flex; flex-direction: column; gap: 8px; }
.pm-jr-name { display: flex; align-items: center; gap: 8px; min-width: 0; }
`;

  const wrap = (inner) => `<div class="ds-proposed">${inner}</div>`;
  const CAP = (s) => `<span class="pm-jr-cap">${s}</span>`;
  const TINTS = ['gold', 'blue', 'green', 'teal', 'purple', 'red', 'orange', 'pink'];

  // ---- the track: the one piece of maths (pure; the product build reuses it) ----
  // journeyLayout(segments, width, opts) -> where each segment of the segmented track goes and what it has room to say, in px from the track's left edge.
  //   segments: [{ kind: 'phase' | 'gap' | 'off', days, icon, names: [longest first], dates: [longest first], progress: 0 to 1 | null, state }]; width: the track's width in px.
  // A segment is as wide as its phase is long, never under a least width (room for what it says while every segment can have it, else 52px); the days no phase covers are a thin empty slice;
  // a phase with no dates keeps its least. Each segment says as much as fits: its name and its dates, the name alone, or nothing. The thin line at today stands at the edge of the fill, where `progress` puts it.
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
  window.DS_PROPOSED.journeyLayout = journeyLayout;

  // The days of an example, and the words a segment says (the product's are Phases.phaseTrack's, public/phases.js; this page holds no copy of the rule, only the table it draws).
  const DAY_MS = 86400000;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayNo = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS); };
  const dayText = (n) => { const d = new Date(n * DAY_MS); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };
  const spanText = (a, b) => (a === b ? dayText(a) : new Date(a * DAY_MS).getUTCMonth() === new Date(b * DAY_MS).getUTCMonth() ? `${dayText(a)} to ${new Date(b * DAY_MS).getUTCDate()}` : `${dayText(a)} to ${dayText(b)}`);

  const isoDay = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
  // The six Travel phases (the template's own order and tints), with dates (2026): today is Oct 14.
  const P = (n, i, t, s, e, main) => ({ n, i, t, s, e, main });
  const PHASES = [
    P('Planning', 'clipboard-list', 'blue', '2026-09-01', '2026-09-30'),
    P('Booking', 'ticket', 'purple', '2026-10-01', '2026-10-21'),
    P('Pre-trip', 'suitcase-rolling', 'teal', '2026-10-22', '2026-11-04'),
    P('Trip', 'plane', 'green', '2026-11-05', '2026-11-13', true),
    P('Post-trip', 'images', 'orange', '2026-11-14', '2026-11-20'),
  ];
  const TODAY = '2026-10-14';
  // The segments of a list of phases on a day, as the product words them: past "<dates>, done", the phase now "<name>, now" and "<dates> · day k of n", ahead "<dates>"; no dates "No dates".
  const segmentsOf = (phases, today) => {
    const t = dayNo(today); const out = [];
    phases.forEach((p, i) => {
      if (!p.s) { out.push({ kind: 'off', days: 0, icon: p.i, names: [p.n], dates: ['No dates'], state: 'ahead', progress: null, tint: p.t, tip: `${p.n}, no dates` }); return; }
      const a = dayNo(p.s); const b = dayNo(p.e || p.s); const days = b - a + 1; const span = spanText(a, b);
      const state = t > b ? 'past' : t >= a ? 'current' : 'ahead';
      const dates = state === 'past' ? [`${span}, done`, span] : state === 'current' ? [`${span} · day ${t - a + 1} of ${days}`, span] : [span];
      out.push({ kind: 'phase', days, icon: p.i, names: state === 'current' ? [`${p.n}, now`, p.n] : [p.n], dates, state, progress: state === 'current' ? (t - a + 0.5) / days : null, tint: p.t, tip: `${p.n}, ${dates[0]}${state === 'current' ? ', now' : ''}` });
      const next = phases.slice(i + 1).find((q) => q.s);
      if (next && dayNo(next.s) > b + 1) out.push({ kind: 'gap', days: dayNo(next.s) - b - 1, names: [], dates: [], state: 'ahead', progress: t > b && t < dayNo(next.s) ? (t - b - 0.5) / (dayNo(next.s) - b - 1) : null });
    });
    return out;
  };
  // A track. o: phases, today, lit (index of a lit segment), plain (the segments alone: no today line), label.
  const journey = (o = {}) => {
    const spec = { phases: o.phases || PHASES, today: o.today || TODAY, lit: o.lit == null ? -1 : o.lit, plain: Boolean(o.plain) };
    return `<div class="sdk-journey" role="group" aria-label="${h(o.label || 'Journey: ' + spec.phases.map((p) => p.n).join(', '))}" data-grid="${h(JSON.stringify(spec))}"${spec.plain ? ' data-plain="1"' : ''}></div>`;
  };
  // Mount the tracks of a page: lay each out at its width, and again whenever the width changes. Hover, focus or a tap on a segment shows the Tooltips look with its name and dates.
  const mountJourneys = (doc) => {
    const win = doc.defaultView; let tip = null; let tipFor = null; let tipTimer = 0;
    const hideTip = () => { if (tip) tip.removeAttribute('data-show'); if (tipFor) tipFor.removeAttribute('aria-describedby'); tipFor = null; };
    const showTip = (band) => {
      if (!tip) { tip = doc.createElement('div'); tip.className = 'sdk-tooltip'; tip.id = 'jr-tip'; tip.setAttribute('role', 'tooltip'); tip.setAttribute('data-arrow', ''); (doc.querySelector('.ds-proposed') || doc.body).appendChild(tip); }
      hideTip(); tip.textContent = band.dataset.tip; tipFor = band; band.setAttribute('aria-describedby', 'jr-tip');
      const r = band.getBoundingClientRect(); const tw = tip.offsetWidth; const th = tip.offsetHeight; const cx = r.left + r.width / 2;
      const left = Math.max(4, Math.min(win.innerWidth - tw - 4, cx - tw / 2)); const above = r.top - th - 8 >= 4;
      tip.style.left = `${left}px`; tip.style.top = `${above ? r.top - th - 6 : r.bottom + 6}px`; tip.style.setProperty('--arrow-x', `${Math.max(10, Math.min(tw - 10, cx - left))}px`); tip.setAttribute('data-placement', above ? 'top' : 'bottom'); tip.setAttribute('data-show', '');
      win.clearTimeout(tipTimer); if (band.closest('[data-tapped]')) tipTimer = win.setTimeout(hideTip, 3000);
    };
    for (const el of doc.querySelectorAll('.sdk-journey[data-grid]')) {
      const spec = JSON.parse(el.dataset.grid);
      const draw = () => {
        const width = el.getBoundingClientRect().width; if (!width) return;
        const phone = win.innerWidth <= 640 && Boolean(el.closest('.sdk-strip')); // the slim line is the strip's; a track on its own keeps its words
        const segs = segmentsOf(spec.phases, spec.today);
        const L = journeyLayout(segs, width, phone ? { min: 6, gapMin: 3 } : {});
        const px = (v) => `${Math.round(v * 100) / 100}px`; const out = [];
        L.segments.forEach((g, k) => {
          const s = segs[k];
          const line = g.fill != null && !spec.plain ? `<span class="sdk-band-progress" aria-hidden="true" style="--p:${px(g.fill)}"></span>` : '';
          if (s.kind === 'gap') { out.push(`<span class="sdk-gap" aria-hidden="true" style="--x:${px(g.x)};--w:${px(g.w)}">${line}</span>`); return; }
          const inner = g.label.mode === 'none' ? '' : `<span class="sdk-band-name">${s.icon ? fa(s.icon, 'sdk-band-icon') : ''}<span class="sdk-band-text">${h(g.label.name)}</span></span>${g.label.mode === 'full' ? `<span class="sdk-band-dates">${h(g.label.dates)}</span>` : ''}`;
          out.push(`<span class="sdk-band${spec.lit === k ? ' lit' : ''}" data-state="${s.state}" data-kind="${s.kind}" data-tint="${s.tint}" data-label="${g.label.mode}" data-tip="${h(s.tip)}" aria-label="${h(s.tip)}" tabindex="0" style="--x:${px(g.x)};--w:${px(g.w)}">${line}${inner}</span>`);
        });
        el.innerHTML = out.join('');
      };
      draw(); if (win.ResizeObserver) new win.ResizeObserver(draw).observe(el);
      el.addEventListener('pointerover', (e) => { const b = e.target.closest && e.target.closest('[data-tip]'); if (b && e.pointerType !== 'touch') showTip(b); });
      el.addEventListener('pointerout', (e) => { if (e.target.closest && e.target.closest('[data-tip]') && e.pointerType !== 'touch') hideTip(); });
      el.addEventListener('focusin', (e) => { const b = e.target.closest && e.target.closest('[data-tip]'); if (b) showTip(b); });
      el.addEventListener('focusout', hideTip);
      el.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-tip]'); if (b) { el.dataset.tapped = '1'; showTip(b); } });
    }
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
    win.__jrTip = { show: (sel) => showTip(doc.querySelector(sel)), hide: hideTip };
  };
  const BUFFER = { n: 'Buffer', i: '', t: 'pink', s: '', e: '' }; // a phase with no dates

  // The label block: "Phase 2 of 3" over the phase's dot and name. The closing block: what the measure counts over what is next.
  const phaseChip = (o = {}) => `<button type="button" class="sdk-strip-chip sdk-strip-phase${o.state ? ' ds-force-' + o.state : ''}" data-tint="${o.t || 'purple'}" aria-expanded="${o.open ? 'true' : 'false'}"${o.dis ? ' disabled' : ''}><span class="sdk-strip-of">${o.of || 'Phase 2 of 5'}</span><span class="sdk-strip-name"><span class="sdk-strip-dot" aria-hidden="true"></span><span class="sdk-strip-sentence">${o.name || 'Booking'}</span></span></button>`;
  const close = (tally, next, o = {}) => `<button type="button" class="sdk-strip-chip sdk-strip-close${o.state ? ' ds-force-' + o.state : ''}">${tally ? `<span class="sdk-strip-tally">${tally}</span>` : ''}${next ? `<span class="sdk-strip-next">${next}</span>` : ''}</button>`;
  const count = (n, words, o = {}) => `<button type="button" class="sdk-strip-chip sdk-strip-count${o.state ? ' ds-force-' + o.state : ''}"><span class="sdk-strip-count-n">${n}</span><span class="sdk-strip-count-words">${words}</span></button>`;
  const fact = (icon, text, p, o = {}) => `<button type="button" class="sdk-strip-chip sdk-strip-fact${o.state ? ' ds-force-' + o.state : ''}"${p != null ? ` style="--p:${p}%"` : ''}>${p != null ? '<span class="sdk-strip-fact-fill" aria-hidden="true"></span>' : ''}${fa(icon)}<span class="sdk-strip-fact-text">${text}</span></button>`;
  const attn = (n, words, o = {}) => `<button type="button" class="sdk-strip-chip sdk-strip-attn${o.state ? ' ds-force-' + o.state : ''}" data-tone="warn" aria-expanded="${o.open ? 'true' : 'false'}"><span class="sdk-badge">${n}</span><span>${words || 'need action'}</span></button>`;
  const FACTS = `<div class="sdk-strip-facts">${fact('wallet', '62% of budget', 62)}${fact('plane', '2 flights booked')}${fact('bed', 'Hotel: 3 nights', null)}</div>`;
  const strip = (o = {}) => `<div class="sdk-strip" role="region" aria-label="Where we are in the journey">${o.chip === false ? '' : `<div class="sdk-strip-said">${phaseChip({ of: o.of, name: o.name, t: o.tint })}</div>`}${journey(o)}${close(o.tally, o.next === undefined ? 'Trip in 22 days' : o.next)}${o.nocount ? '' : count(o.n == null ? 22 : o.n, o.words || 'days to Trip')}${o.facts === false ? '' : FACTS}${o.noattn ? '' : attn(3)}</div>`;

  // ---- frame bodies ----
  const stripAt = (w) => wrap(`<div style="display:flex;flex-direction:column;gap:12px">${strip({ of: 'Phase 2 of 5', name: 'Booking', next: 'Pre-trip in 8 days', n: 22, words: 'days to Trip' })}<p class="pm-jr-note" style="margin:0">${w >= 760 ? 'The track is five segments, each as wide as its phase is long (never under what it needs to be read), with its name and dates; the one we are in is filled as far as today, with a thin line. Left of it where we are, right of it what is next, then up to three facts (they give way one by one from the end as the line fills), the countdown, the attention pill.' : w > 640 ? 'Below 760 the facts are gone; the track keeps its proportions and each segment says what fits (name and dates, the name, or the fill alone); the label, the closing block, the countdown and the pill stay.' : 'A slim 28px line: the phase and its place, the pill, and the track as a 2px line along the foot (the same proportions) with a 7px dot at today. Tap a segment for its name and dates. No names on the line, no closing block, no countdown, no facts.'}</p></div>`);

  // Examples that stress the scale (each with its own dates); the same list at 1280, 700 and 390.
  const EXAMPLES = [
    { id: 'weekend', cap: 'A 3-day weekend: three segments, each wide', today: '2026-11-07', of: 'Phase 2 of 3', name: 'Stay', next: 'Back tomorrow', n: 1, words: 'day to Back', phases: [P('Go', 'plane', 'blue', '2026-11-06', '2026-11-06'), P('Stay', 'bed', 'green', '2026-11-07', '2026-11-07'), P('Back', 'house', 'orange', '2026-11-08', '2026-11-08')] },
    { id: 'three', cap: 'A 21-day trip with phases of 1, 3, 10 and 7 days: the 1-day phase keeps its least width', today: '2026-10-08', of: 'Phase 3 of 4', name: 'Trip', next: 'Post-trip in 7 days', n: 7, words: 'days to Post-trip', phases: [P('Book', 'ticket', 'purple', '2026-10-01', '2026-10-01'), P('Pack', 'suitcase-rolling', 'teal', '2026-10-02', '2026-10-04'), P('Trip', 'plane', 'green', '2026-10-05', '2026-10-14'), P('Post-trip', 'images', 'orange', '2026-10-15', '2026-10-21')] },
    { id: 'ninety', cap: 'A 90-day trip: the long phase takes the room, the short ones keep what they need', today: '2026-10-14', of: 'Phase 2 of 5', name: 'Booking', next: 'Pre-trip in 7 days', n: 7, words: 'days to Pre-trip', phases: [P('Planning', 'clipboard-list', 'blue', '2026-09-01', '2026-09-30'), P('Booking', 'ticket', 'purple', '2026-10-01', '2026-10-20'), P('Pre-trip', 'suitcase-rolling', 'teal', '2026-10-21', '2026-10-30'), P('Trip', 'plane', 'green', '2026-10-31', '2026-11-20'), P('Post-trip', 'images', 'orange', '2026-11-21', '2026-11-29')] },
    { id: 'months', cap: 'A 212-day space', today: '2026-11-20', of: 'Phase 2 of 3', name: 'Booking', next: 'Trip in 42 days', n: 42, words: 'days to Trip', phases: [P('Planning', 'clipboard-list', 'blue', '2026-08-01', '2026-10-31'), P('Booking', 'ticket', 'purple', '2026-11-01', '2026-12-31'), P('Trip', 'plane', 'green', '2027-01-01', '2027-02-28')] },
    { id: 'twelve', cap: 'Twelve phases: each keeps its least width, the names are cut and the tip has the rest', today: '2026-10-14', of: 'Phase 6 of 12', name: 'Pre-trip', next: 'Trip in 8 days', n: 8, words: 'days to Trip', phases: ['One', 'Two', 'Three', 'Four', 'Five', 'Pre-trip', 'Trip', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'].map((n, i) => P(n, 'flag', TINTS[i % 8], isoDay(dayNo('2026-09-01') + i * 5), isoDay(dayNo('2026-09-01') + i * 5 + 4))) },
    { id: 'gap', cap: 'A gap between two phases: the days no phase covers are a thin empty slice (today is in it)', today: '2026-10-12', of: 'Up next, phase 2 of 2', name: 'Trip', next: 'Trip in 3 days', n: 3, words: 'days to Trip', phases: [P('Booking', 'ticket', 'purple', '2026-10-01', '2026-10-10'), P('Trip', 'plane', 'green', '2026-10-15', '2026-10-25')] },
    { id: 'lead', cap: 'Today before the first phase: no line on the track, the label says what is next', today: '2026-10-28', of: 'Up next, phase 1 of 3', name: 'Pre-trip', next: 'Pre-trip in 4 days', n: 4, words: 'days to Pre-trip', phases: [P('Pre-trip', 'suitcase-rolling', 'teal', '2026-11-01', '2026-11-04'), P('Trip', 'plane', 'green', '2026-11-05', '2026-11-11'), P('Post-trip', 'images', 'orange', '2026-11-12', '2026-11-18')] },
    { id: 'trail', cap: 'Today after the last phase: every segment is done', today: '2026-11-22', of: 'Phase 3 of 3, done', name: 'Post-trip', next: '', nocount: true, phases: [P('Pre-trip', 'suitcase-rolling', 'teal', '2026-11-01', '2026-11-04'), P('Trip', 'plane', 'green', '2026-11-05', '2026-11-11'), P('Post-trip', 'images', 'orange', '2026-11-12', '2026-11-18')] },
    { id: 'oneday', cap: 'Today inside a 1-day phase: the line on its segment', today: '2026-11-07', of: 'Phase 2 of 3', name: 'Travel', next: 'Trip tomorrow', n: 1, words: 'day to Trip', phases: [P('Prep', 'suitcase-rolling', 'teal', '2026-11-01', '2026-11-06'), P('Travel', 'plane', 'blue', '2026-11-07', '2026-11-07'), P('Trip', 'location-dot', 'green', '2026-11-08', '2026-11-14')] },
  ];
  const scaleBody = (w) => wrap(`<div class="pm-jr-list">${EXAMPLES.map((x) => `${CAP(x.cap)}<div>${strip({ phases: x.phases, today: x.today, of: x.of, name: x.name, next: x.next, n: x.n, words: x.words, nocount: x.nocount, facts: false })}</div>`).join('')}
    <p class="pm-jr-note">${w > 640 ? 'A segment is as wide as its phase is long, but never under what it needs to be read (room for its name and dates while every segment can have it, else 52px). The thin line stands inside the segment we are in, as far as today.' : 'The slim line keeps the same proportions: no names or dates, a 7px dot at today. Tap a segment: its name and dates show in a tooltip.'}</p></div>`);
  const tipBody = () => wrap(`<div class="pm-jr-list" style="padding-top:44px">${CAP('A tap on a segment (here the Trip) shows its name and dates')}${strip({ phases: EXAMPLES[1].phases, today: EXAMPLES[1].today, of: EXAMPLES[1].of, name: EXAMPLES[1].name, next: EXAMPLES[1].next, n: 7, words: 'days to Post-trip', facts: false })}</div>`);

  const statesBody = () => wrap(`<div class="pm-jr-list">
    ${CAP('Past 12% and "done", the one we are in the neutral selected fill with ", now", the day count and a fill as far as today, ahead 22%, no dates a dashed neutral hairline')}<div class="pm-jr-head">${journey({ phases: PHASES.concat([BUFFER]) })}</div>
    ${CAP('Today before the first phase: no line')}<div class="pm-jr-head">${journey({ today: '2026-08-25', phases: PHASES })}</div>
    ${CAP('Today after the last phase: every segment done')}<div class="pm-jr-head">${journey({ today: '2026-11-27', phases: PHASES })}</div>
    ${CAP('A segment under the pointer or lit by its row in Set up: a stronger fill')}<div class="pm-jr-head">${journey({ lit: 2 })}</div>
    ${CAP('The eight tints, past (12%), current, ahead (22%) and ahead')}<div class="pm-jr-head" style="display:flex;flex-direction:column;gap:6px">${TINTS.map((t) => journey({ plain: true, today: '2026-10-14', label: t, phases: [P(t[0].toUpperCase() + t.slice(1), 'location-dot', t, '2026-10-01', '2026-10-10'), P('Current', 'location-dot', t, '2026-10-11', '2026-10-20'), P('Next', 'location-dot', t, '2026-10-21', '2026-10-30'), P('Later', 'location-dot', t, '2026-10-31', '2026-11-09')] })).join('')}</div>
  </div>`);

  const chipsBody = () => wrap(`<div class="pm-jr-list">
    ${CAP('The phase chip: the phase dot and the sentence. Rest, hover, open, focus, pressed, disabled')}<div class="pm-jr-head"><div class="pm-jr-row">${phaseChip()}${phaseChip({ state: 'hover' })}${phaseChip({ open: true })}${phaseChip({ state: 'focus' })}${phaseChip({ state: 'active' })}${phaseChip({ dis: true })}</div></div>
    ${CAP('The countdown: a 22% accent fill; the number 16px weight 600')}<div class="pm-jr-head"><div class="pm-jr-row">${count(12, 'days to Trip')}${count(1, 'day to Trip')}<button type="button" class="sdk-strip-chip sdk-strip-count"><span class="sdk-strip-count-words">Trip starts today</span></button>${count(12, 'days to Trip', { state: 'hover' })}${count(12, 'days to Trip', { state: 'focus' })}</div></div>
    ${CAP('Facts: an icon and words; one with progress fills from the left')}<div class="pm-jr-head"><div class="pm-jr-row">${fact('wallet', '0% of budget', 0)}${fact('wallet', '62% of budget', 62)}${fact('wallet', 'Budget used', 100)}${fact('plane', '2 flights booked')}${fact('bed', 'Hotel: 3 nights', null, { state: 'hover' })}${fact('bed', 'Hotel: 3 nights', null, { state: 'focus' })}</div></div>
    ${CAP('The attention pill: a tone fill, the count a count badge (99+ at most)')}<div class="pm-jr-head"><div class="pm-jr-row">${attn(1, 'needs action')}${attn(3)}${attn(12)}${attn('99+')}${attn(3, 'need action', { open: true })}${attn(3, 'need action', { state: 'hover' })}${attn(3, 'need action', { state: 'focus' })}</div></div>
    <p class="pm-jr-note">Every chip in the header is 30px high (the Chips choice-chip size; the phone's slim line keeps 22px chips). They are Chips looks: a neutral fill (the header text at 8%), the countdown\'s accent fill, the pill\'s tone fill; the small corner; no edge. Pressed or open is the neutral selected fill with the accent-mix words; focus is a 2px outline inside the chip.</p>
  </div>`);

  const phaseBand = (p, o = {}) => `<li class="sdk-phase-band${o.lit ? ' lit' : ''}" data-state="${p.st}" data-tint="${p.t}"${p.main ? ' data-main="1"' : ''} style="flex:${p.d}" tabindex="0"><span class="sdk-phase-band-label">${p.n}</span><span class="sdk-phase-band-span">${p.span || ''}</span>${p.st === 'current' ? '<span class="sdk-phase-band-now">Now</span>' : ''}</li>`;
  const SPANS = ['Sep 1 to 30', 'Oct 1 to 21', 'Oct 22 to Nov 4', 'Nov 5 to 13', 'Nov 14 to 20'];
  const setupBody = () => wrap(`<div class="pm-jr-panel">
    ${CAP('The Set up phase band, 58px: the same fills, a text "Now", a dashed today line')}
    <div class="sdk-phase-strip"><ol class="sdk-phase-bands" style="margin:0;padding:0">${PHASES.map((p, i) => phaseBand(Object.assign({ span: SPANS[i] }, p), { lit: i === 2 })).join('')}<li class="sdk-phase-band" data-state="off" data-tint="pink" aria-label="Buffer, no dates" tabindex="0"></li><li class="sdk-phase-today" role="presentation" aria-hidden="true" style="--at:32%"><span class="sdk-phase-today-word">Today</span></li></ol></div>
    ${CAP('A row of Set up, with the phase tag (a Chips tag) and "Now" (a Chips status label)')}
    <div class="pm-jr-list">${PHASES.map((p, i) => `<div class="sdk-row"><span class="sdk-card-icon" data-tint="${p.t}">${fa(p.i)}</span><span class="sdk-row-main"><span class="sdk-row-title pm-jr-name">${p.n}${p.main ? ' <span class="sdk-chip-tag" data-tone="info">Main</span>' : ''}${p.st === 'current' ? ' <span class="sdk-status" data-tone="info">Now</span>' : ''}</span><span class="sdk-row-sub">${SPANS[i]}</span></span><span class="sdk-chip-tag" data-tint="${p.t}">${p.n}</span></div>`).join('')}</div>
  </div>`);

  const dayCard = (title, sub, rows, tint) => `<div class="sdk-card"${tint ? ` data-tint="${tint}"` : ''}><div class="sdk-card-head"><div class="sdk-card-main"><h5 class="sdk-card-title">${title}</h5><p class="sdk-card-sub">${sub}</p></div></div>${rows ? `<div class="sdk-card-list">${rows.map((r) => `<div class="sdk-row"><span class="sdk-row-main"><span class="sdk-row-title">${r[0]}</span></span><span class="sdk-row-meta">${r[1]}</span></div>`).join('')}</div>` : ''}</div>`;
  const cap = (p, text, meta, end) => `<h4 class="sdk-cap${end ? ' sdk-cap-end' : ''}"><i class="sdk-cap-icon fa-solid fa-${p.i || 'flag'}" aria-hidden="true"></i><span>${text}</span>${meta ? `<span class="sdk-cap-meta">${meta}</span>` : ''}</h4>`;
  const planBody = () => wrap(`<div class="pm-jr-plan"><div class="pm-jr-panel" style="padding:12px">
    <section class="sdk-phase" data-tint="purple" aria-label="Booking">${cap({ i: 'ticket' }, 'Booking begins', 'Oct 12 · 3 days')}
      <div class="sdk-phase-days"><span class="sdk-rail" aria-hidden="true"></span>${dayCard('Sat 12 Oct', 'Home', [['Book the flights', '9:00'], ['Reserve the hotel', '14:00']])}${dayCard('Sun 13 Oct', 'Home', [['Buy the museum passes', '10:00']])}${dayCard('Mon 14 Oct', 'Home', [['Confirm the train', '11:30']])}</div>
      ${cap({ i: 'ticket' }, 'Booking ends', '', true)}</section>
    <section class="sdk-phase" data-tint="teal" aria-label="Pre-trip">${cap({ i: 'suitcase-rolling' }, 'Pre-trip begins', 'Oct 15 · 2 days')}
      <div class="sdk-phase-days"><span class="sdk-rail" aria-hidden="true"></span>${dayCard('Tue 15 Oct', 'Home', [['Pack', '18:00']])}${dayCard('Wed 16 Oct', 'Home', [['Print the tickets', '9:00']])}</div>
      ${cap({ i: 'suitcase-rolling' }, 'Pre-trip ends', '', true)}</section>
    <div class="sdk-phase-gap">${dayCard('Thu 17 Oct', 'No phase: a day no phase covers has no rail', [['Rest', 'All day']])}</div>
    <section class="sdk-phase" data-tint="green" aria-label="Trip">${cap({ i: 'plane' }, 'Trip begins', 'Oct 18')}
      <div class="sdk-phase-days"><span class="sdk-rail" aria-hidden="true"></span>${dayCard('Fri 18 Oct', 'Paris', [['Flight to Paris', '7:40'], ['Check in', '15:00']])}${dayCard('Sat 19 Oct', 'Paris', [['Louvre', '9:30']])}</div></section>
  </div>
  <p class="pm-jr-note">A proposal for the Planner timeline (plan-itinerary-phases-markers.md): a labelled cap with the phase's own icon at the top and the bottom of each phase, and a 6px rail between them, both fills of the phase's tint. Where one phase ends and the next begins on the same joint the caps stack, the ending one first. A day no phase covers has no rail and no cap. The Trip has no end date, so it has no end cap and its rail runs to the last day. The rail is decorative; a cap is a heading and wraps, never clipped.</p></div>`);

  const tagsBody = () => wrap(`<div class="pm-jr-list"><div class="pm-jr-row">${PHASES.map((p) => `<span class="sdk-chip-tag" data-tint="${p.t}">${p.n}</span>`).join('')}<span class="sdk-status" data-tone="info">Now</span><span class="sdk-chip-tag" data-tone="info">Main</span></div>
    <p class="pm-jr-note">The phase tag is the Chips tag (24px, 12px, a tint fill); "Now" is the Chips status label. The two different phase-tag looks and the 10px upper-case type are retired.</p></div>`);

  const aliasBody = () => wrap(`<div class="pm-jr-list">${CAP('The product\'s strip names (the bar is laid out by journeyLayout)')}<div class="status-strip" role="region" aria-label="Journey"><div class="status-said"><button type="button" class="phase-chip" data-tint="purple" aria-expanded="false"><span class="phase-dot"></span><span class="phase-chip-label">Booking · day 14 of 21</span></button></div>
      <div class="status-track" role="group" aria-label="Journey" data-grid="${h(JSON.stringify({ phases: PHASES.slice(0, 4).concat([BUFFER]), today: TODAY, offs: 1, lit: -1, plain: false }))}"></div>
      <button type="button" class="status-togo"><span class="status-togo-days">12</span><span class="status-togo-words">days to Trip</span></button>
      <div class="status-facts"><button type="button" class="status-fact" style="--p:62%"><span class="status-fact-fill"></span>${fa('wallet')}<span class="status-fact-text">62% of budget</span></button></div>
      <div class="status-attention"><button type="button" class="attention-count" aria-expanded="false">3 need action</button></div></div>
    ${CAP('Today\'s Set up band markup')}<div class="phase-strip"><ol class="phase-bands" style="margin:0;padding:0"><li class="phase-band" data-tint="blue" style="flex:30"><span class="phase-band-label">Planning</span><span class="phase-band-span">Sep 1 to 30</span></li><li class="phase-band current" data-tint="purple" style="flex:21"><span class="phase-band-label">Booking</span><span class="phase-band-span">Oct 1 to 21</span><span class="phase-band-now">Now</span></li><li class="phase-band main" data-tint="green" style="flex:14"><span class="phase-band-label">Trip</span><span class="phase-band-span">Oct 22 to 29</span></li><li class="phase-band off" data-tint="pink"></li></ol></div>
    ${CAP('Today\'s phase tags')}<div class="pm-jr-row"><span class="phase-tag" data-tint="blue">Planning</span><span class="phase-tag phase-tag-now">Now</span><span class="phase-tag phase-tag-main">Main</span></div></div>`);

  const CT_ROWS = [
    ['Strip words on the header', '--header-text', ['--header-bg'], 4.5],
    ['Phase chip words on its neutral fill', '--header-text', ['--header-bg', 'color-mix(in srgb, var(--header-text) 8%, transparent)'], 4.5],
    ['Countdown words on the 22% accent fill', '--header-text', ['--header-bg', 'color-mix(in srgb, var(--accent) 22%, transparent)'], 4.5],
    ['Fact words on its fill with progress', '--header-text', ['--header-bg', 'color-mix(in srgb, var(--header-text) 8%, transparent)', 'color-mix(in srgb, var(--accent) 22%, transparent)'], 4.5],
    ['Attention words on the warn tone fill', 'color-mix(in srgb, var(--warn, var(--tint-gold)) 45%, var(--header-text))', ['--header-bg', 'color-mix(in srgb, var(--warn, var(--tint-gold)) 18%, var(--header-bg))'], 4.5],
    ['A chip that is open: the accent mix on the selected fill', 'color-mix(in srgb, var(--accent) 55%, var(--header-text))', ['--header-bg', '--selected-bg'], 4.5],
    ['Current band name and "Now": the accent mix on the selected fill', 'color-mix(in srgb, var(--accent) 55%, var(--header-text))', ['--header-bg', '--selected-bg'], 4.5],
    ['Today pin number on the micro fill', '--on-accent', ['color-mix(in srgb, var(--accent) 88%, var(--text))'], 4.5],
    ['Set up: label on the current band', 'color-mix(in srgb, var(--accent) 55%, var(--text))', ['--bg-card', '--selected-bg'], 4.5],
    ['Set up: the dates (11px) on the current band', 'color-mix(in srgb, var(--text) 78%, var(--text-dim))', ['--bg-card', '--selected-bg'], 4.5],
    ['Date labels under the bar (11px)', '--jr-muted', ['--header-bg'], 4.5],
    ['Focus outline (accent) on the strip', '--accent', ['--header-bg'], 3],
  ].concat(...TINTS.map((t) => [
    [`Band name, ${t}, ahead (22%)`, '--header-text', ['--header-bg', `color-mix(in srgb, var(--tint-${t}) 22%, transparent)`], 4.5],
    [`Band name, ${t}, past (12%)`, '--header-text', ['--header-bg', `color-mix(in srgb, var(--tint-${t}) 12%, transparent)`], 4.5],
    [`Set up label, ${t}, ahead`, '--text', ['--bg-card', `color-mix(in srgb, var(--tint-${t}) 22%, var(--bg-card))`], 4.5],
    [`Set up dates (11px), ${t}, ahead`, 'color-mix(in srgb, var(--text) 78%, var(--text-dim))', ['--bg-card', `color-mix(in srgb, var(--tint-${t}) 22%, var(--bg-card))`], 4.5],
    [`Set up dates (11px), ${t}, lit (32%)`, 'color-mix(in srgb, var(--text) 78%, var(--text-dim))', ['--bg-card', `color-mix(in srgb, var(--tint-${t}) 32%, var(--bg-card))`], 4.5],
    [`Cap words, ${t}, on its fill`, `color-mix(in srgb, var(--tint-${t}) 45%, var(--text))`, ['--bg-section', `color-mix(in srgb, var(--tint-${t}) 18%, var(--bg-section))`], 4.5],
    [`Cap meta, ${t}, on its fill`, `color-mix(in srgb, var(--tint-${t}) 38%, var(--text))`, ['--bg-section', `color-mix(in srgb, var(--tint-${t}) 18%, var(--bg-section))`], 4.5],
  ]));
  const contrastBody = () => wrap(`<table class="pm-jr-ct"><thead><tr><th>Pair</th><th>Ratio</th><th>Needs</th><th></th></tr></thead><tbody>${CT_ROWS.map((r) => `<tr data-fg="${h(r[1])}" data-bgs="${h(JSON.stringify(r[2]))}" data-min="${r[3]}"><td>${r[0]}</td><td data-out="r"></td><td>${r[3] === 1 ? 'info' : r[3] + ':1'}</td><td data-out="p"></td></tr>`).join('')}</tbody></table>`);
  const measureContrast = (doc) => {
    const host = doc.querySelector('.ds-proposed');
    const cv = doc.createElement('canvas'); cv.width = 1; cv.height = 1;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const col = (expr) => { const p = doc.createElement('span'); p.style.color = expr.startsWith('--') ? `var(${expr})` : expr; host.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const lum = (d) => 0.2126 * lin(d[0]) + 0.7152 * lin(d[1]) + 0.0722 * lin(d[2]);
    const go = () => {
      for (const tr of doc.querySelectorAll('.pm-jr-ct tbody tr')) {
        g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); g.clearRect(0, 0, 1, 1);
        for (const l of JSON.parse(tr.dataset.bgs)) { g.fillStyle = col(l); g.fillRect(0, 0, 1, 1); }
        const base = g.getImageData(0, 0, 1, 1).data.slice(0, 3);
        g.fillStyle = col(tr.dataset.fg); g.fillRect(0, 0, 1, 1);
        const top = g.getImageData(0, 0, 1, 1).data.slice(0, 3);
        const a = lum(top); const b = lum(base);
        const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        tr.querySelector('[data-out="r"]').textContent = r.toFixed(2) + ':1';
        const min = Number(tr.dataset.min); const p = tr.querySelector('[data-out="p"]');
        p.textContent = min === 1 ? 'Info' : r >= min ? 'Passes' : 'Fails'; p.className = min === 1 ? '' : r >= min ? 'pm-jr-pass' : 'pm-jr-fail';
      }
    };
    doc.fonts.ready.then(go);
    new MutationObserver(() => requestAnimationFrame(go)).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-theme-mode'] });
  };

  // What the product's script does (space.js fitFacts): the facts give way one by one from the end while the journey bar has less than 480px (the day grid needs the room); all are gone at 760px.
  const fitStrip = (doc) => {
    const run = () => { for (const s of doc.querySelectorAll('.sdk-strip')) { const facts = [...s.querySelectorAll('.sdk-strip-fact')]; for (const f of facts) f.hidden = false; const tr = s.querySelector('.sdk-journey'); if (!tr) continue; if (doc.defaultView.innerWidth > 760) for (let i = facts.length - 1; i >= 0 && tr.getBoundingClientRect().width < 480; i -= 1) facts[i].hidden = true; } };
    run(); if (doc.fonts) doc.fonts.ready.then(run); doc.defaultView.addEventListener('resize', run);
  };

  function renderJourney(api) {
    const { mk } = api;
    const block = mk('section', 'ds-block ds-spec');
    const tbl = (head, rows) => `<table class="ds-table"><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<td><b>${c}</b></td>` : `<td>${c}</td>`)).join('')}</tr>`).join('')}</tbody></table>`;
    const dim = (rows) => `<table class="ds-table"><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<td><b>${c}</b></td>` : `<td>${c}</td>`)).join('')}</tr>`).join('')}</tbody></table>`;
    const code = (s) => `<pre class="ds-pre">${h(s)}</pre>`;
    block.innerHTML = `<header><h3 id="journey-h"><a href="#journey">Journey bar: status strip, phases and countdown</a></h3><span class="ds-status-chip ds-st-approved">Approved</span><span class="ds-count">the strip, its chips, the journey bar, the Set up band, the Planner's caps and rail</span></header>
<p class="ds-desc"><b>Decided 2026-10-21: approved as drawn.</b> (1) The strip is 57px with the day grid (the 1px rule and 56px: the pin, the 24px bar, the ticks and their dates; a slim 28px line on a phone) with the journey as a 2px line along the foot on a phone. (2) Every chip in the header is 28px high and a Chips look: the phase chip, the countdown (a 22% accent fill, the number 16px weight 600, not 800), the facts and the attention pill (the count is a count badge). (3) The journey bar's bands are 24px high and as wide as their days with a hairline and the medium corner, a tint fill by state: past 12%, ahead 22%, current the neutral selected fill with its name in the accent mix and the text "Now"; off is a dashed neutral hairline. (4) The today pin is a 14px high round pin in the micro count's fill with the day number, above the bar, and a 2px stem down through the bar; its label is its name. (5) The phase tag is the Chips tag and "Now" the Chips status label. (6) The Set up band keeps its content with fills only. (7) The Planner's caps and rail are drawn as a proposal. <b>Revised 2026-10-21 (feedback): the journey bar is a proportional day grid.</b> Every day is an equal slice of the bar, so a band is as wide as its phase is long, the gaps between phases show, and the today pin stands above the bar at the middle of today's day. See "The track". <b>Revised 2026-12-04 (the left nav plan, decision 7): the journey bar is a segmented track.</b> One segment per phase with its name and its dates under it, the phase we are in marked ", now" and filled as far as today with a thin line, "Phase N of M" before it and "N of M goals done" and what is next after it. See "The track".</p>
<nav class="ds-toc" aria-label="In this family"><a href="#journey-strips">The strip at 1280, 700 and 390</a><a href="#journey-grid">The track</a><a href="#journey-scale">Scale examples</a><a href="#journey-states">Band states</a><a href="#journey-chips">Header chips</a><a href="#journey-setup">Set up band</a><a href="#journey-plan">Caps and rail</a><a href="#journey-tags">Phase tags</a><a href="#journey-contrast">Contrast</a><a href="#journey-map">Today to proposed</a><a href="#journey-alias">Aliases</a><a href="#journey-tokens">Tokens</a><a href="#journey-contract">Markup</a><a href="#journey-decided">Decided 2026-10-21</a></nav>

<h4 class="ds-h4" id="journey-strips">The strip at 1280, 700 and 390</h4>
<p class="ds-desc">Things give way in the existing order as the line narrows: the facts (one by one, all gone at 760px), then each segment says less (its name and dates, the name, the fill alone). On a phone it is the slim line.</p>
<div data-slot="strips"></div>
${dim([
    ['1 Strip', '57px with the day grid (<code>--jr-strip-grid-h</code>; the product\'s <code>--status-strip-h</code> is 44px without it) on the header surface (<code>--header-bg</code>, words <code>--header-text</code>), 12px of padding, 12px between its parts, a 1px hairline on top. A phone: 28px (<code>--status-strip-slim-h</code>), unchanged.'],
    ['2 Header chip', '30px, 13px words weight 500, <code>--radius-small</code>, a transparent 1px edge, 10px of padding, 6px between icon and words. Neutral fill: the header text at 8%; hover 14%; pressed 20%.'],
    ['3 Label block', 'Two lines in one button: "Phase 2 of 3" (12px, muted), then a 10px dot in the phase\'s tint and its name (13px). It opens the phase sheet. Before the first phase or in a gap: "Up next, phase 2 of 3" and the next phase\'s name; after the last: "Phase 3 of 3, done". On a phone one line: the name, then "Phase 2 of 3".'],
    ['4 Countdown', '<code>--accent</code> at 22%; the number 16px weight 600, the words 13px, on one baseline. Gone on a phone.'],
    ['5 Facts', 'Up to three; an icon and words; the budget fills from the left (accent at 22%) as wide as its share. Gone below 760px.'],
    ['6 Attention pill', 'A warn-tone fill (the gold tint at 18% over the header) with readable words, and the count as a Chips count badge. At the right end; it has its own polite status.'],
    ['7 Track', 'One segment per phase, 40px high, in a row; each as wide as its phase is long (<code>--x</code>, <code>--w</code>, 2px between), never under the width that lets it be read. A segment: the phase\'s name (13px), then its dates (12px, muted). Past 12% of the tint and "done"; the phase we are in the neutral selected fill with ", now" and "day 31 of 86", and a stronger fill from the left as far as today; ahead 22%. A phase with no dates: a dashed neutral hairline, "No dates". Days no phase covers: a thin dashed slice.'],
    ['8 Today line', 'A thin 2px line at the edge of the fill, inside the segment we are in, where today falls (the middle of today\'s slice), under the segment\'s words. No number: the day is said in words in the segment ("day 31 of 86"). In a gap it stands in the gap. Today before the first phase or after the last: no line. On a phone: a 7px dot on the 2px line.'],
    ['9 Segment words', 'What fits, longest first: name and dates ("Oct 21 to Nov 3, done"), the name alone, nothing. A name that is cut ends in an ellipsis. Hover, focus or a tap on any segment shows its name and dates in a tooltip.'],
    ['10 Closing block', 'A button with two lines: what the measure counts ("3 of 5 done", "1 of 3 phases done"; none when the measure is the dates) and what is next ("Review in 56 days", "Review tomorrow"). The countdown stays beside it only when the main phase is further off than the next one.'],
  ])}

<h4 class="ds-h4" id="journey-grid">The track</h4>
${dim([
    ['Width', 'The track\'s width is shared by the phases\' days (a phase with an open end runs two weeks past today). A segment that would be narrower than its least gets its least, and the others share what is left by their days; when even the least widths do not fit, each takes its share of the whole. The least is room for the segment\'s name and dates (up to 160px of dates) while every segment can have it, else 52px. A phase with no dates keeps its least; a gap between phases is a thin slice (8px at least).'],
    ['Segment', 'x = the widths before it + 1px; width = its slot - 2px. Inside: 8px of room each side.'],
    ['Today line', 'x = the segment\'s left + its progress x its width, progress being (the day we are in - 0.5) / the phase\'s days. Only inside a segment or a gap.'],
    ['Words by width', 'The longest of the segment\'s names that fits, then the longest of its dates that fits: both, the name alone, or nothing (under 36px).'],
    ['The maths', '<code>journeyLayout(segments, width, opts)</code> in <code>proposed-journey.js</code> is pure: it takes the segments (the kind, the days, the names and dates it may say, how far today is through it) and the track\'s width in px, and returns each segment\'s x, width and words, how far to fill the one we are in, and where today\'s line goes. The product reuses it; the words come from <code>Phases.phaseTrack</code> (public/phases.js).'],
  ])}

<h4 class="ds-h4" id="journey-scale">Scale examples</h4>
<p class="ds-desc">Nine journeys that stress it, at 1280, 700 and 390: a 3-day weekend, a 21-day trip with phases of 1, 3, 10 and 7 days, a 90-day trip, a 212-day space, twelve phases, a gap between two phases, today before the first phase, today after the last, and today inside a 1-day phase. Then the slim line\'s tooltip.</p>
<div data-slot="scale"></div>

<h4 class="ds-h4" id="journey-states">Band states</h4>
<div data-slot="states"></div>

<h4 class="ds-h4" id="journey-chips">Header chips</h4>
<div data-slot="chips"></div>

<h4 class="ds-h4" id="journey-setup">The Set up phase band</h4>
<p class="ds-desc">58px, with the same content: the name, the dates, "Now" on the current phase, a dashed line and the word "Today" for today. It is a fill by state like the strip's bands. The 4px coloured top edge and the inset ring on the current band are gone.</p>
<div data-slot="setup"></div>

<h4 class="ds-h4" id="journey-plan">The Planner's caps and rail (a proposal)</h4>
<div data-slot="plan"></div>

<h4 class="ds-h4" id="journey-tags">Phase tags</h4>
<div data-slot="tags"></div>

<h4 class="ds-h4" id="journey-contrast">Contrast</h4>
<p class="ds-desc">Worked out in the page from the computed colours, in the current mode (WCAG 2). Text needs 4.5 to 1, an icon or an outline 3 to 1. The fills are translucent, so each pair is worked out over the surface under it.</p>
<div data-slot="contrast"></div>

<h4 class="ds-h4" id="journey-map">Today to proposed</h4>
${tbl(['Today', 'Proposed'], [
    ['<code>.phase-chip</code> (30px, in the strip)', '<code>.sdk-strip-phase</code>: 30px, a Chips look.'],
    ['<code>.status-band</code> fills 12%, 22% and 50% (current), a hairline', 'Past 12%, ahead 22%, current the neutral selected fill (<code>--selected-bg</code>) with the accent-mix name and "Now". The 50% fill goes.'],
    ['<code>.phase-band</code> (Set up, 58px): a 4px coloured top edge and an inset 2px accent ring on the current band', 'The same fills as the strip; no edge, no ring. The current band is the selected fill with "Now".'],
    ['<code>.phase-tag</code> in two looks (the 10px upper-case <code>.phase-band-now</code> and a 12px tag)', 'The Chips tag, and "Now" as the Chips status label. The 10px upper-case type is retired.'],
    ['<code>.status-togo</code>: 28px (today), an accent 22% fill, the number at 1.25 times the nav size in weight 800', '30px, the same fill; the number 16px weight 600 (the type scale and weights).'],
    ['<code>.status-fact</code>: 28px (today), an 8% fill, a neutral edge', '30px, the same fill; the edge is transparent (a Chips look).'],
    ['<code>.attention-count</code>: 24px, round, solid accent, weight 700', 'A 30px tone chip with a count badge in it (99+ at most). Not solid, not round.'],
    ['<code>.status-track</code>: a day grid, a pin with the day of the month above it, ticks and dates under the bar', 'A segmented track: each segment <code>--x</code> and <code>--w</code> from <code>journeyLayout</code>, with its name and dates in it; a thin line at today with no number; the ticks and the dates under the bar are gone.'],
    ['<code>.status-band-box</code>, the icon, "Now" and the label modes of the day grid', 'The segment\'s name (", now" on the one we are in) and its dates, by the room the segment has (<code>data-label</code> full, name, none).'],
    ['<code>.phase-today</code>: a 2px dashed <code>border-left</code>', 'A 2px dashed neutral line drawn as a block (not an edge).'],
    ['The phone\'s slim line with a 2px bar along its foot', 'Kept: 28px with the 2px journey line and a dot at today.'],
  ])}

<h4 class="ds-h4" id="journey-alias">Aliases</h4>
${tbl(['Component', 'New name', 'Older names that take the same rules'], [
    ['Strip', '<code>.sdk-strip</code> (<code>-said</code>, <code>-facts</code>)', '<code>.status-strip</code> <code>.status-said</code> <code>.status-facts</code>'],
    ['Header chip', '<code>.sdk-strip-chip</code> with <code>-phase</code> (<code>-dot</code>, <code>-sentence</code>), <code>-count</code> (<code>-n</code>, <code>-words</code>), <code>-fact</code>, <code>-attn</code>', '<code>.phase-chip</code> (<code>.phase-dot</code>, <code>.phase-chip-label</code>), <code>.status-togo</code> (<code>-days</code>, <code>-words</code>), <code>.status-fact</code>, <code>.attention-count</code>'],
    ['Journey bar', '<code>.sdk-journey</code>, <code>.sdk-band</code> (<code>data-state</code> past, current, ahead; <code>data-kind</code> off; <code>-name</code>, <code>-dates</code>, <code>-progress</code>)', '<code>.status-track</code>, <code>.status-band</code> with <code>.past</code>, <code>.current</code>, <code>.off</code>, <code>.status-band-box</code>, <code>-name</code>, <code>-icon</code>, <code>.status-today</code>'],
    ['Set up band', '<code>.sdk-phase-strip</code>, <code>.sdk-phase-bands</code>, <code>.sdk-phase-band</code> (<code>-label</code>, <code>-span</code>, <code>-now</code>), <code>.sdk-phase-today</code>', '<code>.phase-strip</code>, <code>.phase-bands</code>, <code>.phase-band</code>, <code>.phase-band-label</code>, <code>-span</code>, <code>-now</code>, <code>.phase-today</code>'],
    ['Phase tag', '<code>.sdk-chip-tag</code> (Chips)', '<code>.phase-tag</code> <code>.phase-tag-now</code> <code>.phase-tag-main</code>'],
  ])}
<div data-slot="alias"></div>

<h4 class="ds-h4" id="journey-tokens">Tokens</h4>
${tbl(['Token', 'Value', 'Used for'], [
    ['<code>--status-strip-h</code> <code>--status-strip-slim-h</code>', '44px, 28px', 'The strip. Same as today.'],
    ['<code>--jr-chip-h</code>', '30px', 'Every chip in the header (22px on the phone\'s slim line). Proposed token.'],
    ['<code>--jr-seg-h</code> <code>--jr-seg-top</code> <code>--jr-line</code> <code>--jr-phase-h</code> <code>--jr-rail</code>', '40px, 8px, 2px, 58px, 6px', 'The track\'s segment, its place in the strip, the today line and the phone line, the Set up band and the rail. Proposed tokens.'],
    ['<code>--jr-past</code> <code>--jr-ahead</code> <code>--jr-count</code> <code>--jr-fact</code>', '12%, 22%, 22%, 8%', 'The band fills, the countdown fill, the fact fill. Proposed tokens (the values are today\'s).'],
    ['<code>--header-bg</code> <code>--header-text</code> <code>--selected-bg</code> <code>--micro-fill</code> <code>--warn</code> <code>--tint-*</code> <code>--border</code>', 'the theme\'s, and the Chips family\'s', 'The strip, the current band, the pin, the attention tone, the tints, the hairlines.'],
  ])}

<h4 class="ds-h4" id="journey-contract">Markup</h4>
${code(`<div class="sdk-strip" role="region" aria-label="Where we are in the journey">
  <div class="sdk-strip-said">
    <button class="sdk-strip-chip sdk-strip-phase" data-tint="purple" aria-expanded="false">
      <span class="sdk-strip-of">Phase 2 of 5</span><span class="sdk-strip-name"><span class="sdk-strip-dot" aria-hidden="true"></span><span class="sdk-strip-sentence">Booking</span></span></button>
  </div>
  <div class="sdk-journey" role="group" aria-label="Journey: ...">   <!-- alias .status-track; written by journeyLayout -->
    <span class="sdk-band" data-state="past" data-tint="blue" data-label="full" aria-label="Planning, Sep 1 to 30, done" tabindex="0" style="--x: 1px; --w: 156px">
      <span class="sdk-band-name">Planning</span><span class="sdk-band-dates">Sep 1 to 30, done</span></span>
    <span class="sdk-band" data-state="current" data-tint="purple" data-label="full" tabindex="0" style="--x: 159px; --w: 226px">
      <span class="sdk-band-progress" aria-hidden="true" style="--p: 150px"></span><span class="sdk-band-name">Booking, now</span><span class="sdk-band-dates">Oct 1 to 21 · day 14 of 21</span></span>
    <span class="sdk-gap" style="--x: 386px; --w: 30px"></span>   <!-- days no phase covers -->
    <span class="sdk-band" data-state="ahead" data-kind="off" data-tint="pink" aria-label="Buffer, no dates" tabindex="0" style="--x: 417px; --w: 52px"></span>
  </div>
  <button class="sdk-strip-chip sdk-strip-close"><span class="sdk-strip-tally">3 of 5 done</span><span class="sdk-strip-next">Pre-trip in 8 days</span></button>
  <button class="sdk-strip-chip sdk-strip-count"><span class="sdk-strip-count-n">12</span><span class="sdk-strip-count-words">days to Trip</span></button>
  <div class="sdk-strip-facts"><button class="sdk-strip-chip sdk-strip-fact" style="--p: 62%">...</button></div>
  <button class="sdk-strip-chip sdk-strip-attn" data-tone="warn"><span class="sdk-badge">3</span><span>need action</span></button>
</div>

<section class="sdk-phase" data-tint="purple">                 <!-- the Planner -->
  <h4 class="sdk-cap"><i class="sdk-cap-icon fa-solid fa-ticket"></i><span>Booking begins</span><span class="sdk-cap-meta">Oct 12 · 3 days</span></h4>
  <div class="sdk-phase-days"><span class="sdk-rail" aria-hidden="true"></span> ...day cards... </div>
  <h4 class="sdk-cap sdk-cap-end">...<span>Booking ends</span></h4>
</section>`)}
${dim([
    ['State', '<code>data-state="past"</code>, <code>"current"</code> or <code>"ahead"</code> (the default) on a segment, <code>data-kind="off"</code> for a phase with no dates; <code>.lit</code> while the band\'s row is under the pointer. The tint is <code>data-tint</code>.'],
    ['Narrow', '640px and below: the slim 28px line (the CSS does it; the markup is the same, the dates and ticks are not drawn). Below 760px the facts are hidden by the CSS; the script still drops facts one by one from the end as the line fills. The names in the bands follow the band\'s width, not the window\'s.'],
    ['Custom properties', '<code>--x</code> and <code>--w</code> a segment\'s place and width in px from the track\'s left edge; <code>--p</code> how far today is into the segment: the fill of the one we are in and the thin line at its edge. <code>journeyLayout</code> computes them; the track is laid out again when its width changes.'],
  ])}

<h4 class="ds-h4" id="journey-decided">Decided 2026-10-21</h4>
<p class="ds-desc">Thomas approved every choice below, as drawn, on 2026-10-21.</p>
${tbl(["Decided as drawn","Why"], [
    ["The header chip is 30px (the Chips choice-chip size), not 28px","It keeps to the Chips scale (tag 24, choice 30) and fits the 44px strip. The phone's slim line keeps 22px chips as drawn."],
    ["The attention pill is a warn (gold) tone, not accent or neutral","It means something needs action. The countdown is already the accent."],
    ["On a phone the journey is a 2px line made of the bands; on a desktop it is the 24px bands, with no separate line","A 24px band does not fit a 28px line. It is how the slim line works today."],
    ["The journey line's bands keep their tints at 28% and 55%","A 2px line needs a stronger fill than a 24px band to be seen."],
    ["The strip is 57px with the track; the phone\'s line stays 28px","Two lines of words in a 40px segment need the room; a 44px strip cannot hold them. Chips stay 30px on the same centre line. (Revised 2026-12-04: the day grid, pin and ticks are replaced by the segmented track.)"],
    ["The journey bar is a segmented track, as wide as each phase is long (feedback 2026-10-21; the track 2026-12-04)","A bar that says how long things are, where today is and what each part is called and when. Equal-width bands said none of it."],
    ["The current band name is weight 600 with \"Now\"","The selected fill alone is quiet; the word makes it certain."],
    ["The Set up band names are weight 500, the main phase 600","The 700 weight folds into 600 (Typography); the main phase stays heavier."],
    ["The caps are 32px high at least and wrap; the end cap is paler","The plan says a cap wraps and is never clipped; the end is the lesser of the pair."],
    ["The rail is 6px, one block down the days, in the tint at 38%","The plan says 6px at most, one fill so no seam can show."],
  ])}
`;
    const slot = (n) => block.querySelector(`[data-slot="${n}"]`);
    const F = (body, title, o) => api.makeFrame('app', body, Object.assign({ proposed: true, title, css: PM_CSS + JR_CSS, onload: (d) => { mountJourneys(d); fitStrip(d); } }, o || {}));
    const ws = mk('div', '');
    for (const w of [1280, 700, 390]) {
      ws.appendChild(mk('p', 'ds-ctx', `${w} wide (fixed)`));
      ws.appendChild(F(stripAt(w), `Journey at ${w}`, { pinWidth: w }));
    }
    slot('strips').appendChild(ws);
    const sc = mk('div', '');
    for (const w of [1280, 700, 390]) { sc.appendChild(mk('p', 'ds-ctx', `Scale examples, ${w} wide (fixed)`)); sc.appendChild(F(scaleBody(w), `Journey, scale at ${w}`, { pinWidth: w })); }
    sc.appendChild(mk('p', 'ds-ctx', 'The tooltip on the slim line, 390 wide (fixed)'));
    sc.appendChild(F(tipBody(), 'Journey, tooltip at 390', { pinWidth: 390, onload: (d) => { mountJourneys(d); fitStrip(d); d.defaultView.setTimeout(() => d.defaultView.__jrTip.show('.sdk-band[data-state="current"]'), 200); } }));
    slot('scale').appendChild(sc);
    slot('states').appendChild(F(statesBody(), 'Journey, band states'));
    slot('chips').appendChild(F(chipsBody(), 'Journey, header chips'));
    slot('setup').appendChild(F(setupBody(), 'Journey, set up band'));
    slot('plan').appendChild(F(planBody(), 'Journey, caps and rail'));
    slot('tags').appendChild(F(tagsBody(), 'Journey, phase tags'));
    slot('contrast').appendChild(F(contrastBody(), 'Journey, contrast', { onload: (d) => { mountJourneys(d); fitStrip(d); measureContrast(d); } }));
    slot('alias').appendChild(F(aliasBody(), 'Journey, aliases'));
    return block;
  }

  window.DS_PROPOSED.families.push({
    id: 'journey', covers: ['status-strip', 'phase-chip', 'status-band', 'phase-band', 'phase-tag', 'status-togo', 'status-fact', 'attention-count', 'status-today'], group: 'Containers', name: 'Journey bar: status strip, phases and countdown', status: 'approved',
    words: 'journey bar status strip phases phase chip countdown days to go facts attention pill band now today pin set up caps rail planner timeline slim line phone tag fill past ahead current off', render: renderJourney,
  });
})();
