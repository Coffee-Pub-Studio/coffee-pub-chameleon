  // Timesheets' actions: what an agent or another module may ask of it (plan-timesheets-invoicing.md, Timesheets: Actions). One copy
  // of each rule, run on the page (host.actions.fromLibrary, timesheets.js) and by the server's runner (server/module-actions.js). No
  // page in it: each handler reads the entries through `ctx` and answers what to write. A throw is the refusal; its message is the
  // sentence the asker reads. It expects timesheets-lib.js in scope.
  //
  // Whose hours: a new entry names the person who asked (ctx.credit: an agent names itself, a person themselves). The server's owner
  // guard (guards.keys[].owner) holds that, and holds a change or a delete of someone else's entry to `manage_any`, so these
  // handlers never decide who may. deleteTime is `effect: "delete"` and has no handler: the server carries a delete out itself.
  const TimesheetsActions = (() => {
    const has = (x) => x !== undefined && x !== null;
    const given = (x) => x !== undefined && x !== null && x !== '';
    const refOf = (ctx, id) => ({ module: 'timesheets', kind: 'time', id, scope: 'space', space: ctx.space.id });
    const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x));
    // The object a request points the entry at, as the asker may see it (the request's facts, ctx.refs): { ref, title }, or the sentence.
    function linkOf(ref, ctx) {
      const r = cleanTimeRef(ref);
      const seen = r ? (ctx.refs || {})[ctx.util.objectKey(r)] : null;
      if (!r || !seen || seen.error) throw new Error('That task isn\'t one this time entry can point at.');
      return { ref: r, title: typeof seen.title === 'string' ? seen.title : '' };
    }
    // How long a request says: `minutes` or `hours`, one of them.
    function minutesOf(input, needed) {
      if (given(input.minutes) && given(input.hours)) throw new Error('Give minutes or hours, not both.');
      const said = given(input.minutes) ? minutesOfNumber(input.minutes, 'minutes') : given(input.hours) ? minutesOfNumber(input.hours, 'hours') : null;
      if (!said) { if (needed) throw new Error('Say how long: minutes, such as 90, or hours, such as 1.5.'); return null; }
      if (said.error) throw new Error(said.error);
      return said.minutes;
    }
    const dayOfInput = (v) => {
      if (!isTimeDay(v)) throw new Error('The day is a date, such as 2026-10-14.');
      return v;
    };
    const billableOf = (v) => {
      if (typeof v !== 'boolean') throw new Error('Say whether it is billable with true or false.');
      return v;
    };
    // What the host does about the entry's link to its task: added, removed or swapped (only objects in this space).
    function linkEffects(ctx, from, was, now) {
      const here = (r) => r && r.scope === 'space' && r.space === ctx.space.id;
      const k = (r) => (r ? ctx.util.objectKey(r) : '');
      if (k(was) === k(now)) return {};
      const links = [];
      if (here(was)) links.push({ remove: { from, to: was } });
      if (here(now)) links.push({ add: { from, to: now } });
      return links.length ? { links } : {};
    }

    const handlers = {
      // A new time entry, in the name of whoever asked (ctx.credit). The day is today where it is carried out, unless given.
      addTime(input, ctx) {
        const minutes = minutesOf(input, true);
        const day = given(input.day) ? dayOfInput(input.day) : dayIn(ctx.tz, ctx.now);
        const note = cleanNote(input.note);
        const link = given(input.ref) ? linkOf(input.ref, ctx) : null;
        const phase = given(input.phase) ? phaseIdOf(input.phase, ctx.space && ctx.space.phases) : '';
        const entry = {
          day,
          minutes,
          note,
          billable: has(input.billable) ? billableOf(input.billable) : false,
          title: entryTitle(note, link ? link.title : '', minutes),
          ref: link ? link.ref : null,
          phase,
          byKey: (ctx.credit && ctx.credit.key) || '',
          by: (ctx.credit && ctx.credit.name) || '',
        };
        const id = ctx.util.id();
        const ref = refOf(ctx, id);
        return { writes: [{ key: TIME_PREFIX + id, value: entryValue(entry) }], ref, ...linkEffects(ctx, ref, null, entry.ref) };
      },
      // Change an entry: only the fields given, with the form's sentences. `note` and `phase` sent as "" clear them (the manifest's
      // `clears`). Whose hours they are never changes.
      updateTime(input, ctx) {
        const r = input.time;
        const ours = Boolean(r && typeof r === 'object' && r.module === 'timesheets' && r.kind === 'time' && typeof r.id === 'string' && r.scope === 'space' && r.space === ctx.space.id);
        const stored = ours ? ctx.read(TIME_PREFIX + r.id) : null;
        const cur = stored ? cleanEntry(r.id, stored) : null;
        if (!cur) throw new Error('That time entry isn\'t here.');
        if (!['day', 'minutes', 'hours', 'note', 'billable', 'ref', 'phase'].some((f) => has(input[f]))) throw new Error('Say what to change: the day, minutes or hours, the note, billable, the task or the phase. Send "" to clear the note or the phase.');
        const next = { ...cur };
        const minutes = minutesOf(input, false);
        if (minutes !== null) next.minutes = minutes;
        if (given(input.day)) next.day = dayOfInput(input.day);
        if (has(input.note)) next.note = cleanNote(input.note);
        if (has(input.billable)) next.billable = billableOf(input.billable);
        let refTitle = '';
        if (given(input.ref)) { const link = linkOf(input.ref, ctx); next.ref = link.ref; refTitle = link.title; }
        else if (next.ref) { const seen = (ctx.refs || {})[ctx.util.objectKey(next.ref)]; refTitle = seen && !seen.error && typeof seen.title === 'string' ? seen.title : ''; }
        if (has(input.phase)) next.phase = input.phase === '' ? '' : phaseIdOf(input.phase, ctx.space && ctx.space.phases);
        // The title follows the note; with no note it keeps the task's title it had, unless the task changed.
        const keptTitle = !next.note && cur.ref && next.ref && ctx.util.objectKey(cur.ref) === ctx.util.objectKey(next.ref) && !refTitle ? cur.title : '';
        next.title = keptTitle || entryTitle(next.note, refTitle, next.minutes);
        const value = entryValue(next);
        const ref = refOf(ctx, r.id);
        if (canon(value) === canon(stored)) return { ref, data: { note: 'That is already so; nothing changed.' } };
        return { writes: [{ key: TIME_PREFIX + r.id, value }], ref, ...linkEffects(ctx, ref, cur.ref, next.ref) };
      },
    };
    return { handlers };
  })();
  const ACTION_HANDLERS = TimesheetsActions.handlers;
