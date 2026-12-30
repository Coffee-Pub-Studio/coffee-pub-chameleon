  // Study Guide's actions, what an agent may ask (documentation/plans/plan-study-guide.md): createDeck, createTest, addPairs,
  // addPicture, addQuestions, setTags. One copy, run by the server's runner (server/module-actions.js) and by the page (host.actions.fromLibrary).
  // It expects studyguide-lib.js in scope. With the space's `approveFirst` setting on (the start), what is made here is a
  // draft until a person approves it; there is no action to approve, to delete, or to change what a person approved.

  const sgActRef = (ctx, kind, id) => ({ module: 'studyguide', kind, id, scope: 'space', space: ctx.space.id });
  const sgApproveFirst = (ctx) => !ctx.settings || ctx.settings.approveFirst !== false;

  // What was sent, as entries. A `right` sent as a number is the answer's words (2 of 1, 2, 3), never its place: only what is
  // stored, and the form, hold a place.
  // A picture is never taken from this text: only a pointer in a field of its own is checked against what the asker may see.
  const sgSent = (kind, input) => sgList(input.content, SG_KINDS[kind].list).map((e) => {
    if (kind === 'deck' && e && (e.style === 'picture' || e.picture)) throw new Error('Add one with a picture by addPicture, one a call.');
    return e && typeof e.right === 'number' ? { ...e, right: String(e.right) } : e;
  });

  // The picture a request points at, as the asker may see it: { module, id }, or a refusal.
  function sgSentPicture(v, ctx) {
    const picture = sgPictureOf(v);
    if (!picture || v.kind !== 'file' || v.scope !== 'space' || v.space !== ctx.space.id) throw new Error(`Point at a picture in this ${ctx.util.word('space')}'s Vault.`);
    const seen = (ctx.refs || {})[ctx.util.objectKey(v)];
    if (!seen || seen.error) throw new Error("That picture isn't something you can see here.");
    if (seen.group !== 'image') throw new Error('That file is not a picture.');
    return picture;
  }

  // The tags an asker named, as ids, for `stored` with that change made; a name the space does not have is refused.
  function sgTagged(stored, input, ctx, what) {
    const { tags } = ctx.util;
    const out = tags.apply(stored || [], { add: tags.named(input.add, ctx.tags, 'add'), remove: tags.named(input.remove, ctx.tags, 'remove') }, ctx.tags);
    if (out.full) throw new Error(`A ${what} holds at most ${tags.max} tags.`);
    return out.ids;
  }

  function sgCreate(kind, input, ctx, raw = sgSent(kind, input)) {
    const k = SG_KINDS[kind];
    const title = sgTitle(input.title);
    const entries = sgEntries(kind, raw, [], ctx.util.id);
    const id = ctx.util.id();
    const draft = sgApproveFirst(ctx);
    const value = { id, title, [k.list]: entries, draft, createdAt: ctx.now, by: ctx.credit.name, byKey: ctx.credit.key };
    if (input.tags) value.tags = sgTagged([], { add: input.tags }, ctx, kind);
    const ref = sgActRef(ctx, kind, id);
    const out = { writes: [{ key: `${kind}:${id}`, value }], ref, data: { note: draft ? 'Saved as a draft. It waits for someone to approve it.' : 'Saved. It can be studied now.' } };
    if (input.source) {
      const seen = (ctx.refs || {})[ctx.util.objectKey(input.source)];
      if (!seen || seen.error) throw new Error("The source isn't something you can see here.");
      value.source = input.source;
      out.links = [{ add: { from: ref, to: input.source } }];
    }
    return out;
  }

  function sgActRead(kind, ref, ctx) {
    const ours = ref && ref.module === 'studyguide' && ref.kind === kind && ref.scope === 'space' && ref.space === ctx.space.id;
    const cur = ours ? ctx.read(`${kind}:${ref.id}`) : null;
    if (!cur || !Array.isArray(cur[SG_KINDS[kind].list])) throw new Error("That isn't here.");
    return cur;
  }

  // Tags on or off a deck or test this asker made, approved or not (decision 7): the tags only, never the words.
  function sgSetTags(input, ctx) {
    if (Boolean(input.deck) === Boolean(input.test)) throw new Error('Name one deck or one test.');
    if (!input.add && !input.remove) throw new Error('Say at least one tag to add or to remove.');
    const kind = input.deck ? 'deck' : 'test';
    const ref = input[kind];
    const cur = sgActRead(kind, ref, ctx);
    if (cur.byKey !== ctx.byKey) throw new Error('You can only tag what you made.');
    const ids = sgTagged(cur.tags, input, ctx, kind);
    const at = sgActRef(ctx, kind, ref.id);
    if (JSON.stringify(ids) === JSON.stringify(cur.tags || [])) return { ref: at, data: { note: 'Its tags are already as asked; nothing changed.' } };
    const names = ids.map((id) => (ctx.tags.find((t) => t.id === id) || {}).name).filter(Boolean);
    return { writes: [{ key: `${kind}:${ref.id}`, value: { ...cur, tags: ids } }], ref: at, data: { note: names.length ? `Its tags are now: ${names.join(', ')}.` : 'Took all its tags off.' } };
  }

  // More for a deck or test this asker made, while it waits (or, with approving off, while it is live); never for one a
  // person approved.
  function sgAdd(kind, input, ctx, raw = sgSent(kind, input)) {
    const k = SG_KINDS[kind];
    const ref = input[kind];
    const cur = sgActRead(kind, ref, ctx);
    if (cur.byKey !== ctx.byKey) throw new Error('You can only add to what you made. Make a new one instead.');
    if (input.tags) throw new Error('Use setTags for the tags of a deck that is already there.');
    if (cur.approvedBy || (!cur.draft && sgApproveFirst(ctx))) throw new Error('A person has approved that, so it stays as it is. Make a new one instead.');
    const more = sgEntries(kind, raw, cur[k.list], ctx.util.id);
    const value = { ...cur, [k.list]: [...cur[k.list], ...more] };
    if (kind === 'deck') sgPicturesFit(value.pairs, value.source);
    return { writes: [{ key: `${kind}:${ref.id}`, value }], ref: sgActRef(ctx, kind, ref.id), data: { note: `It now has ${value[k.list].length}.` } };
  }

  // One flash card with a picture, on a deck of the asker's or as the first of a new one. The deck is linked to the picture,
  // which is what lets the page show it.
  function sgAddPicture(input, ctx) {
    const picture = sgSentPicture(input.picture, ctx);
    const raw = [{ style: 'picture', picture, front: input.front, back: input.back }];
    const out = input.deck ? sgAdd('deck', input, ctx, raw) : sgCreate('deck', { title: input.title, tags: input.tags }, ctx, raw);
    return { ...out, links: [{ add: { from: out.ref, to: sgPointer(picture, ctx.space.id) } }] };
  }

  const ACTION_HANDLERS = {
    createDeck: (input, ctx) => sgCreate('deck', input, ctx),
    createTest: (input, ctx) => sgCreate('test', input, ctx),
    addPairs: (input, ctx) => sgAdd('deck', input, ctx),
    addPicture: sgAddPicture,
    addQuestions: (input, ctx) => sgAdd('test', input, ctx),
    setTags: sgSetTags,
  };
