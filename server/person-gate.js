// Who may ask for a page that is a signed-in person's own (Today, the Dashboard, Search): the one gate their reads share. The
// answer is the person, or null once the refusal is sent: signed out and the access key 401, a guest and an agent (a set-up
// agent too) 403. Each page hands in its own sentences: `guest()` and `key`, and `agent` when it says it another way.
'use strict';

const personGate = ({ currentUser, guestOf, hasStreamKey }, { guest, key, agent = "An agent can't do that." }) => (req, res) => {
  const user = currentUser(req);
  if (!user) {
    if (guestOf(req)) return void res.status(403).json({ error: guest() });
    return void res.status(401).json({ error: hasStreamKey(req) ? key : 'sign in first' });
  }
  if (user.agent) return void res.status(403).json({ error: agent });
  return user;
};

module.exports = { personGate };
