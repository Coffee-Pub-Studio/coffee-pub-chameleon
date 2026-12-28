  // Study Guide's actions, what an agent may ask (documentation/plans/plan-study-guide.md): createDeck, createTest, addPairs,
  // addQuestions. One copy, run by the server's runner (server/module-actions.js) and by the page (host.actions.fromLibrary).
  // It expects studyguide-lib.js in scope. With the space's `approveFirst` setting on (the start), what is made here is a
  // draft until a person approves it; there is no action to approve, to delete, or to change what a person approved.

  const sgActRef = (ctx, kind, id) => ({ module: 'studyguide', kind, id, scope: 'space', space: ctx.space.id });
  const sgApproveFirst = (ctx) => !ctx.settings || ctx.settings.approveFirst !== false;

  // What was sent, as entries. A `right` sent as a number is the answer's words (2 of 1, 2, 3), never its place: only what is
  // stored, and the form, hold a place.
  const sgSent = (kind, input) => sgList(input.content, SG_KINDS[kind].list).map((e) => (e && typeof e.right === 'number' ? { ...e, right: String(e.right) } : e));

  function sgCreate(kind, input, ctx) {
    const k = SG_KINDS[kind];
    const title = sgTitle(input.title);
    const entries = sgEntries(kind, sgSent(kind, input), [], ctx.util.id);
    const id = ctx.util.id();
    const draft = sgApproveFirst(ctx);
    const value = { id, title, [k.list]: entries, draft, createdAt: ctx.now, by: ctx.credit.name, byKey: ctx.credit.key };
    const ref = sgActRef(ctx, kind, id);
    const out = { writes: [{ key: `${kind}:${id}`, value }], ref, data: { note: draft ? 'Saved as a draft. It waits for someone to approve it.' : 'Saved. It can be studied now.' } };
    if (input.source) {
      const seen = ctx.refs && ctx.refs.source;
      if (!seen || seen.error) throw new Error("The source isn't something you can see here.");
      value.source = input.source;
      out.links = [{ add: { from: ref, to: input.source } }];
    }
    return out;
  }

  // More for a deck or test this asker made, while it waits (or, with approving off, while it is live); never for one a
  // person approved.
  function sgAdd(kind, input, ctx) {
    const k = SG_KINDS[kind];
    const ref = input[kind];
    const ours = ref && ref.module === 'studyguide' && ref.kind === kind && ref.scope === 'space' && ref.space === ctx.space.id;
    const cur = ours ? ctx.read(`${kind}:${ref.id}`) : null;
    if (!cur || !Array.isArray(cur[k.list])) throw new Error("That isn't here.");
    if (cur.byKey !== ctx.byKey) throw new Error('You can only add to what you made. Make a new one instead.');
    if (cur.approvedBy || (!cur.draft && sgApproveFirst(ctx))) throw new Error('A person has approved that, so it stays as it is. Make a new one instead.');
    const more = sgEntries(kind, sgSent(kind, input), cur[k.list], ctx.util.id);
    const value = { ...cur, [k.list]: [...cur[k.list], ...more] };
    return { writes: [{ key: `${kind}:${ref.id}`, value }], ref: sgActRef(ctx, kind, ref.id), data: { note: `It now has ${value[k.list].length}.` } };
  }

  const ACTION_HANDLERS = {
    createDeck: (input, ctx) => sgCreate('deck', input, ctx),
    createTest: (input, ctx) => sgCreate('test', input, ctx),
    addPairs: (input, ctx) => sgAdd('deck', input, ctx),
    addQuestions: (input, ctx) => sgAdd('test', input, ctx),
  };
