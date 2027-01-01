// Manage > Email (documentation/plans/plan-added-notices.md): this environment's own mail account. The password is
// write-only: the page is told only whether one is kept, and an empty field keeps it. Where the server has a Google app, a
// Gmail account can be connected instead by signing in with Google (#2288): then there is no password, only Sender name
// and Site address.
import { api } from '/brand.js';
import { confirmDialog } from '/confirm.js';
import { goToOutsidePage } from '/outside-page.js';
import { MAIL_PROVIDERS, OTHER_PROVIDER, providerOf } from '/mail-providers.js';

const $ = (id) => document.getElementById(id);
const say = (el, text, error = false) => { el.textContent = text; el.classList.toggle('error', error); };
const FIELDS = ['server', 'security', 'port', 'user', 'from', 'site'];

// Why a connected Gmail account isn't sending (GET /api/mail, gmail.stopped). What waits is kept (server/notice-mail.js).
const STOPPED = {
  ended: 'Google ended the connection, so no email is sent. Sign in again and the waiting notices go out.',
  unreadable: 'The connection can\u2019t be read on this server, so no email is sent. Sign in again and the waiting notices go out.',
  app: 'Google refused this server\u2019s Google app, so no email is sent. Ask the host to check it. Waiting notices are kept.',
  off: 'This server has no Google app any more, so no email is sent. Ask the host, or disconnect Gmail and use a mail account.',
};

export function mountMailForm() {
  let wired = false;
  let sender = ''; // the sender name as loaded: sent only when changed, so an untouched one still follows a rename
  let gmail = null; // the Gmail account connected, or null

  // The picker is not saved: it follows the server's name, and its help follows it.
  function showProvider(provider) {
    $('mail-provider').value = provider.id;
    $('mail-help-body').replaceChildren(...provider.help.map((words) => Object.assign(document.createElement('p'), { textContent: words })));
  }

  function draw({ mail, gmailOffered }) {
    gmail = mail.gmail || null;
    for (const f of FIELDS) $(`mail-${f}`).value = String(mail[f] ?? '');
    if (!mail.site) $('mail-site').value = location.origin; // nothing kept yet: where this owner is now
    sender = mail.sender;
    $('mail-sender').value = sender;
    showProvider(providerOf(mail.server));
    $('mail-password').value = '';
    $('mail-password').placeholder = mail.passwordSet ? 'leave empty to keep' : '';
    $('mail-state').textContent = mail.passwordUnreadable ? 'The saved password can\u2019t be read on this server. Enter it again.'
      : gmail ? gmail.stopped ? `Email is stopped. It was sent from ${gmail.address}.` : `Email is on, sent from ${gmail.address}.`
      : mail.configured ? 'Email is on.' : 'Email is off until a mail account is saved.';
    for (const el of document.querySelectorAll('[data-smtp], #mail-help')) el.hidden = Boolean(gmail);
    $('mail-stopped').hidden = !gmail?.stopped;
    $('mail-stopped-text').textContent = STOPPED[gmail?.stopped] || '';
    $('mail-gmail-row').hidden = !gmailOffered || Boolean(gmail && (!gmail.stopped || gmail.stopped === 'app'));
    $('mail-gmail').textContent = gmail ? 'Sign in with Google again' : 'Sign in with Google';
    $('mail-gmail-hint').hidden = !gmailOffered || Boolean(gmail);
    $('mail-remove').hidden = !mail.server && !gmail;
    $('mail-remove').textContent = gmail ? 'Disconnect' : 'Remove';
    $('mail-test-section').hidden = !mail.configured && gmail?.stopped !== 'app'; // a test asks Google again at once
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

  const changedSender = () => ($('mail-sender').value === sender ? {} : { sender: $('mail-sender').value });

  // Back from Google's tab: the account drawn once it is connected. Until then the form is left as it was typed.
  async function connected() {
    const answer = await api('GET', '/api/mail');
    if (!answer.mail.gmail || answer.mail.gmail.stopped) return false;
    draw(answer);
    say($('mail-gmail-status'), '');
    say($('mail-status'), 'Connected');
    return true;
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
      if (gmail) { draw(await api('PUT', '/api/mail', { ...changedSender(), site: $('mail-site').value })); return; }
      const body = { ...Object.fromEntries(FIELDS.map((f) => [f, $(`mail-${f}`).value])), ...changedSender() };
      body.port = Number(body.port);
      if ($('mail-password').value) body.password = $('mail-password').value;
      draw(await api('PUT', '/api/mail', body));
    }, 'Saved'));
    // To Google and back: the server makes the address, and the way back ends on this page. Framed (Manage over the page),
    // Google opens in a new tab, and this page reads the account again when the person comes back.
    $('mail-gmail').addEventListener('click', async () => {
      let url = '';
      await act($('mail-gmail'), $('mail-gmail-status'), async () => {
        ({ url } = await api('POST', '/api/mail/gmail', { ...changedSender(), site: $('mail-site').value }));
      }, '');
      if (url) goToOutsidePage(url, { status: $('mail-gmail-status'), onReturn: connected });
    });
    $('mail-remove').addEventListener('click', async () => {
      if (gmail) {
        if (!(await confirmDialog({ title: 'Disconnect Gmail?', message: 'No more email is sent from here. Google is told to end the access.', action: 'Disconnect', kind: 'destructive' }))) return;
        await act($('mail-remove'), $('mail-status'), async () => {
          const answer = await api('DELETE', '/api/mail');
          draw(answer);
          if (!answer.revoked) throw new Error('Disconnected here, but Google did not confirm. Remove the access in your Google Account too.');
        }, 'Disconnected');
        return;
      }
      if (!(await confirmDialog({ title: 'Remove the mail account?', message: 'No more email is sent from here.', action: 'Remove', kind: 'destructive' }))) return;
      act($('mail-remove'), $('mail-status'), async () => draw(await api('DELETE', '/api/mail')), 'Removed');
    });
    $('mail-test').addEventListener('click', () => act($('mail-test'), $('mail-test-status'), async () => {
      try {
        await api('POST', '/api/mail/test', { to: $('mail-to').value });
        if (gmail?.stopped) draw(await api('GET', '/api/mail')); // and this one, that it works again
      } catch (err) {
        if (gmail) draw(await api('GET', '/api/mail')); // the test may be what found the connection ended
        throw err;
      }
    }, 'Sent. Look for it in that inbox.'));
  }

  return {
    async load() {
      if (!wired) wire();
      try {
        draw(await api('GET', '/api/mail'));
        // Your own confirmed or typed address, to try it on.
        if (!$('mail-to').value) $('mail-to').value = (await api('GET', '/api/me')).email?.address || '';
      } catch (err) {
        say($('mail-status'), err.message, true);
      }
    },
  };
}
