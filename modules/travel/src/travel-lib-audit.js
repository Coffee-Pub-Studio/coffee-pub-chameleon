  // The plan's audit (issue #65), the rule-based half only: what may be missing, worked out from the plan itself each time it is
  // drawn (Decisions, "Gaps to check"). No network and no AI, and nothing of it is ever saved. Conservative on purpose: a finding
  // is only made where the plan's own data says there is a gap, never on a guess, so a plan in progress is not nagged.
  //
  // The rules:
  //   night     a night inside the stays' range (the first check-in to the last check-out) that no stay covers, and no
  //             overnight journey either. Consecutive nights are one finding. Only on the trip's days when it has some.
  //   transfer  two journeys between towns (a flight, a train, a bus, a ferry) in a row where the second leaves from somewhere
  //             other than where the first arrived, with nothing in between. A car or an "other" journey in between ends the
  //             chain (it may well be the way there); a taxi, a ride share or a shuttle is local and is passed over. Compared by
  //             airport code when both have one, else by the place names; when either is missing nothing is said.
  //   undated   a stay or a journey between towns with no day, while the plan has days.
  //   unbooked  a stay or a booked kind of journey (a flight, a train, a bus, a ferry, a car) with no booking reference, unless a
  //             person marked it Locked in. A round trip's return is the outbound's booking, so it is not asked about.
  //   booked    an object marked Action required or Tentative that has a booking reference now: offered "Locked in". The status is
  //             never changed by itself.
  const AUDIT_TOWN_MODES = ['flight', 'train', 'bus', 'ferry'];
  const AUDIT_LOCAL_MODES = ['taxi', 'rideshare', 'shuttle'];
  const AUDIT_BOOKED_MODES = ['flight', 'train', 'bus', 'ferry', 'car'];
  const AUDIT_RULES = ['night', 'transfer', 'undated', 'unbooked', 'booked'];

  // A place's name as it is compared: lower case, no accents, no punctuation, single spaces.
  const auditName = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // Whether two ends of journeys are the same place: the same code, or one name inside the other ("Lisbon", "Lisbon Oriente").
  // null when they cannot be compared (a code on one side and only a name on the other, or nothing).
  function auditSamePlace(a, b) {
    if (a.code && b.code && a.code === b.code) return true;
    if (a.name && b.name) {
      const pad = (s) => ` ${s} `;
      if (pad(a.name).includes(pad(b.name)) || pad(b.name).includes(pad(a.name))) return true;
      return false;
    }
    if (a.code && b.code) return false;
    return null;
  }
  const auditEnd = (j, side) => (side === 'to'
    ? { code: j.toCode || '', name: auditName(j.to), text: j.to || j.toCode || '' }
    : { code: j.fromCode || '', name: auditName(j.from), text: j.from || j.fromCode || '' });
  const auditKnown = (end) => Boolean(end.code || end.name);
  const auditTime = (i) => `${i.date || '9999-99-99'} ${i.time || '99:99'} ${String(Number(i.order) || 0).padStart(12, '0')} ${i.id}`;

  function auditNights(items, days) {
    const stays = items.filter((i) => i.kind === 'stay' && i.date).sort((a, b) => a.date.localeCompare(b.date));
    if (!stays.length) return [];
    const covered = new Set();
    let last = '';
    stays.forEach((s, n) => {
      // A stay with no check-out day is read as lasting until the next stay starts (else one night): it says nothing is missing.
      const next = stays.slice(n + 1).find((o) => o.date > s.date);
      const end = s.checkOut || (next ? next.date : daysLater(s.date, 1));
      for (let d = s.date, k = 0; d < end && k < 400; d = daysLater(d, 1), k += 1) covered.add(d);
      if (end > last) last = end;
    });
    // A journey that arrives on a later day is a night on the way (an overnight flight, a sleeper train).
    for (const j of items) {
      if (j.kind !== 'journey' || !j.date) continue;
      const a = arrivalOf(j);
      if (!a || !a.day || a.day <= j.date) continue;
      for (let d = j.date, k = 0; d < a.day && k < 10; d = daysLater(d, 1), k += 1) covered.add(d);
    }
    const onTrip = Array.isArray(days) && days.length ? new Set(days) : null;
    const out = [];
    let run = null;
    for (let d = stays[0].date, k = 0; d < last && k < 400; d = daysLater(d, 1), k += 1) {
      const gap = !covered.has(d) && (!onTrip || onTrip.has(d));
      if (gap && run && daysLater(run.date, run.nights) === d) { run.nights += 1; continue; }
      if (gap) { run = { rule: 'night', key: `night:${d}`, date: d, nights: 1 }; out.push(run); }
    }
    return out;
  }

  function auditTransfers(items) {
    const journeys = items.filter((i) => i.kind === 'journey' && i.date && !AUDIT_LOCAL_MODES.includes(i.mode)).sort((a, b) => auditTime(a).localeCompare(auditTime(b)));
    const out = [];
    let prev = null;
    for (const j of journeys) {
      if (!AUDIT_TOWN_MODES.includes(j.mode)) { prev = null; continue; } // a car or another way: the chain starts again after it
      if (prev) {
        const at = auditEnd(prev, 'to');
        const from = auditEnd(j, 'from');
        if (auditSamePlace(at, from) === false) out.push({ rule: 'transfer', key: `transfer:${j.id}`, id: j.id, before: prev.id, date: j.date, at: at.text, from: from.text });
      }
      prev = auditKnown(auditEnd(j, 'to')) ? j : null;
    }
    return out;
  }

  // The findings for a plan: `items` its objects, `days` its days (plan.days()). [{ rule, key, date?, id?, ... }], by day (no day
  // last), then by rule. `key` is stable while the plan does not change, for the page to draw the same row again.
  function auditPlan(items, days) {
    const list = (Array.isArray(items) ? items : []).filter((i) => i && typeof i === 'object' && i.id);
    const out = [...auditNights(list, days), ...auditTransfers(list)];
    const hasDays = (Array.isArray(days) && days.length > 0) || list.some((i) => i.date);
    for (const i of list) {
      const back = i.kind === 'journey' ? outboundOf(list, i) : null;
      const town = i.kind === 'stay' || (i.kind === 'journey' && AUDIT_TOWN_MODES.includes(i.mode));
      if (town && !i.date && hasDays) out.push({ rule: 'undated', key: `undated:${i.id}`, id: i.id, date: null });
      const bookable = i.kind === 'stay' || (i.kind === 'journey' && AUDIT_BOOKED_MODES.includes(i.mode));
      const confirm = back ? back.confirm : i.confirm;
      if (bookable && !back && !confirm && i.status !== 'locked') out.push({ rule: 'unbooked', key: `unbooked:${i.id}`, id: i.id, date: i.date || null });
      if (confirm && (i.status === 'action' || i.status === 'tentative')) out.push({ rule: 'booked', key: `booked:${i.id}`, id: i.id, date: i.date || null });
    }
    return out.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || AUDIT_RULES.indexOf(a.rule) - AUDIT_RULES.indexOf(b.rule) || a.key.localeCompare(b.key));
  }

  // The rows "Gaps to check" draws (Thomas, 2026-12-01): one row per object, whatever it is missing, its gaps in one line; a night
  // with no stay and a journey that does not connect are about the plan, not one object, and stay a row each. An object's row:
  // { rule: 'object', key, id, date, rules: [...] } with its rules in AUDIT_RULES order, placed where its first finding was.
  function auditRows(findings) {
    const out = [];
    const byId = new Map();
    for (const f of Array.isArray(findings) ? findings : []) {
      if (f.rule === 'night' || f.rule === 'transfer' || !f.id) { out.push(f); continue; }
      let row = byId.get(f.id);
      if (!row) { row = { rule: 'object', key: `object:${f.id}`, id: f.id, date: f.date || null, rules: [] }; byId.set(f.id, row); out.push(row); }
      if (!row.rules.includes(f.rule)) row.rules.push(f.rule);
    }
    for (const row of byId.values()) row.rules.sort((a, b) => AUDIT_RULES.indexOf(a) - AUDIT_RULES.indexOf(b));
    return out;
  }
  // The plain words of each gap an object can have, in one line ("Not on a day yet · No booking reference yet").
  const AUDIT_OBJECT_WORDS = { undated: 'Not on a day yet', unbooked: 'No booking reference yet', booked: 'Has a booking reference now. Locked in?' };

  // What a finding says: { title, sub, icon }. `item(id)` finds an object of the plan, `day(ymd)` words a day ("Tue, Oct 6").
  function auditWords(f, { item = () => null, day = (d) => d } = {}) {
    const it = f.id ? item(f.id) : null;
    const name = (it && it.title) || 'This';
    if (f.rule === 'night') {
      return { title: f.nights === 1 ? `No stay for the night of ${day(f.date)}` : `No stay for ${f.nights} nights from ${day(f.date)}`, sub: 'Nothing on the plan covers it.', icon: 'bed' };
    }
    if (f.rule === 'transfer') {
      return { title: `How do you get from ${f.at} to ${f.from}?`, sub: `${name} leaves from ${f.from} on ${day(f.date)}, but the journey before it arrives in ${f.at}.`, icon: 'route' };
    }
    if (f.rule === 'object') {
      const said = f.rules.map((r) => (r === 'booked' && STATUS_INFO[it && it.status] ? `Marked ${STATUS_INFO[it.status].label}, and has a booking reference now. Locked in?` : AUDIT_OBJECT_WORDS[r])).filter(Boolean);
      const icon = it && it.kind === 'stay' ? 'bed' : f.rules.includes('unbooked') ? 'ticket' : f.rules.includes('booked') ? 'lock' : 'route';
      return { title: name, sub: [f.date ? day(f.date) : '', ...said].filter(Boolean).join(' · '), icon };
    }
    if (f.rule === 'undated') return { title: name, sub: 'Not on a day yet.', icon: it && it.kind === 'stay' ? 'bed' : 'route' };
    if (f.rule === 'unbooked') return { title: name, sub: `${f.date ? `${day(f.date)} · ` : ''}No booking reference yet.`, icon: 'ticket' };
    if (f.rule === 'booked') return { title: name, sub: `Has a booking reference, and is marked ${STATUS_INFO[it && it.status] ? STATUS_INFO[it.status].label : 'with a status'}. Locked in?`, icon: 'lock' };
    return { title: name, sub: '', icon: 'circle-question' };
  }
