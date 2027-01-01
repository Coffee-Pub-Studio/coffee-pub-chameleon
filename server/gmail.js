'use strict';

// An environment's email through a Gmail account its owner connects by signing in with Google (#2288), with no app password:
// OAuth's authorization code flow with PKCE, then messages sent over HTTPS with the Gmail API. The permission asked for is
// gmail.send (send only: no mail is ever read), with `openid email` to learn the account's address and nothing else.
// SMTP accounts are as they were (server/mail.js); which of the two an environment has is server/mail-settings.js.
//
// Configuration, environment variables read once at start (the host's, one Google app for every environment):
//   GOOGLE_CLIENT_ID      the Google app's client ID
//   GOOGLE_CLIENT_SECRET  its client secret; without both, connecting Gmail is not offered
//
// The sign-in, kept in memory for 15 minutes ("trips"). begin() binds a fresh `state` and PKCE verifier to the environment
// and the owner who pressed the button, and to their browser: begin() also answers a secret for a cookie on the environment's own
// host, and only its hash is kept. Google sends the browser to the one address registered with it; claim() uses the
// state up and holds the code under a new ticket, which goes only to that browser, on to the environment's own address. There
// redeem() gives the trip back once, to the same signed-in person in the same environment and the same browser, and only then is
// the code traded for a token. The account alone is not enough: a personal link signs anyone who opens it in as its owner, so a
// person could otherwise be led to connect their own Gmail to someone else's environment.
//
// The client secret, a code, a verifier and a token are never logged, answered or sent anywhere but the Google addresses below.
// Access tokens are kept in memory only; the refresh token is sealed by server/mail-settings.js.

const crypto = require('crypto');

const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const REVOKE = 'https://oauth2.googleapis.com/revoke';
const SEND = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const SCOPES = `openid email ${SEND_SCOPE}`;
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const TRIP_MS = 15 * 60 * 1000;
const MAX_TRIPS = 10; // under way in one environment; its own oldest goes first, never another environment's
const ASK_MS = 15000;
const REFRESH_BEFORE_MS = 5 * 60 * 1000;
const MAX_ACCESS = 500;

const random = () => crypto.randomBytes(32).toString('base64url');
const digest = (v) => crypto.createHash('sha256').update(v).digest('base64url');
const fault = (code) => Object.assign(new Error(code), { code });

// { clientId, clientSecret, problem } from `env`; `problem`: one line for the log (names, never a value), or ''.
function readConfig(env = process.env) {
  const val = (n) => (typeof env[n] === 'string' ? env[n].trim() : '');
  const clientId = val('GOOGLE_CLIENT_ID');
  const clientSecret = val('GOOGLE_CLIENT_SECRET');
  if (Boolean(clientId) === Boolean(clientSecret)) return { clientId, clientSecret, problem: '' };
  return { clientId: '', clientSecret: '', problem: 'Connecting Gmail needs both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. It is off.' };
}

