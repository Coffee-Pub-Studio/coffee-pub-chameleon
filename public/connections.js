// Connections (#2293): every outside service this server connects to and every feature its own settings turn on, each with what it
// gives people, whether it is set up, the names of its settings, the address to register at the other service, and the steps.
// The host console (#connections, GET /api/host/connections, the host admin) and Manage on a single install (#connections,
// GET /api/connections, its owners and admin) draw the same list with mountConnections; an environment of a hosted server has
// none. Status and steps only: nothing is entered here, and the server sends no setting's value (server/connections.js).
//
//   const connections = mountConnections(box, '/api/host/connections', { hosted: true });  await connections.load();
//
// Drawn as Service terms draws its services (.weather-terms-list, style.css): a row each, its name with a .sdk-status, one line,
// the setting names, the address (copyBlock, agent-add.js) and the steps behind More (moreHtml, settings-place.js). Text only: every value goes in through textContent.
import { api, word } from '/brand.js';
import { make, copyBlock } from '/agent-add.js';
import { moreHtml } from '/settings-place.js';

const STATES = { on: ['Set up', 'ok'], half: ['Partly set up', 'warn'], broken: ['Not working', 'danger'], off: ['Not set up', 'neutral'] };
const PROBLEMS = {
  'call-address': 'LIVEKIT_HOST must be a host name with no https://, and LIVEKIT_API_URL, if you use it, a full web address.',
  'github-two-keys': 'Set only one of ISSUES_GITHUB_APP_KEY_FILE and ISSUES_GITHUB_APP_KEY.',
  'github-key': 'The private key could not be read.',
  'github-refused': 'GitHub refused this app. Check the client ID and the private key.',
  'ai-key': 'The saved key could not be read. Enter it again.',
  'ai-module-off': 'A service is chosen, but AI Assistant is off.',
  'not-true': 'The setting must be true or false.',
  'needs-agents': 'It needs AGENT_TOKENS too.',
  'no-wall': 'The server could not shut their code off from the network, so it does not run.',
};
const RESTART = 'Recreate the app\'s container. Settings are read when it starts.';

const agreementStepsFor = (setting) => ['Put the text, plain or Markdown, in a file the app\'s container can read.',
  `Set ${setting} to the file's path in the container.`, `${RESTART} A path that cannot be read stops it from starting.`];

