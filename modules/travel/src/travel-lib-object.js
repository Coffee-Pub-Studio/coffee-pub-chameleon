  // An object from elsewhere, in the objects format (plan-object-handoff.md, "Mapping into each module"), as the plan's own
  // fields: what an import, an AI's answer or a chat message hands acceptSuggestion as its `object` input. No page in it, so
  // tools/check-travel.mjs runs it on its own. It expects travel-lib.js in scope, and is given host.util's `plain` and
  // `localWhen` (the SDK's), so a check can hand it the very same ones.

  // A details field in words, for the notes line of a field the plan has no place for ("Cabin: 4B"). A car's ends are its
  // pick-up and drop-off.
  const DETAIL_WORDS = {
    airline: 'Airline', operator: 'Operator', company: 'Company', number: 'Number', from: 'From', to: 'To', departs: 'Departs',
    arrives: 'Arrives', minutes: 'Length', terminal: 'Terminal', arrivalTerminal: 'Arrival terminal', gate: 'Gate', seat: 'Seat', class: 'Class', reference: 'Reference',
    platform: 'Platform', carriage: 'Coach', cabin: 'Cabin', address: 'Address', checkIn: 'Check in', checkOut: 'Check out',
    roomType: 'Room', guests: 'People', starts: 'Starts', ends: 'Ends', partySize: 'Party size', name: 'Booking name',
    tickets: 'Tickets', allDay: 'All day', due: 'Due', options: 'Options', closes: 'Closes', multiple: 'More than one answer',
    cost: 'Cost', currency: 'Currency', travellers: 'Travellers',
  };
  const CAR_WORDS = { from: 'Pick up', to: 'Drop off', departs: 'Pick up', arrives: 'Drop off' };
  const OBJECT_JOURNEYS = ['flight', 'train', 'bus', 'ferry'];
  const OBJECT_MEALS = ['restaurant', 'cafe', 'bar', 'winery'];
  const OBJECT_VISITS = ['sight', 'museum', 'attraction', 'tour', 'show'];
  const MAX_NOTES = 8000;

  // Whole minutes from one local day and time to another, read as wall-clock times in one place (no zone): a car's pick-up to
  // its drop-off, a dinner's start to its end. Null unless both have a day and a time.
  function minutesBetween(a, b) {
    if (!a || !b || !a.date || !a.time || !b.date || !b.time) return null;
    const at = (w) => Date.UTC(+w.date.slice(0, 4), +w.date.slice(5, 7) - 1, +w.date.slice(8, 10), +w.time.slice(0, 2), +w.time.slice(3, 5));
    return Math.round((at(b) - at(a)) / 60000);
  }

  // The plan's fields for an object { title, kind?, content?, details?, date?, place?, links?, basis? }. `util` is
  // { plain, localWhen }; `place` ({ date } or { after }) puts it there whatever the object's own day (the Planner's own drop).
  // The title and every details field become plain text; the content stays as written, since the plan draws Notes as
  // Markdown. A details field the plan has no field for goes into the notes as a "Label: value" line after the content, so
  // nothing is lost; then the links, and "External source" for an import, as Chat's Keep wrote them before.
  // `booking` ({ currency, people }: the trip's currency code and the space's people as [{ key, name }]) places a booking's
  // cost and travellers (plan-assistant-reboot.md, decision 3): the cost is the Estimated when its currency is the trip's
  // (or it names none), else a notes line ("Cost: 412.80 EUR"); a traveller whose name is exactly a person's becomes one of
  // the people it is for, any other a notes line. Without `booking` a cost in a named currency is a notes line too.
  function objectFields(object, util, place, booking, report) {
    const o = object && typeof object === 'object' ? object : {};
    const line = (v, n) => clip(util.plain(typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '', { line: true }), n);
    const title = line(o.title, 120);
    if (!title) throw new Error('that needs a title');
    const kind = typeof o.kind === 'string' ? o.kind : '';
    const details = o.details && typeof o.details === 'object' && !Array.isArray(o.details) ? o.details : {};
    const has = (name) => Object.prototype.hasOwnProperty.call(details, name) && details[name] !== null && details[name] !== undefined && details[name] !== '';
    const used = new Set();
    const take = (name) => { used.add(name); return details[name]; };
    const text = (name, n) => (has(name) ? line(take(name), n) : '');
    const whole = (name, max) => (has(name) && Number.isFinite(details[name]) ? count(take(name), max) : null);
    const day = isYmd(o.date) ? o.date : null;
    // A `when` as { date, time }: its own day, else the object's for a time alone. Null when it is not given; one that cannot
    // be read is left for the notes.
    const when = (name, fallback = day) => {
      if (!has(name)) return null;
      const w = util.localWhen(String(take(name)), fallback);
      if (!w) used.delete(name);
      return w;
    };
    // A `point` ({ code, name } or a string) as its code and its name.
    const point = (name) => {
      if (!has(name)) return { code: '', name: '' };
      const v = take(name);
      if (typeof v === 'string') return /^[A-Z]{3}$/.test(v.trim()) ? { code: v.trim(), name: '' } : { code: '', name: line(v, 120) };
      return { code: code(v && v.code, 5), name: line(v && v.name, 120) };
    };
    const pointText = (p) => (p.name && p.code ? `${p.name} (${p.code})` : p.name || p.code);

    const fields = { title, place: line(o.place && o.place.name, 120) };
    let start = null;
    if (OBJECT_JOURNEYS.includes(kind)) {
      Object.assign(fields, { kind: 'journey', mode: kind, category: 'travel' });
      fields.operator = text(kind === 'flight' ? 'airline' : 'operator', 60);
      fields.number = text('number', 20);
      const from = point('from');
      const to = point('to');
      // A flight shows its airports' codes beside their names; any other journey has one place for each end.
      if (kind === 'flight') Object.assign(fields, { fromCode: from.code, from: from.name, toCode: to.code, to: to.name });
      else Object.assign(fields, { from: clip(pointText(from), 80), to: clip(pointText(to), 80) });
      start = when('departs');
      // As on the ticket (decision 11): a time alone is on the day it leaves.
      const arrives = when('arrives', (start && start.date) || day);
      if (arrives && arrives.time) fields.arrives = arrives.date ? `${arrives.date}T${arrives.time}` : arrives.time;
      // A day with no time, or one more than 7 days after it leaves or more than a day before: a notes line.
      if (fields.arrives && !arrivalFits((start && start.date) || day, start && start.time, fields.arrives)) delete fields.arrives;
      if (!fields.arrives) used.delete('arrives');
      fields.minutes = whole('minutes', MAX_MINUTES);
      if (kind === 'flight') { fields.terminal = text('terminal', 30); fields.gate = text('gate', 30); const lands = text('arrivalTerminal', 30); if (lands) fields.arrivalTerminal = lands; }
      if (kind === 'train') { fields.platform = text('platform', 30); fields.carriage = text('carriage', 30); }
      fields.seat = text('seat', 30);
      if (kind === 'flight' || kind === 'train') fields.travelClass = text('class', 30);
      fields.confirm = text('reference', 60);
    } else if (kind === 'car') {
      Object.assign(fields, { kind: 'journey', mode: 'car', category: 'travel' });
      fields.operator = text('company', 60);
      fields.pickup = pointText(point('from'));
      fields.dropoff = pointText(point('to'));
      start = when('departs');
      // The drop-off is the car's length when both ends have a day and a time and it is at most 7 days; else a notes line.
      const back = when('arrives', (start && start.date) || day);
      const length = minutesBetween(start, back);
      if (length && length > 0 && length <= MAX_MINUTES) fields.minutes = length;
      else used.delete('arrives');
      fields.confirm = text('reference', 60);
    } else if (kind === 'hotel') {
      Object.assign(fields, { kind: 'stay', type: 'hotel', category: 'stay' });
      start = when('checkIn');
      const out = when('checkOut', null);
      const inDay = (start && start.date) || day;
      if (out && out.date && inDay && out.date > inDay) {
        fields.checkOut = out.date;
        fields.checkOutTime = out.time || null;
      } else if (out && !out.date && out.time) {
        fields.checkOutTime = out.time;
      } else used.delete('checkOut');
      fields.roomType = text('roomType', 60);
      fields.guests = whole('guests', 99);
      fields.address = text('address', 200);
      fields.confirm = text('reference', 60);
    } else if (OBJECT_MEALS.includes(kind) || OBJECT_VISITS.includes(kind) || kind === 'event') {
      Object.assign(fields, { kind: 'stop', type: kind === 'event' ? 'other' : kind, category: OBJECT_MEALS.includes(kind) ? 'eat' : 'do' });
      start = when('starts');
      // An event that is all day has no time of its own.
      if (kind === 'event' && has('allDay') && take('allDay') === true && start) start = { date: start.date, time: null };
      fields.minutes = whole('minutes', MAX_MINUTES);
      // Its length, when only the end is given; an end that gives none (another day past 7, before the start) is a notes line.
      if (has('ends') && fields.minutes === null) {
        const length = minutesBetween(start, when('ends', (start && start.date) || day));
        if (length > 0 && length <= MAX_MINUTES) fields.minutes = length;
        else used.delete('ends');
      } else if (has('ends')) take('ends'); // the length says it already
      fields.address = text('address', 200);
      if (OBJECT_MEALS.includes(kind)) { fields.partySize = whole('partySize', 99); fields.reservationName = text('name', 60); }
      if (OBJECT_VISITS.includes(kind)) fields.admissionCount = whole('tickets', 999);
      if (kind !== 'event') fields.confirm = text('reference', 60);
    } else if (kind === 'note') {
      Object.assign(fields, { kind: 'note', category: 'other' });
    } else {
      fields.kind = 'stop';
    }
    // A booking's cost and who it is for, on any kind: what has no place goes first among the notes lines.
    const bookingLines = [];
    const tripCurrency = booking && typeof booking.currency === 'string' ? booking.currency.trim().toUpperCase() : '';
    const currency = has('currency') && typeof details.currency === 'string' && /^[A-Za-z]{3}$/.test(details.currency.trim()) ? details.currency.trim().toUpperCase() : '';
    if (has('cost') && typeof details.cost === 'number' && Number.isFinite(details.cost) && details.cost >= 0 && details.cost <= 1e9) {
      const cost = Math.round(details.cost * 100) / 100;
      if (!currency || currency === tripCurrency) {
        fields.estimate = cost > 0 ? cost : null;
        take('cost');
        if (currency) take('currency');
      } else {
        bookingLines.push(`Cost: ${Number.isInteger(cost) ? cost : cost.toFixed(2)} ${currency}`);
        take('cost');
        take('currency');
      }
    } else if (currency) take('currency'); // a currency with no cost says nothing
    if (has('travellers') && Array.isArray(details.travellers)) {
      const names = take('travellers').filter((n) => typeof n === 'string').map((n) => line(n, 80)).filter(Boolean);
      const people = booking && Array.isArray(booking.people) ? booking.people.filter((p) => p && typeof p.key === 'string' && typeof p.name === 'string') : [];
      const owners = [];
      const others = [];
      for (const name of names) {
        const person = people.find((p) => p.name.trim() === name);
        if (person) { if (!owners.includes(person.key)) owners.push(person.key); } else if (!others.includes(name)) others.push(name);
      }
      if (owners.length) fields.owners = owners.slice(0, 20);
      if (others.length) bookingLines.push(`Travellers: ${others.join(', ')}`);
    }

    // Its day and time: from the details, which win over the object's own date; the drop's place wins over both.
    fields.date = (start && start.date) || day;
    fields.time = (start && start.time) || null;
    fields.after = null;
    if (place && (place.date !== undefined || place.after !== undefined)) {
      const was = fields.date;
      Object.assign(fields, placeFields(place));
      // Put on another day, a dated arrival moves with it; put on the line, it is kept relative to the day it leaves.
      if (was && fields.date && fields.date !== was) fields.arrives = shiftArrives(fields.arrives, Math.round((parseYmd(fields.date) - parseYmd(was)) / DAY_MS));
      else if (was && !fields.date) fields.arrives = relativeArrives(was, fields.arrives);
    }

    // The notes: the content, then what had no field, then the links and where it came from.
    const shown = (name, v) => {
      if (typeof v === 'boolean') return v ? 'yes' : 'no';
      if (name === 'minutes' && Number.isFinite(v)) return gapText(v);
      if (typeof v === 'number') return String(v);
      if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? v.slice(0, 16).replace('T', ' ') : v;
      if (Array.isArray(v)) return v.filter((x) => typeof x === 'string').join(', ');
      if (v && typeof v === 'object') return pointText({ code: typeof v.code === 'string' ? v.code : '', name: typeof v.name === 'string' ? v.name : '' });
      return '';
    };
    const rest = bookingLines.map((l) => line(l, 300));
    for (const [name, v] of Object.entries(details)) {
      if (used.has(name) || name === 'upload') continue;
      const value = line(shown(name, v), 300);
      if (value) rest.push(`${(kind === 'car' && CAR_WORDS[name]) || DETAIL_WORDS[name] || name}: ${value}`);
    }
    const extras = [];
    const links = Array.isArray(o.links) ? o.links.filter((l) => l && typeof l.url === 'string') : [];
    if (links.length) {
      extras.push('Links:');
      for (const l of links) extras.push(`- ${line(l.title, 100) || l.url}: ${l.url}`);
    }
    if (o.basis === 'imported') extras.push('External source');
    const suffix = extras.length ? `\n\n${extras.join('\n')}` : '';
    let notes = [String(typeof o.content === 'string' ? o.content : '').trim(), rest.join('\n')].filter(Boolean).join('\n\n');
    if (notes.length + suffix.length > MAX_NOTES) notes = `${notes.slice(0, Math.max(0, MAX_NOTES - suffix.length - 1))}…`;
    fields.notes = (notes + suffix).trim();
    // Which details went into a field of the plan's own (objectPatch reads it): the rest are notes lines.
    // How settled it is, when the object says (an agent's status: action, tentative or locked); any other word is none.
    if (STATUSES.includes(o.status)) fields.status = o.status;
    if (report && typeof report === 'object') report.used = [...used];
    return fields;
  }

  // --- an object as a patch to an entry already on the plan (updatePlan; plan-agent-edit-delete.md, section 5) -------------
  // The plan's fields each details field fills (objectFields), so a patch changes only those a given detail filled.
  const PATCH_FIELDS = {
    airline: ['operator'], operator: ['operator'], company: ['operator'], number: ['number'],
    from: ['fromCode', 'from', 'pickup'], to: ['toCode', 'to', 'dropoff'], departs: ['date', 'time'], arrives: ['arrives', 'minutes'],
    minutes: ['minutes'], terminal: ['terminal'], arrivalTerminal: ['arrivalTerminal'], gate: ['gate'], platform: ['platform'], carriage: ['carriage'], seat: ['seat'],
    class: ['travelClass'], reference: ['confirm'], checkIn: ['date', 'time'], checkOut: ['checkOut', 'checkOutTime'],
    roomType: ['roomType'], guests: ['guests'], address: ['address'], starts: ['date', 'time'], ends: ['minutes'], allDay: ['time'],
    partySize: ['partySize'], name: ['reservationName'], tickets: ['admissionCount'], cost: ['estimate'], travellers: ['owners'],
  };
  // The objects-format kind an entry reads its details as when the object names none: its own.
  function objectKindOf(item) {
    if (!item) return '';
    if (item.kind === 'journey') return OBJECT_JOURNEYS.includes(item.mode) || item.mode === 'car' ? item.mode : 'bus';
    if (item.kind === 'stay') return 'hotel';
    if (item.kind === 'note') return 'note';
    if (item.kind === 'stop') return OBJECT_MEALS.includes(item.type) || OBJECT_VISITS.includes(item.type) ? item.type : 'sight';
    return '';
  }
  // The fields an object changes on `item` (an entry already on the plan), as objectFields reads it: only what the object
  // gives. Its title when it has one; its kind when it names one the person's editor would show under another tile (a plain
  // stop with the flight in its notes becomes a typed flight, as choosing Flight in the editor does); each details field the
  // plan has a field for, a time alone on the entry's own day; its date and place; its content as the notes. A details field
  // with no field of its own is a "Label: value" line for the notes (`lines`), as when it is added. Answers { patch, lines }.
  function objectPatch(object, item, util, booking) {
    const o = object && typeof object === 'object' ? object : {};
    const named = typeof o.kind === 'string' && o.kind ? o.kind : '';
    const kind = named || objectKindOf(item);
    const details = { ...(o.details && typeof o.details === 'object' && !Array.isArray(o.details) ? o.details : {}) };
    const at = item && item.date && item.time ? `${item.date}T${item.time}` : null;
    // An end alone is read against the entry's own start (a car's drop-off, an event's end).
    if (kind === 'car' && details.arrives !== undefined && details.departs === undefined && at) details.departs = at;
    if (details.ends !== undefined && details.starts === undefined && at) details.starts = at;
    const day = isYmd(o.date) ? o.date : item && item.date ? item.date : undefined;
    const report = {};
    const full = objectFields({ ...o, kind, title: typeof o.title === 'string' && o.title.trim() ? o.title : (item && item.title) || 'x', content: '', details, ...(day ? { date: day } : {}), links: [], basis: undefined }, util, undefined, booking, report);
    const patch = {};
    const has = (f) => Object.prototype.hasOwnProperty.call(full, f);
    if (typeof o.title === 'string' && o.title.trim()) patch.title = full.title;
    if (named && tileOf(item) !== tileOf(full)) for (const f of ['kind', 'mode', 'type', 'category']) if (has(f)) patch[f] = full[f];
    for (const name of report.used || []) for (const f of PATCH_FIELDS[name] || []) if (has(f)) patch[f] = full[f];
    if (STATUSES.includes(o.status)) patch.status = o.status;
    if (isYmd(o.date) && patch.date === undefined) patch.date = o.date;
    if (patch.date !== undefined) patch.after = null;
    if (o.place && typeof o.place.name === 'string' && o.place.name.trim()) patch.place = full.place;
    if (typeof o.content === 'string' && o.content.trim()) patch.notes = clip(o.content, MAX_NOTES);
    // What had no field: the notes lines objectFields wrote after the (here empty) content, and the links.
    const linksOnly = Array.isArray(o.links) || o.basis === 'imported' ? objectFields({ title: 'x', links: o.links, basis: o.basis }, util).notes : '';
    const lines = [full.notes, linksOnly].filter(Boolean).join('\n\n');
    return { patch, lines };
  }

  // --- the flight lookup (plan-flight-lookup.md) ------------------------------------------------------------------------

  // A flight number as the server cleans it ("wn2483" is "WN 2483"): an airline code (two letters or digits with a letter, or
  // three letters) and 1 to 4 digits with an optional letter, spaces ignored. Null for anything else, so the form can say so
  // before asking.
  function flightNumberOf(raw) {
    if (typeof raw !== 'string' || raw.length > 40) return null;
    const m = /^(?:([A-Z0-9]{2})|([A-Z]{3}))(\d{1,4}[A-Z]?)$/.exec(raw.replace(/\s+/g, '').toUpperCase());
    if (!m) return null;
    const airline = m[1] || m[2];
    return /[A-Z]/.test(airline) ? `${airline} ${m[3]}` : null;
  }

  // The flight number a flight is saved with: the cleaned form ("wn2483" is "WN 2483", decision 5), or the number as typed when
  // it does not clean ("Southwest 2483"). Any other way of travelling keeps its number as typed.
  const numberToSave = (mode, raw) => (mode === 'flight' && typeof raw === 'string' && flightNumberOf(raw)) || raw;

  // A saved flight's schedule part in the objects format, for host.lookup.remember: only what the server's schedule keeps (the
  // airline as typed, the number, both airport codes, the departure, the arrival on the ticket, the flight time and the
  // terminal), with a fixed title the server needs and does not keep. Not the airport names (the server takes them from its
  // airport list), the seat, class, reference, cost, who paid, the people, the notes, the gate or the plan's own title. Null
  // for anything that is not a flight with a number.
  function flightObject(item) {
    if (!item || item.kind !== 'journey' || item.mode !== 'flight' || !flightNumberOf(item.number || '')) return null;
    const number = flightNumberOf(item.number);
    const details = { number };
    if (item.operator) details.airline = item.operator;
    const point = (code) => ({ code: String(code).trim().toUpperCase() });
    if (item.fromCode) details.from = point(item.fromCode);
    if (item.toCode) details.to = point(item.toCode);
    if (item.date && item.time) details.departs = `${item.date}T${item.time}`;
    if (typeof item.arrives === 'string' && item.arrives.length === 16) details.arrives = item.arrives;
    if (Number.isInteger(item.minutes) && item.minutes > 0) details.minutes = item.minutes;
    if (item.terminal) details.terminal = item.terminal;
    return { kind: 'flight', title: `Flight ${number}`, ...(item.date ? { date: item.date } : {}), details };
  }

  // What a found flight fills in the flight form (decision 4), from objectFields' answer for its object: the departure day and
  // time, the flight time, the arrival on the ticket, the airline, the number, both airports and the terminal. A value the
  // schedule does not know is left out, so the form keeps its own. The title is the caller's (only when the form has none);
  // the seat, class, reference, cost, people, notes and the gate are never in it.
  const LOOKUP_FILLS = ['date', 'time', 'minutes', 'arrives', 'operator', 'number', 'fromCode', 'from', 'toCode', 'to', 'terminal'];
  function lookupFill(fields) {
    const out = {};
    for (const k of LOOKUP_FILLS) {
      const v = fields && fields[k];
      if (v !== null && v !== undefined && v !== '') out[k] = v;
    }
    return out;
  }

  // What a second lookup does to the form (and the first, with `before` empty). `got` is lookupFill's answer, plus the title when
  // the leg has one to offer; `before` is what the last lookup put in the form, by field; `now` is what the form holds. Each
  // value the answer has is put in (decision 4), the title only when the form's is empty or still the earlier lookup's. A field
  // an earlier lookup filled that this answer lacks (a terminal) is emptied, but only while it still holds what the lookup put
  // there: a value the person typed or changed is never touched. Answers { set, filled }: the values to put in ('' empties
  // one), and what the lookup has now filled, for the next time.
  function lookupApply(got, before, now) {
    const was = before || {};
    const form = now || {};
    const same = (k) => k in was && String(form[k] ?? '') === String(was[k]);
    const set = {};
    for (const k of new Set([...Object.keys(got || {}), ...Object.keys(was)])) {
      const v = got && got[k];
      const has = v !== null && v !== undefined && v !== '';
      if (k === 'title') {
        if (has && (!String(form.title ?? '').trim() || same(k))) set.title = v;
        else if (!has && same(k)) set.title = '';
      } else if (has) set[k] = v;
      else if (same(k)) set[k] = '';
    }
    const filled = {};
    for (const [k, v] of Object.entries(set)) if (v !== '') filled[k] = v;
    return { set, filled };
  }