// The account's address from the ID token of a token answer, or ''. It came straight from Google over TLS, so its claims are
// checked and its signature need not be (OpenID Connect Core 3.1.3.7).
function addressOf(idToken, clientId, nowMs) {
  let c;
  try { c = JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf8')); } catch { return ''; }
  const good = c && ISSUERS.includes(c.iss) && c.aud === clientId && typeof c.exp === 'number' && c.exp * 1000 > nowMs && c.email_verified === true;
  return good && typeof c.email === 'string' ? c.email : '';
}

// `fetchImpl` and `now` are replaced only by the checks.
function createGmail({ clientId = '', clientSecret = '', fetchImpl = (...a) => fetch(...a), now = Date.now } = {}) {
  const offered = Boolean(clientId && clientSecret);

  // One request to Google: { status, body }, `body` the JSON it answered or {}. Throws fault('EGOOGLE') when it did not answer.
  async function ask(url, { form = null, json = null, token = '' } = {}) {
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(ASK_MS),
        headers: { Accept: 'application/json', 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: form ? new URLSearchParams(form).toString() : JSON.stringify(json),
      });
      const text = await res.text();
      let body = null;
      try { body = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, body: body && typeof body === 'object' ? body : {} };
    } catch { throw fault('EGOOGLE'); } // the error's own words may quote the request
  }

  // --- the sign-in ----------------------------------------------------------------------------------------------------------
  const byState = new Map(); // state -> trip
  const byTicket = new Map(); // ticket -> trip, its code held
  const sweep = () => {
    for (const map of [byState, byTicket]) for (const [k, t] of map) if (t.ends <= now()) map.delete(k);
  };

  // For `person` of environment `slug`: { url, browser }, Google's address to sign in at and the secret for their browser's
  // cookie. An earlier sign-in of theirs ends.
  function begin({ slug, person, sender, site, redirectUri }) {
    for (const map of [byState, byTicket]) for (const [k, t] of map) if (t.slug === slug && t.person === person) map.delete(k);
    sweep();
    const mine = [byState, byTicket].flatMap((map) => [...map].filter(([, t]) => t.slug === slug).map(([k, t]) => ({ map, k, ends: t.ends }))).sort((a, b) => a.ends - b.ends);
    for (const { map, k } of mine.slice(0, Math.max(0, mine.length + 1 - MAX_TRIPS))) map.delete(k);
    const state = random();
    const verifier = random();
    const browser = random();
    byState.set(state, { slug, person, browser: digest(browser), sender, site, redirectUri, verifier, code: '', ends: now() + TRIP_MS });
    const u = new URL(AUTHORIZE);
    for (const [k, v] of Object.entries({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES, state,
      code_challenge: digest(verifier), code_challenge_method: 'S256',
      access_type: 'offline', prompt: 'select_account consent', // a refresh token every time, and the account is always asked for
    })) u.searchParams.set(k, v);
    return { url: u.href, browser };
  }

  // Back from Google with `state`, which is used up: { slug, person, ticket }, or null when unknown, used or ended. `ticket` is
  // '' when there is no `code` (the person, or Google, said no).
  function claim(state, code) {
    sweep();
    const trip = byState.get(state);
    byState.delete(state);
    if (!trip) return null;
    const ticket = code ? random() : '';
    if (ticket) byTicket.set(ticket, { ...trip, code });
    return { slug: trip.slug, person: trip.person, ticket };
  }

  // The trip under `ticket`, once, for the person, environment and browser (its cookie's secret) that began it; else null. The
  // ticket is used up whoever brings it.
  function redeem(ticket, { slug, person, browser }) {
    sweep();
    const trip = byTicket.get(ticket);
    byTicket.delete(ticket);
    return trip && trip.slug === slug && trip.person === person && trip.browser === digest(String(browser || '')) ? trip : null;
  }

  // Trades a trip's code: { address, refreshToken }, or { why }: 'scope' (sending was not allowed on Google's page) or 'failed'.
  // What came back is dropped, never revoked, when it is no use: revoking ends every token of that Google account with this
  // app, another environment's working one too.
  async function complete(trip) {
    let got;
    try { got = await ask(TOKEN, { form: { grant_type: 'authorization_code', code: trip.code, client_id: clientId, client_secret: clientSecret, redirect_uri: trip.redirectUri, code_verifier: trip.verifier } }); } catch { return { why: 'failed' }; }
    const b = got.body;
    if (got.status !== 200) return { why: 'failed' };
    if (!String(b.scope || '').split(' ').includes(SEND_SCOPE)) return { why: 'scope' };
    const address = addressOf(b.id_token, clientId, now());
    if (!address || typeof b.refresh_token !== 'string' || !b.refresh_token) return { why: 'failed' };
    return { address, refreshToken: b.refresh_token };
  }

  // Ends the connection at Google: true when Google confirmed it, or no longer knows the token.
  async function revoke(refreshToken) {
    access.delete(digest(refreshToken));
    try {
      const r = await ask(REVOKE, { form: { token: refreshToken } });
      return r.status === 200 || (r.status === 400 && r.body.error === 'invalid_token');
    } catch { return false; }
  }

  // --- sending --------------------------------------------------------------------------------------------------------------
  const access = new Map(); // a refresh token's hash -> { token, ends }

  // An access token. Throws EGMAILENDED (Google no longer takes the refresh token: revoked, run out, or another app's),
  // EGOOGLEAPP (this server's Google app is refused) or EGOOGLE (anything else: tried again later).
  async function accessToken(refreshToken) {
    const key = digest(refreshToken);
    const have = access.get(key);
    if (have && now() < have.ends - REFRESH_BEFORE_MS) return have.token;
    const { status, body } = await ask(TOKEN, { form: { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret } });
    if (status === 200 && typeof body.access_token === 'string' && body.access_token) {
      access.set(key, { token: body.access_token, ends: now() + (Number(body.expires_in) || 0) * 1000 });
      if (access.size > MAX_ACCESS) access.delete(access.keys().next().value);
      return body.access_token;
    }
    if (['invalid_grant', 'unauthorized_client'].includes(body.error)) throw fault('EGMAILENDED');
    throw fault(['invalid_client', 'deleted_client'].includes(body.error) ? 'EGOOGLEAPP' : 'EGOOGLE');
  }

  // What server/mail.js sends with: sendMail(message), the message as buildMessage makes it.
  const transport = (refreshToken) => ({
    async sendMail(message) {
      const MailComposer = require('nodemailer/lib/mail-composer'); // loaded only when a message goes
      const raw = (await new MailComposer(message).compile().build()).toString('base64url');
      for (let again = false; ; again = true) {
        const { status, body } = await ask(SEND, { json: { raw }, token: await accessToken(refreshToken) });
        if (status === 200) return;
        if (status === 401) {
          access.delete(digest(refreshToken)); // refused early: a new one, once; a revoked connection is said so there
          if (!again) continue;
        }
        const said = JSON.stringify(body.error || '');
        if (status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(said)) throw fault('EGOOGLEAPP'); // the Gmail API is not turned on
        if (status === 403 && /insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(said)) throw fault('EGMAILENDED');
        throw fault('EGOOGLE');
      }
    },
  });

  return { offered, begin, claim, redeem, complete, revoke, transport };
}

module.exports = { createGmail, readConfig, TRIP_MS, MAX_TRIPS, SEND_SCOPE };
