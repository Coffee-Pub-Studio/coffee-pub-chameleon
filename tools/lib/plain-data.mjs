// A data directory for an environment with no template: the state an install is in when its template record is not there
// (plan-template-modules.md, decision 5: a fresh install must name a template, so a check that wants the bare environment
// starts from data that already exists). Written through the Store, as the server would have left it, with the names
// migration recorded as run so the server does not run it again. Nothing is installed, no space but the Lobby is made.
// An environment that has settled has been told about the bundled modules already (server/module-notices.js), so the
// record of what was announced lists every bundled module: without it the first start, finding data but no record,
// announces each uninstalled module ("X is available") as an unread notice, and a check that counts the bell starts
// with one line per bundled module.
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BUNDLED_DIR = new URL('../../modules/', import.meta.url).pathname;

export function plainData(dir) {
  if (fs.existsSync(`${dir}/app.json`)) return dir; // data that exists is left as it is
  const { Store } = require('../../server/store.js');
  const { ENVIRONMENT_PARTS } = require('../../server/migrate-names.js');
  fs.mkdirSync(dir, { recursive: true });
  const store = new Store(dir);
  const at = new Date().toISOString();
  store.data.migrations = ENVIRONMENT_PARTS.map((part) => ({ id: part.id, at, moved: [] }));
  store.save();
  const { bundledModules } = require('../../server/module-build.js');
  const announced = Object.fromEntries(bundledModules(BUNDLED_DIR).map((m) => [m.id, m.version]));
  fs.mkdirSync(`${dir}/modules`, { recursive: true });
  fs.writeFileSync(`${dir}/modules/announced.json`, JSON.stringify({ announced, at: Date.now() }, null, 2));
  return dir;
}
