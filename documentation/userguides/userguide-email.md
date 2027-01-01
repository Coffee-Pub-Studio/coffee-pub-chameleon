# Setting up email

**Audience:** an owner or the admin who wants an environment to send email, and the host who sets up the Google app for
connecting Gmail.

Each environment sends through its own mail account. Until one is saved, no email is sent and everything else
works as before: notices still arrive under the bell.

There are two ways: sign in with Google and send from a Gmail address, where the host has set that up, or enter a mail
account's server, user name and password.

## Connect Gmail

If **Manage > Email** shows **Sign in with Google**, no app password is needed:

1. Check **Sender name** and **Site address**: who every email says it is from, and where its links open.
2. Press **Sign in with Google** and choose the Gmail or Google Workspace account to send from.
3. Finish in the same browser. On Google's page, tick the box that allows sending email, if there is one, and continue. Google may first warn that the
   app isn't verified: see "Set up the Google app" below.
4. You come back to **Manage > Email**, which says which address is connected. Send a test.

Chameleon can only send from that account. It can't read its mail. Messages come from the account's own address, under the **Sender name**. Connecting
Gmail takes the place of a mail account entered by hand.

**Disconnect** stops all email and tells Google to end the access. Google ends it for that Google account everywhere on this
server, so another environment that sends from the same account has to sign in again. If Google can't be reached, the page
says so: remove the access in your Google Account, under third-party connections.

**If Google ends the connection**, **Manage > Email** says so in red and no email is sent. Press **Sign in with Google
again**. Waiting notices are kept, and the ones still unread go out then. Google ends it when access is removed
in the Google Account, when that account's password changes, when it has not been used for six months, and after 7 days
while the host's Google app is in testing.

## Set up the Google app

For the host, once per server. Without it there is no **Sign in with Google** and mail accounts work as before.

1. In the [Google Cloud console](https://console.cloud.google.com/), make a project.
2. Under **APIs & Services > Library**, find **Gmail API** and press **Enable**.
3. Open **Google Auth Platform** and press **Get started**. Give a name people will recognise and a support address. For
   **Audience**, choose **Internal** if everyone connecting is in your own Google Workspace organisation, else **External**.
4. Under **Data Access**, press **Add or remove scopes** and add `openid`, `.../auth/userinfo.email` and
   `https://www.googleapis.com/auth/gmail.send`. Google calls the last one sensitive.
5. Under **Clients**, press **Create client** and choose **Web application**. Under **Authorized redirect URIs**, add one address,
   exactly:
   - one environment: `https://<your address>/api/google/callback`
   - several environments: `https://<the product's own host>/api/google/callback`, which is `PRODUCT_DOMAIN` (see the
     [settings reference](userguide-settings-reference.md)). Every environment uses this one.

   Google needs https and a real domain name, except for `http://localhost`.
6. Copy the client ID and the client secret. Put them in the server's `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and
   recreate the container.
7. Under **Audience**, press **Publish app**, so it says **In production**.

What step 7 changes, for an **External** app:

| Publishing status | Who can connect | How long it lasts |
|---|---|---|
| Testing | only the test users you list, at most 100 | 7 days, then each has to sign in again |
| In production, not verified by Google | anyone, at most 100 new people in total; Google shows a warning they must click through | until it is ended |
| In production, verified | anyone, with no warning | until it is ended |

Only people who connect an account count, not the people who get email. For a few environments you run
yourself, in production without verification is enough. To remove the warning and the limit, ask Google to verify the app.

If Google refuses the server's app later, for example after its secret was changed, email stops, **Manage > Email** says so and
waiting notices are kept until it works again.

If connecting fails on Google's page with `redirect_uri_mismatch`, the address in step 5 is not exactly the one the server
uses. If a test says Google refused this server's Google app, check the ID and secret, and step 2.

## What you need for a mail account

- A mail service that accepts a user name and password over SMTP, and an account with it.
- The address the messages will come from. It must be one the service lets you send from.

## Set up a mail account

1. Open **Manage** and choose **Email**.
2. Under **Provider**, pick your mail service. It fills **Server**, **Security** and **Port**. Pick **Other** for a
   service that isn't listed, and type what that service gives you. Press **More** for what the picked
   service needs.
3. Fill in **User name**, **Password** and **From address**.
4. Check **Sender name** (below) and **Site address**: the links in every email open there.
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
  offer app passwords; connecting Gmail (above) needs none. Send from the account's own address, or one added under **Send mail as**. Google limits how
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

## The sender name

**Sender name** is the name people see beside the address on every email. It starts as the environment's name and follows it
when the environment is renamed. Type another, at most 60 characters and with no @, and that is used instead; clear it to go back. Only the
name changes, never the address.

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
