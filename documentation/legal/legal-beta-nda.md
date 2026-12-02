I am not a lawyer. This is a first draft to give counsel a start; every legal choice in it is a suggestion for counsel to confirm or change.

# Beta NDA: first draft

Two parts. Part A is the text that would go into `NDA_FILE` (headings, paragraphs, bold, italic, bullets and links only). Part B is notes for the lawyer and is not shown to users.

---

# PART A: The agreement text

# Chameleon beta confidentiality agreement

This agreement is between [COMPANY LEGAL NAME] ("we", "us"; trading as Coffee Pub Studio, legal entity to be confirmed) and you. By typing your name and pressing **Agree**, you accept it.

## 1. What the beta is

Chameleon is unreleased software. You are being let in early to try it and tell us what you think. It may change, break, lose data or be withdrawn at any time, and we promise nothing about what it will do or when it will be released.

## 2. What is confidential

"Confidential Information" means everything you learn through the beta that is not public, including:

- the software, and how it looks, works and is built;
- screenshots, recordings, streams and descriptions of it;
- features, plans and release dates we have not announced;
- bugs and security problems you find;
- anything you see in other people's spaces, files, chat or calls during the beta.

## 3. What is not confidential

Information is not Confidential Information if it:

- is or becomes public without your breach;
- you already knew, without a duty of confidence;
- you made on your own, without using the Confidential Information;
- a third party gave you, free to share;
- is your own group's content: the notes, files, chat and plans that you or your group made in your own space.

You may share information you are required by law to disclose, if you tell us first where the law allows, and share only what is required. [Counsel: confirm compelled-disclosure wording.]

## 4. What you may and may not do

You may:

- use the beta only to try it and give us feedback.

You may not:

