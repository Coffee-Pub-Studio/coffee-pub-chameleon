// Whether agents can work in this environment, as far as this person's page can tell: what shows Profile > Connections and the
// agents part of a space's Set up. Both switches count: the server's AGENT_TOKENS and the environment's own Agents switch.
//
// GET /api/me says it to everyone signed in: `agentsOn` is true while the server's AGENT_TOKENS and the environment's own Agents
// switch are both on.
export async function agentsOn(api) {
  try {
    return (await api('GET', '/api/me')).agentsOn === true;
  } catch {
    return false;
  }
}

// For an owner, whose Profile says so: true while agents are off only by this environment's own switch, which they can turn on. False
// with the server's AGENT_TOKENS off, where there is nothing they can do. GET /api/settings answers owners and the admin only.
export async function agentsOffHere(api) {
  try {
    const { settings } = await api('GET', '/api/settings');
    return settings.agentTokens === true && settings.agents !== true;
  } catch {
    return false;
  }
}

// What a person whose agents an owner turned off reads where they would make or connect one (plan-agent-owners.md, decision 22): the
// same sentence the server answers with (409). `word` is brand.js's.
export const heldSentence = (word) => `${word('owner', { a: true, cap: true })} turned off an agent of yours. Only ${word('owner', { many: true })} and the admin can let you connect one again.`;

// The cap, said before the attempt (GET /api/me's agentsPerPerson): "You can have 3 agents." / "You can have 1 agent."
export const capSentence = (n) => (Number.isInteger(n) && n > 0 ? `You can have ${n} ${n === 1 ? 'agent' : 'agents'}.` : '');

// As many as one person may have: the server's own sentence, said before the attempt.
export const fullSentence = 'You have connected as many agents as you can. Delete one first.';
