# Setting up email

**Audience:** an owner or the admin who wants an environment to send email.

Each environment sends through its own mail account. Until one is saved, no email is sent and everything else
works as before: notices still arrive under the bell.

## What you need

- A mail service that accepts a user name and password over SMTP, and an account with it.
- The address the messages will come from. It must be one the service lets you send from.

## Set it up

1. Open **Manage** and choose **Email**.
2. Under **Provider**, pick your mail service. It fills **Server**, **Security** and **Port**. Pick **Other** for a
   service that isn't listed, and type what that service gives you. Press **More** for what the picked
   service needs.
3. Fill in **User name**, **Password** and **From address**.
4. Check **Site address**: the links in every email open there.
5. Press **Save**.
6. Under **Send a test**, give an address and press **Send a test**. Look for the message in that inbox.

The password is kept on the server and never shown again. Leave it empty to keep it. Changing the server,
security, port or user name asks for it again. **Remove** deletes the account and stops all email.

The provider is not saved on its own: the page works it out from the server's name.

## The services in the list

These are the settings the picker fills. Check your service's own pages if something is refused: services change them.

| Provider | Server | Security and port | User name | Password |
|---|---|---|---|---|
| Gmail or Google Workspace | `smtp.gmail.com` | STARTTLS, 587 | your full email address | an app password |
| Brevo | `smtp-relay.brevo.com` | TLS, 465 | the SMTP login | an SMTP key, not an API key |
| Postmark | `smtp.postmarkapp.com` | STARTTLS, 587 | the Server API token | the same token |
| Mailgun | `smtp.mailgun.org` (EU: `smtp.eu.mailgun.org`) | STARTTLS, 587 | the domain's SMTP user | that user's password |
| Resend | `smtp.resend.com` | STARTTLS, 587 | `resend` | an API key |
| Amazon SES | `email-smtp.<region>.amazonaws.com` | STARTTLS, 587 | SMTP user name for that region | SMTP password for that region |
| Fastmail | `smtp.fastmail.com` | TLS, 465 | your full Fastmail address | an app password |

- **Gmail and Google Workspace.** An app password needs 2-Step Verification. A work or school account may not
  offer app passwords. Send from the account's own address, or one added under **Send mail as**. Google limits how
  many messages an account may send in a day.
- **Brevo.** Send from a sender verified in Brevo.
- **Postmark.** SMTP must be on for the server in Postmark. Send from a confirmed sender signature.
- **Mailgun.** Send from an address on a verified sending domain.
- **Resend.** Send from an address on a verified domain.
- **Amazon SES.** Send from a verified address or domain. While an account is in the SES sandbox, the addresses it
  sends to must be verified too. The picker fills `us-east-1`; change it to your region.
- **Fastmail.** Basic plans can't send this way. Send from an address set up in the account.

## Microsoft 365

Microsoft 365 isn't in the list. Microsoft is turning off sending with a user name and password (SMTP basic
authentication) in Exchange Online: off by default for existing organisations from about the end of January 2027,
and not offered to new ones after that. Chameleon sends with a password, so use another service. See Microsoft's
[timeline](https://techcommunity.microsoft.com/blog/exchange/updated-exchange-online-smtp-auth-basic-authentication-deprecation-timeline/4489835).

## If the test fails

- **"The mail server did not accept the user name and password."** Check you used the kind of password in the table,
  not the one you sign in to the service's website with.
- **"The test message could not be sent."** Check the server, security and port, and that the service allows the
  **From address**. Some hosting companies block outgoing mail ports; try port 2525 with STARTTLS if your service offers it.
- The message was sent but didn't arrive: look in the spam folder, and set up the SPF and DKIM records your service
  asks for on your domain.

A test can be sent 5 times an hour.

## What gets sent

People add their own address in **Profile**, under **Notices**, and confirm it from a message. After that they can
have notices by email. One person gets at most 20 messages a day, and one environment sends at most 500.
