'use strict';
// The eight named colours (the theme's --tint-* tokens, public/sdk/system.css; documentation/designsystem/design-theme.md,
// "Tints"). The one list on the server: a module's `color` (server/modules.js), a place's colour and a space's `tone` are
// each one of these names, never a fixed colour.
const TINTS = Object.freeze(['gold', 'blue', 'green', 'teal', 'purple', 'red', 'orange', 'pink']);

const isTint = (value) => typeof value === 'string' && TINTS.includes(value);

// A space's colour, `tone` (the floating-cards left nav, Thomas, 2026-12-21): the one an owner chose, else one of the eight
// worked out from its id (FNV-1a, the hash the SDK's personTint uses), so a space with none stored always reads the same.
function spaceTone(space) {
  if (!space) return null;
  if (isTint(space.tone)) return space.tone;
  const s = String(space.id || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return TINTS[h % TINTS.length];
}

module.exports = { TINTS, isTint, spaceTone };
