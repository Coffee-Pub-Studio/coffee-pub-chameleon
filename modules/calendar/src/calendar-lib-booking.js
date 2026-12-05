  // Booking pages (documentation/plans/plan-booking-pages.md, step 7): the plain logic of the set-up view, kept apart from the page so a
  // check can run it. The server holds every rule (server/booking.js); these only start a page from the same defaults, edit its weekly
  // hours, say an obvious mistake before asking, find the field a server sentence is about, and turn a booking into what the Calendar
  // draws. Pure: no page, no host.
  const BK_DAYS = [
    { key: 'mon', label: 'Monday', short: 'Mon' }, { key: 'tue', label: 'Tuesday', short: 'Tue' }, { key: 'wed', label: 'Wednesday', short: 'Wed' },
    { key: 'thu', label: 'Thursday', short: 'Thu' }, { key: 'fri', label: 'Friday', short: 'Fri' }, { key: 'sat', label: 'Saturday', short: 'Sat' },
    { key: 'sun', label: 'Sunday', short: 'Sun' },
  ];
  const BK_LENGTHS = [15, 30, 45, 60, 90, 120]; // the lengths offered as ticks; any other (10 to 240, in fives) is typed
  const BK_STEPS = [15, 30, 60];
  const BK_GAPS = [0, 5, 10, 15, 30, 45, 60, 90, 120];
  const BK_NOTICES = [0, 60, 120, 240, 480, 1440, 2880, 10080, 20160]; // minutes: none, 1 and 2 hours, 4, 8, 1 day, 2 days, 1 week, 2 weeks
  const BK_SPANS_MAX = 4;
  const BK_QUESTIONS_MAX = 5;
