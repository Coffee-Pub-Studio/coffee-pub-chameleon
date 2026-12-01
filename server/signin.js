'use strict';

// Who a login and password sign in, for POST /api/login and POST /api/host/login (documentation/plans/
// plan-signin-timing.md). Pure: no routes, no answers, no log lines; the routes keep those. Each function runs
// auth.checkPassword exactly once on every path, success or refusal, so a refusal takes as long whether or not the login
// names an account: an unknown or empty login, an agent's account, an account with no password yet, a wrong password, and
// the host admin's login at an environment all cost the same one scrypt run. tools/check-signin-timing.mjs counts them.

const auth = require('./auth');

// A login and a password are text. Anything else in the body (a number, a list, an object) is refused as a wrong sign-in,
// at the cost of the same one run, before it reaches a lookup or the hash: String() of a list is its members joined, so
// ["the password"] would otherwise match, and of an object with its own toString it throws. Answers true after that run.
function refusedAsNotText(login, password) {
  if ((login === undefined || login === null || typeof login === 'string') && typeof password === 'string') return false;
  auth.checkPassword('', null);
  return true;
}

// A login and password checked against this environment's own users first; when the login is not an ordinary account
// here and there is a host registry, against the host admins there -- the person running the whole deployment should be
// able to sign into any one of them. A match against the registry never touches that user's password inside the
// environment: it only ensures a user record exists for that login (hostAdmin: true, passwordHash always null, so nothing
// here can ever authenticate as it directly -- see PATCH /api/users/:key's refusal), so the check always goes back to the
// registry, every time. Never applied when a *different*, ordinary user already owns that login here: a name collision
// just means the host admin cannot sign in with that particular login at this one environment, never that they take over
// someone else's account. No door accepts an agent (plan-agent-access.md); it costs the same one run as any refusal
// (plan-signin-timing.md, decision 2). Answers the user (made, for a host admin's first sign-in here) or null.
function signInWithPassword({ store, hostRegistry, login, password }) {
  if (refusedAsNotText(login, password)) return null;
  const user = store.userByLogin(login);
  if (user && user.agent) {
    auth.checkPassword(password, null);
    return null;
  }
  if (user && !user.hostAdmin) return auth.checkPassword(password, user.passwordHash) ? user : null;
  // No account here with that login, or the host admin's own stand-in: only the host registry can say yes.
  const admin = hostRegistry ? hostRegistry.findAdminByLogin(login) : null;
  if (!auth.checkPassword(password, admin ? admin.passwordHash : null) || !admin) return null;
  return user || store.addUser({ login, displayName: login, role: 'admin', passwordHash: null, hostAdmin: true });
}

// The host console's own sign-in: the host admin with that login and password, or null.
function hostSignIn({ hostRegistry, login, password }) {
  if (refusedAsNotText(login, password)) return null;
  const admin = hostRegistry.findAdminByLogin(login);
  return auth.checkPassword(password, admin ? admin.passwordHash : null) && admin ? admin : null;
}

module.exports = { signInWithPassword, hostSignIn };
