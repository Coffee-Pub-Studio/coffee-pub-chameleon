/*
 * A fake Google for tools/check-gmail.mjs: its sign-in page (press), token, revoke and Gmail send addresses, as strict as
 * Google is where it matters: the client's id and secret, the exact redirect address, each code once, the PKCE verifier against
 * the challenge, a refresh token only for access_type=offline, and a revoke that ends every token of that Google account. Any
 * other address answers 404. `fetchImpl` is for the pieces; listen() serves a real server through tools/lib/google-fixture.cjs.
 */
import crypto from 'node:crypto';
import http from 'node:http';

export function googleFake({ clientId, clientSecret, redirectUris = [], now = Date.now }) {
  const g = {
    redirectUris, account: 'pub@gmail.com', verified: true, scopes: null, claims: {}, // what the person signs in as and ticks
    down: false, sendAnswer: null, tokenAnswer: null, // told to fail: an answer { status, body } in place of its own
    codes: new Map(), refresh: new Map(), access: new Map(), // code -> ..., refresh token -> account, access token -> account
    sent: [], asked: [], revoked: [], secrets: [], // every secret it gave out, to look for where it must not be
  };
  const fresh = (kind) => { const v = `${kind}.${crypto.randomBytes(12).toString('hex')}`; g.secrets.push(v); return v; };
  const answer = (status, body) => ({ status, body });

  // The person presses Allow on the page at `address`: where Google sends their browser back to. `deny`: they say no.
  g.press = (address, { deny = false } = {}) => {
    const u = new URL(address);
    const q = Object.fromEntries(u.searchParams);
    if (u.origin + u.pathname !== 'https://accounts.google.com/o/oauth2/v2/auth') throw new Error(`not Google's page: ${address}`);
    if (q.client_id !== clientId || q.response_type !== 'code' || !g.redirectUris.includes(q.redirect_uri)) throw new Error(`redirect_uri_mismatch or invalid_client: ${address}`);
    const back = new URL(q.redirect_uri);
    back.searchParams.set('state', q.state);
    if (deny) back.searchParams.set('error', 'access_denied');
    else {
      const code = fresh('code');
      g.codes.set(code, { q, account: g.account, scope: g.scopes ?? q.scope });
      back.searchParams.set('code', code);
    }
    return back;
  };
  g.end = (account) => {
    for (const map of [g.refresh, g.access]) for (const [t, a] of map) if (a === account) map.delete(t);
  };
  const giveAccess = (account) => { const t = fresh('access'); g.access.set(t, account); return t; };

  g.handle = (address, headers, text) => {
    g.asked.push({ address, text });
    if (address === 'https://oauth2.googleapis.com/token') {
      if (g.tokenAnswer) return g.tokenAnswer;
      const f = Object.fromEntries(new URLSearchParams(text));
      if (f.client_id !== clientId || f.client_secret !== clientSecret) return answer(401, { error: 'invalid_client' });
      if (f.grant_type === 'refresh_token') {
        const account = g.refresh.get(f.refresh_token);
        return account ? answer(200, { access_token: giveAccess(account), expires_in: 3599, token_type: 'Bearer' }) : answer(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
      }
      const c = f.grant_type === 'authorization_code' && g.codes.get(f.code);
      g.codes.delete(f.code);
      const challenge = crypto.createHash('sha256').update(f.code_verifier || '').digest('base64url');
      if (!c || c.q.redirect_uri !== f.redirect_uri || c.q.code_challenge_method !== 'S256' || c.q.code_challenge !== challenge) return answer(400, { error: 'invalid_grant' });
      const body = { access_token: giveAccess(c.account), expires_in: 3599, scope: c.scope, token_type: 'Bearer' };
      if (c.q.access_type === 'offline') { body.refresh_token = fresh('refresh'); g.refresh.set(body.refresh_token, c.account); }
      const claims = { iss: 'https://accounts.google.com', aud: clientId, exp: Math.floor(now() / 1000) + 3600, email: c.account, email_verified: g.verified, ...g.claims };
      body.id_token = `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;
      return answer(200, body);
    }
    if (address === 'https://oauth2.googleapis.com/revoke') {
      const { token } = Object.fromEntries(new URLSearchParams(text));
      const account = g.refresh.get(token) || g.access.get(token);
      if (!account) return answer(400, { error: 'invalid_token' });
      g.revoked.push(token);
      g.end(account);
      return answer(200, {});
    }
    if (address === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send') {
      if (g.sendAnswer) return g.sendAnswer;
      const account = g.access.get(/^Bearer (.+)$/.exec(headers.authorization || '')?.[1]);
      if (!account) return answer(401, { error: { code: 401, status: 'UNAUTHENTICATED' } });
      g.sent.push({ account, message: Buffer.from(JSON.parse(text).raw, 'base64url').toString('utf8') });
      return answer(200, { id: 'x' });
    }
    return answer(404, {});
  };
  g.fetchImpl = async (address, { headers = {}, body = '' } = {}) => {
    if (g.down) throw new Error('down');
    const r = g.handle(String(address), Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), body);
    return new Response(JSON.stringify(r.body), { status: r.status });
  };
  g.listen = () => new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        if (g.down) { req.socket.destroy(); return; }
        const r = g.handle(req.headers['x-real-address'], req.headers, Buffer.concat(chunks).toString('utf8'));
        res.writeHead(r.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(r.body));
      });
    });
    server.listen(0, '127.0.0.1', () => { g.port = server.address().port; g.close = () => new Promise((r) => { server.close(r); server.closeAllConnections(); }); resolve(g); });
  });
  return g;
}
