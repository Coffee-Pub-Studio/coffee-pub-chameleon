'use strict';
// The shared delete path, and the Undo of an agent's change (documentation/plans/plan-agent-edit-delete.md, "Left to build",
// step 4, and "The contract", 4).
//
// One delete function for one module object: a person's page delete (DELETE /api/modules/:id/data/:key), the Undo of an
// agent's `added`, and a person's approval of an agent's delete ask (step 6). Each is run as the person it is for (`ctx`, from
// moduleAccess or moduleAccessAt), so whoever deletes is held to the module's rules as they are: a copy of another module's
// object only by whoever may change its original (#857), the module's guards (`checkDelete`), the hidden fields, and what
// belongs to the object (a rule's `parent`: a poll's votes) going with it. Then other modules hear of it (object-sync: a
// Calendar copy goes, a holder is removed or marked), schedules about the object are cancelled (a Calendar reminder set
// by a page does not fire for an event that is gone), and the files it named go, unless a hold keeps them for an Undo.
//
// `hold`: { changeId, by, days } keeps what the delete takes, before it is taken, as a keyed hold (server/module-holds.js):
// the object, its children and the holders object-sync is about to remove or mark, with the links a removed holder had.
// Nothing here awaits, so the check and the write are one step.
//
// The Undo of an object change (`added`, `edited`, `deleted`) is here too, run as the person undoing: each refusal is one
// sentence (UNDO_WHY), answered 409 by the routes.
//
// An object made of a record and its parts (a kind's `parts`, server/object-parts.js: a document's text chunks, a board's
// blocks) is one object here: its parts go with it and come back with it, and an agent's change to it is undone whole.
// One request's changes are undone together, or not at all (undoGroup; plan-agent-documents-whiteboard.md, "The contract",
// core 1 and 2).
//
// Built by server/index.js with what it needs, by name (createDeletePath(deps)), so this file names nothing of the app.

const UNDO_WHY = Object.freeze({
  changed: 'That has been changed since, so undo would lose that change.',
  taken: 'Something new is there now.',
  undone: 'That was undone already.',
  old: 'That is too old to undo.',
  gone: 'That is gone.',
  large: 'Too large to undo.',
  handedOver: 'This was applied in an open document; change it there.',
  open: 'Someone has this {kind} open. Undo it when it is closed.',
});

const { hasParts, partKeysOf, handedOverPart } = require('./object-parts');

// A change's stored key: the part it wrote, else its object's own.
const keyOfChange = (c) => c.part || c.object.key;

