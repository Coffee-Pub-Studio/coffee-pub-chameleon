  // The Timesheets module's model: no page in it, so the page, the actions library and the module's tests all use the one copy.
  // A time entry is one stored value (`time:<id>`): { day, minutes, note, billable, title, ref?, phase?, start?, end?, byKey, by }.
  //   day       the day it was worked, "YYYY-MM-DD" (a plain day: no time zone enters); for a clocked entry, the day it started
  //   minutes   whole minutes, 1 to 1440 (at most 24 hours in one entry). The total is what counts, so work from 10pm to 2am is one
  //             entry of 4 hours: midnight is no boundary
  //   start,end when a clock made the entry, the two instants it ran between, as UTC ISO strings ("2026-12-18T22:00:00.000Z");
  //             a record of when, never what is summed. Typed entries have neither
  //   note      what was done, at most 1000 letters
  //   billable  true when it may be billed; only offered while a module that reads billable time is on in the space
  //   title     what other modules show for it: the note's first line, else the linked task's title, else its length
  //   ref       a pointer to the task or plan it was spent on (never a copy of it)
  //   phase     the id of one of the space's phases
  //   byKey     the key of the person whose hours they are: the server sets it (guards.keys[].owner) and never changes it
  //   by        their name, set by the server for the person adding it
  // Nothing here names money or clients. Durations are typed by people ("1:30", "1.5", "90m") and kept as whole minutes.
  const TIME_PREFIX = 'time:';
  const TIME_MAX_MINUTES = 1440;
  const TIME_NOTE_MAX = 1000;

  const tsLine = (x, n) => String(x == null ? '' : x).replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

  // --- durations -----------------------------------------------------------------------------------------------------
  // What a person typed in the "How long" field, read as whole minutes: { minutes } or { error: <the sentence> }.
  //   "1:30"            hours and minutes (the minutes 0 to 59)
  //   "1.5", "1,5"      hours, with a decimal point or comma
  //   "90m", "90 min"   minutes
  //   "2h", "1h 30m", "1h30", "1 h 30 m"   hours and minutes in words
  //   "2"               a plain whole number up to 24 is hours; one above 24 can't be hours on one day, so it is minutes ("90")
  // Fractions of a minute are rounded to the nearest minute. Refused: nothing, zero, below zero, above 24 hours and anything else.
  const DURATION_HELP = 'Write it as 1:30, 1.5 or 90m.';
  function parseDuration(text) {
    const raw = String(text == null ? '' : text).trim().toLowerCase();
    if (!raw) return { error: `Say how long. ${DURATION_HELP}` };
    if (/^-/.test(raw)) return { error: 'A time entry can\'t be less than zero.' };
    const t = raw.replace(/\s+/g, ' ');
    let minutes = null;
    let m;
    if ((m = /^(\d{1,2}):(\d{2})$/.exec(t))) {
      if (Number(m[2]) > 59) return { error: `The minutes after the colon go up to 59. ${DURATION_HELP}` };
      minutes = Number(m[1]) * 60 + Number(m[2]);
    } else if ((m = /^(\d+(?:[.,]\d+)?|[.,]\d+) ?(?:m|min|mins|minute|minutes)$/.exec(t))) {
      minutes = Number(m[1].replace(',', '.'));
    } else if ((m = /^(\d+(?:[.,]\d+)?|[.,]\d+) ?(?:h|hr|hrs|hour|hours)(?: ?(\d{1,2}) ?(?:m|min|mins|minute|minutes)?)?$/.exec(t))) {
      if (m[2] !== undefined && Number(m[2]) > 59) return { error: `The minutes go up to 59. ${DURATION_HELP}` };
      if (m[2] !== undefined && /[.,]/.test(m[1])) return { error: `That isn't a length of time. ${DURATION_HELP}` };
      minutes = Number(m[1].replace(',', '.')) * 60 + (m[2] !== undefined ? Number(m[2]) : 0);
    } else if ((m = /^(\d+)$/.exec(t))) {
      const n = Number(m[1]);
      minutes = n <= 24 ? n * 60 : n;
    } else if ((m = /^(\d*[.,]\d+|\d+[.,])$/.exec(t))) {
      minutes = Number(m[1].replace(',', '.')) * 60;
    } else return { error: `That isn't a length of time. ${DURATION_HELP}` };
    if (!Number.isFinite(minutes)) return { error: `That isn't a length of time. ${DURATION_HELP}` };
    minutes = Math.round(minutes);
    if (minutes < 1) return { error: 'A time entry is at least 1 minute.' };
    if (minutes > TIME_MAX_MINUTES) return { error: 'A time entry is at most 24 hours on one day.' };
    return { minutes };
  }
  // Minutes as a request gives them (a number, from `minutes` or `hours`): whole minutes, or the sentence. Same limits as above.
  function minutesOfNumber(n, unit) {
    if (typeof n !== 'number' || !Number.isFinite(n)) return { error: `Give the ${unit} as a number, such as ${unit === 'hours' ? '1.5' : '90'}.` };
    const minutes = Math.round(unit === 'hours' ? n * 60 : n);
    if (n < 0) return { error: 'A time entry can\'t be less than zero.' };
    if (minutes < 1) return { error: 'A time entry is at least 1 minute.' };
    if (minutes > TIME_MAX_MINUTES) return { error: 'A time entry is at most 24 hours on one day.' };
    return { minutes };
  }
  // A total in words: "12 h 30 m", "3 h", "45 m", "0 m". Any whole number of minutes (totals go past 24 hours).
  function durationWords(minutes) {
    const n = Math.max(0, Math.round(Number(minutes) || 0));
    const h = Math.floor(n / 60);
    const m = n % 60;
    if (!h) return `${m} m`;
    return m ? `${h} h ${m} m` : `${h} h`;
  }
  // The text put back in the field for a stored entry: "1:30".
  const durationField = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

  // --- days (YYYY-MM-DD, plain days worked out in UTC so no time zone enters) ------------------------------------------
  const isTimeDay = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  };
  const tsDayNum = (s) => Math.round(Date.parse(`${s}T00:00:00Z`) / 86400000);
  const tsDayOf = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
  const addDays = (day, n) => tsDayOf(tsDayNum(day) + n);
  // The Monday that starts the week holding `day` (weeks run Monday to Sunday).
  function weekStart(day) {
    const n = tsDayNum(day);
    const weekday = (new Date(n * 86400000).getUTCDay() + 6) % 7; // Monday 0 ... Sunday 6
    return tsDayOf(n - weekday);
  }
  const weekDays = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
  // Today in an IANA time zone (the runner's ctx.tz), as a day; else in this process's own zone.
  function dayIn(tz, now) {
    const at = new Date(Number(now) || Date.now());
    try {
      const p = {};
      for (const part of new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at)) p[part.type] = part.value;
      if (p.year && p.month && p.day) return `${p.year}-${p.month}-${p.day}`;
    } catch (err) { /* below */ }
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  }

  // --- the entry -------------------------------------------------------------------------------------------------------
  const cleanTimeRef = (r) => (r && typeof r === 'object' && !Array.isArray(r) && typeof r.module === 'string' && typeof r.kind === 'string' && typeof r.id === 'string' && r.id
    ? { module: r.module, kind: r.kind, id: r.id, ...(typeof r.scope === 'string' ? { scope: r.scope } : {}), ...(typeof r.space === 'string' ? { space: r.space } : {}) }
    : null);
  const cleanNote = (x) => String(x == null ? '' : x).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim().slice(0, TIME_NOTE_MAX);
  // What other modules show for an entry: the note's first line, else the linked task's title, else how long it is.
  const entryTitle = (note, refTitle, minutes) => tsLine(String(note || '').split('\n')[0], 120) || tsLine(refTitle, 120) || durationWords(minutes);

  // An instant as a UTC ISO string, or '' when it is not one.
  function cleanInstant(x) {
    if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(x)) return '';
    const ms = Date.parse(x);
    return Number.isNaN(ms) ? '' : new Date(ms).toISOString();
  }

  // A stored value as an entry, or null when it is not one.
  function cleanEntry(id, v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    if (!isTimeDay(v.day)) return null;
    const minutes = Number(v.minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > TIME_MAX_MINUTES) return null;
    const note = cleanNote(v.note);
    const start = cleanInstant(v.start);
    const end = cleanInstant(v.end);
    const clocked = start && end && Date.parse(end) > Date.parse(start);
    return {
      id: String(id),
      day: v.day,
      minutes,
      note,
      billable: v.billable === true,
      title: tsLine(v.title, 120) || entryTitle(note, '', minutes),
      ref: cleanTimeRef(v.ref),
      phase: typeof v.phase === 'string' && v.phase.length <= 64 ? v.phase : '',
      start: clocked ? start : '',
      end: clocked ? end : '',
      byKey: typeof v.byKey === 'string' ? v.byKey.slice(0, 128) : '',
      by: typeof v.by === 'string' ? tsLine(v.by, 80) : '',
    };
  }
  // What is stored for an entry. No field at all for what is empty, so an entry with no task has no `ref`.
  const entryValue = (e) => ({
    day: e.day,
    minutes: e.minutes,
    note: e.note || '',
    billable: e.billable === true,
    title: e.title || entryTitle(e.note, '', e.minutes),
    ...(e.ref ? { ref: e.ref } : {}),
    ...(e.phase ? { phase: e.phase } : {}),
    ...(e.start && e.end ? { start: e.start, end: e.end } : {}),
    ...(e.byKey ? { byKey: e.byKey } : {}),
    ...(e.by ? { by: e.by } : {}),
  });

  // --- totals and groups -------------------------------------------------------------------------------------------------
  const sumMinutes = (entries) => entries.reduce((n, e) => n + (Number(e.minutes) || 0), 0);
  const inWeek = (entries, start) => { const end = addDays(start, 6); return entries.filter((e) => e.day >= start && e.day <= end); };
  // One person's week: the seven days from `start` (a Monday), each with its entries (in the order they were given) and minutes.
  function weekOf(entries, start, personKey) {
    const mine = inWeek(entries, start).filter((e) => !personKey || e.byKey === personKey);
    const days = weekDays(start).map((day) => { const list = mine.filter((e) => e.day === day); return { day, entries: list, minutes: sumMinutes(list) }; });
    return { start, end: addDays(start, 6), days, minutes: sumMinutes(mine) };
  }
  // Everyone's week: one row per person who logged time in it (`people` first, in their order, then anyone else), with their
  // minutes on each day and their total; and each day's total and the week's.
  function everyoneOf(entries, start, people) {
    const week = inWeek(entries, start);
    const days = weekDays(start);
    const keys = [...new Set(week.map((e) => e.byKey))];
    const order = (people || []).map((p) => p.key);
    keys.sort((a, b) => { const i = order.indexOf(a); const j = order.indexOf(b); return (i < 0 ? 1e9 : i) - (j < 0 ? 1e9 : j) || String(a).localeCompare(String(b)); });
    const rows = keys.map((key) => {
      const list = week.filter((e) => e.byKey === key);
      return { key, days: days.map((day) => sumMinutes(list.filter((e) => e.day === day))), minutes: sumMinutes(list) };
    });
    return { start, end: addDays(start, 6), days, rows, dayTotals: days.map((day) => sumMinutes(week.filter((e) => e.day === day))), minutes: sumMinutes(week) };
  }
  // Every entry by what it was spent on: one group per task or plan (by its pointer), then one per phase for entries with no task,
  // then "neither". Biggest first; each with its entries, newest day first. `keyOf(ref)` names a pointer (host.util.objectKey).
  function byWork(entries, keyOf) {
    const groups = new Map();
    for (const e of entries) {
      const id = e.ref ? `ref:${keyOf(e.ref)}` : e.phase ? `phase:${e.phase}` : 'none';
      if (!groups.has(id)) groups.set(id, { id, ref: e.ref || null, phase: e.ref ? '' : e.phase, entries: [], minutes: 0 });
      const g = groups.get(id);
      g.entries.push(e);
      g.minutes += e.minutes;
    }
    const rank = (g) => (g.ref ? 0 : g.phase ? 1 : 2);
    const list = [...groups.values()].sort((a, b) => rank(a) - rank(b) || b.minutes - a.minutes || a.id.localeCompare(b.id));
    for (const g of list) g.entries.sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id));
    return list;
  }
  // The status line: "3 h 30 m today · 12 h this week" for this person, or "No time logged this week."
  function statusWords(entries, personKey, today) {
    const mine = entries.filter((e) => e.byKey === personKey);
    const week = sumMinutes(inWeek(mine, weekStart(today)));
    const day = sumMinutes(mine.filter((e) => e.day === today));
    if (!week) return 'No time logged this week.';
    return day ? `${durationWords(day)} today · ${durationWords(week)} this week` : `${durationWords(week)} this week`;
  }

  // The phase a request names (its id, or its name in any case) among the space's phases, or the sentence.
  function phaseIdOf(said, phases) {
    if (typeof said !== 'string' || !said.trim()) throw new Error('Say the phase by its name.');
    const key = said.trim().toLowerCase();
    const list = Array.isArray(phases) ? phases : [];
    const found = list.find((p) => p && typeof p.id === 'string' && (p.id.toLowerCase() === key || String(p.label || '').trim().toLowerCase() === key));
    if (found) return found.id;
    if (!list.length) throw new Error('There are no phases here.');
    throw new Error(`There is no phase called "${said.trim().slice(0, 40)}" (the phases are ${list.map((p) => p.label || p.id).join(', ')}).`);
  }

  // --- the clock -------------------------------------------------------------------------------------------------------------
  // A person has one clock at a time, in every space: it is kept in the module's person scope (one key, CLOCK_KEY), so it is the same
  // wherever they are and nobody else can read it. { spaceId, space, startedAt, askedAt }: where it runs (the id and the name the
  // space had), when it started and when the person was last asked "Still working?" (milliseconds). Stopping turns it into an
  // ordinary time entry in that space, so the clock never counts toward a total while it runs.
  const CLOCK_KEY = 'clock';
  // "Still working?" is asked this long after the start, and after each answer. A person's own setting (`stillWorking`, minutes,
  // from the list below); this is the length when they have not chosen.
  const CLOCK_STILL_CHOICES = [30, 60, 120, 180, 240];
  const CLOCK_STILL_MS = 120 * 60 * 1000;
  const stillMsOf = (settings) => { const n = Number(settings && settings.stillWorking); return CLOCK_STILL_CHOICES.includes(n) ? n * 60000 : CLOCK_STILL_MS; };
  const msOf = (x) => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0);
  function cleanClock(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const startedAt = msOf(v.startedAt);
    if (!startedAt || typeof v.spaceId !== 'string' || !v.spaceId) return null;
    return { spaceId: v.spaceId.slice(0, 64), space: tsLine(v.space, 80), startedAt, askedAt: msOf(v.askedAt) || startedAt };
  }
  // What a clock that stops at `now` has run: whole minutes (below 1 means nothing worth keeping), and whether it passed the limit of
  // one entry (the minutes are then held at the limit, for the person to trim).
  function clockRun(clock, now) {
    const raw = Math.max(0, (Number(now) - clock.startedAt) / 60000);
    const minutes = Math.round(raw);
    return { minutes: Math.min(minutes, TIME_MAX_MINUTES), tooLong: minutes > TIME_MAX_MINUTES };
  }
  // When the person is next asked "Still working?": a set time after the start or after the last answer.
  const clockAskAt = (clock, stillMs) => Math.max(clock.startedAt, clock.askedAt) + (stillMs || CLOCK_STILL_MS);
  const clockStillDue = (clock, now, stillMs) => Number(now) >= clockAskAt(clock, stillMs);
