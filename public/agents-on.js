// Whether agents can work in this environment, as far as this person's page can tell: what shows Profile > Connections and the
// agents part of a space's Set up. Both switches count: the server's AGENT_TOKENS and the environment's own Agents switch.
//
// An owner and the admin read both (GET /api/settings). Nobody else is told of the environment's own switch, so for them this is
// the server's half: the sign-in server's public description is there only while AGENT_TOKENS is on. With only the environment's
// switch off they see the page, and the server's own sentence says why when they try to add one.
export async function agentsOn(api, owner) {
  try {
    if (owner) {
      const { settings } = await api('GET', '/api/settings');
      return settings.agentTokens === true && settings.agents === true;
    }
    return (await fetch('/.well-known/oauth-protected-resource', { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}
