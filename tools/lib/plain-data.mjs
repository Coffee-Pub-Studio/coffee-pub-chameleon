// A data directory for an environment with no template: the state an install is in when its template record is not there
// (plan-template-modules.md, decision 5: a fresh install must name a template, so a check that wants the bare environment
// starts from data that already exists). Written through the Store, as the server would have left it, with the names
// migration recorded as run so the server does not run it again. Nothing is installed, no space but the Lobby is made.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function plainData(dir) {
  if (fs.existsSync(`${dir}/app.json`)) return dir; // data that exists is left as it is
  const { Store } = require('../../server/store.js');
  const { ENVIRONMENT_PARTS } = require('../../server/migrate-names.js');
  fs.mkdirSync(dir, { recursive: true });
  const store = new Store(dir);
  const at = new Date().toISOString();
  store.data.migrations = ENVIRONMENT_PARTS.map((part) => ({ id: part.id, at, moved: [] }));
  store.save();
  return dir;
}