- share, post, stream, record or screen-share the beta, or anything from it, outside the beta, except as we allow in writing [counsel: decide whether a general exception for a group's own private game sessions is wanted];
- reverse engineer, decompile or copy the software, or try to get at its code, except where the law says you may;
- use anything you see in other people's spaces for any purpose other than the beta.

If you invite someone (including by guest link), they must also agree to this text before they come in. You are responsible for who you invite.

Report security problems to us privately at [SECURITY CONTACT]. Do not publish them or test them against other people's data.

## 5. Feedback and ideas

If you give us feedback, ideas or suggestions, we may use them without paying you or crediting you. [Counsel: decide this. Options include a licence to us, an assignment, or nothing. Check the law where you are.]

## 6. Your own content

What you and your group put into Chameleon (notes, files, chat, plans) stays yours. This agreement does not give us ownership of it. How we handle it is covered in our [terms of service]([TERMS URL: not yet written]) and [privacy notice]([PRIVACY URL: not yet written]). [Counsel: neither exists yet; decide whether they must come first.]

## 7. How long this lasts

This agreement lasts while you take part in the beta, and your duty of confidence continues for [X years: counsel to suggest, for example 3 to 5] after the beta ends or you stop taking part, whichever is first. For anything that is a trade secret, it continues for as long as it stays one [counsel: confirm].

## 8. Return or deletion

If we ask, or when you stop taking part, you will delete what you hold that is Confidential Information (for example screenshots and recordings) [counsel: add a carve-out for backups and legal records if wanted].

## 9. No warranty, limited liability

The beta is provided "as is", with no promise that it works, is secure, or keeps your data. [Counsel: decide the wording of the warranty disclaimer and the limit on liability, and what the law where you are does not allow to be excluded.]

## 10. Law and place

This agreement is governed by the law of [JURISDICTION]. Disputes go to the courts of [PLACE] [counsel: or arbitration, and whether you want a clause for injunctions].

## 11. Signing by typing your name

You type your first and last name and press **Agree**. We treat that, with the date and the version of this text, as your signature. You confirm that you are at least [AGE: counsel to decide] years old and may agree to this. If you agree for a group or company, you confirm you may do so for it [counsel: decide whether to allow this].

## 12. Changes

We may change this text. When we do, everyone is asked to agree again before going on. Changes do not make you responsible for anything you did before the change.

## 13. Contact

Questions about this agreement: [CONTACT EMAIL OR ADDRESS].

---

# PART B: Notes for the lawyer (not shown to users)

I am not a lawyer. Everything below is read from the repository's documents, not tried live, unless it says so. Where a point is not in the documents, I say "not found".

## What the product is

Chameleon is self-hosted voice and video for a tabletop game (LiveKit carries the media), with tools beside the call that the product calls modules (chat, planner, documents, whiteboard, calendar, maps, budget, to-do, a Vault of files, and others). Every player is also a source for OBS, the streaming and recording program, so a streamed or recorded session can show them. Guests can come in by link or at a "guest door" with no account. There are optional AI features. It is commercial, proprietary software, all rights reserved (README; plan-release decision 13); no licence or terms text is in the repository yet. It is in beta and not released.

## How agreement is captured and recorded

Source: `documentation/architecture/architecture-access.md` ("Agreements"), `plan-access-bundle.md`, `userguide-accounts.md`.

- The host sets two optional text files on the server: `TERMS_FILE` and `NDA_FILE`. Each is plain text or Markdown, up to 256 KB, one pair for every environment on a server, read once at start. With neither set, nobody is asked.
- After signing in (or before a guest comes in), a page shows the text, asks for first and last name typed, and an **Agree** button. It is required before anything else; the server refuses other requests until the person has agreed.
- A text's version is the first 16 characters of its SHA-256 hash. Any change to the text asks everyone again. Open sessions are included.
- Per account: the environment stores `agreed: [{ doc, version, at }]` on the account. The typed name is not stored on an account's record in the form the docs describe (the docs list doc, version and time); I did not check the code for where the account's typed name goes. Counsel may want it kept.
- Guests with no account: the environment appends `{ guest, name, doc, version, at }` to its own `agreements.json`. Records are only added to, up to 100000 entries, never dropped (plan-release). No email is asked. The plan says it proves nothing about who the person is.
- Not asked: agents (accounts for software such as Claude) are exempt, an open question in `plan-agent-access.md` and `known-issues.md`; the owner who made the agent has agreed. The host admin's stand-in and the access key are exempt (`plan-access-bundle.md`).
- A restored copy of an environment on another server asks everyone again (the restore strips who agreed). A host's own backup restore can keep the records.
- A guest session lasts 24 hours by default (`GUEST_SESSION_HOURS`).

## Who has access to what in the beta

- **Host admin:** runs the server. Plan-release decision 15 keeps the host admin able to open every environment. The lawyer is asked how terms and privacy notice must say so (plan-release Track 4).
- **Owner:** manages one environment: its members, spaces, settings, and its export and backup.
- **Moderators and members:** see what the owner's permissions grid gives them in the spaces they may enter.
- **Guests:** by link or the guest door; very limited rights (no private conversations, no AI, no library files, no profile); see only spaces opened to guests.
- **Agents:** accounts for software such as Claude; member-level read, never moderator or owner; each call is in the owner's log.
- **AI features** (optional, off unless the owner or admin turns them on and picks a provider): the product sends text to the provider chosen (OpenAI, Anthropic or a compatible address). What is sent is limited by the person's own read rights, the current space, and an owner setting "What AI may see" (by default objects attached, relevant or linked, and history; not chat or members). The AI log keeps counts only. Provider terms are not recorded in the repository (plan-release Track 2 and 4).

## What data the product stores (read from plan-release Track 2, not verified live)

- Accounts: logins, display names, password hashes and two-step secrets, in each environment's `app.json`. Agreements: `agreed` there, and `agreements.json` for guests.
- Chat: text only, for a real space only; at most 30 days, 500 public messages a space and 200 private ones a person. Other stores have no stated retention that plan-release found.
- Module data as JSON files; Vault files under a separate folder on the server.
- Share links, notifications, AI log counts.
- Only secrets are encrypted at rest; the rest is plain JSON and files. HTTPS comes from the operator's reverse proxy; LiveKit encrypts media. No decision on this is recorded (#36).
- Recording: I found no feature that records a call on the server. The call page says nothing is stored by the OBS links; a recording happens in a player's own OBS. A player can still record what they see. I did not search the code for every case.
- Backups of a host contain password hashes and are treated as secret. A person's own export does not exist. An owner's export still carries some personal details (known issue).
- Guests leave a name, an agreement record, chat in the space and a 24-hour session.

## Which operator holds the data (for Thomas to answer)

The docs describe self-hosting: whoever runs the server holds everything on it. A hosted server holds many owners' environments in one process. Which of these the beta uses is not stated in what I read, so ask: is the beta run by the studio, by a group's owner on their own server, or both? If both, who is the operator for each group's data, and does the NDA need to say so?

## Open questions for counsel

1. **Entity and jurisdiction.** Who is [COMPANY LEGAL NAME], and which law and courts?
2. **Is a typed name plus a click enough** as a signature, for members and for guests who give no email? What evidence (name, version, time, address) should be kept, and for how long?
3. **Minors and age.** Nothing in the product asks age. What age limit, and how to say it?
4. **Guests who never create an account.** A guest may agree under any name. Does that bind them? Should the owner be responsible for guests they invite?
5. **Terms and privacy first?** Neither exists yet. Must a terms of service and privacy notice come before the NDA? Also from plan-release Track 4: cookies and consent (`app_session`, `host_session`, `env_hint`), children, export controls (TLS, LiveKit), trademarks (name clearance for Coffee Pub Chameleon).
6. **Mutual or one-way?** Players' own content in other people's spaces is protected only by clause 2 and 3. Should the studio also keep what testers share confidential?
7. **Feedback.** Licence, assignment or nothing; moral rights.
8. **AI features and third-party providers.** What must testers be told when text goes to a provider? Do the providers' terms allow it?
9. **Retention of agreement records.** How long, and the guest records that never expire.
10. **Data processing.** If EU or UK people join, is a data-processing note needed, and between whom?
11. **Agents.** Should an agent be held to the NDA through its owner? It is exempt today.
12. **The host admin's reach.** How must terms say the host operator can open every environment?
13. **Other items:** third-party modules, the operator's duties for map data and fonts, and whether the NDA should mention recording by other players' OBS sources.

---

*End of draft.*
