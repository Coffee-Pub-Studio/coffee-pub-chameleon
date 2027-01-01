// Manage > Email (documentation/plans/plan-added-notices.md): this environment's own mail account. The password is
// write-only: the page is told only whether one is kept, and an empty field keeps it.
import { api } from '/brand.js';
import { confirmDialog } from '/confirm.js';
import { MAIL_PROVIDERS, OTHER_PROVIDER, providerOf } from '/mail-providers.js';

const $ = (id) => document.getElementById(id);
const say = (el, text, error = false) => { el.textContent = text; el.classList.toggle('error', error); };
const FIELDS = ['server', 'security', 'port', 'user', 'from', 'site'];

export function mountMailForm() {
  let wired = false;

  // The picker is not saved: it follows the server's name, and its help follows it.
  function showProvider(provider) {
    $('mail-provider').value = provider.id;
    $('mail-help-body').replaceChildren(...provider.help.map((words) => Object.assign(document.createElement('p'), { textContent: words })));
  }

  function draw(mail) {
    for (const f of FIELDS) $(`mail-${f}`).value = String(mail[f] ?? '');
    if (!mail.site) $('mail-site').value = location.origin; // nothing kept yet: where this owner is now
    showProvider(providerOf(mail.server));
    $('mail-password').value = '';
    $('mail-password').placeholder = mail.passwordSet ? 'leave empty to keep' : '';
    $('mail-state').textContent = mail.passwordUnreadable ? 'The saved password can\u2019t be read on this server. Enter it again.'
      : mail.configured ? 'Email is on.' : 'Email is off until a mail account is saved.';
    $('mail-remove').hidden = !mail.server;
    $('mail-test-section').hidden = !mail.configured;
  }

  async function act(button, status, run, done) {
    button.disabled = true;
    say(status, '');
    try {
      await run();
      say(status, done);
    } catch (err) {
      say(status, err.message, true);
    } finally {
      button.disabled = false;
    }
  }

  function wire() {
    wired = true;
    $('mail-provider').replaceChildren(...[...MAIL_PROVIDERS, OTHER_PROVIDER].map((p) => new Option(p.label, p.id)));
    // A provider fills its server, security and port; Other leaves what is typed.
    $('mail-provider').addEventListener('change', () => {
      const provider = MAIL_PROVIDERS.find((p) => p.id === $('mail-provider').value) || OTHER_PROVIDER;
      if (provider.server) for (const f of ['server', 'security', 'port']) $(`mail-${f}`).value = String(provider[f]);
      showProvider(provider);
    });
    $('mail-server').addEventListener('input', () => showProvider(providerOf($('mail-server').value)));
    $('mail-security').addEventListener('change', () => { $('mail-port').value = $('mail-security').value === 'tls' ? '465' : '587'; });
    $('mail-save').addEventListener('click', () => act($('mail-save'), $('mail-status'), async () => {
      const body = Object.fromEntries(FIELDS.map((f) => [f, $(`mail-${f}`).value]));
      body.port = Number(body.port);
      if ($('mail-password').value) body.password = $('mail-password').value;
      draw((await api('PUT', '/api/mail', body)).mail);
    }, 'Saved'));
    $('mail-remove').addEventListener('click', async () => {
      if (!(await confirmDialog({ title: 'Remove the mail account?', message: 'No more email is sent from here.', action: 'Remove', kind: 'destructive' }))) return;
      act($('mail-remove'), $('mail-status'), async () => draw((await api('DELETE', '/api/mail')).mail), 'Removed');
    });
    $('mail-test').addEventListener('click', () => act($('mail-test'), $('mail-test-status'), () => api('POST', '/api/mail/test', { to: $('mail-to').value }), 'Sent. Look for it in that inbox.'));
  }

  return {
    async load() {
      if (!wired) wire();
      try {
        draw((await api('GET', '/api/mail')).mail);
        // Your own confirmed or typed address, to try it on.
        if (!$('mail-to').value) $('mail-to').value = (await api('GET', '/api/me')).email?.address || '';
      } catch (err) {
        say($('mail-status'), err.message, true);
      }
    },
  };
}
