---
task: 620
title: 'Tests v2: the free and paid levels, with an adjustable price and six months'' validity'
crud: create, read
---

# The advanced level of the tests, bought once

The basic level of each test is free. The advanced level of all five tests and the advanced brand book are one purchase on Polar, not a subscription, valid for six months; after that it is out of date and a refresh costs half the price. The first beta buyers pay a founding price while seats last, held on the server. The person's data here is their order: created by paying on Polar's checkout (through Polar's signed webhook) and read on `/account/billing`. They can't change or delete it on the site: a refund is asked for by email, and Polar's refund ends the level. These scenarios run against the local Supabase with the fake Polar (`e2e/support/polar.ts`); the rule itself is unit-tested in `modules/billing/domain/advanced.test.ts` and in `supabase/tests/database/advanced_level.test.sql`.

## S620-01 · happy · create

- Given a signed-in person who never bought the advanced level, sales open and founding seats left
- When they press Buy the advanced level on Billing and pay on Polar's checkout
- Then Polar's checkout was for the advanced level's product with the founding discount, for their account only
- And Billing says Active until the day six months on, and Bought at the founding price, with nothing to buy
- And the database has one founding order for them
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-02 · happy · create

- Given a person whose advanced level was bought 200 days ago
- When they open Billing
- Then it says Out of date since the day six months after the purchase, that their advanced results stay readable, and that a refresh costs half the price
- And when they press Refresh the advanced level and pay, the checkout was for the refresh's product without the founding discount
- And the level is active for six months from the refresh
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-03 · happy

- Given a person with an active advanced level
- When Polar sends its signed event that the order was refunded
- Then the webhook applies it, and after a reload Billing says they haven't bought the advanced level
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-04 · invalid

- Given a person with a refresh order and no purchase before it
- When they open Billing
- Then the level isn't open: it says they haven't bought it, and offers the advanced level, not a refresh
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-05 · invalid

- Given a person with an active advanced level
- When Polar sends a signed event that part of the order was refunded
- Then the webhook answers 202 and changes nothing, and Billing still says Active until the same day
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-06 · invalid · create

- Given every founding seat taken
- When a person who never bought presses Buy the advanced level
- Then Billing says nothing of a founding price, and Polar's checkout carries no discount
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-07 · error · create

- Given a signed-in person on Billing, and Polar failing
- When they press Buy the advanced level
- Then the page says it couldn't reach Polar and nothing was charged, they stay on Billing, and no order is stored
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-08 · error

- Given Polar's webhook event is late
- When a person pays for the advanced level and comes back to Billing
- Then the section says it is confirming the payment, and nothing is stored yet
- And when they press Refresh, the order Polar has is written, and after a reload the level is active
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-09 · error

- Given Polar refusing the site's access token
- When a person presses Buy the advanced level
- Then the page says payments aren't set up on this site yet, and no checkout is made
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-10 · security · read

- Given a visitor who isn't signed in
- When they open /account/billing
- Then they are sent to sign in, and come back there after, with no advanced level shown on the way
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-11 · security · read

- Given another account with an active advanced level
- When this person opens Billing
- Then they see that they haven't bought it, and nothing of the other account's order
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-12 · security · create

- Given an order event for a person
- When it reaches the webhook changed after signing, signed with another secret, or not signed at all
- Then each is refused with 401, no order is stored, and Billing says they haven't bought the advanced level
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-13 · security

- Given a signed order event that was applied
- When the same delivery comes again
- Then the webhook answers that it was ignored, and the account still has one order
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-14 · empty · read

- Given a new account
- When it opens Billing
- Then the Advanced tests section says the basic level of each test is free, the advanced level is one purchase, not a subscription, valid for six months, that it isn't bought yet, and that Polar's checkout shows the price, with no amount on the page
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-15 · empty

- Given sales aren't open yet
- When a signed-in person opens Billing
- Then the section says the advanced level isn't on sale yet and is open to everyone as a preview, with no button
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-16 · cancel

- Given a person on Polar's checkout for the advanced level
- When they press Back
- Then they are on Billing again, the level isn't bought, and no order is stored
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-17 · cancel

- Given one founding seat left, and a person who went to the checkout and came back
- When they press Buy the advanced level again
- Then the new checkout still carries the founding discount: the seat their first checkout held is still theirs
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-18 · a11y

- Given a signed-in person on Billing
- When they use only the keyboard to reach Buy the advanced level and press Enter
- Then Polar's checkout opens
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-19 · a11y

- Given Billing with the level not bought, in light and dark mode, then out of date, then active
- When axe checks the page
- Then it finds no serious or critical violation
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-20 · browser

- Given a phone's screen, 390 pixels wide
- When a person opens Billing
- Then nothing is wider than the screen, Buy the advanced level can be reached, and axe finds nothing serious
- Test: apps/web/e2e/advanced-level.spec.ts

## S620-21 · persistence · read

- Given a person with an active advanced level
- When they reload Billing, open it in a second tab, and sign out and in again
- Then each time it says Active until the same day
- Test: apps/web/e2e/advanced-level.spec.ts
