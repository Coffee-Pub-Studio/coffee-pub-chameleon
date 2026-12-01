  // What to include (issue #339): the one rule that decides what of the plan leaves the Itinerary when a person prints it (and,
  // later, shares it as a read-only link: the project manager's plan, which uses this same rule). Pure: no page, no host, no
  // network; plain data in, plain data out, so a page and the server can run one copy. design/share-model.md has the shape.
  //
  // The rule only ever narrows what it is given. It is handed what the viewer already has (the plan as their page holds it, which
  // the server has already cut to what they may read), never fetches more, and:
  //   - a pointer to another module's object is included only when the viewer's page could read its summary (`linked`);
  //     one that is gone, hidden from them or unreadable is never listed, so a private object never appears;
  //   - files (tickets, confirmations in the Vault) are never included, not even their names;
  //   - a marker between the days (`lane`) is listed at its joint on the line, and printed between the two days it sits
  //     between, only when both are in the chosen range (the head: the first day is; the end: the last day is);
  //   - a detail kind that is switched off is left out of every object, and a field the viewer was not sent (the server keeps
  //     costs and booking codes from guests) is simply not there.

  // The kinds of detail a person can leave out, in the sheet's order, and whether each starts on. Costs and notes start off;
  // booking references and who is on it start on (Thomas, 2026-12-01).
  const SHARE_DETAILS = [
    { id: 'refs', label: 'Booking references', hint: 'Confirmation codes and the name a table is under', on: true },
    { id: 'people', label: 'Who is on it', hint: 'The people each one is for', on: true },
    { id: 'notes', label: 'Notes', hint: 'The notes on each one', on: false },
    { id: 'costs', label: 'Costs', hint: 'What each thing costs and who paid', on: false },
  ];

  // The choice a sheet starts from: every object in, the details at their defaults, every day of the plan.
  function shareDefaults() {
    return { leave: [], details: Object.fromEntries(SHARE_DETAILS.map((d) => [d.id, d.on])), from: null, to: null };
  }

  // A choice as the rule reads it: unknown keys dropped, `leave` a list of ids, each detail a boolean (a missing one is off, so
  // nothing is shown that was not asked for), `from` and `to` days or null (the plan's first or last day).
  function shareChoice(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const d = r.details && typeof r.details === 'object' ? r.details : {};
    const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    return {
      leave: Array.isArray(r.leave) ? [...new Set(r.leave.filter((id) => typeof id === 'string'))] : [],
      details: Object.fromEntries(SHARE_DETAILS.map((x) => [x.id, d[x.id] === true])),
      from: day(r.from),
      to: day(r.to),
    };
  }

  // The plan's objects the rule may list, each where it sits: { days: Map(day -> [entry]), unscheduled: [entry] }, where an entry
  // is { item, span } (`span` 'start', 'middle' or 'end' on a stay's nights; a stay is listed once, on its first day, and its
  // later days carry it; its check-out sorts by its check-out time). `plan` is { items, days, linked }: `items` the objects as the viewer's page holds them, each with `date`
  // the day it is on (a pointer: its object's day, as the page reads it) or null, and `time` (a pointer: its object's time);
  // `days` the plan's days in order; `linked` { [id]: { title, sub, module } } for each pointer whose summary the viewer could read.
  function shareCandidates(plan) {
    const p = plan && typeof plan === 'object' ? plan : {};
    const days = Array.isArray(p.days) ? p.days.filter((d) => typeof d === 'string') : [];
    const linked = p.linked && typeof p.linked === 'object' ? p.linked : {};
    const usable = (Array.isArray(p.items) ? p.items : []).filter((i) => i && typeof i === 'object' && typeof i.id === 'string'
      && (i.kind !== 'link' || Object.prototype.hasOwnProperty.call(linked, i.id)));
    const byDay = new Map(days.map((d) => [d, []]));
    const unscheduled = [];
    // The markers between the days, by joint: '' the head (before the first day; also a joint whose day the plan no longer
    // shows), else the day the joint follows.
    const lanes = new Map();
    for (const item of usable) {
      if (item.kind === 'lane') {
        const after = typeof item.after === 'string' && days.includes(item.after) ? item.after : '';
        if (!lanes.has(after)) lanes.set(after, []);
        lanes.get(after).push({ item });
        continue;
      }
      if (!item.date) { unscheduled.push({ item }); continue; }
      if (byDay.has(item.date)) byDay.get(item.date).push({ item, span: item.kind === 'stay' && item.checkOut && item.checkOut > item.date ? 'start' : undefined });
      if (item.kind === 'stay' && item.checkOut && item.checkOut > item.date) {
        for (const d of days) if (d > item.date && d <= item.checkOut) byDay.get(d).push({ item, span: d === item.checkOut ? 'end' : 'middle' });
      }
    }
    // A day's order: a stay's later nights first (as the Itinerary shows them), then the untimed objects by hand order, then
    // the timed ones by time. The line's objects in their order.
    const mins = (t) => (typeof t === 'string' && /^\d{2}:\d{2}$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : -1);
    const ord = (e) => (Number.isFinite(e.item.order) ? e.item.order : 0);
    const sortDayEntries = (list) => [...list].sort((a, b) => {
      const ca = a.span === 'middle' ? 0 : 1;
      const cb = b.span === 'middle' ? 0 : 1;
      if (ca !== cb) return ca - cb;
      const ta = mins(a.span === 'end' ? a.item.checkOutTime : a.item.time);
      const tb = mins(b.span === 'end' ? b.item.checkOutTime : b.item.time);
      if ((ta < 0) !== (tb < 0)) return ta < 0 ? -1 : 1;
      return ta - tb || ord(a) - ord(b) || String(a.item.id).localeCompare(String(b.item.id));
    });
    for (const [d, list] of byDay) byDay.set(d, sortDayEntries(list));
    const line = [...unscheduled].sort((a, b) => String(a.item.after || '').localeCompare(String(b.item.after || '')) || ord(a) - ord(b) || String(a.item.id).localeCompare(String(b.item.id)));
    for (const [k, list] of lanes) lanes.set(k, [...list].sort((a, b) => ord(a) - ord(b) || String(a.item.id).localeCompare(String(b.item.id))));
    return { days, byDay, unscheduled: line, lanes };
  }

  // The joints of the line a range covers, in line order, each with its markers: { after, place, next, entries } where `place`
  // is 'head' (before the first day), 'end' (after the last day) or 'between' (`after` and `next`, the days either side). A joint
  // is in the range when the days on both sides of it are; the head when the plan's first day is, the end when its last day is.
  function shareJoints(c, range) {
    const out = [];
    if (!c.days.length) return out;
    const first = c.days[0];
    const last = c.days[c.days.length - 1];
    for (const after of ['', ...c.days]) {
      const entries = c.lanes.get(after);
      if (!entries || !entries.length) continue;
      const at = c.days.indexOf(after);
      const next = after === '' ? first : c.days[at + 1] || null;
      const place = after === '' ? 'head' : after === last ? 'end' : 'between';
      const inside = place === 'head' ? range.from === first : place === 'end' ? range.to === last : after >= range.from && next <= range.to;
      if (inside) out.push({ after, place, next: place === 'between' ? next : null, entries });
    }
    return out;
  }

  // The days a choice covers: from `from` to `to`, each kept inside the plan's days; a range given backwards is turned round.
  function shareRange(days, choice) {
    if (!days.length) return { from: null, to: null, days: [] };
    let from = choice.from && choice.from >= days[0] && choice.from <= days[days.length - 1] ? choice.from : days[0];
    let to = choice.to && choice.to >= days[0] && choice.to <= days[days.length - 1] ? choice.to : days[days.length - 1];
    if (to < from) [from, to] = [to, from];
    return { from, to, days: days.filter((d) => d >= from && d <= to) };
  }

  // What the sheet lists: every object the viewer could include, under its day (the range's days only) or under Unscheduled,
  // each { id, title, label, time, day }, once (a stay on its first day in the range). The ticks are the sheet's.
  function shareList(plan, rawChoice) {
    const choice = shareChoice(rawChoice);
    const c = shareCandidates(plan);
    const range = shareRange(c.days, choice);
    const linked = (plan && plan.linked) || {};
    const row = (e, day) => ({ id: e.item.id, title: shareTitle(e.item, linked, plan && plan.markers), label: shareLabel(e.item, linked, plan && plan.markers), time: e.item.time || '', day });
    const seen = new Set();
    const days = range.days.map((day) => ({
      day,
      objects: c.byDay.get(day).filter((e) => { if (seen.has(e.item.id)) return false; seen.add(e.item.id); return true; }).map((e) => row(e, day)),
    })).filter((d) => d.objects.length);
    const joints = shareJoints(c, range).map((j) => ({ after: j.after, place: j.place, next: j.next, objects: j.entries.map((e) => row(e, null)) }));
    return { from: range.from, to: range.to, allDays: c.days, days, joints, unscheduled: c.unscheduled.map((e) => row(e, null)) };
  }

  // An object's title as printed: a flight's airline and number when it has them; a pointer's from its summary; a marker's
  // label, else its type's label (`markers`: { [type]: label }).
  // A marker type's words and icon: `markers` maps a type to its label, or to { label, icon }.
  function shareMarker(markers, type) {
    const m = markers && markers[type];
    return m && typeof m === 'object' ? { label: String(m.label || ''), icon: String(m.icon || '') } : { label: typeof m === 'string' ? m : '', icon: '' };
  }
  // The icon an object wears, the same one its card has: the kind's, a marker type's own, a pointer's module's.
  function shareIcon(item, linked, markers) {
    if (item.kind === 'link') return String((linked[item.id] || {}).icon || 'link');
    if (item.kind === 'block' || item.kind === 'lane') return shareMarker(markers, item.type).icon || 'clock';
    if (item.kind === 'note') return 'note-sticky';
    return cardOf(item, null).badge || 'location-dot';
  }
  function shareTitle(item, linked, markers) {
    if (item.kind === 'link') return String((linked[item.id] || {}).title || '');
    if (item.kind === 'block' || item.kind === 'lane') return item.title || shareMarker(markers, item.type).label;
    return item.title || '';
  }
  // The word for what it is ("Flight", "Hotel", "Restaurant"; a pointer: "from Calendar"; a time block: its type's label).
  function shareLabel(item, linked, markers) {
    if (item.kind === 'link') { const m = (linked[item.id] || {}).module; return m ? `from ${m}` : ''; }
    if (item.kind === 'block' || item.kind === 'lane') return shareMarker(markers, item.type).label || 'Marker';
    return cardOf(item, null).kicker || '';
  }

  // What is printed (and, later, what a share link shows) for a plan and a choice:
  //   { from, to, details, days: [{ day, phase, phaseStarts, entries }], joints: [{ after, place, next, entries }], unscheduled: [entry],
  //     count, left }
  // `days` are the range's days that have something on them, in order; `phase` is the dated phase the day is in ({ id, label }
  // or null, from `plan.bands`, host.util.phaseTimeline's bands) and `phaseStarts` is true on the first printed day of a phase.
  // An entry is { id, kind, type, label, span?, time, until, untilDays, title, place, from, to, carrier, facts, ref?, notes?,
  // cost?, people? }: `time` and `until` as HH:MM (or ''), for the page to word on the viewer's clock; `facts` the ticket's own
  // lines ([label, value]: terminal, gate, platform, seat...), always kept; `ref`, `notes`, `cost` ({ amount, estimate, paidBy })
  // and `people` (names) only when that detail is switched on and the object has it. `count` is how many objects are included,
  // `left` how many of the range's objects were left out by a tick.
  function shareView(plan, rawChoice) {
    const p = plan && typeof plan === 'object' ? plan : {};
    const choice = shareChoice(rawChoice);
    const c = shareCandidates(p);
    const range = shareRange(c.days, choice);
    const leave = new Set(choice.leave);
    const linked = p.linked || {};
    const names = p.names && typeof p.names === 'object' ? p.names : {};
    const items = Array.isArray(p.items) ? p.items : [];
    const bands = Array.isArray(p.bands) ? p.bands : [];
    const included = new Set();
    const listed = new Set();
    let lastPhase = null;
    const days = [];
    for (const day of range.days) {
      const all = c.byDay.get(day);
      for (const e of all) listed.add(e.item.id);
      const entries = all.filter((e) => !leave.has(e.item.id)).map((e) => shareEntry(e, { choice, linked, names, items, markers: p.markers }));
      for (const e of entries) included.add(e.id);
      if (!entries.length) continue;
      const ph = phaseOnDay(bands, day);
      const phase = ph ? { id: ph.id, label: ph.label } : null;
      days.push({ day, n: c.days.indexOf(day) + 1, phase, phaseStarts: Boolean(phase && phase.id !== lastPhase), entries });
      lastPhase = phase ? phase.id : null;
    }
    // The markers between the days the range covers (shareJoints), each joint with something left on it.
    const joints = [];
    for (const j of shareJoints(c, range)) {
      for (const e of j.entries) listed.add(e.item.id);
      const entries = j.entries.filter((e) => !leave.has(e.item.id)).map((e) => shareEntry(e, { choice, linked, names, items, markers: p.markers }));
      for (const e of entries) included.add(e.id);
      if (entries.length) joints.push({ after: j.after, place: j.place, next: j.next, entries });
    }
    for (const e of c.unscheduled) listed.add(e.item.id);
    const unscheduled = c.unscheduled.filter((e) => !leave.has(e.item.id)).map((e) => shareEntry(e, { choice, linked, names, items, markers: p.markers }));
    for (const e of unscheduled) included.add(e.id);
    // Who the printed objects are for (only with Who is on it on), in the order they first appear.
    const people = [...new Set([...days.flatMap((d) => d.entries), ...joints.flatMap((j) => j.entries), ...unscheduled].flatMap((e) => e.people || []))];
    return { from: range.from, to: range.to, dayCount: range.days.length, total: c.days.length, details: choice.details, days, joints, unscheduled, people, count: included.size, left: [...listed].filter((id) => !included.has(id)).length };
  }

  // One object as printed, with only the fields the choice lets through.
  function shareEntry({ item, span }, { choice, linked, names, items, markers }) {
    const on = choice.details;
    const out = { id: item.id, kind: item.kind, type: item.kind === 'journey' ? item.mode : item.type || null, label: shareLabel(item, linked, markers), title: shareTitle(item, linked, markers) };
    if (span) out.span = span;
    out.icon = shareIcon(item, linked, markers);
    // When: a stay's first day its check-in, its last its check-out, the nights between none; a journey its departure and arrival.
    out.time = span === 'middle' ? '' : span === 'end' ? item.checkOutTime || '' : item.time || '';
    out.until = '';
    out.untilDays = 0;
    if (item.kind === 'journey' && !span) {
      const a = arrivalOf(item);
      if (a && a.time) { out.until = a.time; out.untilDays = a.days || 0; }
    } else if (item.kind === 'stop' || item.kind === 'block') {
      const a = item.time && item.minutes ? arrivalOf({ time: item.time, minutes: item.minutes }) : null;
      if (a) { out.until = a.time; out.untilDays = a.days || 0; }
    }
    if (item.kind === 'stay' && span === 'start') { out.checkOut = item.checkOut; out.nights = stayNights(item); }
    out.place = item.kind === 'link' ? String((linked[item.id] || {}).sub || '') : [item.place, item.address].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    // A stay's kind of accommodation ("Double") after its place, on its first day. The one line that reads the stored field
    // (its name is waiting for an allowance in tools/check-names-allow.json).
    if (item.kind === 'stay' && span !== 'middle' && span !== 'end' && item.roomType) out.place = [out.place, item.roomType].filter(Boolean).join(' · ');
    // A journey's two ends (a code like JFK, and a name) and how long it takes, for a boarding-pass line.
    out.route = item.kind === 'journey' && span !== 'end' && (item.fromCode || item.from || item.toCode || item.to || item.dropoff)
      ? { fromCode: item.fromCode || '', from: item.from || '', toCode: item.toCode || '', to: item.to || item.dropoff || '' }
      : null;
    out.minutes = (item.kind === 'journey' || item.kind === 'stop' || item.kind === 'block') && !span ? item.minutes || null : null;
    if (item.kind === 'stay' && span === 'start') { out.checkIn = item.date; out.checkOutTime = item.checkOutTime || ''; }
    out.carrier = item.kind === 'journey' ? [item.operator, item.number].filter(Boolean).join(' ') : '';
    // The ticket's own lines: what a person needs on the day, kept whatever is switched off. Not on a stay's later nights.
    const facts = [];
    if (span !== 'middle' && span !== 'end') {
      const add = (label, v) => { if (v !== null && v !== undefined && v !== '') facts.push([label, String(v)]); };
      if (item.kind === 'journey') {
        add('Pick-up', item.mode === 'car' ? item.pickup : '');
        add('Terminal', item.terminal); add('Gate', item.gate); add('Platform', item.platform); add('Carriage', item.carriage);
        add('Seat', item.seat); add('Class', item.travelClass);
      }
      if (item.kind === 'stay') add('Party of', item.guests);
      if (item.kind === 'stop') { add('Party of', item.partySize); add('Tickets', item.admissionCount); add('Entry', item.gate); }
    }
    out.facts = facts;
    if (span === 'middle') return out; // the nights between: the name and nothing more
    // A round trip's return shows its outbound's booking, as its card does; its cost is the outbound's and is not repeated.
    const outbound = item.kind === 'journey' && item.legOf ? items.find((i) => i && i.id === item.legOf) : null;
    if (on.refs) {
      const ref = item.confirm || (outbound && outbound.confirm) || '';
      if (ref) out.ref = ref;
      if (item.reservationName) out.reservedAs = item.reservationName;
    }
    // A note's words are the note itself, so they stay; the Notes switch is about the notes on everything else.
    if (item.notes && item.kind !== 'link' && (on.notes || item.kind === 'note')) out.notes = item.notes;
    if (on.costs && !outbound && span !== 'end' && (item.cost || item.estimate)) {
      out.cost = { amount: item.cost || null, estimate: item.estimate || null, paidBy: item.paidBy ? names[item.paidBy] || '' : '' };
    }
    if (on.people && Array.isArray(item.owners) && item.owners.length) out.people = item.owners.map((k) => names[k]).filter(Boolean);
    if (out.people && !out.people.length) delete out.people;
    return out;
  }