// What each is called and does, the label over its address, and its steps. `hosted`: on the host console.
function wordsFor(id, hosted) {
  const spaces = word('space', { many: true });
  const owners = word('owner', { many: true });
  const modules = word('module', { many: true });
  const every = hosted ? ` One app serves every ${word('environment')}.` : '';
  switch (id) {
    case 'call': return {
      name: 'Voice and video (LiveKit)', gives: `Calls in ${spaces}. Everything else works without it.`,
      steps: ['Run a LiveKit server. The compose file has one, named livekit.',
        'Make an API key and a secret, and put them in LiveKit\'s own settings, under keys.',
        'In the app\'s settings, set LIVEKIT_HOST to LiveKit\'s public host name, and LIVEKIT_API_KEY and LIVEKIT_API_SECRET to the same key and secret.', RESTART],
    };
    case 'google': return {
      name: 'Gmail (Google)', gives: `Lets ${owners} send email from a Gmail account by signing in with Google.`,
      address: 'Redirect URI to enter at Google',
      steps: ['In the Google Cloud console, make a project and turn on the Gmail API.',
        `Open Google Auth Platform and name the app.${every}`,
        'Under Data Access, add openid, userinfo.email and gmail.send.',
        'Under Clients, make a Web application, and enter the address above as an authorized redirect URI.',
        'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the client\'s ID and secret.',
        'Under Audience, press Publish app.', RESTART],
    };
    case 'github': return {
      name: 'GitHub', gives: `Lets ${spaces} follow a repository's issues and change them. Public ones can be followed without it, read only.`,
      address: 'Redirect URI and Setup URL to enter at GitHub',
      steps: [`On GitHub, open Settings, Developer settings, GitHub Apps, and make a new app.${every}`,
        'Enter the address above twice: as the Redirect URI and as the Setup URL.',
        'Under Webhook, untick Active. Under Repository permissions, set Issues to Read and write.',
        'Let any account install it, then create it.',
        'Make a client secret and a private key. Put the key\'s .pem file on the server, where the app\'s container can read it.',
        'Set ISSUES_GITHUB_APP_CLIENT_ID, ISSUES_GITHUB_APP_CLIENT_SECRET and ISSUES_GITHUB_APP_KEY_FILE, the path of that file. ISSUES_GITHUB_APP_KEY, the key\'s text, is only for a server that cannot hold the file.', RESTART],
    };
    case 'ai': return {
      name: 'AI service', gives: hosted ? `An AI service any ${word('environment')} may use.` : 'Answers, summaries and reading bookings from text.',
      none: 'Set up on a page, not by a server setting.',
      steps: hosted ? ['Open AI in this list.', 'Choose a company and save its key.'] : [`Under ${word('module', { many: true, cap: true })}, turn on AI Assistant.`, 'Open AI in this list, choose a service and save its key.'],
    };
    case 'billing': return {
      name: 'Billing', gives: `Lets a payment service change an ${word('environment')}'s plan when it is paid for or lapses.`,
      address: 'Webhook address to enter at the payment service',
      steps: ['Make a long random secret and set BILLING_SECRET to it.',
        'Have the payment service, or a small relay, send its events to the address above, signed with that secret.', RESTART],
    };
    case 'agents': return {
      name: 'Agents', gives: 'Lets people connect an AI app, such as Claude, that works here for them.',
      steps: ['Set AGENT_TOKENS to true.', RESTART, `In Manage, ${hosted ? `each ${word('environment')}'s ${word('owner')} opens` : 'open'} Agents and ${hosted ? 'turns' : 'turn'} them on.`],
    };
    case 'setup-agents': return {
      name: 'Set-up agents', gives: `Agents that make and name ${spaces}.`,
      steps: ['Set AGENT_TOKENS and AGENT_SETUP to true.', RESTART, `In Manage, ${hosted ? `each ${word('environment')}'s ${word('owner')} opens` : 'open'} Agents and ${hosted ? 'turns' : 'turn'} set-up agents on.`],
    };
    case 'uploaded-actions': return {
      name: `Agents in uploaded ${modules}`, gives: `Lets agents make changes in ${modules} you uploaded. The ones that come with the product need nothing.`,
      steps: ['Set ACTION_RUNNER_NETWORK to namespace.',
        'Copy deploy/seccomp-action-runner.json from the product\'s files to the server.',
        'In the compose file, turn on the security_opt line and point it at that copy.', RESTART],
    };
    case 'guests': return {
      name: `${word('guest', { cap: true })} door`, gives: `Lets ${spaces} open to ${word('guest', { many: true })} who have no account.`,
      steps: ['Set ENABLE_GUEST_DOOR to true.', RESTART, `Open a ${word('space')}'s Configuration and turn on ${word('guest', { many: true, cap: true })} from the sign-in page.`],
    };
    case 'agreement-terms': return {
      name: 'Terms of service', gives: 'Everyone agrees to your terms before coming in.', steps: agreementStepsFor('TERMS_FILE'),
    };
    case 'agreement-privacy': return {
      name: 'Privacy', gives: 'Everyone agrees to your privacy text before coming in.', steps: agreementStepsFor('PRIVACY_FILE'),
    };
    case 'agreement-nda': return {
      name: 'Beta NDA', gives: 'Everyone agrees to your beta NDA before coming in.', steps: agreementStepsFor('NDA_FILE'),
    };
    case 'two-step': return {
      name: 'Two-step sign-in', gives: 'Lets people add a code from an authenticator app to their password.',
      steps: ['Set ENABLE_MFA to true.', RESTART],
    };
    default: return null;
  }
}

// The names as code, with commas between.
function namesLine(names) {
  const p = make('p', 'sdk-hint', names.length === 1 ? 'Setting: ' : 'Settings: ');
  names.forEach((n, i) => p.append(i ? ', ' : '', make('code', '', n)));
  p.dataset.connectionSettings = '';
  return p;
}

function drawOne(c, hosted) {
  const w = wordsFor(c.id, hosted);
  const state = STATES[c.state];
  if (!w || !state) return null;
  const el = make('li', 'weather-terms-row');
  el.dataset.connection = c.id;
  el.dataset.state = c.state;
  const head = make('div', 'weather-terms-head');
  const status = make('span', 'sdk-status', state[0]);
  status.dataset.tone = state[1];
  head.append(make('strong', '', w.name), status);
  el.append(head, make('p', 'sdk-hint', w.gives));
  const why = c.missing.length ? `Still to set: ${c.missing.join(', ')}.` : PROBLEMS[c.problem] || '';
  if (why) { const p = make('p', 'sdk-hint', why); p.dataset.connectionWhy = ''; el.append(p); }
  el.append(c.settings.length ? namesLine(c.settings) : make('p', 'sdk-hint', w.none || ''));
  if (c.address && w.address) el.append(copyBlock(w.address, c.address));
  el.insertAdjacentHTML('beforeend', moreHtml('<ol class="agent-steps"></ol>', { label: 'How to set it up' }));
  const list = el.querySelector('.agent-steps');
  for (const s of w.steps) list.append(make('li', '', s));
  return el;
}

export function mountConnections(box, route, { hosted = false } = {}) {
  async function load() {
    let answer;
    try { answer = await api('GET', route); } catch (err) {
      const p = make('p', 'sdk-hint', err.message);
      p.setAttribute('role', 'alert');
      box.replaceChildren(p);
      return;
    }
    const open = new Set([...box.querySelectorAll('[data-connection]')].filter((el) => el.querySelector('details[open]')).map((el) => el.dataset.connection));
    const drawn = answer.connections.map((c) => drawOne(c, hosted)).filter(Boolean);
    for (const el of drawn) if (open.has(el.dataset.connection)) el.querySelector('details').open = true;
    const list = make('ul', 'weather-terms-list');
    list.append(...drawn);
    box.replaceChildren(make('span', 'sdk-hint', 'Set up means the settings are in place, not that the service was tried. They are changed on the server, in its compose file, never here.'), list);
  }
  return { load };
}
