#!/usr/bin/env node
/*
 * check-vault-visitor.mjs -- the Vault as a visitor (a trip's viewer) sees it, in a real browser against a throwaway server (no LiveKit):
 * the files shown to them, Open, Download and Properties, and nothing that adds, renames, shares or removes, not even on a file they
 * added while they were a member. A member beside them keeps Rename and Remove on their own. What the server refuses a visitor is in tools/check-space-roles.mjs.
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass. VAULT_SHOTS=<folder> keeps a picture of each state.
 */
import { boot, stop, openVault, reporter, findBrowser, startBrowser, TEXT, COUNT, EVERYTHING, PRESS, ROOTS, until, shot, inBoth } from './lib/privacy-lib.mjs';

const r = reporter('check-vault-visitor');
const bin = findBrowser();
if (!bin) { console.log('check-vault-visitor: SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); process.exit(0); }
let env; let browser; let tab;
const MENU = '[role=menuitem]';
// The buttons in sight whose words or label are Add files (the closed Add files window is in the page for everyone).
const ADDS = `(() => { ${ROOTS} let n = 0; for (const x of roots) n += [...x.querySelectorAll('button')].filter((b) => b.getClientRects().length && /Add files/.test(b.innerText + ' ' + (b.getAttribute('aria-label') || '') + ' ' + b.title)).length; return n; })()`;
const menuOf = async (name) => {
  await tab.eval(`[...document.querySelector('#module-frame').shadowRoot.querySelectorAll('.vt-row')].find((x) => x.textContent.includes(${JSON.stringify(name)})).querySelector('.menu-btn').click()`);
  return until(tab, TEXT(MENU), (v) => /Open/.test(v));
};
try {
  env = await boot('vault-visitor');
  await env.file('lee', 'Everyone sees this.png');
  await env.file('lee', 'Picked for Ben.png', 'people', ['ben']);
  await env.file('lee', 'Only for Lee.png', 'only-me');
  await env.file('ben', 'Ben added this.png');
  await env.ok('admin', 'PATCH', `/api/users/${env.keys.ben}/spaces/${env.trip}`, { level: 'visitor' });
  browser = await startBrowser(bin);

  for (const size of [1280, 390]) {
    tab = await openVault(env, browser, 'ben', { size });
    await until(tab, COUNT('.vt-row'), (v) => v === 3);
    r.check((await tab.eval(COUNT('.vt-row'))) === 3, `${size}: the three files shown to him`);
    r.check(!(await tab.eval(EVERYTHING)).includes('Only for Lee'), `${size}: nothing of the file that is not`);
    r.check((await tab.eval(ADDS)) === 0, `${size}: no Add files in sight`);
    await inBoth(tab, async (mode) => { await shot(tab, `visitor-list-${size}-${mode}`); });
    for (const name of ['Everyone sees this', 'Ben added this']) {
      const menu = await menuOf(name);
      r.check(/Open/.test(menu) && /Download/.test(menu) && /Properties/.test(menu), `${size}: ${name}: Open, Download and Properties (${menu})`);
      r.check(!/Rename|Remove|Share/.test(menu), `${size}: ${name}: no Rename, Share or Remove (${menu})`);
      if (name.startsWith('Ben')) await inBoth(tab, async (mode) => { await shot(tab, `visitor-menu-${size}-${mode}`); });
      await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, tab.sid);
      await until(tab, COUNT(MENU), (v) => v === 0);
    }
    if (size === 1280) {
      r.check(await tab.eval(PRESS('[aria-label="Select"]')), 'Select is offered, for Download');
      const bar = await until(tab, TEXT('.mf-toolbar'), (v) => /Choose files/.test(v));
      r.check(/Download/.test(bar) && !/Remove|Share/.test(bar), `selecting offers Download alone (${bar.replace(/\n/g, ' ')})`);
      await inBoth(tab, async (mode) => { await shot(tab, `visitor-select-${size}-${mode}`); });
    }
    await tab.close();
  }

  tab = await openVault(env, browser, 'lee');
  await until(tab, COUNT('.vt-row'), (v) => v === 4);
  r.check((await tab.eval(ADDS)) > 0, 'a member has Add files');
  const own = await menuOf('Everyone sees this');
  r.check(/Rename/.test(own) && /Remove/.test(own), `a member keeps Rename and Remove on their own file (${own})`);
  await tab.close();
  tab = null;
} catch (e) {
  r.check(false, e.stack || String(e));
} finally {
  await stop(env, browser, tab);
}
r.done();
