// A person's level in a space (documentation/plans/plan-space-roles.md) as the pages offer it: the choices of a segmented switch
// (settings-place.js, segmentedHtml) and what each level may do, in the space's own words. Shared by a person's profile
// (profile.js) and Configuration's People (space-setup.js). Only owners and the admin set a level; the server decides that on every
// write. `word` is words.js's word() inside the space, or wordsFrom(look.words) for a space the page is not in.
export const LEVELS = Object.freeze(['moderator', 'member', 'visitor']);
// What a space's "New people join as" and an approved request offer: never moderator, which an owner gives one person.
export const JOIN_LEVELS = Object.freeze(['member', 'visitor']);

// [[level, its word]], for segmentedHtml's `choices`.
export const levelChoices = (word, levels = LEVELS) => levels.map((level) => [level, word(level, { cap: true })]);

// One or two short sentences on what someone at `level` may do.
export function levelSays(word, level) {
  const many = word(level, { many: true, cap: true });
  const space = word('space');
  if (level === 'visitor') return `${many} can look, chat, join the call and comment. They can't change the ${space}.`;
  if (level === 'moderator') return `${many} can change the ${space} and help run it.`;
  return `${many} can change what's in the ${space}.`;
}

// Each person's level in one space, { <key>: level }, from the accounts an owner reads (GET /api/users): none for an agent, and none
// for an owner or the admin, who can do everything everywhere. Someone not in the space starts as a member.
export function levelsOf(users = [], spaceId = '') {
  return Object.fromEntries(users.filter((u) => u.agent !== true && !['owner', 'admin'].includes(u.role)).map((u) => [u.key, u.spaces?.[spaceId]?.level || 'member']));
}
