---
task: 619
title: "Tests v2: other people's view, invited by link, with no account"
crud: create, read, update, delete
---

# Other people's view, invited by link

For the brand perception test (#619, [ADR-0061](../adr/0061-raters-answer-by-link-pseudonymous-released-at-three.md)), a person makes 1 to 10 personal links on `/brand/raters` (three to start: nothing is shown until three people answer), each with the name the raters see and a label only the person sees, and copies each once: Xomoni keeps only a fingerprint of a link. A rater opens their link on `/rate/<token>` with no account, reads the form's own privacy notice, answers, confirms they are 18 or over, and sends once; they can withdraw, or decline, with the same link. The person sees each link's state (waiting, answered, expired, closed) and how many are in each, never what anyone said, and revokes a link not answered. The operations: a link and a rater's answer are **created**; the person **reads** their links' states; revoking **updates** a link to closed; a withdrawal **deletes** an answer.

The tests run against the local stack with a synthetic rater form (`apps/web/test/fixtures/brand-rater-form.json`): the real questions are private. Links are made through the page where a test is about making them, else through the person's own API session; raters answer in a browser with no session, or as a visitor through the database's function.

## S619-01 · happy · create

- Given a person who agreed to the brand book's consent, on /brand/raters
- When they make 3 links labelled Ana, Ben and Cy, with the name Pia
- Then *Your new links* shows each link's address to copy, once, with a warning to copy them now
- And after a reload the new links are gone from the page, and the three are listed as Waiting, and stored with their labels
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-02 · happy · create

- Given a person with three links
- When a rater with no account opens one, reads the privacy notice, answers every question, confirms 18+ and sends
- Then they are thanked and offered *Withdraw my answers*, and their answer is stored
- And nothing on the page promises an email or a reminder: Xomoni keeps no rater's address
- And the person's page says 1 of 3 answers so far and the link Answered, without any of the answer's words
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-03 · happy · read

- Given a person whose three links were answered
- When they open /brand/raters
- Then it says 3 people answered and their view is released, pooled, for the report
- And no answer's words are anywhere on the page
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-04 · empty · read

- Given a person who made no link yet
- When they open /brand/raters
- Then a card *No links yet* says they haven't made a link yet and to start with three
- And there are no counts of links by state, no count of answers and no empty list of links
- And the form suggests 3 links
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-05 · empty

- Given a new person on their tests page
- When they follow *Invite people to share their view*
- Then they reach other people's view at /brand/raters
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-06 · invalid · create

- Given a person on /brand/raters
- When they make links with a blank name
- Then the field says to give the name their raters know them by
- And no link is made
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-07 · invalid · create

- Given a rater on a waiting link
- When they send with nothing answered, then with everything but the 18+ confirmation
- Then the page says which answers are missing, and that the confirmation is needed
- And every one of those messages is the same red, the words' and the ratings' groups included, never the page's grey
- And nothing is stored
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-08 · invalid · create

- Given a link that was answered
- When it is opened again, and a second answer is posted for it
- Then the page says it was answered and shows no form and no answer
- And the second answer is refused (409), with one answer stored
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-09 · invalid · create

- Given a link past its 14 days, never answered
- When the rater opens it and an answer is posted for it
- Then the page says the link is closed, the answer is refused (410), and nothing is stored
- And the person's list shows it Expired
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-10 · security · read

- Given a person's link labelled "Private label"
- When another account opens its own /brand/raters, and tries to revoke that link through the API
- Then it sees no link of the person's, only its own empty page
- And the revocation is refused as if the link didn't exist, and the link stays waiting
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-11 · security · read

- Given a person's link
- When a rater opens it
- Then they see only the name the person chose, never the person's email
- And the page is sent with `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-12 · security · create

- Given a token that names no link
- When it is opened, and another site posts to the rater route
- Then the page is the site's 404
- And the other site's request is refused (403)
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-13 · security · create

- Given a person signed in
- When they open their own link and send answers
- Then the page says the link is for other people's view, so they can't answer it themselves
- And nothing is stored
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-14 · security · read

- Given the brand book switched off
- When a rater opens a link, and the person opens /brand/raters
- Then both are the site's 404, with no form
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-15 · error · create

- Given a person on /brand/raters
- When making links can't reach the server
- Then the page says the links weren't made because the connection failed
- And no link is stored
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-16 · error · create

- Given a rater on a waiting link
- When sending can't reach the server
- Then the form says something went wrong, keeps every answer, and stores nothing
- And sending again once the connection is back stores the answer
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-17 · error · delete

- Given a rater on an answered link
- When their withdrawal can't reach the server
- Then the dialog says something went wrong
- And the answer stays stored
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-18 · error · update

- Given a person's waiting link labelled Dee
- When revoking it can't reach the server
- Then the dialog says the link wasn't revoked
- And it stays waiting
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-19 · cancel · update

- Given a person's waiting link labelled Eve
- When they choose Revoke and then *Keep it*, then Revoke and *Revoke the link*
- Then the first leaves it waiting, and the second shows it Closed, after a reload too
- And the rater's link then says it is closed
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-20 · cancel · delete

- Given a rater on an answered link
- When they choose *Withdraw my answers* and *Keep them*, then withdraw for real
- Then the first keeps the answer, and the second deletes it and closes the link
- And the person sees the link Closed and 0 of 3 answers
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-21 · invalid · delete

- Given an answered link
- When a withdrawal is posted for a token that names no link, or one of the wrong shape
- Then it is refused (404)
- And the answer stays
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-22 · invalid · update

- Given a person's link labelled Gus that was answered
- When they look at it, and try to revoke it through the API
- Then the page offers no Revoke for it
- And the database refuses, the answer being the rater's to withdraw
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-23 · happy

- Given a person's link labelled Hal, waiting for eight days
- When they open /brand/raters
- Then the link offers *Copy a reminder*
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-24 · a11y

- Given a person's page with a link, and a rater's form
- When each is checked with axe
- Then neither has a serious or critical violation
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-25 · a11y · create

- Given a rater on a waiting link
- When they answer every question and send with the keyboard alone
- Then they are thanked, and their written answer is stored
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-26 · browser · create

- Given a rater on a phone 390 px wide
- When they open their link and send
- Then the form fits with no sideways scroll, its button is at least 44 px tall, and the answer is stored
- And each rated item's seven points sit on one row, each at least 44 px tall, under the scale's end words, with *Can't say* on a line below, each radio keeping its whole name (`1 · Fixture low`)
- And the person's page on a phone has no sideways scroll either
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-27 · persistence · read

- Given a rater who just sent their answers
- When they reload, and open the link in a second tab
- Then both say the link was answered
- And the person's page shows it Answered, after a reload too
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-28 · happy · delete

- Given a rater who would rather not take part
- When they choose *I'd rather not take part* and confirm
- Then the page says their link is closed
- And the link is stored as withdrawn, with no answer
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-29 · happy · create

- Given a person on /brand/raters with the name Pia
- When they make 3 links labelled Ana, Ben and Cy
- Then the three label fields are empty again, the name and the count kept, so a second click can't make the same links
- And when they then make 2 links labelled Dee and Eli and reload, the list shows Ana, Ben, Cy, Dee, Eli: in the order made, oldest first, as stored
- Test: apps/web/e2e/brand-raters.spec.ts

## S619-30 · happy · read

- Given a rater with no account on a waiting link
- When they open it, and after they send
- Then the header holds the logo alone: no site links, no *Install*, no *Sign in*, no menu
- Test: apps/web/e2e/brand-raters.spec.ts
