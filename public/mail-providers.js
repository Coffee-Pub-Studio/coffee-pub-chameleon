// Manage > Email's provider picker: what each mail service's own documentation says its SMTP settings are, and the short
// help shown behind More. The picker is not saved: it is worked out from the server's name (providerOf). The values stay
// inside what server/mail.js allows (tools/check-mail.mjs holds them there). Microsoft 365 is left out on purpose: it is
// turning off password sign-in for sending mail, and Chameleon sends with a password. No imports, so a Node check reads it.
export const MAIL_PROVIDERS = Object.freeze([
  {
    id: 'gmail', label: 'Gmail or Google Workspace', server: 'smtp.gmail.com', security: 'starttls', port: 587,
    help: [
      'User name: the full email address.',
      'Password: an app password, not your usual one. Turn on 2-Step Verification in your Google Account, then make one under App passwords. A work or school account may not offer them.',
      'From address: that same address, or one you added under Send mail as in Gmail.',
    ],
  },
  {
    id: 'brevo', label: 'Brevo', server: 'smtp-relay.brevo.com', security: 'tls', port: 465,
    help: [
      'User name and password: the SMTP login and an SMTP key from SMTP and API settings in Brevo. An API key will not work.',
      'From address: a sender you have verified in Brevo.',
    ],
  },
  {
    id: 'postmark', label: 'Postmark', server: 'smtp.postmarkapp.com', security: 'starttls', port: 587,
    help: [
      'User name and password: your Server API token, the same in both. SMTP must be on for that server in Postmark.',
      'From address: a sender signature you have confirmed in Postmark.',
    ],
  },
  {
    id: 'mailgun', label: 'Mailgun', server: 'smtp.mailgun.org', security: 'starttls', port: 587,
    also: /^smtp\.eu\.mailgun\.org$/,
    help: [
      'User name and password: the SMTP credentials of your sending domain, made in its domain settings. Not your Mailgun sign-in.',
      'From address: an address on that domain, once Mailgun shows it as verified.',
      'For a domain in Mailgun\u2019s EU region, change the server to smtp.eu.mailgun.org.',
    ],
  },
  {
    id: 'resend', label: 'Resend', server: 'smtp.resend.com', security: 'starttls', port: 587,
    help: [
      'User name: resend. Password: a Resend API key.',
      'From address: an address on a domain you have verified in Resend.',
    ],
  },
  {
    id: 'ses', label: 'Amazon SES', server: 'email-smtp.us-east-1.amazonaws.com', security: 'starttls', port: 587,
    also: /^email-smtp\.[a-z0-9-]+\.amazonaws\.com$/,
    help: [
      'Change us-east-1 in the server to your SES region.',
      'User name and password: SES SMTP credentials made for that region, not your AWS keys or sign-in.',
      'From address: an address or domain verified in SES. While your account is in the SES sandbox, the addresses you send to must be verified too.',
    ],
  },
  {
    id: 'fastmail', label: 'Fastmail', server: 'smtp.fastmail.com', security: 'tls', port: 465,
    help: [
      'User name: your full Fastmail address.',
      'Password: an app password made in Fastmail\u2019s settings. Basic plans can\u2019t send this way.',
      'From address: an address set up in your Fastmail account.',
    ],
  },
]);

export const OTHER_PROVIDER = Object.freeze({
  id: 'other', label: 'Other',
  help: [
    'Ask your mail service for its SMTP server, security, port, user name and password.',
    'The From address must be one the service lets you send from.',
    'Microsoft 365 isn\u2019t listed: it is turning off sending with a password.',
  ],
});

// The provider a server's name belongs to; Other for anything else, and for no name yet.
export function providerOf(server) {
  const name = String(server || '').trim().toLowerCase();
  return MAIL_PROVIDERS.find((p) => p.server === name || p.also?.test(name)) || OTHER_PROVIDER;
}
