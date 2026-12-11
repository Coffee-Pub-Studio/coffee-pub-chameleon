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

  // The kinds of detail a person can leave out, in the sheet's order, and whether each starts on for a printed copy and for a
  // shared link. Print: booking references, who is on it, addresses and things from other tools start on, costs and notes off
  // (Thomas, 2026-12-01). A shared link starts with none of them (Thomas, 2026-12-02: days, times, places and phases only), so
  // the person ticks on what the readers may see.
  const SHARE_DETAILS = [
    { id: 'address', label: 'Street addresses', hint: 'Where a stay or a place is, as written on it', icon: 'location-dot', print: true, share: false },
    { id: 'refs', label: 'Booking references', hint: 'Confirmation codes and the name a table is under', icon: 'ticket', print: true, share: false },
    { id: 'people', label: 'Who is on it', hint: 'The people each one is for', icon: 'user-group', print: true, share: false },
    { id: 'notes', label: 'Notes', hint: 'The notes on each one', icon: 'note-sticky', print: false, share: false },
    { id: 'costs', label: 'Costs', hint: 'What each thing costs and who paid', icon: 'coins', print: false, share: false },
    { id: 'links', label: 'From other tools', hint: 'What the trip points at elsewhere: its title and time', icon: 'link', print: true, share: false },
  ];

  // The choice a sheet starts from: every object in, the details at their defaults for `surface` ('print', or 'share'), every
  // day of the plan.
  function shareDefaults(surface) {
    const key = surface === 'share' ? 'share' : 'print';
    return { leave: [], details: Object.fromEntries(SHARE_DETAILS.map((d) => [d.id, d[key]])), from: null, to: null };
  }

  // The kinds the shared link's sheet offers: the plan itself first (days, times, titles and places, which a link always needs
  // to be a plan), then each detail, each on or off as a shared link starts.
  function shareKinds() {
    return [
      { id: 'plan', label: 'The plan', note: 'Days, times, titles, places and phases', icon: 'calendar-days', on: true },
      ...SHARE_DETAILS.map((d) => ({ id: d.id, label: d.label, note: d.hint, icon: d.icon, on: d.share })),
    ];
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

  // The plan as a choice sees it: without "From other tools", the pointers are not there at all (not listed, not counted).
  function shareScope(plan, choice) {
    if (!plan || typeof plan !== 'object' || choice.details.links || !Array.isArray(plan.items)) return plan;
    return { ...plan, items: plan.items.filter((i) => !i || i.kind !== 'link') };
  }

  // What the sheet lists: every object the viewer could include, under its day (the range's days only) or under Unscheduled,
  // each { id, title, label, time, day }, once (a stay on its first day in the range). The ticks are the sheet's.
  function shareList(rawPlan, rawChoice) {
    const choice = shareChoice(rawChoice);
    const plan = shareScope(rawPlan, choice);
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
  function shareView(rawPlan, rawChoice) {
    const choice = shareChoice(rawChoice);
    const p = shareScope(rawPlan, choice) || {};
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
    // The place by its name; the street address apart, only with Street addresses on (and not again when it is the place's own text).
    out.place = item.kind === 'link' ? String((linked[item.id] || {}).sub || '') : String(item.place || '');
    out.address = item.kind !== 'link' && on.address && item.address && item.address !== item.place ? String(item.address) : '';
    // A stay's kind of accommodation ("Double"), on its first day, apart from its place. The one line that reads the stored field
    // (its name is waiting for an allowance in tools/check-names-allow.json).
    out.lodging = item.kind === 'stay' && span !== 'middle' && span !== 'end' && item.roomType ? String(item.roomType) : '';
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

  // The shared link's page (the document `host.share.page` hands the server, plan-share-link.md): plain text a reader's page
  // draws, built from shareView, so a link and a printed copy leave out and keep the same things. `view` is shareView's answer;
  // `f` the page's wording, so this stays pure and a reader's clock is not guessed here:
  //   title      the plan's own title (never the space's name), `when` the dates line,
  //   dayHeading(day, n, total), jointHeading(joint), unscheduledHeading, time(HH:MM), longDay(day), money(n), later(days),
  //   list(names) 'A, B and C', nights(n), notes(markdown) -> blocks of kind 'notes' (host.share.blocks; optional).
  // A row is { id, time?, icon?, title, blocks } in the block model (plan-shared-pages-rich.md, "The contract"; drawn by the core's
  // shared document): what a person needs on the day as `field` blocks (a label such as Address, Booking or Cost and its words; the
  // plan's summary line and who it is for with no label), and a note as the blocks its Markdown makes (`f.notes`), else a
  // `paragraph` with its line breaks kept. A block's `kind` is a
  // sheet switch's id ('plan', 'address', 'refs', 'people', 'notes', 'costs'), so the sheet and the server can drop what is
  // switched off. A stay is one row on each of its days, all with the stay's id, so leaving it out leaves out every night. Text is
  // made fit for the server's rules (one line where one is wanted, no control characters, within the length limits): never a
  // reason for a refusal. A "<" is a character like any other: the page draws every word as text.
  const SHARE_TEXT = { title: 200, when: 200, heading: 200, note: 1000, time: 40, rowTitle: 300, label: 80, text: 2000, blocks: 100 };
  function sharePlain(v, max, many) {
    let s = String(v === null || v === undefined ? '' : v).normalize('NFC');
    s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩]/g, '');
    s = many ? s.replace(/\r\n?/g, '\n').replace(/\t/g, ' ') : s.replace(/\s+/g, ' ');
    s = s.trim();
    const chars = Array.from(s);
    return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : s;
  }
  function shareDocument(view, f) {
    const v = view && typeof view === 'object' ? view : {};
    const w = f && typeof f === 'object' ? f : {};
    const say = (name, ...a) => (typeof w[name] === 'function' ? w[name](...a) : '');
    const line = (kind, text, label) => {
      const t = sharePlain(text, SHARE_TEXT.text, true);
      const l = label ? sharePlain(label, SHARE_TEXT.label, false) : '';
      return t ? { type: 'field', kind, ...(l ? { label: l } : {}), text: t } : null;
    };
    const para = (kind, text) => {
      const t = sharePlain(text, SHARE_TEXT.text, true);
      return t ? { type: 'paragraph', kind, text: t } : null;
    };
    const rowOf = (e) => {
      const blocks = [];
      let count = 0; // the server counts the blocks inside a quote too
      const add = (b) => {
        const n = b ? 1 + (Array.isArray(b.blocks) ? b.blocks.length : 0) : 0;
        if (n && count + n <= SHARE_TEXT.blocks) { count += n; blocks.push(b); }
      };
      const later = e.untilDays ? ` ${say('later', e.untilDays)}` : '';
      let time = e.span === 'middle' ? '' : say('time', e.time);
      if (e.until && !e.span) time = `${time}${time ? ' to ' : ''}${say('time', e.until)}${later}`;
      if (e.span === 'start') time = [time, 'check in'].filter(Boolean).join(' ');
      if (e.span === 'end') time = [time, 'check out'].filter(Boolean).join(' ');
      const ends = e.route && (e.route.fromCode || e.route.from) && (e.route.toCode || e.route.to)
        ? `${e.route.fromCode || e.route.from} to ${e.route.toCode || e.route.to}`
        : e.route ? (e.route.to || e.route.toCode ? `To ${e.route.to || e.route.toCode}` : `From ${e.route.from || e.route.fromCode}`) : '';
      if (e.span === 'middle') add(line('plan', 'A night here'));
      else {
        add(line('plan', [e.label && e.label !== e.title ? e.label : '', e.carrier && e.carrier !== e.title ? e.carrier : '', ends, e.place && e.place !== e.title ? e.place : '', e.lodging].filter(Boolean).join(' · ')));
        if (e.span === 'start' && e.checkOut) add(line('plan', `${say('longDay', e.checkIn)} to ${say('longDay', e.checkOut)}${e.nights ? `, ${say('nights', e.nights)}` : ''}`, 'Stay'));
        // The ticket's own lines are the plan's, except the seat and the class, which belong to the person: with the references.
        for (const [k, val] of e.facts || []) {
          const mine = k === 'Seat' || k === 'Class';
          if (!mine || (v.details && v.details.refs)) add(line(mine ? 'refs' : 'plan', val, k));
        }
        if (e.address) add(line('address', e.address, 'Address'));
        if (e.ref) add(line('refs', e.ref, 'Booking'));
        if (e.reservedAs) add(line('refs', e.reservedAs, 'Under'));
        if (e.people && e.people.length) add(line('people', `For ${say('list', e.people)}`));
        if (e.cost) {
          if (e.cost.amount) add(line('costs', say('money', e.cost.amount), 'Cost'));
          if (e.cost.estimate) add(line('costs', say('money', e.cost.estimate), 'Estimate'));
          if (e.cost.paidBy) add(line('costs', e.cost.paidBy, 'Paid by'));
        }
        if (e.notes) {
          // Last, so the fields above sit in one grid. A note is Markdown: the page's `notes(text)` turns it into blocks
          // (host.share.blocks), else it is one paragraph.
          const md = typeof w.notes === 'function' ? w.notes(e.notes) : null;
          if (Array.isArray(md) && md.length) md.forEach(add);
          else add(para('notes', e.notes));
        }
      }
      const row = { id: String(e.id), title: sharePlain(e.span === 'middle' ? `Staying at ${e.title}` : e.title || e.label || 'Untitled', SHARE_TEXT.rowTitle, false) || 'Untitled', blocks };
      const t = sharePlain(time, SHARE_TEXT.time, false);
      if (t) row.time = t;
      if (typeof e.icon === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(e.icon)) row.icon = e.icon;
      return row;
    };
    // In line order: the markers before the first day, each day then the markers after it, then what has no day. A joint's key sorts
    // just after its day's, so a joint whose day has nothing left on it still sits in its place.
    const keyed = [];
    const section = (key, heading, entries, note) => {
      if (!entries.length) return;
      const s = { heading: sharePlain(heading, SHARE_TEXT.heading, false) || 'Day', rows: entries.map((e) => rowOf(e)) };
      const n = sharePlain(note || '', SHARE_TEXT.note, false);
      if (n) s.note = n;
      keyed.push([key, s]);
    };
    for (const j of v.joints || []) section(j.after === '' ? '' : `${j.after}~`, say('jointHeading', j), j.entries);
    for (const d of v.days || []) section(d.day, say('dayHeading', d.day, d.n, v.total), d.entries, d.phase ? (d.phaseStarts ? `${d.phase.label} starts` : d.phase.label) : '');
    section('\uffff', say('unscheduledHeading'), v.unscheduled || []);
    const sections = keyed.map((x, i) => [x[0], i, x[1]]).sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : p[1] - q[1])).map((x) => x[2]);
    const doc = { title: sharePlain(w.title || 'Itinerary', SHARE_TEXT.title, false) || 'Itinerary', sections };
    const when = sharePlain(w.when || '', SHARE_TEXT.when, false);
    if (when) doc.when = when;
    return doc;
  }
