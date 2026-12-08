# ADR-0063: The five tests' consents, the support card, and what the super-admin never sees

- Status: Accepted
- Date: 2026-12-08

## Context

The five tests (Phase 23, [ADR-0060](0060-five-tests-basic-as-a-part-of-advanced.md)) go further than the brand book's four. The archetype and shadow test asks about the parts of themselves people push away, and the values test about the lives they didn't live. Both are opt-in sections with a mood check before and after (#617). The design for them set the ethics (2026-12-06): for people 18 or over, non-clinical, no inference about anyone's mental health, never for hiring, a separate and explicit consent for the mood checks and for the unlived-life writing, and a support card with crisis resources when the mood drops.

The brand book's consent (`brand_profiles.consent_at` and `consent_version`, [ADR-0050](0050-brand-data-on-xomonis-server.md), [ADR-0052](0052-non-clinical-psychometrics.md)) is a single version on the profile. It can be given and renewed, but not withdrawn short of deleting everything, and it keeps no history. It can't say that someone agreed to the mood checks but not to a section, or when they withdrew.

The super-admin's view ([ADR-0050](0050-brand-data-on-xomonis-server.md)) shows every answer of a test on demand, audited. For a mood score or a reflection on someone's shadow, an audit log isn't enough. Nobody at Xomoni needs to read them to support a person or improve the product.

## Decision

1. **Consents are rows, one per consent given** (`brand_consents`): the scope, the version of the words read, the age confirmed (the column refuses anything but true), when it was given, and when and why it ended (`withdrawn`, or `renewed` by agreeing to newer words). At most one is active per person and scope. A person reads their own rows. Only the security-definer functions write them: `brand_give_consent`, `brand_withdraw_consent` and `brand_my_consents`. The table is in the brand data's export and delete.
2. **Three kinds of scope, each needing the one before it:** `tests` (the five tests at all), `mood` (the mood checks) and `section:<test>:<section>` (one opt-in section, which must be a gated part of that test). The brand book's consent comes first. The mood checks' consent is a box of its own at the first section's gate. A section's consent is that gate's opt-in, recorded before the opt-in answer is saved.
3. **The database enforces them.** `brand_start_test_v2` needs `tests`. A trigger on the answers (`brand_check_answer_consent`, after the shape check) refuses any answer to the five tests without `tests`, and a section's opt-in (not a decline), its moods and its answers without `mood` and that section's consent. The website checks the same rule first (`domain/consent-v2.ts`) and asks again when a version is no longer current. Which version is current is the website's: the database checks only that a consent is active.
4. **Withdrawing deletes what the consent covered, at once.** Withdrawing `tests` ends every consent of the five tests and deletes every take of them. Withdrawing `mood` ends every section's consent too and deletes every answer given in an opt-in section, the moods included, in every take. Withdrawing a section's consent deletes that section's answers. The first-contract tests and the rest of the brand data are untouched. Withdrawal is on the account page and needs no feature switch.
5. **The support card is deterministic and stored nowhere** (`domain/support.ts`, `supportFor`). Once the mood after is given, it alone decides: at or below the section's low mark, or at least two points below the mood before, shows the card. Before then, a mood before at or below the low mark shows the card above the section. The card links to findahelpline.com, an international directory, never one country's number, and says to call the local emergency number in danger. Nothing records that it was shown, and nothing infers anything from a mood.
6. **The super-admin never sees a mood, a private written answer, or anything inside an opt-in section.** `admin_brand_answers` returns those as withheld, with the reason (`mood`, `private`, `section`) and the words of the question, and still writes the audit row. A section's opt-in itself is shown: it is a consent, not a reflection. `admin_brand_user` adds the consents' history and each take's level. The person's own export holds everything, their moods and private writing included.

## Consequences

- A person can stop the mood checks, or one section, without losing their other answers, and the record says what they agreed to, when, and to which words.
- Changing the consent's words means changing its version in `domain/consent-v2.ts`. The next visit asks again, and agreeing renews the row.
- The reports (#621) must leave out what a withdrawn consent covered. Its answers are gone, so a report made afterwards can't use them. A report saved before the withdrawal must be made again or dropped.
- A migration that replaces `brand_delete_my_data` or `brand_export_my_data` must keep `brand_consents` and the five tests' words. The raters' tables (#619) are added the same way when that task lands.
- Support and debugging can't read the sensitive answers, even with the audit log. If a person asks for help with one, they share it from their own download.

## Alternatives considered

- **More columns on `brand_profiles`:** one version per kind, but no history, no withdrawal date, and a new column for every section.
- **Record a consent in the opt-in answer itself** (`{ optIn, adult, confirmed }`): the answer is deleted when the section is left, so the record would go with it, and the mood checks' consent spans sections.
- **Keep the answers after a withdrawal and only stop using them:** a withdrawn consent would still leave the most sensitive data on the server. Deletion is simpler to explain and to check.
- **Show everything to the super-admin, audited:** the audit log says who looked. It doesn't stop the looking, and nobody needs these answers to run the service.
- **A support card decided by the brand AI, or with more signals:** not deterministic, not testable, and close to the mental-health inference the design rules out.
