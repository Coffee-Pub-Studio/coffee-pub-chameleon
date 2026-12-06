'use strict';
/*
 * The one hash of a value a template's parts and a space's tabs are compared by (16 hex characters of a SHA-256 of its JSON).
 * Used by server/templates.js (what a template applies once, `partFingerprints`) and server/store.js (`tabsFrom`, the template's
 * workspace a space's tabs were last set from), so both read one rule.
 */
const crypto = require('crypto');

const fingerprint = (value) => crypto.createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex').slice(0, 16);
// The fingerprint of a template's whole `workspace` (its `shared` workspaces and its `tabs`): what a space's `tabsFrom` holds
// (plan-template-tab-list.md, decision 6). A template with none gives the same as an empty one.
const workspaceFingerprint = (workspace) => fingerprint(workspace && typeof workspace === 'object' && !Array.isArray(workspace) ? workspace : {});
const FINGERPRINT_RE = /^[0-9a-f]{16}$/;

module.exports = { fingerprint, workspaceFingerprint, FINGERPRINT_RE };
