---
task: 622
title: 'Tests v2: consent, safety, the super-admin''s view, and export and delete'
crud: create, read, update, delete
---

# The five tests' consent and safety

A signed-in person who agreed to the brand book's consent agrees to the five tests on their overview (`/brand/tests/v2`): what they are and are not (18 or over, non-clinical, not for hiring), then *I am 18 or over.* and the consent, each a box of its own, stored with the version of the words ([ADR-0061](../adr/0061-the-five-tests-consents-and-the-support-card.md)). An opt-in section (the shadow, the unlived life) asks for its own consent at its gate, and the first one for the mood checks' too. A support card with the international helpline directory shows when the mood before a section is low, or the mood after is low or two points lower. *Your consents to the five tests* on /account lists each active consent and withdraws it, deleting what it covered. The download holds the consents and every answer with its words. The super-admin's console shows the consents and each take's level, but withholds every mood and private answer.

The data is a person's consents (`brand_consents`): created by agreeing, read on /account and in the download, updated by agreeing to newer words (the old one ends as renewed), and deleted by withdrawing it (the row stays as ended, and what it covered is deleted).

The tests run against the local stack with the synthetic seed's made-up tests in contract v2, never the private ones. A take is moved to the fixture shadow section's gate with the service-role key; every answer is still checked by the database. `playwright.config.ts` turns the brand book on and sets `BRAND_TESTS_V2=on`. The database's rules (each consent needing the one before it, withdrawal's deletions, another account refused, the super-admin's withheld answers and audit) are proven by pgTAP too: `supabase/tests/database/brand_tests_v2_consent.test.sql`.

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-622
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S622-01 · happy · create

- Given a person who agreed to the brand book but not to the five tests
- When they open their five tests, read what the tests are and are not, tick I am 18 or over and the consent, and
  agree
- Then the overview shows their five tests
- And the database holds one active consent to the five tests, at the current version, with the age confirmed
- And after a reload the overview still shows the tests
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-02 · happy

- Given a person at the fixture shadow section's gate, with the five tests' consent
- When they see the mood checks in a box of their own, tick every box, and open the section
- Then the mood before is asked
- And the database holds the mood checks' consent and the section's, and the section's opt-in
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-03 · happy · read

- Given a person with the five tests', the mood checks' and the shadow section's consents
- When they open their account page
- Then *Your consents to the five tests* lists the three, each with 18 or over confirmed
- And a reload and a second tab list the same three
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-04 · happy · delete

- Given a person who wrote a reflection in the opened shadow section
- When they withdraw the section's consent on their account page and confirm
- Then the card says it is withdrawn and the section is no longer listed, also after a reload
- And the database holds none of the section's answers but every other answer of the take, and the consent as
  withdrawn
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-05 · happy · update

- Given a person whose consent to the five tests is to older words
- When they open one of the tests
- Then they are on the overview, which says the words changed and asks again
- And agreeing shows the tests, and the database holds the old consent as renewed and a new one at the current version
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-06 · invalid · create

- Given a person on the five tests' consent form
- When they agree without ticking I am 18 or over, then with neither box
- Then the form says the tests are for people 18 or over, then that they must agree to go on
- And no consent is stored, and a test still sends them back to the form
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-07 · invalid

- Given a person at the shadow section's gate who never agreed to the mood checks
- When they tick the section's boxes and 18 or over, but not the mood checks
- Then Open this section stays unavailable, and pressing it opens nothing
- And no consent but the five tests' is stored
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-08 · invalid · update

- Given a person asked to agree again to the five tests' newer words
- When they send the form with only I am 18 or over ticked
- Then the form says they must agree to go on
- And the database still holds their old consent, active and unchanged
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-09 · error · create

- Given a person on the five tests' consent form
- When the network fails as they agree
- Then the form says it couldn't save, and no consent is stored
- And agreeing again once the network is back shows the tests
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-10 · error · delete

- Given a person withdrawing the five tests' consent on their account page
- When the network fails as they confirm
- Then the card says it couldn't save, and the consent is still listed
- And the database still holds it, active
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-11 · error

- Given a person who ticked every box at the shadow section's gate
- When the network fails as they open it
- Then the gate says it couldn't save, and no mood is asked
- And neither consent nor the opt-in is stored
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-12 · security · read

- Given a person with consents of their own
- When another person opens their own account page, and asks the database for the first person's consents
- Then the other person sees no consents card, and the database returns none
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-13 · security · create

- Given a visitor who isn't signed in
- When they open the five tests, and call the database's consent function with the public key
- Then they are sent to sign in, and the database refuses the call
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-14 · security · update

- Given two people with the five tests' consent
- When one of them tries to change the other's consent, their own, or to add one for the other, through the database
- Then each is refused, and both people's consents are as they were
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-15 · security · delete

- Given two people with the five tests' consent
- When one withdraws theirs through the database, then again, then names a scope that isn't one
- Then the first withdrawal ends theirs, the second has nothing to end, the third is refused
- And the other person's consent is still active
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-16 · security

- Given a person at the shadow section's gate who agreed to neither the mood checks nor the section
- When a request to the five tests' route opens the section directly
- Then the route refuses it, and the database holds no opt-in
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-17 · empty

- Given a person with brand data who never agreed to the five tests
- When they open their account page
- Then it shows Your brand data, and no consents card
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-18 · empty

- Given a person who never agreed to the five tests
- When they open their five tests, then one of the tests
- Then the overview is the consent form, with no test listed
- And the test sends them back to the form
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-19 · cancel · delete

- Given a person with a take of the five tests, on their account page
- When they start withdrawing the five tests' consent and press Keep it
- Then nothing changes, in the page or in the database
- And when they withdraw it after all, the card says no consent is active, the take is deleted, and the tests ask
  for the consent again
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-20 · cancel

- Given a person at the shadow section's gate
- When they skip the section
- Then the page says they skipped it, the database holds only the skip, and no consent is given
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-21 · a11y

- Given a person who uses only the keyboard
- When they tick both boxes and agree, reach a section's gate, and open and close the withdrawal dialog on their
  account page
- Then each works by keyboard, Escape keeps the consent, and axe finds no serious violation on the form, the gate or
  the card
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-22 · a11y

- Given a person in the opened shadow section whose mood before was Good
- When their mood after is Okay, then Low
- Then no card shows for Okay; for Low a status named Take a moment is announced, with the local emergency number
  and Find a helpline near you opening findahelpline.com in a new tab
- And axe finds no serious violation
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-23 · happy

- Given a person who just opened the shadow section
- When their mood before is Very low
- Then the support card shows above the section at once, suggesting they skip it or come back another day
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-24 · browser

- Given a person on a 390 px phone
- When they agree to the five tests, reach a section's gate and open their account page
- Then each page fits the screen with no sideways scroll
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-25 · persistence · read

- Given a person who agreed to the mood checks and a section, then signed out
- When they sign in on another browser and open their account page, then the section's gate again
- Then the three consents are listed, and the gate says they agreed to the mood checks instead of asking again
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-26 · happy · read

- Given a person in the opened shadow section with their mood before given
- When they download their brand data from their account page
- Then the file holds their three consents, each with the age confirmed, and their take at its level with each answer's
  words and value, the mood included
- And nothing of what an answer scores
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts

## S622-27 · security

- Given a person in the opened shadow section with their mood before given
- When a super-admin opens their page in the console and shows the take's answers
- Then the console lists the three consents and the take's level, and the mood before reads Withheld: a mood check
- And the audit log holds the look at the answers, with the take's id
- Test: apps/web/e2e/brand-tests-v2-consent.spec.ts
