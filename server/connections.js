'use strict';

// What this server is connected to, for the person who runs it (#2293): each outside service, and each feature, that the
// server's own settings (environment variables) turn on, and whether it is set up. STATUS ONLY (Thomas, 2027-01-01): nothing can be
// entered here, and no setting's value is ever answered. Every string in the answer is written in this file but two: the
// addresses to enter at Google, GitHub or a payment service, which are this server's own public ones and are handed in.
//
//   connectionsView({ env, hosted, facts, addresses }) ->
//     { connections: [{ id, state, settings: [name], missing: [words], problem, address }] }
//
//   state     'on'      every setting is there and the server took them
//             'half'    some of it is there: `missing` names the settings that are not, or `problem` says what stops it
//             'broken'  all of it is there and does not work (`problem`)
//             'off'     none of it is there
//   problem   a code the page has a sentence for (public/connections.js), or ''
//   address   the one to register at the other service, or ''
//
// `facts` is what the server worked out at its start and is running with, so a state says what the server does, never only
// what the environment looks like: { call, callAddressOk, google, github: { configured, state }, agents, setupAgents,
// runner: { mode, uploadedMayRun }, ai: '' | 'on' | 'off' | 'module-off' | 'key-unreadable', guestDoor, agreements: the ids of the texts
// it asks people to agree to (server/agreements.js DOCS), mfa, billing }.
// The words (names, what each turns on, the steps) are the page's. Look, limits and folders are not here: nothing is off for
// want of them (documentation/userguides/userguide-settings-reference.md has every setting).

const { DOCS } = require('./agreements');

const GITHUB_KEYS = ['ISSUES_GITHUB_APP_KEY_FILE', 'ISSUES_GITHUB_APP_KEY'];

function connectionsView({ env, hosted, facts, addresses = {} }) {
  const has = (name) => typeof env[name] === 'string' && env[name].trim() !== '';
  // `needs`: each a setting, or a list of which one is enough.
  const missingOf = (needs) => needs.map((n) => [].concat(n)).filter((any) => !any.some(has)).map((any) => any.join(' or '));
  const entry = (id, settings, { on, needs = [], problem = '', broken = false, address = '' }) => {
    const missing = on ? [] : missingOf(needs);
    const some = settings.some(has);
    const state = on ? 'on' : !some ? 'off' : broken && !missing.length ? 'broken' : 'half';
    return { id, state, settings, missing: state === 'half' ? missing : [], problem: state === 'half' || state === 'broken' ? (missing.length ? '' : problem) : '', address };
  };
  // A feature with one switch: 'true' turns it on, 'false' or nothing leaves it off, and anything else is a mistake to point out.
  const flag = (id, name, on, problem = '') => {
    const said = has(name) && env[name].trim() !== 'false';
    return { id, state: on ? 'on' : said ? 'half' : 'off', settings: [name], missing: [], problem: on || !said ? '' : problem || 'not-true', address: '' };
  };

  const callNeeds = ['LIVEKIT_HOST', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'];
  const github = facts.github;
  const out = [
    entry('call', callNeeds, { on: facts.call && has('LIVEKIT_HOST') && facts.callAddressOk, needs: callNeeds, problem: 'call-address' }),
    entry('google', ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], { on: facts.google, needs: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], address: addresses.google }),
    entry('github', ['ISSUES_GITHUB_APP_CLIENT_ID', 'ISSUES_GITHUB_APP_CLIENT_SECRET', ...GITHUB_KEYS], {
      on: github.configured && github.state !== 'broken',
      needs: ['ISSUES_GITHUB_APP_CLIENT_ID', 'ISSUES_GITHUB_APP_CLIENT_SECRET', GITHUB_KEYS],
      problem: GITHUB_KEYS.every(has) ? 'github-two-keys' : github.configured ? 'github-refused' : 'github-key',
      broken: !GITHUB_KEYS.every(has),
      address: addresses.github,
    }),
    // AI is set on a page, not by a setting; listed because a person looks for it here.
    { id: 'ai', state: { on: 'on', off: 'off', 'module-off': 'half', 'key-unreadable': 'broken' }[facts.ai] || 'off', settings: [], missing: [], problem: { 'module-off': 'ai-module-off', 'key-unreadable': 'ai-key' }[facts.ai] || '', address: '' },
    ...(hosted ? [entry('billing', ['BILLING_SECRET'], { on: facts.billing, address: addresses.billing })] : []),
    flag('agents', 'AGENT_TOKENS', facts.agents),
    flag('setup-agents', 'AGENT_SETUP', facts.setupAgents, has('AGENT_SETUP') && env.AGENT_SETUP.trim() === 'true' ? 'needs-agents' : ''),
    { id: 'uploaded-actions', state: facts.runner.uploadedMayRun ? 'on' : facts.runner.mode === 'namespace' ? 'half' : 'off', settings: ['ACTION_RUNNER_NETWORK'], missing: [], problem: !facts.runner.uploadedMayRun && facts.runner.mode === 'namespace' ? 'no-wall' : '', address: '' },
    ...(hosted ? [] : [flag('guests', 'ENABLE_GUEST_DOOR', facts.guestDoor)]), // on a hosted server each environment has its own switch in the console
    // One each, on or off: a text that is set and cannot be used stops the start, so none is ever half there.
    ...DOCS.map((d) => ({ id: `agreement-${d.id}`, state: facts.agreements.includes(d.id) ? 'on' : 'off', settings: [d.variable], missing: [], problem: '', address: '' })),
    { id: 'two-step', state: facts.mfa ? 'on' : 'off', settings: ['ENABLE_MFA'], missing: [], problem: '', address: '' },
  ];
  return { connections: out.map((c) => ({ ...c, address: c.address || '' })) };
}

module.exports = { connectionsView };
