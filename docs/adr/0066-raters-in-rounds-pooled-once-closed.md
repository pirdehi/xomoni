# ADR-0066: Raters answer in rounds, pooled only once a round is closed

- Status: Proposed
- Date: 2026-12-12

## Context

[ADR-0061](0061-raters-answer-by-link-pseudonymous-released-at-three.md) pools raters' answers from three and names a known limit: the pooled view changed with every answer, so a person who kept two views and knew who answered in between could compare them and isolate one answer ("differencing"). [ADR-0062](0062-results-scored-on-the-server-from-the-takes-own-test.md) decided that the perception report shows others' view only once the person closes the round, with at least three answers (the founder's rule of 2026-12-08), and read the round through a port that a stub answered with "no round" until this work (#637).

Closing needs a meaning in the database, not only on the page: if the database kept pooling every answer as it came, the person, their export or the super-admin's view could still read a view that grows answer by answer. And a person will want other people's view again later, which must not reopen the same hole by adding new answers to a view they have already seen.

## Decision

1. **Links belong to rounds.** `brand_rater_rounds` holds one row per round, at most one open per person. A link made with no open round opens one (a trigger on `brand_rater_invites`); a closed round takes no new link. Links made before this change form one open round per person.
2. **Only the person closes their round** (`brand_rater_close_round()`, a security-definer function with no argument): it acts on the caller's own open round, so no account can name another's, and a visitor can't call it. Closing ends every link still waiting or expired (as revoked: the rater sees *closed*) and the round, at once, under the same lock links are made with. With no open round it is refused (`no_round`).
3. **A closed round takes no answer**, whatever a link's own state says: `brand_rater_open` shows a closed round's link as closed, and `brand_rater_submit` refuses it (`closed`).
4. **Only a closed round is pooled.** `brand_rater_aggregate`, and so the person's results, their export and the super-admin's view, reads the latest closed round's answers only, with ADR-0061's rules unchanged. While a round is open, the person sees how many answered and nothing else. `brand_rater_results` says which round it read (`none`, `open` or `closed`).
5. **A new round is pooled on its own**, never with an earlier one: a combined view minus the earlier one would isolate the new answers. The report keeps the latest closed round's view while a new round collects answers, and replaces it when the new round closes.
6. **Withdrawal still works after closing.** A rater's right to withdraw (ADR-0061) comes first: their answer is deleted and the round's view pools one fewer, showing nothing under three.
7. **The report reads the pooled view, never answers.** `domain/raters-release.ts` reads `brand_rater_results` with zod and turns the pooled view into the perception scorer's input (`ratersFromPool` in `domain/scoring-v2/perception.ts`), by kind: the form's `group` choice gives the relationship groups, its first scale how well raters know the work, its first pick the words, and every rated item its attribute by key. What pooling leaves out stays out: an attribute rated by fewer than three has no mean, range or flag, and the raters count as knowing the work little when their mean is at most 2, since how many answered 1 or 2 isn't pooled.

## Consequences

- One view per round: the differencing ADR-0061 names is closed for answers arriving, and what remains is a rater withdrawing after the round closed, which the rater chooses.
- The person must act to see others' view; the page says when enough answered, and the dialog says what closing does before it happens, including when fewer than three answered and nothing will show.
- The rater form's word and rated-item keys must be the perception test's own for the report to read them; the real form is seeded privately (ADR-0051), so the seed is where this is kept.
- The person's delete removes their rounds, and their export lists each round's dates.
- Follow-ups: a retention period for closed rounds (ADR-0061's), and showing earlier rounds' views side by side if people ask for it, each round on its own.

## Alternatives considered

- **A deadline that closes the round by itself.** Simpler to explain, but it closes rounds the person still wanted open, and still needs everything above; the person may close early or late instead.
- **A snapshot of the view at closing.** It would never change, but a withdrawn answer's words would stay in it, against the rater's right to withdraw.
- **One view over every round.** More raters per view, but each new round's answers could be isolated by comparing it with the last.
- **Closing on the page only, the database pooling every answer.** The export and the super-admin's view would still grow answer by answer.
