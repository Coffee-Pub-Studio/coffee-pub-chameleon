// The AI apps a person connects by signing in (plan-connect-ai.md): the one list of their names, links and steps, for the rows on
// Profile > Connections and for "Which app?" in Add agent (agent-add.js draws both). An app that changes its pages is changed here, once.
// Plain data and no imports, so a node check can read it.
//
// Where the steps come from (the makers' help pages, read 2027-01-01):
//   Claude   claude.com/docs/connectors/building/directory-vs-custom ("Custom connector install link"), and Claude's help on custom
//            connectors: reached from Claude's own servers, on port 443 only; one connector on a free account; an owner adds it on a Team
//            or Enterprise plan.
//   Codex    learn.chatgpt.com/docs/extend/mcp: the settings steps and the two commands. Thomas connected one on 2027-01-01, and found that
//            a chat in ChatGPT can't be connected, only Codex: so there is no ChatGPT here, and Codex's words say whose account it takes.

// Claude's own Add custom connector form with the name and the address filled in. The person still checks it and adds it there.
export const claudeLink = (environment, address) => `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(environment)}&connectorUrl=${encodeURIComponent(address)}`;

// `internet`: the app connects from its maker's servers, so the address must be one they can reach.
// `steps({ address, environment })`: each is { text, open: [label, href], copy: [label, value] }, `open` and `copy` if it has them. The
// steps every app ends with (Allow, and what to ask) are agent-add.js's.
// `more` is the other way, closed until opened: { summary, copies: [[label, value]] }. `hint` is what their account with the app must be or allow.
export const APPS = [
  {
    id: 'claude', name: 'Claude', sub: 'Opens Claude with the form filled in', internet: true,
    steps: ({ address, environment }) => [
      { text: 'Open Claude. The name and the address are filled in.', open: ['Open Claude', claudeLink(environment, address)] },
      { text: 'In Claude, check the form and add it. Then press Connect.' },
    ],
    more: ({ address }) => ({ summary: 'Paste the address instead', copies: [['Address', address]] }),
    hint: 'A free Claude account can have one connector. On a Team or Enterprise plan, your Claude admin adds it first.',
  },
  {
    id: 'codex', name: 'Codex', sub: 'In Codex, with your ChatGPT account',
    steps: ({ address }) => [
      { text: 'In Codex, open Settings, then MCP servers, then Add server, and choose Streamable HTTP.' },
      { text: 'Type this in Name.', copy: ['Name', 'chameleon'] },
      { text: 'Paste this in URL.', copy: ['URL', address] },
      { text: 'Save, select Restart, then Authenticate.' },
    ],
    more: ({ address }) => ({ summary: 'Use a terminal instead', copies: [['Add it', `codex mcp add chameleon --url ${address}`], ['Sign in', 'codex mcp login chameleon']] }),
    hint: 'Use Codex with your ChatGPT account. A chat in ChatGPT can\'t connect.',
  },
  {
    id: 'other', name: 'Another app', sub: 'Anything else that takes a connector or a token',
    steps: ({ address }) => [
      { text: 'Copy this address.', copy: ['Address', address] },
      { text: 'In the app, add a connector and paste it. Leave any token empty.' },
    ],
  },
];
export const appOf = (id) => APPS.find((a) => a.id === id) || null;

// Whether an app's maker could reach this page's own address: https, on its usual port, and not a local or private name or number. It
// can't catch every such case (a public name that only answers at home), so the steps never promise that it works.
const LOCAL_NAME = /(^|\.)(localhost|local|lan|internal|intranet|home\.arpa)$/;
const privateNumber = ([a, b]) => a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
export function onInternet({ protocol, hostname, port }) {
  if (protocol !== 'https:' || (port && port !== '443')) return false;
  const host = String(hostname).toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[')) return /^\[[23]/.test(host); // a public IPv6 number starts with 2 or 3
  if (/^\d+(\.\d+){3}$/.test(host)) return !privateNumber(host.split('.').map(Number));
  return host.includes('.') && !LOCAL_NAME.test(host);
}
export const reachable = (app, at) => !app.internet || onInternet(at);
export const NEEDS_INTERNET = 'Needs a server on the internet';
