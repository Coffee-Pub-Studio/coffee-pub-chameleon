// An agent's name as a person reads it (plan-agent-owners.md, decision 7): the one helper every page that names an agent uses
// (the agent's page, Manage's Users, Profile, the approval page and the review list).
//
//   agentName(agent, person?)   "Thomas's Claude (agent)" for an agent that acts for a person; "Claude (agent)" when the person's
//                               name is not known; "Claude (set-up agent)" for a set-up agent, which acts for nobody.
//
// `agent` is an account ({ displayName, kind }) or a name's parts; `person` is the person's name (a string) or their account.
// The mark comes from the kind, never from the name. The server writes the same words where it writes a name (agentNameOf).
// Text only: the result goes in through textContent.
const own = (agent) => String((agent && (agent.displayName || agent.name || agent.key)) || 'Agent');
const personWords = (person) => String((person && typeof person === 'object' ? person.displayName || person.name : person) || '').trim();

export function agentName(agent, person = '') {
  if (agent && agent.kind === 'setup') return `${own(agent)} (set-up agent)`;
  const by = personWords(person);
  return `${by ? `${by}'s ` : ''}${own(agent)} (agent)`;
}
