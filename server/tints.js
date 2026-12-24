'use strict';
// The eight named colours (the theme's --tint-* tokens, public/sdk/system.css; documentation/designsystem/design-theme.md,
// "Tints"). The one list on the server: a module's `color` (server/modules.js) and a place's colour are one of these names, never a
// fixed colour. A space's `tone` is a colour itself, '#rrggbb' (plan-left-nav-cards.md, "Any colour for a project"); the eight give
// it a default and are its quick picks.
const { TONES, TONE_AUTO } = require('../public/theme-colour');

const TINTS = Object.freeze([...TONES]);

const isTint = (value) => typeof value === 'string' && TINTS.includes(value);

// A colour a person picked, strictly '#rrggbb' in either case, as it is stored (lower case); null for anything else. The one rule for
// a space's `tone` and a tag's colour (server/tags.js).
const pickedColor = (value) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null);

// The eight as the colours one mode of a theme draws ('light' or 'dark'; `set` role name -> #rrggbb): the theme's own `tone-<name>`,
// else what the stylesheet has for that mode. In the order of TINTS.
const tonesOf = (set, mode) => TINTS.map((name) => pickedColor(set?.[`tone-${name}`]) || TONE_AUTO[mode === 'dark' ? 'dark' : 'light'][name]);

// A space's colour, `tone` (Thomas, 2026-12-23: any colour): the one chosen, else one of the eight worked out from its id (FNV-1a, the
// hash the SDK's personTint uses), so a space with none stored always reads the same. `eight` is the environment's theme's
// (store.spaceTones()); without it, the stylesheet's light ones.
function spaceTone(space, eight = tonesOf(null, 'light')) {
  if (!space) return null;
  const chosen = pickedColor(space.tone);
  if (chosen) return chosen;
  const s = String(space.id || '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return eight[h % eight.length];
}

module.exports = { TINTS, isTint, pickedColor, tonesOf, spaceTone };