const BK_ORIGINS_MAX = 5;

  const BK_LIMITS = { title: 80, showAs: 60, description: 1000, place: 300, question: 120, note: 300 };

  // A new page starts from the server's own defaults: weekdays 9:00 to 17:00, 30 minutes, every 30 minutes, 4 hours' notice, 60 days
  // ahead, no gaps, no limit a day, the given other calendars and spaces blocking time (the Calendar gives its own space).
  function bkDefaultPage({ showAs, tz, external, spaces }) {
    const day = [['09:00', '17:00']];
    return {
      title: '', description: '', showAs: showAs || '', on: true, lengths: [30], step: 30, tz: tz || 'UTC',
      hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: [], sun: [] },
      before: 0, after: 0, notice: 240, ahead: 60, perDay: null, blocks: { external: [...(external || [])], spaces: [...(spaces || [])] }, place: '', questions: [], origins: [],
    };
  }

  // --- weekly hours -----------------------------------------------------------------------------------------------------------
  const bkMinutes = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
  const bkHm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  // A time field cannot say 24:00: an end at 00:00 after a start means the end of the day. And the other way for showing it.
  const bkEndFromField = (start, end) => (end === '00:00' && start && start !== '00:00' ? '24:00' : end);
  const bkEndToField = (end) => (end === '24:00' ? '00:00' : end);
  // The next span to add to a day: an hour after the last one ends and two hours long (cut at midnight); 9:00 to 17:00 on an empty day.
  // null when the day holds the most spans or has no room left.
  function bkAddSpan(spans) {
    if (!Array.isArray(spans) || spans.length >= BK_SPANS_MAX) return null;
    if (!spans.length) return ['09:00', '17:00'];
    const last = bkMinutes(spans[spans.length - 1][1]);
    const start = last + 60;
    if (start >= 23 * 60) return null;
    return [bkHm(start), start + 120 >= 24 * 60 ? '24:00' : bkHm(start + 120)];
  }
  // The server's rule for hours, as the same sentence: each day's spans in order and apart, at most 4 a day, at least one span.
  const BK_HOURS_SAY = 'Working hours are spans for each weekday, such as 09:00 to 17:00, at most 4 a day and none overlapping.';
  function bkCheckHours(hours) {
    let any = false;
    for (const d of BK_DAYS) {
      const spans = ((hours && hours[d.key]) || []).slice().sort((a, b) => (a[0] < b[0] ? -1 : 1));
      if (spans.length > BK_SPANS_MAX) return BK_HOURS_SAY;
      for (let i = 0; i < spans.length; i += 1) {
        const [a, b] = spans[i];
        if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a) || !/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(b) || a >= b) return BK_HOURS_SAY;
        if (i && a < spans[i - 1][1]) return BK_HOURS_SAY;
      }
      if (spans.length) any = true;
    }
    return any ? '' : 'Give at least one span of working hours.';
  }
  // One day's spans copied to the weekdays (Monday to Friday), or to every day; the others are left as they are.
  function bkCopyDay(hours, from, to) {
    const out = {};
    const spans = (hours[from] || []).map((s) => [s[0], s[1]]);
    for (const d of BK_DAYS) out[d.key] = to.includes(d.key) ? spans.map((s) => [s[0], s[1]]) : (hours[d.key] || []).map((s) => [s[0], s[1]]);
    return out;
  }
  const bkClock = (hm, hour12) => {
    if (hm === '24:00') return hour12 ? '12:00 AM' : '24:00';
    const [h, m] = hm.split(':').map(Number);
    if (!hour12) return hm;
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  };
  // The weekly hours in a line: days that share the same spans run together ("Mon to Fri 9:00 AM to 5:00 PM; Sat 10:00 AM to 12:00 PM").
  function bkHoursLine(hours, hour12) {
    const groups = [];
    for (const d of BK_DAYS) {
      const spans = (hours[d.key] || []).slice().sort((a, b) => (a[0] < b[0] ? -1 : 1));
      if (!spans.length) continue;
      const text = spans.map((s) => `${bkClock(s[0], hour12)} to ${bkClock(s[1], hour12)}`).join(' and ');
      const last = groups[groups.length - 1];
      if (last && last.text === text && last.end === BK_DAYS.findIndex((x) => x.key === d.key) - 1) { last.end += 1; last.to = d.short; }
      else groups.push({ text, from: d.short, to: d.short, end: BK_DAYS.findIndex((x) => x.key === d.key) });
    }
    return groups.map((g) => `${g.from === g.to ? g.from : `${g.from} to ${g.to}`} ${g.text}`).join('; ');
  }
  // What strangers will see, the plain line at the top of the form.
  function bkPromise(page, hour12) {
    const where = String(page.tz || '').replace(/_/g, ' ').split('/').pop();
    const hours = bkHoursLine(page.hours || {}, hour12);
    return `Anyone with the link sees your free times${hours ? `: ${hours}` : ''}${where ? ` (${where} time)` : ''}, up to ${page.ahead} days ahead. They never see what you are doing.`;
  }

  // --- lengths, notice, gaps --------------------------------------------------------------------------------------------------
  // The ticked lengths and the one typed, as the page's lengths: whole minutes, each once, smallest first. The typed one left out when
  // blank. Anything not a whole number stays in as it was typed, so the server says what is wrong with it.
  function bkLengths(ticked, typed) {
    const list = (ticked || []).map(Number);
    const t = String(typed === undefined || typed === null ? '' : typed).trim();
    if (t !== '') list.push(Number(t));
    return [...new Set(list)].sort((a, b) => a - b);
  }
  // The words for minutes: "30 minutes", "1 hour", "1 hour 30 minutes", "2 days".
  function bkSpan(min) {
    if (min === 0) return 'None';
    if (min % 1440 === 0) { const d = min / 1440; return `${d} ${d === 1 ? 'day' : 'days'}`; }
    const h = Math.floor(min / 60);
    const m = min % 60;
    const hs = `${h} ${h === 1 ? 'hour' : 'hours'}`;
    const ms = `${m} ${m === 1 ? 'minute' : 'minutes'}`;
    return h ? (m ? `${hs} ${ms}` : hs) : ms;
  }
  // The choices for a select that is given the page's own value too, when it is not one of the usual ones.
  const bkChoices = (usual, value) => (value === undefined || value === null || usual.includes(value) ? usual : [...usual, value].sort((a, b) => a - b));

  // --- websites that may show the page (the embed) -----------------------------------------------------------------------------
  // The server's rule (server/share-links.js, embedOrigin) as the same shape: trimmed, lowercase, no trailing slash, then exactly
  // https://host[:port]; never a path, a wildcard or a plain http address. null when it is not.
  const BK_ORIGIN_LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
  const BK_ORIGIN_RE = new RegExp(`^https://${BK_ORIGIN_LABEL}(?:\\.${BK_ORIGIN_LABEL})*(?::([1-9][0-9]{0,4}))?$`);
  const BK_ORIGINS_SAY = `A website is the start of its address, such as https://example.com, at most ${BK_ORIGINS_MAX}.`;
  function bkOrigin(raw) {
    if (typeof raw !== 'string') return null;
    const s = raw.trim().toLowerCase().replace(/\/$/, '');
    const m = BK_ORIGIN_RE.exec(s);
    if (!m || s.length > 8 + 253 + 6 || (m[1] && Number(m[1]) > 65535)) return null;
    return s;
  }
  // The field's text (one website per line, commas and spaces also part them) as the page's list: each once, in order. A line that is
  // not a website stays in `bad` as it was typed, so the field can say which.
  function bkOrigins(text) {
    const list = [];
    const bad = [];
    for (const part of String(text || '').split(/[\s,]+/).filter(Boolean)) {
      const o = bkOrigin(part);
      if (o === null) bad.push(part);
      else if (!list.includes(o)) list.push(o);
    }
    return { list, bad };
  }
  const bkOriginsText = (origins) => (Array.isArray(origins) ? origins : []).join('\n');
  // The plain line on a page in the list: "Embedded on 2 sites", or '' when it lists none.
  const bkEmbedTag = (origins) => { const n = (origins || []).length; return n ? `Embedded on ${n} ${n === 1 ? 'site' : 'sites'}` : ''; };

  // --- checking before asking -------------------------------------------------------------------------------------------------
  // What can be said without the server: the field's key and its sentence. The server still checks everything, and its sentences
  // are the ones shown for what this does not catch. Text counts characters, as the server does.
  function bkCheckPage(page) {
    const bad = {};
    const chars = (s) => Array.from(String(s || '')).length;
    if (!String(page.title || '').trim()) bad.title = `Give the booking page a title, up to ${BK_LIMITS.title} characters.`;
    else if (chars(page.title) > BK_LIMITS.title) bad.title = `Give the booking page a title, up to ${BK_LIMITS.title} characters.`;
    if (!String(page.showAs || '').trim() || chars(page.showAs) > BK_LIMITS.showAs) bad.showAs = `Give the name visitors see, up to ${BK_LIMITS.showAs} characters.`;
    if (chars(page.description) > BK_LIMITS.description) bad.description = `A description can be at most ${BK_LIMITS.description} characters.`;
    if (!page.lengths || !page.lengths.length) bad.lengths = 'Pick at least one meeting length.';
    else if (page.lengths.length > 4 || !page.lengths.every((m) => Number.isInteger(m) && m >= 10 && m <= 240 && m % 5 === 0)) bad.lengths = 'Lengths are 1 to 4 meetings of 10 to 240 minutes, in steps of 5.';
    const hours = bkCheckHours(page.hours);
    if (hours) bad.hours = hours;
    if (chars(page.place) > BK_LIMITS.place) bad.place = `A place can be at most ${BK_LIMITS.place} characters.`;
    if ((page.questions || []).length > BK_QUESTIONS_MAX) bad.questions = `A booking page asks at most ${BK_QUESTIONS_MAX} questions.`;
    else if ((page.questions || []).some((q) => !String(q.label || '').trim() || chars(q.label) > BK_LIMITS.question)) bad.questions = `Give each question its words, up to ${BK_LIMITS.question} characters.`;
    if (page.origins !== undefined && (!Array.isArray(page.origins) || page.origins.length > BK_ORIGINS_MAX || page.origins.some((o) => bkOrigin(o) === null))) bad.origins = BK_ORIGINS_SAY;
    return bad;
  }
  // The field a server sentence is about, so it shows at that field: one of title, showAs, description, lengths, step, tz, hours,
  // gaps, notice, ahead, perDay, blocks, place, questions; '' for one that is about the page as a whole (a refusal, a limit of pages).
  function bkFieldFor(message) {
    const s = String(message || '');
    const rules = [
      [/A website is the start/i, 'origins'],
      [/name visitors see/i, 'showAs'], [/booking page a title|\btitle\b/i, 'title'], [/description/i, 'description'],
      [/^Lengths|length is not offered/i, 'lengths'], [/Start times are every/i, 'step'], [/time zone/i, 'tz'],
      [/working hours|span of working/i, 'hours'], [/gap before or after/i, 'gaps'], [/least notice/i, 'notice'],
      [/how far ahead/i, 'ahead'], [/At most a day/i, 'perDay'], [/block time|other calendars/i, 'blocks'],
      [/\bplace\b/i, 'place'], [/question/i, 'questions'],
    ];
    for (const [re, field] of rules) if (re.test(s)) return field;
    return '';
  }
  // A refusal of the whole feature, in the person's words with where to turn it on: the server says it is off or not approved; this adds
  // where the owner finds the switch. Anything else is shown as the server said it.
  function bkRefusal(message, ownerWord) { // ownerWord: the environment's word for the owner with its article, e.g. word('owner', { a: true })
    const s = String(message || '');
    if (/^Booking pages are off/i.test(s)) return `${s} ${String(ownerWord || '').replace(/^./, (c) => c.toUpperCase())} turns them on in the Calendar's settings, under Calendar sharing.`;
    if (/not approved for the booking hook/i.test(s)) return `${s.charAt(0).toUpperCase()}${s.slice(1).replace(/\.?$/, '.')}`;
    return s || 'Booking pages could not be reached just now. Try again.';
  }

  // --- bookings on the Calendar -----------------------------------------------------------------------------------------------
  // The days to ask bookings for, as the server wants them: the first day and the last day (both whole days), YYYY-MM-DD.
  function bkRangeDays(from, to) {
    const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
    return { from: day(from), to: day(last < from ? from : last) };
  }
  // A booking from the server as the Calendar draws it, or null when it is not usable: an event-shaped `ev` (no all day, an end, no
  // repeat) so the Calendar's own drawing places it, and what the booking holds beside it. The title is the visitor's name.
  function bkItem(b) {
    if (!b || typeof b.id !== 'string' || typeof b.start !== 'string' || Number.isNaN(Date.parse(b.start))) return null;
    const end = typeof b.end === 'string' && !Number.isNaN(Date.parse(b.end)) ? b.end : null;
    return {
      key: `booking:${b.id}`, scope: 'booking', id: b.id,
      booking: {
        name: String(b.name || 'Someone').slice(0, 100), email: String(b.email || '').slice(0, 254), page: String(b.page || ''), pageTitle: String(b.pageTitle || 'Booking page').slice(0, 80),
        state: b.state === 'cancelled' ? 'cancelled' : 'booked', by: b.by === 'visitor' || b.by === 'person' ? b.by : null, note: String(b.note || '').slice(0, 300),
        answers: (Array.isArray(b.answers) ? b.answers : []).slice(0, 10).map((a) => ({ label: String((a && a.label) || '').slice(0, 120), text: String((a && a.text) || '').slice(0, 1000) })),
      },
      ev: { title: String(b.name || 'Someone').slice(0, 100), allDay: false, start: b.start, end, desc: '', remind: null, repeat: null },
    };
  }
  // Whether a booking can still be cancelled: it is booked, and has not ended.
  const bkCanCancel = (item, now) => item.booking.state === 'booked' && (item.ev.end ? Date.parse(item.ev.end) : Date.parse(item.ev.start)) > now;
