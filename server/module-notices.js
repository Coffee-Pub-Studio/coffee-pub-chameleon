'use strict';
// Tells the people who can turn modules on (the host admin and the environment's owners) about the bundled modules:
// one notice for a module that ships with this server and is not installed, one for a module that has a newer bundled
// version waiting. The notice is the host's own (source HOST_SOURCE), not a module's, and opens Manage > Modules.
//
// The rule, kept per environment in DATA_DIR/modules/announced.json as { announced: { <id>: <version> }, at }:
//   - Once per module per version. A module never seen before is announced as new once, however many versions follow
//     while it stays uninstalled; an installed module is announced when a bundled version newer than the last one
//     announced for it is waiting (a module that updates itself at start, because it asks nothing new, is up to date and
//     says nothing).
//   - The record is written before the notices are made, so a crash loses a notice rather than repeating one.
//   - The first run in a brand new environment records every bundled module and announces nothing: its owner is
//     looking at the whole list already. The first run in an environment that existed before this shipped announces the
//     bundled modules it has not installed and the updates waiting, since it has no record of what it was told.
// This file is the rule only; server/index.js reads the registry and sends the notices.

// What to announce and what to record. `bundled`: the manifests that ship here ({ id, name, version, description }).
// `installed`: { [id]: version running } for the installed ones. `record`: the stored record or null (first run).
// `fresh`: the environment was made just now. `waiting(id)`: a newer bundled version is waiting to be installed.
// `allowed(id)`: the environment's plan includes the module. `compare(a, b)`: version order.
function plan({ bundled, installed, record, fresh, waiting, allowed, compare }) {
  const announced = { ...(record?.announced || {}) };
  const notices = [];
  const first = !record;
  for (const m of bundled) {
    if (first && fresh) {
      announced[m.id] = m.version;
      continue;
    }
    if (!allowed(m.id)) continue;
    const have = installed[m.id] || null;
    const last = announced[m.id];
    if (!have) {
      if (last !== undefined) continue; // already announced as available, whatever its version since
      notices.push({ kind: 'new', id: m.id, name: m.name, version: m.version, description: m.description });
      announced[m.id] = m.version;
    } else if (waiting(m.id) && (last === undefined || compare(m.version, last) > 0)) {
      notices.push({ kind: 'update', id: m.id, name: m.name, version: m.version, from: have });
      announced[m.id] = m.version;
    }
  }
  return { notices, record: { announced, at: record?.at || Date.now() } };
}

// The words of one notice. `name` is the module as this environment shows it.
function noticeText(n, name) {
  if (n.kind === 'update') return { title: `${name} has an update (${n.version})`, body: `From ${n.from} to ${n.version}` };
  return { title: `${name} is available`, body: n.description || '' };
}

// --- agents gaining actions (plan-agent-documents-whiteboard.md, "The contract", 5) ---------------------------------------
// When a module's running version offers an action an agent may ask for that the last version looked at did not, and agents
// are on in this environment and the Agent column holds the module's write row ticked, the environment's owners and the
// admin get one notice for that version. It rides the host's notices above (source HOST_SOURCE, href "/admin#roles"), and
// its record is kept beside theirs in announced.json as `agentActions: { <id>: { version, actions: [names] } }`.
//   - Once per module version: the record moves to a version only when it is newer than the one recorded, so the same
//     version is never told twice, and a rollback and a second update to the same version say nothing.
//   - Only a module that is on is looked at (an off module gives agents nothing). One that is turned on later is read
//     against what was recorded for it, so it is told then, if it gained actions meanwhile or was never seen.
//   - The record moves whether or not anyone is told (Agents off, the row unticked): turning Agents on, or ticking the
//     row, is the owner's own act and needs no notice after it.
//   - The first look in an environment (no `agentActions` yet) records every module as it is and tells nothing: what an
//     agent could already do is not news.
// This is the rule only; server/index.js (announceAgentActions) reads the modules and the Roles grid and sends the notices.

// `mods`: the modules that are on, [{ id, name, version, actions: [names an agent may ask for], row }] where `row` is true
// when agents are on here and the Agent column holds that module's write row ticked. `record`: the stored record or
// undefined (first look). Answers the notices and the record to keep.
function planAgentActions({ mods, record, compare }) {
  const next = { ...(record || {}) };
  const notices = [];
  for (const m of mods) {
    const seen = next[m.id];
    if (seen && compare(m.version, seen.version) <= 0) continue;
    const had = new Set(seen?.actions || []);
    const added = m.actions.filter((a) => !had.has(a));
    next[m.id] = { version: m.version, actions: m.actions.slice() };
    if (record && added.length && m.row) notices.push({ kind: 'agents', id: m.id, name: m.name, version: m.version, actions: added });
  }
  return { notices, record: next };
}