function createDeletePath(d) {
  const ownRef = (ctx, key) => d.ownRefAt(ctx.manifest, ctx.scopeKey, key);
  // What goes with the object at `key`, among the stored `keys`: what its guards name (a rule's `parent`: a poll's votes) and,
  // with `withParts`, its parts.
  const goingWith = (ctx, guards, key, keys, withParts = true) => [...new Set([...d.moduleGuards.childrenOf(guards, key, keys), ...(withParts ? partKeysOf(ctx.manifest, key, keys) : [])])];

  // The holders in other modules object-sync will remove or mark when `ref` goes: [{ module, scopeKey, key, value,
  // version, updatedAt, by, removed, links? }] as they are now.
  function holdersOf(ref) {
    if (!ref) return [];
    const out = [];
    for (const holder of d.moduleLinks.to(ref)) {
      const produce = d.produceOf(holder.module, holder.kind);
      if (!produce || !produce.holds) continue;
      const scopeKey = holder.scope === 'space' && holder.space ? `space:${holder.space}` : holder.scope === 'environment' ? 'environment' : null;
      if (!scopeKey) continue;
      const key = produce.key.replace('{id}', holder.id);
      const stored = d.moduleData.get(holder.module, scopeKey, key);
      const got = stored && stored.value && typeof stored.value === 'object' ? stored.value[produce.holds.field] : null;
      if (!got || got.module !== ref.module || got.kind !== ref.kind || String(got.id) !== String(ref.id)) continue;
      const removed = produce.holds.onDelete === 'remove';
      if (!removed && (!produce.holds.markField || stored.value[produce.holds.markField] === true)) continue;
      const pairs = new Set(d.moduleLinks.pairsFrom(holder).map((p) => JSON.stringify(p.to)));
      const links = removed ? d.moduleLinks.from(holder).filter((to) => !pairs.has(JSON.stringify(to))) : undefined;
      out.push({ module: holder.module, kind: holder.kind, id: holder.id, scopeKey, key, value: stored.value, version: stored.version, updatedAt: stored.updatedAt, by: stored.by, removed, ...(links ? { links } : {}) });
    }
    return out;
  }

  // Deletes `key` where ctx works, as ctx's person. Answers a refusal { status, error } (a copy they may not change, a
  // guard, a hidden field; a hidden copy answers as a key that is not there: { removed }), or { removed, had, children,
  // held } where `removed` is what the data route answers ({ key, deleted, version }), `children` the keys that went with
  // it and `held` whether a hold keeps it (null when none was asked; false when it was too big). Throws what moduleData
  // throws: a 409 StoreError with `current` when `expected` is not the version stored, a bad key 400.
  // `withParts`: false leaves the object's parts where they are (an Undo of an add removes only the keys the change wrote).
  function removeObject(ctx, key, { expected = null, tz = null, hold = null, withParts = true } = {}) {
    const id = ctx.manifest.id;
    // A plan an issue pull fills is the pull's to change (plan-github-pull.md, decision 9).
    const pulled = d.pulledRefusal(ctx, key);
    if (pulled) return pulled;
    const copyRefused = d.takesCopies(ctx.manifest) ? d.copyRemoveRefusal(ctx, key) : null;
    if (copyRefused?.hidden) return { removed: { key, deleted: true, version: 0 }, had: null, children: [], held: null };
    if (copyRefused) return { status: copyRefused.status, error: copyRefused.error };
    const had = d.moduleData.get(id, ctx.scopeKey, key);
    const guards = d.guardsAt(ctx);
    // A person removes their own data; guards that don't read still refuse it.
    const refused = guards && (!d.personalAt(ctx) || guards.invalid) ? d.moduleGuards.checkDelete(guards, { key, before: had ? had.value : null, who: d.guardWho(ctx), read: d.storedValue(ctx) }) : null;
    if (refused) return { status: refused.status, error: refused.error };
    // What belongs to it (a rule's `parent`: a poll's votes; its parts) goes with it, closed or not.
    const all = had && (guards || (withParts && hasParts(ctx.manifest))) ? d.moduleData.list(id, ctx.scopeKey) : [];
    const children = new Set(goingWith(ctx, guards, key, all.map((item) => item.key), withParts));
    const childItems = all.filter((item) => children.has(item.key));
    // A writer who can't see the hidden fields can't remove what holds any, nor what goes with it.
    const hiddenRefused = had ? d.moduleGuards.hiddenDeleteRefusal(had.value, ctx.hide, childItems.map((item) => item.value)) : null;
    if (hiddenRefused) return { status: hiddenRefused.status, error: hiddenRefused.error };
    const want = Number.isInteger(expected) ? expected : null;
    if (want !== null && had && had.version !== want) {
      const err = new d.StoreError('someone changed this since you read it', 409);
      err.current = had;
      throw err;
    }
    const ref = had ? ownRef(ctx, key) : null;
    // Held first, then deleted: a stop between the two leaves the object where it was.
    let held = null;
    let files = [];
    if (hold && had) {
      const items = [had, ...childItems].map(({ key: k, value, version, updatedAt, by }) => ({ key: k, value, version, updatedAt, by }));
      files = d.filesNamedBy(ctx.manifest, items);
      held = Boolean(d.moduleHolds.holdKeyed(id, hold.changeId, { scopeKey: ctx.scopeKey, key, kind: 'deleted', items, holders: holdersOf(ref), files, by: hold.by || ctx.by, tz, days: hold.days }));
    }
    let removed;
    try {
      removed = d.moduleData.remove(id, ctx.scopeKey, key, { expected: want, by: ctx.by });
    } catch (err) {
      if (held) d.moduleHolds.dropKeyed(id, hold.changeId);
      throw err;
    }
    if (had) {
      d.objectSync.afterWrite({ module: id, scopeKey: ctx.scopeKey, key, before: had.value, after: null, by: ctx.by, tz });
      for (const child of childItems) {
        d.moduleData.remove(id, ctx.scopeKey, child.key, { by: ctx.by });
        d.objectSync.afterWrite({ module: id, scopeKey: ctx.scopeKey, key: child.key, before: child.value, after: null, by: ctx.by, tz });
      }
      // A schedule about what went (a reminder a page set) is cancelled: nothing fires for an object that is gone.
      for (const k of [key, ...children]) {
        const about = ownRef(ctx, k);
        if (about) d.moduleHooks.cancelAbout(id, ctx.scopeKey, about);
      }
      // The files it named go, unless the hold keeps them for its Undo (they go when the hold does: finishKeyed).
      if (!held) d.removeFilesOf(ctx, [{ key, value: had.value }, ...childItems]);
    }
    return { removed, had, children: [...children], held };
  }

  // Why ctx's person may not delete `key`, asked without deleting anything: the refusals removeObject would answer (a copy
  // they may not change, a guard, a hidden field), or null. For a list that says whether a person may approve a delete.
  function removeRefusal(ctx, key) {
    const id = ctx.manifest.id;
    // A plan an issue pull fills is the pull's to change (plan-github-pull.md, decision 9).
    const pulled = d.pulledRefusal(ctx, key);
    if (pulled) return pulled;
    const copyRefused = d.takesCopies(ctx.manifest) ? d.copyRemoveRefusal(ctx, key) : null;
    if (copyRefused) return { status: copyRefused.hidden ? 404 : copyRefused.status, error: copyRefused.hidden ? "That isn't there." : copyRefused.error };
    const had = d.moduleData.get(id, ctx.scopeKey, key);
    const guards = d.guardsAt(ctx);
    const refused = guards && (!d.personalAt(ctx) || guards.invalid) ? d.moduleGuards.checkDelete(guards, { key, before: had ? had.value : null, who: d.guardWho(ctx), read: d.storedValue(ctx) }) : null;
    if (refused) return { status: refused.status, error: refused.error };
    const all = had && (guards || hasParts(ctx.manifest)) ? d.moduleData.list(id, ctx.scopeKey) : [];
    const children = new Set(goingWith(ctx, guards, key, all.map((item) => item.key)));
    const hidden = had ? d.moduleGuards.hiddenDeleteRefusal(had.value, ctx.hide, all.filter((item) => children.has(item.key)).map((item) => item.value)) : null;
    return hidden ? { status: hidden.status, error: hidden.error } : null;
  }

  // What goes with the object at `key` when it is deleted, as counts: { children } (what belongs to it: a poll's votes) and
  // { holders } (objects in other modules that go or are marked because they hold it).
  function goesWith(manifest, scopeKey, key) {
    const guards = d.guardsAt({ manifest });
    const keys = guards || hasParts(manifest) ? d.moduleData.list(manifest.id, scopeKey).map((item) => item.key) : [];
    return { children: goingWith({ manifest }, guards, key, keys).length, holders: holdersOf(d.ownRefAt(manifest, scopeKey, key)).length };
  }

  // Holds the value at `key` before an agent's write changes it (`edited`): { held } (false when too big to keep). An added
  // object holds nothing.
  function holdEdit(ctx, key, had, { changeId, by, days, tz = null }) {
    return Boolean(d.moduleHolds.holdKeyed(ctx.manifest.id, changeId, { scopeKey: ctx.scopeKey, key, kind: 'edited', items: [{ key, value: had.value, version: had.version, updatedAt: had.updatedAt, by: had.by }], by, tz, days }));
  }

  // Why the change `c` can't be undone now, as a key of UNDO_WHY, or null. `hold` is its keyed hold (or null). An add or an
  // edit is asked as the group it was made in (undoGroupProblem); this answers for one change alone.
  function undoProblem(c, hold) {
    if (c.undoneAt) return 'undone';
    const found = d.enabledModule(c.object.module);
    if (!found) return 'gone';
    const scopeKey = `space:${c.space}`;
    const now = d.moduleData.get(c.object.module, scopeKey, keyOfChange(c));
    if (c.change === 'added') {
      if (!now) return 'gone';
      return now.version === c.versionAfter ? null : 'changed';
    }
    if (c.change === 'edited') {
      if (!c.held) return 'large';
      if (!hold) return 'old';
      if (!now) return 'gone';
      return now.version === c.versionAfter ? null : 'changed';
    }
    if (c.change === 'deleted') {
      if (!c.held) return 'large';
      if (!hold) return 'old';
      return hold.items.some((item) => d.moduleData.get(c.object.module, scopeKey, item.key)) ? 'taken' : null;
    }
    return 'gone';
  }

  // One request's adds, edits and removals of its own parts (server/agent-records.js groupOf, oldest first), by stored key: the
  // first change of each key (what was there before the request) and the last (what the request left there).
  function keysOfGroup(group) {
    const byKey = new Map();
    for (const c of group) {
      const key = keyOfChange(c);
      const e = byKey.get(key);
      if (e) e.last = c;
      else byKey.set(key, { key, first: c, last: c, part: Boolean(c.part) });
    }
    return [...byKey.values()];
  }

  // Whether every change of `group` is of a part its kind says the page applies itself (object-parts.js handedOverPart), in a module
  // that ships with the server: such a request is not undone (UNDO_WHY.handedOver), however its handler answered. One ordinary write
  // in the request keeps the Undo, so a handler can't hide an Undo by adding a hand-over key beside it.
  const handedOverGroup = (found, group) => Boolean(found.entry) && found.entry.source === 'bundled' && group.every((c) => Boolean(c.part) && c.change !== 'deleted' && handedOverPart(found.manifest, c.part));

  // Whether the object is open now, as its kind says (`openWhile`, module.js cleanManifest) in a module that ships with the server: a key of the
  // module's data under the prefix whose value has an `at` within freshMs. Nothing is written to find out.
  function openNow(found, object, scopeKey) {
    if (!found.entry || found.entry.source !== 'bundled' || !found.manifest.refs) return false;
    const kind = found.manifest.refs.produces.find((p) => p.kind === object.kind);
    if (!kind || !kind.openWhile || typeof object.id !== 'string') return false;
    const prefix = kind.openWhile.prefix.replace('{id}', object.id);
    const now = Date.now();
    return d.moduleData.list(object.module, scopeKey, prefix).some((item) => {
      const at = item.value && typeof item.value === 'object' ? Date.parse(item.value.at) : NaN;
      return Number.isFinite(at) && now - at < kind.openWhile.freshMs && at - now < kind.openWhile.freshMs;
    });
  }

  // The sentence for a problem of a group (UNDO_WHY[problem]); `open` names the kind as the module shows it ("document").
  function undoWhy(problem, group) {
    const sentence = UNDO_WHY[problem];
    if (problem !== 'open') return sentence;
    const found = group && group[0] ? d.enabledModule(group[0].object.module) : null;
    const kind = found && found.manifest.refs ? found.manifest.refs.produces.find((p) => p.kind === group[0].object.kind) : null;
    return sentence.replace('{kind}', String((kind && kind.name) || group[0].object.kind).toLowerCase());
  }

  // Why one request's adds and edits (`group`, oldest first; one change alone is a group of one) can't be undone now, as a key
  // of UNDO_WHY, or null. All or nothing: every key it changed must still be held (an edit's earlier value), and every key it
  // wrote must still be as it left it. An object it made whose parts someone wrote since is changed since too: the Undo would
  // leave those parts without their object.
  function undoGroupProblem(group) {
    if (!group.length) return 'gone';
    if (group.length === 1 && group[0].change !== 'added' && group[0].change !== 'edited' && !(group[0].change === 'deleted' && group[0].part)) {
      const c = group[0];
      return undoProblem(c, c.change === 'deleted' ? d.moduleHolds.readKeyed(c.object.module, c.id) : null);
    }
    if (group.some((c) => c.undoneAt)) return 'undone';
    const module = group[0].object.module;
    const found = d.enabledModule(module);
    if (!found) return 'gone';
    if (handedOverGroup(found, group)) return 'handedOver';
    const scopeKey = `space:${group[0].space}`;
    if (openNow(found, group[0].object, scopeKey)) return 'open';
    const entries = keysOfGroup(group);
    // What was there before the request must still be held: an edit's earlier value, a removed part's.
    for (const e of entries) {
      if (e.first.change === 'added') continue;
      if (!e.first.held) return 'large';
      if (!d.moduleHolds.readKeyed(module, e.first.id)) return 'old';
    }
    for (const e of entries) {
      const now = d.moduleData.get(module, scopeKey, e.key);
      // A part the request removed must still be away: something there now is someone else's.
      if (e.last.change === 'deleted') { if (now) return 'taken'; continue; }
      if (!now) return 'gone';
      if (now.version !== e.last.versionAfter) return 'changed';
    }
    const made = entries.filter((e) => !e.part && e.first.change === 'added');
    if (made.length && hasParts(found.manifest)) {
      const all = d.moduleData.list(module, scopeKey);
      const keys = all.map((item) => item.key);
      const wrote = new Set(entries.map((e) => e.key));
      for (const e of made) {
        const parts = new Set(partKeysOf(found.manifest, e.key, keys));
        if (all.some((item) => parts.has(item.key) && !wrote.has(item.key) && Date.parse(item.updatedAt) >= e.first.at)) return 'changed';
      }
    }
    return null;
  }

  // Undoes one request's adds, edits and removals of its own parts (`group`, as undoGroupProblem) as ctx's person: each edited
  // key gets its earlier value back, each removed part comes back as it was, each added key goes (its parts first, the object's
  // record last; only the keys the request wrote, so parts that were there before stay). A key the request added and then
  // removed is left away. Every write and delete is asked first, as the person (the module's guards, hidden fields, a pulled
  // plan, a copy), so a refusal changes nothing; a write that still fails (a store error) puts back what this Undo had done,
  // and the error is thrown. Answers null when done, or a refusal { status, error }.
  function undoGroup(ctx, group, { tz = null } = {}) {
    const why = undoGroupProblem(group);
    if (why) return { status: 409, error: undoWhy(why, group) };
    const id = ctx.manifest.id;
    const entries = keysOfGroup(group);
    const heldOf = (e) => d.moduleHolds.readKeyed(id, e.first.id).items[0];
    const backs = entries.filter((e) => e.first.change === 'edited' && e.last.change !== 'deleted').map((e) => ({ ...e, value: heldOf(e).value }));
    // A part the request removed comes back: from its own hold, or (edited first in the same request) from the edit's.
    const returns = entries.filter((e) => e.first.change !== 'added' && e.last.change === 'deleted').map((e) => ({ ...e, item: heldOf(e) }));
    const gone = entries.filter((e) => e.first.change === 'added' && e.last.change !== 'deleted').sort((a, b) => Number(b.part) - Number(a.part));
    for (const e of [...backs, ...returns.map((r) => ({ ...r, value: r.item.value }))]) {
      const refused = d.putRefusal(ctx, e.key, e.value, { tz });
      if (refused) return { status: refused.status, error: refused.error };
    }
    for (const e of gone) {
      const refused = removeRefusal(ctx, e.key);
      if (refused) return { status: refused.status, error: refused.error };
    }
    const done = [];
    try {
      for (const e of returns) {
        const item = { key: e.key, value: e.item.value, version: e.item.version, updatedAt: e.item.updatedAt, by: e.item.by };
        const result = d.moduleData.restoreMany(id, ctx.scopeKey, [item], { by: ctx.by });
        if (result.taken.length) throw Object.assign(new Error(UNDO_WHY.taken), { refusal: { status: 409, error: UNDO_WHY.taken } });
        done.push({ key: e.key, back: true, value: e.item.value });
        d.objectSync.afterWrite({ module: id, scopeKey: ctx.scopeKey, key: e.key, before: null, after: e.item.value, by: ctx.by, tz });
      }
      for (const e of backs) {
        const had = d.moduleData.get(id, ctx.scopeKey, e.key);
        const out = d.putModuleValue(ctx, e.key, e.value, { expected: e.last.versionAfter, tz });
        if (out.error) throw Object.assign(new Error(out.error), { refusal: { status: out.status, error: out.error } });
        done.push({ key: e.key, had, item: out.item });
      }
      for (const e of gone) {
        const keys = d.moduleData.list(id, ctx.scopeKey);
        const out = removeObject(ctx, e.key, { expected: e.last.versionAfter, tz, withParts: false });
        if (out.error) throw Object.assign(new Error(out.error), { refusal: { status: out.status, error: out.error } });
        const went = new Set([e.key, ...out.children]);
        done.push({ key: e.key, had: null, took: keys.filter((item) => went.has(item.key)) });
      }
    } catch (err) {
      putBackUndo(ctx, done, tz);
      if (err.refusal) return err.refusal;
      throw err;
    }
    for (const c of group) if (c.change === 'edited' || c.change === 'deleted') d.moduleHolds.dropKeyed(id, c.id);
    return null;
  }

  // What an Undo that failed part way had done is put back, newest first, and other modules hear of it. Best effort: what
  // can't be put back is said in the log.
  function putBackUndo(ctx, done, tz) {
    const id = ctx.manifest.id;
    for (const x of [...done].reverse()) {
      try {
        if (x.back) {
          d.moduleData.remove(id, ctx.scopeKey, x.key, { by: ctx.by });
          d.objectSync.afterWrite({ module: id, scopeKey: ctx.scopeKey, key: x.key, before: x.value, after: null, by: ctx.by, tz });
        } else if (x.took) {
          d.moduleData.restoreMany(id, ctx.scopeKey, x.took, { by: ctx.by });
          for (const item of x.took) d.objectSync.afterWrite({ module: id, scopeKey: ctx.scopeKey, key: item.key, before: null, after: item.value, by: ctx.by, tz });
        } else if (x.had) {
          const back = d.moduleData.put(id, ctx.scopeKey, x.key, x.had.value, { by: ctx.by });
          d.objectSync.afterWrite({ module: id, scopeKey: ctx.scopeKey, key: x.key, before: x.item.value, after: back.value, by: ctx.by, tz });
        }
      } catch (err) {
        console.error(`${id}: an Undo that failed part way could not put back ${x.key}: ${err.message}`);
      }
    }
  }

  // Undoes the object change `c` as ctx's person (moduleAccessAt for the change's module in its space, 'own'). Answers
  // null when done, or a refusal { status, error }. The person must be able to make that change themselves: the module's
  // write permission (ctx), and its guards for the write or the delete, as them. An add or an edit is undone as a group of
  // one (undoGroup).
  function undoChange(ctx, c, { tz = null } = {}) {
    if (c.change === 'added' || c.change === 'edited') return undoGroup(ctx, [c], { tz });
    const id = c.object.module;
    const hold = d.moduleHolds.readKeyed(id, c.id);
    const why = undoProblem(c, hold);
    if (why) return { status: 409, error: UNDO_WHY[why] };
    // A delete: the person must be one who could have made that change, so one the module's guards would let delete the
    // object as it was (an owner or the admin puts back someone else's object, which they could not create in that name).
    const guards = d.guardsAt(ctx);
    if (guards && hold.items.length) {
      const refused = d.moduleGuards.checkDelete(guards, { key: hold.items[0].key, before: hold.items[0].value, who: d.guardWho(ctx), read: d.storedValue(ctx) });
      if (refused) return { status: refused.status, error: refused.error };
    }
    const result = d.moduleData.restoreMany(id, ctx.scopeKey, hold.items, { by: ctx.by });
    if (result.taken.length) return { status: 409, error: UNDO_WHY.taken };
    // Other modules hear it is back: a Calendar copy is made again (object-sync), as after a Clear's Undo.
    for (const item of hold.items) {
      try { d.objectSync.afterWrite({ module: id, scopeKey: ctx.scopeKey, key: item.key, before: null, after: item.value, by: ctx.by, tz: tz || hold.tz }); } catch (err) { if (!err || err.status !== 413) throw err; }
    }
    // The holders it took or marked come back as they were, only where nothing changed them since.
    for (const h of hold.holders) {
      try {
        const now = d.moduleData.get(h.module, h.scopeKey, h.key);
        if (h.removed) {
          if (now) continue;
          d.moduleData.restoreMany(h.module, h.scopeKey, [{ key: h.key, value: h.value, version: h.version, updatedAt: h.updatedAt, by: h.by }], { by: ctx.by });
          if (Array.isArray(h.links) && h.links.length) d.moduleLinks.set({ module: h.module, kind: h.kind, id: h.id, scope: h.scopeKey === 'environment' ? 'environment' : 'space', ...(h.scopeKey.startsWith('space:') ? { space: h.scopeKey.slice(6) } : {}) }, h.links, ctx.by);
        } else if (now && now.version === h.version + 1) {
          d.moduleData.put(h.module, h.scopeKey, h.key, h.value, { expected: now.version, by: ctx.by });
        }
      } catch (err) {
        if (!err || !err.status) throw err; // a holder that can't be written back stays as it is
      }
    }
    d.moduleHolds.dropKeyed(id, c.id);
    return null;
  }

  // A keyed hold whose time is over (server/module-holds.js onKeyedExpire): the files only it kept go, unless a value stored
  // there names one now.
  function finishKeyed(hold) {
    if (!hold.files || !hold.files.length) return;
    const stored = d.moduleData.list(hold.module, hold.scopeKey).map((item) => item.value);
    for (const fid of hold.files) {
      if (d.moduleGuards.namesFile(stored, fid)) continue;
      if (d.moduleHolds.keyedHoldsFile(hold.module, hold.scopeKey, fid)) continue;
      try { d.moduleUploads.remove(hold.module, hold.scopeKey, fid); } catch (err) { console.error(`A deleted object's file could not be removed: ${err.message}`); }
    }
  }

  return { removeObject, removeRefusal, goesWith, holdEdit, undoProblem, undoGroupProblem, undoWhy, handedOverGroup, undoChange, undoGroup, finishKeyed, holdersOf };
}

module.exports = { createDeletePath, UNDO_WHY, keyOfChange };
