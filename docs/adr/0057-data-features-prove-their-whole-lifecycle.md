# ADR-0057: Data features prove their whole lifecycle: create, read, update and delete, in a real browser

- Status: Accepted
- Date: 2026-12-05

## Context

[ADR-0038](0038-user-scenarios-for-every-user-facing-task.md) gives every user-facing task at least 20 user scenarios across nine categories, each proven by a browser test. The categories make a file cover what happens to a person: the main path, bad input, failures, security and the rest. They say nothing about the data a feature keeps.

A feature that takes data from a person, or shows them data they own, can pass all twenty and still lose or leak it:

- a form whose save shows a success message but never reaches the database;
- an update that changes only what the screen shows;
- a delete that leaves the row behind;
- a record another account can read.

Each of these passes a test of the main path. Only a test that follows the data through its whole life catches them. On 2026-12-05 the founder asked that every page published with fields or a form be tested this way: its data created, read, updated and deleted, within the feature being published (#600).

## Decision

1. **A feature that takes or shows a person's data proves each operation it offers on that data**, end to end in a real browser against the real backend (the local Supabase stack). A feature takes data with a form, a field, an editor, an upload, or a setting or switch that is saved.
   - **Create:** valid input is saved. The proof is reading it back, after a reload or in the database through the test's service role, never a success message alone.
   - **Read:** the person sees exactly what was saved, after a reload and in a second tab or session, and another person never sees it.
   - **Update:** a change replaces the old value everywhere the data is shown, and survives a reload.
   - **Delete:** the record is gone from every view and from the database. The page's confirmation or undo works, and whatever depends on the record goes with it or says so.
2. **Each operation is also proven refused.** Invalid input saves nothing and says why. A signed-out visitor, or another person's record, is refused by Row Level Security. When the network or Supabase fails, the data stays as it was.
3. **What a feature doesn't offer is said.** An operation the feature deliberately leaves out, such as editing an audit log, is left out of its declaration. Where a person could try it, a scenario proves it is refused.
4. **The scenarios file declares the operations**, and `npm run scenarios:check` enforces them:
   - The front matter says `crud: create, read, update, delete` (or the ones the feature offers), or `crud: none (why)` for a feature with fields that keep nothing, such as a search box.
   - A scenario names the operation it proves after its category: `## S600-04 · happy · create`.
   - Each declared operation needs at least one scenario where it succeeds (a category other than a refusal's) and one where it is refused (`invalid`, `error` or `security`).
   - A scenario may name only a declared operation.
   - From task #600 on, a file whose tests type into a field, choose a file or an option, or tick a box must declare `crud:`. The checker reads this from the tests themselves.
5. **Older files are held to it once they declare `crud:`.** Each is backfilled in a task of its own, when its feature is next changed.

## Consequences

- A data bug of the four kinds above fails CI before it reaches anyone.
- A scenarios file for a data feature grows by up to eight scenarios. They usually fit within the twenty, since a refusal is also an `invalid`, `error` or `security` scenario.
- A test that proves Create or Delete must read the database or reload the page, not only watch the screen. The e2e helpers' service role (`e2e/support/admin.ts`) makes that possible.
- Files written before #600 aren't enforced until they declare `crud:`. That leaves a backlog, which shrinks as features are touched.

## Alternatives considered

- **A tenth category, `crud`, with a minimum:** it would count scenarios without saying which operation each proves, so four copies of Create would pass.
- **Require `crud:` of every file now:** dozens of existing files would fail at once, and their backfill would block unrelated work.
- **Leave it to review:** that is how the four bugs above get through; the gates exist so that forgetting a rule doesn't skip it (ADR-0037).
