
// ---- tags on a record: ids from the space's shared tags (no page, no host) ---------------------------------------------------
//
//   tags:<id>   { id:<record id>, type:'tags', tags:[tag id, ...], by, at }
// The tags are kept apart from the small text record, so a tag change and a text save never write the same key: neither can
// answer the other with a 409 or write the other's change away. Only ids are stored (never a name); the names and colours live in
// the space's tag list. What an id may be, the 8 to a record, a change to a list, the counts and the filter are the SDK's (host.tags on the
// page, ctx.util.tags in an action), handed in where a rule here needs one.
const dlTagsKey = (id) => `tags:${id}`;
// The tags record, or null. `clean` is the SDK's: a list of ids -> the ones of the right shape, at most 8.
function dlCleanTags(v, id, clean) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || v.type !== 'tags' || v.id !== id) return null;
  return { id, type: 'tags', tags: clean(v.tags), by: dlUserKey(v.by) || '', at: dlTime(v.at) || '' };
}
// Saves a tag change under the version read: read, apply the change to what is stored, write with that version; on a 409 (another
// person tagged first) read again and apply the same change once more, up to `tries` times. `store` is { get(key) -> { value, version } | null,
// set(key, value, { version }) }; the 409 is an error with status 409. `tags` is host.tags (its clean and apply). -> { ids, full }. Nothing here touches the text record.
async function dlTagsCommit({ store, id, delta, tags, me, now, tries = 4 }) {
  for (let n = 0; ; n += 1) {
    const cur = await store.get(dlTagsKey(id));
    const rec = cur ? dlCleanTags(cur.value, id, tags.clean) : null;
    const out = tags.apply(rec ? rec.tags : [], delta);
    const next = { id, type: 'tags', tags: out.ids, by: me, at: now };
    try {
      await store.set(dlTagsKey(id), next, { version: cur ? cur.version : 0 });
      return out;
    } catch (err) {
      if (!err || err.status !== 409 || n + 1 >= tries) throw err;
    }
  }
}
