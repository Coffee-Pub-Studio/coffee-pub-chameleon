// An agent's name as a person reads it, the one place the pages write it (documentation/plans/plan-agent-owners.md, "The name"; the
// server's own is agentLabel in server/index.js, which says it the same way): "Claude (Thomas's agent)" for an ordinary agent, from
// the name its person has now, and "Claude (Thomas's set-up agent)" for the set-up kind, from who made it. A small file of its own, so Chat, a space's Set up
// and the approval page read it without the agent's whole page (agent-page.js).
//
// `agent` is what the server gives: { displayName, key, kind, onBehalfOf: { key, name } }, a set-up agent's `madeBy`
// { key, name } in place of the last. Plain text, for textContent (or escaped).
// Where nothing says whose it is, the mark is "agent" or "set-up agent", as the server's is. The mark never comes from the name.

const NAME_MAX = 40;

// The mark alone: "Thomas's agent", "Thomas's set-up agent", "set-up agent" or "agent". Chat's chip after an agent's name.
export function agentMark(agent) {
  if (agent && agent.kind === 'setup') return agent.madeBy && agent.madeBy.name ? `${agent.madeBy.name}'s set-up agent` : 'set-up agent';
  const person = agent && agent.onBehalfOf && agent.onBehalfOf.name;
  return person ? `${person}'s agent` : 'agent';
}

// The name and the mark: "Claude (Thomas's agent)".
export const agentName = (agent) => `${String((agent && (agent.displayName || agent.key)) || 'Agent')} (${agentMark(agent)})`;

// The typed name as the server will store it for a person who has agents of these names (`taken`): the next free number is added to a
// name they already have, "Claude 2" (freeAgentName in server/store.js, which decides; this is only what a "Shows as" line says first).
export function numberedAgentName(typed, taken = []) {
  const same = (n) => String(n).normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();
  const name = String(typed).replace(/\s+/gu, ' ').trim();
  const used = new Set(taken.map(same));
  if (!used.has(same(name))) return name;
  const numbered = /^(.*\S)\s+(\d{1,3})$/u.exec(name);
  const base = numbered ? numbered[1] : name;
  for (let n = numbered ? Number(numbered[2]) + 1 : 2; ; n += 1) {
    const next = `${base.slice(0, NAME_MAX - String(n).length - 1).trim()} ${n}`;
    if (!used.has(same(next))) return next;
  }
}

// The line under a name box: the whole name as people will read it. Only the app's part is typed; the rest is the person's, and is not
// in the box. `person` is { key, name }, whose agent it is; `taken` the names of their other agents (leave out the one being renamed);
// `kind: 'setup'` for a set-up agent, whose maker `person` is, and which is not numbered.
export const showsAsText = (typed, { person = null, taken = [], kind = '' } = {}) => `Shows as ${agentName(kind === 'setup' ? { displayName: typed, kind, madeBy: person } : { displayName: numberedAgentName(typed, taken), onBehalfOf: person })}.`;
