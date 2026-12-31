// Whose an agent was, kept with each record of what it did (an ask, a change, a Chat message, an activity line), so the record
// still says "Claude (Ana's agent)" once the account is deleted, for as long as the record itself lasts and whatever anyone else
// makes or deletes (documentation/plans/plan-agent-owners.md): { name, person, personName }, or { name, kind: 'setup', madeBy? }. While the
// account is there its own names are read instead (Store#agentByKey). Made by Store#whoseAgent, never from a request.
'use strict';

const KEY_RE = /^[a-z0-9]{4,16}$/;
const text = (v) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim().slice(0, 40).replace(/\p{Cs}/gu, '') : '');

// `v` as read from a file, or null when it is not one.
function cleanWhose(v) {
  const name = v && typeof v === 'object' ? text(v.name) : '';
  if (!name) return null;
  if (v.kind === 'setup') return { name, kind: 'setup', ...(typeof v.madeBy === 'string' && KEY_RE.test(v.madeBy) ? { madeBy: v.madeBy } : {}) };
  return typeof v.person === 'string' && KEY_RE.test(v.person) ? { name, person: v.person, personName: text(v.personName) || 'someone' } : { name };
}

module.exports = { cleanWhose };
