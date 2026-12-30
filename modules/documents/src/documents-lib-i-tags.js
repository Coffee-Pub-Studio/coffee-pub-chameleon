
// ---- tags on a record: ids from the space's shared tags (no page, no host) ---------------------------------------------------
//
//   tags:<id>   { id:<record id>, type:'tags', tags:[tag id, ...], by, at }
// The tags are kept apart from the small text record, so a tag change and a text save never write the same key: neither can
// answer the other with a 409 or write the other's change away. Only ids are stored (never a name); the names and colours live in
// the space's tag list. What an id may be, the 8 to a record, a change to a list and its saving, the counts and the filter are the SDK's (host.tags on the
// page, ctx.util.tags in an action), handed in where a rule here needs one.
const dlTagsKey = (id) => `tags:${id}`;
// The tags record, or null. `clean` is the SDK's: a list of ids -> the ones of the right shape, at most 8.
function dlCleanTags(v, id, clean) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || v.type !== 'tags' || v.id !== id) return null;
  return { id, type: 'tags', tags: clean(v.tags), by: dlUserKey(v.by) || '', at: dlTime(v.at) || '' };
}
// The record to store for these ids. Saving it, so that two people's tags both stay, is the SDK's (host.tags.commit); an action answers it as its write.
const dlTagsRecord = (id, ids, me, now) => ({ id, type: 'tags', tags: ids, by: me, at: now });
