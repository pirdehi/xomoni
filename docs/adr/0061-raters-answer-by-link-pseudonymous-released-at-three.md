# ADR-0061: Raters answer by link, pseudonymous, released at three

- Status: Proposed
- Date: 2026-12-07

## Context

The brand perception test (Phase 23, #619) asks other people how they see the person: three to ten people the person chooses, each answering a short form on their phone. They have no Xomoni account and should not need one. Until now every row of brand data belonged to a signed-in person who could read it ([ADR-0050](0050-brand-data-on-xomonis-server.md)). Raters change that:

- Someone without an account writes data **about** a person, which that person must not be able to trace back to them. 360-degree practice and the EDPS's opinion on 360 feedback agree: show nothing until enough people answered, pool small groups, and remember that answers a system can link to a rater are pseudonymous, not anonymous.
- The rater needs rights of their own: to know what happens to their answer, to be 18 or over, and to withdraw.
- A public form reachable by link invites guessing, flooding and scraping, and its address must never leak.

## Decision

1. **A link is the only key.** Each link is 32 random bytes (base64url, 43 characters), made by the database. Only its SHA-256 is stored, so a link is shown once, when it is made, and nobody can rebuild it from the database: not the person, not Xomoni, not a dump. A link works for 14 days and takes one answer. Its page, `/rate/<token>`, sends `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`, and a token that names no link is the site's 404.
2. **Raters are pseudonymous.** A rater's answer is tied to its link, so one link answers once and the rater can withdraw. Nothing else of the rater is asked or kept: no account, email, name or address. A signed-in visitor who answers is not recorded as themselves, and the person cannot answer their own link.
3. **A rater reads nothing of the person.** A link opens the form and the name the person chose to be called, and never their account, email or anything they answered. Once sent, an answer is never shown again through the link, to the rater or to anyone holding it, because the person holds every link too.
4. **The person never reads one rater's answer.** The answers' table has Row Level Security, no policy and no grant; only security-definer functions read it, and they return answers only pooled (`brand_rater_aggregate`):
   - nothing but a count under three answers;
   - a relationship group, or any option of a choice, named only with three or more, smaller ones pooled with no label;
   - a rating's mean and range only from three ratings, and a group's only from three in that group;
   - written comments in a new random order on every read, with no time, link or group.
   The person's page shows each link's state (waiting, answered, expired, closed) and how many are in each. A withdrawal and a revocation are both *closed*, and an answer's time is never shown.
5. **Rights both ways.** A rater confirms 18+ and agrees to the form's own privacy notice before sending, and withdraws (or declines) with the same link whenever they like, even after it expired: the answer is deleted. The person revokes a link not answered; an answered one is the rater's to withdraw. The person's *Delete my brand data* deletes their links and every answer to them. Their export holds their links' states and the pooled view their page would give, never one rater's answer, which is the rater's data as much as the person's (GDPR Article 15(4)).
6. **Limits.** At most ten links waiting or answered at a time, and thirty made a day, in the database. On the website: twenty link writes a minute per person, thirty rater pages a minute and twenty rater requests a minute per address, and ten requests per link in ten minutes. Same-origin only for the route.
7. **The super-admin** sees what the person sees, through `admin_brand_raters`, audited, as with every `admin_*` function.
8. **Behind the switch.** The person's page is behind `BRAND_BOOK` like the rest of the brand module. The rater's page works while it is `on`, and in `preview` too, since only a super-admin can make a link then.
9. **No email to raters.** Xomoni keeps no rater's address. The person sends each link, an invitation and any reminder themselves; the page offers each as text to copy, and marks a link worth a reminder (a week old, or two days from expiring).

## Consequences

- The form is a small shape of its own (`domain/rater-form.ts`, checked by `brand_valid_rater_form`), seeded privately like the instruments (`tooling/brand-seed.mjs`, `rater-forms/perception-rater.json`, since 2026-12-08), so #616's instrument contract can feed it from its `rater-form` part later. Its words, like the page's, promise no email or reminder (point 9).
- A lost link can't be recovered: the person revokes it and makes another.
- **Known limit: differencing.** The pooled view updates as answers arrive, so a person who keeps every earlier view and knows who answered when could compare two views and isolate one answer. Pooling under three and hiding answer times make this harder, not impossible. Closing the round before release (a deadline) would remove it; that is a product decision for the report (#618, #621).
- Rater answers are kept until the person deletes their brand data or the rater withdraws. A retention period for rounds is a follow-up, with the DPIA the research recommends before launch.
- Reminders by email would need raters' addresses, which this design refuses to keep; if wanted, they need their own decision.

## Alternatives considered

- **Store the token, or encrypt it, so links can be copied again:** convenient, but a database leak would then open every rater's form.
- **Rater accounts:** a barrier that loses most raters, and more data about them than the task needs.
- **Show each answer to the person, unattributed:** with three to ten people the person knows, unattributed is not anonymous.
- **Hide whether each link was answered:** pointless, since the person holds the links and can open them; and they need it to remind people.
- **Let the person revoke an answered link:** it would let them drop unwelcome answers one by one.
