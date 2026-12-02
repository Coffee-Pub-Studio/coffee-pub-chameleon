  // Phases as chapters on the Itinerary (plan-itinerary-phases-markers.md, step 2): each dated phase is a rail down the side of its
  // days, with a labelled cap at its top ("Booking begins · Oct 12 · 3 days") and one at its bottom ("Booking ends"). The page draws
  // them (travel.js, renderDays); this says which phases are drawn and what their caps say. It expects `parseYmd` in scope.

  // The dated bands (host.util.phaseTimeline's) that cover at least one of the shown days, in order. A phase wholly before the first
  // shown day or after the last has no day to run beside, so it gets no rail and no caps.
  function shownBands(days, bands) {
    if (!Array.isArray(days) || !days.length || !Array.isArray(bands)) return [];
    const first = days[0];
    const last = days[days.length - 1];
    return bands.filter((b) => b && b.dated && typeof b.start === 'string' && b.start <= last && (!b.end || b.end >= first));
  }

  // The words of a cap, `kind` 'begin' or 'end': { title, meta, label }. `title` is "<Label> begins" or "<Label> ends"; `meta` the
  // short facts after it: a top cap's real start date and, for a phase with an end, how many of its days are shown ("3 days"); a bottom
  // cap's date only when the phase ends after the last shown day (the cap then stands for it). `label` is the whole line as a screen
  // reader says it, with commas.
  function capWords(band, kind, days) {
    const name = String((band && band.label) || '');
    const short = (d) => parseYmd(d).toLocaleDateString([], { month: 'short', day: 'numeric' });
    const list = Array.isArray(days) ? days : [];
    const last = list[list.length - 1];
    const meta = [];
    if (kind === 'begin') {
      meta.push(short(band.start));
      if (band.end) {
        const n = list.filter((d) => d >= band.start && d <= band.end).length;
        if (n) meta.push(`${n} ${n === 1 ? 'day' : 'days'}`);
      }
    } else if (band.end && last && band.end > last) meta.push(short(band.end));
    const title = `${name} ${kind === 'begin' ? 'begins' : 'ends'}`;
    return { title, meta, label: [title, ...meta].join(', ') };
  }
