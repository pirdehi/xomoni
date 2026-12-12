---
task: 637
title: "Raters: close the round, then the report shows the pooled view"
crud: create, read, update
---

# Close the round

Other people's view (#619) comes in rounds ([ADR-0066](../adr/0066-raters-in-rounds-pooled-once-closed.md)): the links a person makes belong to their open round, and *Close the round* on `/brand/raters`, asked first, ends every link still waiting and the round at once. Only then, and only with three answers or more, does the brand perception report (#621) show others' view, pooled from that round alone; while a round is open the report shows how many answered and nothing else, so two views can't be compared to isolate one answer. Links made after closing start a new round, pooled on its own when it closes. The operations: a round is **created** by the first link made (or the first after closing) and a rater's answer is created in it; the person **reads** the round's state on the page and its pooled view in the report; closing **updates** the round and its waiting links.

The tests run against the local stack with the synthetic rater form (`apps/web/test/fixtures/brand-rater-form.json`) and a perception take inserted through the service role. Links and answers are made through the person's own API session and as a visitor through the database's functions, except where a test is about the page.

## S637-01 · happy · update

- Given a person with four links, three of them answered, on /brand/raters
- When they press *Close the round* and confirm in the dialog, which says every waiting link stops working and the view, pooled from 3 people, goes into the report once
- Then the page says *Round closed: 3 people answered* and that their view is in the perception report
- And the waiting link is listed Closed, *Close the round* is gone, the round is closed in the database and the three answers stay
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-02 · happy · read

- Given a person who took the perception test and closed a round of three answers
- When they open the perception test's results
- Then *How others see you* reads from 3 people together, and no rater's own words are on the page
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-03 · happy · create

- Given a person whose round of ten links is closed
- When they open /brand/raters
- Then the form says the links they make now start a new round, and offers ten links again
- And when they make two, after a reload the page counts 0 of 3 for the new round, lists only its two links, and says the last round's view stays in the report until this one closes
- And the database holds the closed round and a new open one
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-04 · invalid · read

- Given a person who took the perception test, with three links and two answers
- When they press *Close the round*, read that with only 2 answers nothing of what they said will show, and confirm
- Then the page says *Round closed: 2 people answered* and that nothing of what they said is shown
- And the report's *How others see you* says the round closed with 2 answers, and nothing is read together
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-05 · invalid · update

- Given a person with the close dialog open on /brand/raters
- When their round is closed in another tab first, and they confirm
- Then the dialog says there is no open round to close, and no second round is made
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-06 · invalid · create

- Given a rater whose link was still waiting when the person closed the round
- When they open their link, or send answers through it
- Then the page says *This link is closed* and the answers are refused as closed
- And nothing is stored
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-07 · error · update

- Given a person with an open round on /brand/raters
- When they confirm *Close the round* and the connection fails
- Then the dialog says the round wasn't closed because the connection failed
- And the round is still open and its waiting links still wait
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-08 · error · create

- Given a person whose round is closed, on /brand/raters
- When they make three links and the connection fails
- Then the page says the links weren't made because the connection failed
- And no new round and no link is stored
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-09 · security · update

- Given a person with an open round, and another signed-in account
- When the other account asks the database to close a round
- Then it is refused, having no round of its own to close: no function lets an account name someone else's
- And the person's round is still open, with its links as they were
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-10 · security · update

- Given a person with an open round
- When a visitor with no account calls the close function
- Then it is refused as not allowed, and the round is still open
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-11 · security · read

- Given a person who took the perception test, with four answers in a round still open
- When they open the perception test's results
- Then *How others see you* says 4 answered so far and that their view shows once they close the round
- And nothing is read together, and no rater's words are on the page
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-12 · security · read

- Given a person who closed a round of three answers
- When one rater withdraws with their link after the round closed
- Then their answer is deleted, two stay
- And the report says the round closed with 2 answers, showing nothing of what they said
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-13 · empty · read

- Given a person who made no link yet
- When they open /brand/raters
- Then the page says *No links yet*, and there is no round to close
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-14 · empty · read

- Given a person who took the perception test and never made a link
- When they open its results
- Then *How others see you* says to invite people who know their work, and that their view shows once the round is closed with at least 3 answers
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-15 · cancel · update

- Given a person with two waiting links, the close dialog open
- When they press *Keep it open*
- Then the dialog closes, the page still counts 0 of 3, the round is open and both links still wait
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-16 · cancel · update

- Given a person with the close dialog open
- When they press Escape
- Then the dialog closes and the round stays open
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-17 · a11y · update

- Given a person with three answers, on /brand/raters
- When they focus *Close the round* and press Enter, then focus the dialog's *Close the round* and press Enter
- Then the round is closed and the page says *Round closed: 3 people answered*
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-18 · a11y

- Given a person with three answers, on /brand/raters
- When they open the close dialog, and then close the round
- Then neither the page with its dialog open nor the closed round's page has a serious accessibility violation
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-19 · browser · update

- Given a person with three answers, on a phone 390 pixels wide
- When they look at *Close the round*, then close the round
- Then the button is at least 44 pixels tall, and the closed round's page fits with no sideways scroll
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-20 · persistence · read

- Given a person whose round of three answers is closed
- When they open /brand/raters, reload it, and open it in a second tab
- Then each says *Round closed: 3 people answered*, with no *Close the round*
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-21 · happy · read

- Given a person who closed a round of three answers, then made four links that were all answered
- When they open the perception test's results while the new round is open
- Then others' view is still the first round's, from 3 people
- And once they close the new round, it reads from 4 people: the new round's answers alone, never with the earlier ones
- Test: apps/web/e2e/brand-rater-rounds.spec.ts

## S637-22 · error · read

- Given a person who took the perception test
- When they open its results and the raters' round can't be read from the database
- Then the page says it couldn't load and to reload, instead of a report without others' view, and the failure is logged
- Manual: the browser tests share one local database that can't be made to fail for one function alone; `apps/web/src/modules/brand/server/results-v2.test.ts` proves it