// What an agent may ask of a module: the names of the actions it declares that an agent can reach (agentMayAsk in
// server/agent-routes.js, and its delete actions, which wait for a person).
function agentActionNames(manifest, { mayAsk, isDelete }) {
  return (manifest?.actions?.provides || []).filter((a) => mayAsk(a) || isDelete(a)).map((a) => a.name).sort();
}

// The words of the notice. `name` is the module and `space` the word for a space, plural, as this environment shows them.
function agentNoticeText(n, name, space) {
  return {
    title: `Agents can now use new actions in ${name}`,
    body: `Agents can now change ${name} in the ${space} they are in. To stop it, untick ${name} in the Agent column on the Roles tab.`,
  };
}

// --- an agent's way in ending (Thomas, 2026-12-20) ----------------------------------------------------------------------
// When an agent's pasted token or sign-in connection ends within TOKEN_WARN_DAYS, or has ended, the environment's owners and
// the admin get a notice before the app stops working, and another once it has. Kept per agent in
// DATA_DIR/modules/token-ends.json as { <agent key>: { wayIn, point, at } }:
//   - Once per way in per point ('soon', then 'ended'); a new token or connection is a new way in and starts again.
//   - At most one notice a day per agent: a point reached within a day of the last notice waits for the next look.
//   - The record is written before the notices are made, so a failure loses a notice rather than repeating one.
// `ways`: [{ agent, id, kind: 'token' | 'connection', expiresAt }] (expiresAt null: never ends). `record`: the stored record
// ({} at first). `now`: milliseconds. Answers the notices ({ agent, wayIn, kind, point, days, expiresAt }) and the record.
const TOKEN_WARN_DAYS = 7;
const DAY_MS = 86400000;
const endPoint = (expiresAt, now) => {
  if (expiresAt === null || expiresAt === undefined) return '';
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(end)) return '';
  if (end <= now) return 'ended';
  return end - now <= TOKEN_WARN_DAYS * DAY_MS ? 'soon' : '';
};
function planTokenEnds({ ways, record, now }) {
  const next = {};
  const notices = [];
  for (const w of ways) {
    const point = endPoint(w.expiresAt, now);
    if (!point) continue; // nothing to tell; a later way in starts a record of its own
    const had = record && typeof record[w.agent] === 'object' && record[w.agent] ? record[w.agent] : null;
    const same = had && had.wayIn === w.id;
    if (same && (had.point === point || had.point === 'ended')) { next[w.agent] = had; continue; }
    if (had && Number.isFinite(had.at) && now - had.at < DAY_MS) { next[w.agent] = had; continue; }
    notices.push({ agent: w.agent, wayIn: w.id, kind: w.kind, point, days: point === 'soon' ? Math.max(1, Math.ceil((Date.parse(w.expiresAt) - now) / DAY_MS)) : 0, expiresAt: w.expiresAt });
    next[w.agent] = { wayIn: w.id, point, at: now };
  }
  return { notices, record: next };
}
// The words of the notice. `name` is the agent as people read it ("Claude (Thomas's agent)"). `own`: for its person, who may have no
// agent's page to open.
function tokenEndText(n, name, { own = false } = {}) {
  const make = own ? 'Press Reconnect on its page' : "Open the agent's page, press Reconnect";
  const days = n.days === 1 ? '1 day' : `${n.days} days`;
  if (n.kind === 'connection') {
    return n.point === 'ended'
      ? { title: `${name}: its sign-in has ended`, body: "The app can't connect. In the app, press Connect and sign in again." }
      : { title: `${name}: its sign-in ends in ${days}`, body: 'In the app, press Connect and sign in again before then.' };
  }
  return n.point === 'ended'
    ? { title: `${name}: its token has ended`, body: `The app can't connect. ${make} and put the new token in the app.` }
    : { title: `${name}: its token ends in ${days}`, body: `${make} and put the new token in the app before then.` };
}

module.exports = { plan, noticeText, planAgentActions, agentActionNames, agentNoticeText, planTokenEnds, tokenEndText, endPoint, TOKEN_WARN_DAYS };
