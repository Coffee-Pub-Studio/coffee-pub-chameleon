'use strict';
// Object parts (documentation/plans/plan-agent-documents-whiteboard.md, "The contract", core 1). A module's kind
// (manifest `refs.produces`) may say `parts: ["<prefix>"]`: the stored keys `<prefix>:<object id>:<rest>` belong to that
// object. A document is `doc:<id>` and its parts `text:<id>:<chunk>`; a board is `board:<id>` and its parts
// `block:<board>:<id>`. The object is one thing to an agent's records and holds, to Undo and to the delete path, though it is
// stored under many keys. The object's own record need not be there for its parts to be (a Whiteboard space drawn before
// boards has `block:main:<id>` and no `board:main`).
//
// Pure: reads a cleaned manifest (server/modules.js cleanRefs) and keys, names nothing of the app.

const PART_PREFIX_RE = /^[a-z][a-z0-9_-]{0,23}$/;
const PARTS_MAX = 4; // part prefixes a kind may name

// The fixed start of a kind's stored key ("doc:" for "doc:{id}"), or null when its key has no {id}.
function keyHeadOf(produce) {
  const at = typeof produce?.key === 'string' ? produce.key.indexOf('{id}') : -1;
  return at < 0 ? null : produce.key.slice(0, at);
}

const producesOf = (manifest) => (manifest && manifest.refs && Array.isArray(manifest.refs.produces) ? manifest.refs.produces : []);

// Whether any kind of the module names parts.
function hasParts(manifest) {
  return producesOf(manifest).some((p) => Array.isArray(p.parts) && p.parts.length > 0);
}

// The object the stored key `key` is a part of: { produce, id, objectKey }, or null when it is not a part of any kind's
// object. A part's object id is what lies between the prefix and the next ":", and something must follow that.
function partOf(manifest, key) {
  if (typeof key !== 'string') return null;
  for (const p of producesOf(manifest)) {
    if (!Array.isArray(p.parts)) continue;
    for (const prefix of p.parts) {
      const head = `${prefix}:`;
      if (!key.startsWith(head)) continue;
      const rest = key.slice(head.length);
      const at = rest.indexOf(':');
      if (at <= 0 || at === rest.length - 1) return null;
      const id = rest.slice(0, at);
      const keyHead = keyHeadOf(p);
      if (keyHead === null) return null;
      return { produce: p, id, objectKey: `${keyHead}${id}` }; // a kind's key is "<prefix>:{id}" (cleanRefs)
    }
  }
  return null;
}

// The part keys, among `keys`, of the object stored at `objectKey` (its kind's parts under its id). [] for a kind without
// parts, or a key that is no kind's object.
function partKeysOf(manifest, objectKey, keys) {
  if (typeof objectKey !== 'string') return [];
  for (const p of producesOf(manifest)) {
    if (!Array.isArray(p.parts) || !p.parts.length) continue;
    const head = keyHeadOf(p);
    if (head === null || !objectKey.startsWith(head)) continue;
    const id = objectKey.slice(head.length);
    if (!id || id.includes(':')) continue;
    const heads = p.parts.map((prefix) => `${prefix}:${id}:`);
    return keys.filter((k) => typeof k === 'string' && heads.some((h) => k.startsWith(h) && k.length > h.length));
  }
  return [];
}

// Whether the stored key `key` is a part its kind says the page applies itself (`handedOver: ["<prefix>"]` beside `parts`: a
// document's `handover` keys, which an agent writes and the open page turns into text). The manifest, not a handler's answer,
// is what says so: a module can opt out of Undo only for a part of its own kinds that it names here, and only a bundled one may
// (server/module-check.js). Plain `partOf` rules for the key: it must be a part of an object.
function handedOverPart(manifest, key) {
  const part = partOf(manifest, key);
  if (!part || !Array.isArray(part.produce.handedOver)) return false;
  return part.produce.handedOver.includes(key.slice(0, key.indexOf(':')));
}

module.exports = { PART_PREFIX_RE, PARTS_MAX, keyHeadOf, hasParts, partOf, partKeysOf, handedOverPart };
