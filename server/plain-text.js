'use strict';

// What a template (server/templates.js) and a space's own phases (server/phase-set.js) take as a name.

// Text a person reads, on one line: no control or text-direction characters and no < or >.
// Plain text: no control characters, soft hyphen, text-direction marks or overrides, zero-width characters, < or >. A
// reaction's glyph (`glyph`) may hold the zero-width joiner (U+200D), which emoji are built from, as an environment's
// list keeps it (server/store.js cleanGlyph).
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff<>]/;
const UNSAFE_GLYPH = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff<>]/;
const plainText = (v, max, { empty = false, glyph = false } = {}) => typeof v === 'string' && (empty || v.trim().length > 0) && v.length <= max && !(glyph ? UNSAFE_GLYPH : UNSAFE_TEXT).test(v);

module.exports = { plainText };
