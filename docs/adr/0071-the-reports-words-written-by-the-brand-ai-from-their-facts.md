# ADR-0071: The reports' words written by the brand AI from their facts, checked against them, the scores the fallback

- Status: Proposed
- Date: 2026-12-14

## Context

The five tests' reports ([ADR-0062](0062-results-scored-on-the-server-from-the-takes-own-test.md), #621) are built deterministically: every sentence comes from a score, a line of the test's private report key, or the person's own shared words, and says what it is based on. They are accurate and dry. #636 asks the brand AI ([ADR-0051](0051-a-trained-domain-only-brand-ai.md)) to write the reports' words, basic and advanced, under four conditions:

- every sentence tied to a score or the person's own words, with no generic statement (the Barnum effect);
- non-clinical ([ADR-0052](0052-non-clinical-psychometrics.md)), never for hiring, and nothing violent or cruel (the rule the report's echoes already follow);
- the deterministic report stays the fallback whenever the AI is unreachable, over the person's daily budget, or answers something that fails the checks;
- the private content (the prompts, the report data) stays out of the public repository.

A model told "only say what the scores say" still drifts: it invents a percentile, names a famous person, or writes a sentence true of anyone. A prompt can ask; only a check can hold it. Four things had to be decided: what the AI is given, how its words are checked, when they are written and where they are kept.

## Decision

1. **The AI is given the deterministic report's facts, and nothing else of the person.** `reportFacts` (`modules/brand/domain/report-narrative-v2.ts`) numbers every fact of the report in order (`f1`, `f2`…): a sentence with what it is based on, an item, a score as the page shows it (its scale, band and place among the person's own), an echo by name, or the person's own shared words. Each carries its `names`: what a sentence citing it names. Left out:
   - the closed sections (the shadow sides, in the grip, the unlived life, the reflection): read only when the person opens them, and closest to the mental-health inference ADR-0052 rules out;
   - others' view (the raters' pooled answers): other people's words, for the person to read first;
   - percentiles: they change with the comparison group, and the AI never compares the person with others;
   - the page's fixed notes.

   The facts go in the user message as `report`, through the gateway's task `report` (`report.<level>`), with the knowledge notes on reading the test's scores, the Barnum effect, echoes and the non-clinical standard. Never the person's name, email, answers or private words.
2. **The AI answers `{summary, sections}`, every sentence naming the ids of its facts, and the website checks every sentence.** `checkNarrative` keeps an answer only when:
   - its shape and limits hold: one to six summary sentences, one to five per section, a section at most once and only one it was given, at most 320 characters a sentence and 9,000 in all, plain text;
   - every fact id is one of the report's, and, in a section, one of that section's own;
   - the sentence names something of its facts: a word of their names, what they say or what they rest on (function words and the report's frame aside);
   - every number in the sentence is one of its facts' numbers, so no invented percentile or score;
   - no clinical or medical word, no word about hiring or employers, no violent or cruel word, and no generic Barnum phrase.

   The check runs twice: in the gateway, as the task's validator, so a failing answer is asked for once more with its problems by path (never its words); and again in the use case, before anything is kept. The gateway's clinical rules read every string too. What each sentence is *based on* on the page is its facts' own labels, never the AI's words.
3. **On demand, once per take and level, compared with everyone.** The results page shows the deterministic report at once. When no kept words fit, the page asks for them once as it opens (a Server Action, behind the five tests' switch and the session), and puts them in when they come: the summary first, *Your report in words*, and each section's sentences above the blocks they rest on, which all stay. With a comparison group picked, the page shows the group's report without words: the words are written from the report compared with everyone. The sample's reports have none. A person's rate limit on AI requests and one write at a time per person and test stand before the gateway's budget. Each write is one call (two with the retry) of the day's 60.
4. **Kept in `brand_report_narratives`, one row per take and level, with the digest of the facts.** The digest is SHA-256 of the facts and the contract's version. A row is used only while its digest matches the report's facts *and* its words pass the checks again; otherwise the words are written again and replace it. So a raters' round closed, a section withdrawn, a changed contract or a row changed by hand never shows stale or unchecked words.
   - The person reads their own rows (Row Level Security, with the two-step rule). Only `brand_save_report_narrative` writes, and only for the caller's own take of one of the five tests, at exactly the level `brand_result_input_v2` reports.
   - A row is deleted with its take (cascade), so withdrawing the five tests' consent deletes it. Withdrawing the mood checks' or a section's consent deletes the narratives of the takes it covered ([ADR-0063](0063-the-five-tests-consents-and-the-support-card.md): a report saved before a withdrawal is made again).
   - *Delete my brand data* deletes them, the export holds them (`report_narratives`), and the super-admin's view doesn't show them.
5. **The prompts are private** (`report.basic` and `report.advanced`, in the private seed's `prompts/`, seeded into `brand_prompts` like the rest). The public repository holds the contract, the checks, a synthetic fixture prompt for each key and the fake AI's made-up answer, which CI and the browser tests run with. Basic is short and warm; advanced is deeper and more precise.
6. **Whatever fails, the report shows from the scores.** No prompt seeded, the gateway unconfigured, the budget spent, a timeout, an answer that fails the checks after its retry, the store unreadable or the network down: the page says the report shows from the scores alone this time, and offers *Try the words again* when trying later may help.

## Consequences

- A person reads their results in sentences that sound written for them, each one traceable on the page to the scores it rests on, and the deterministic report keeps its place as the facts below and the fallback.
- Production needs the migration pushed, then the two prompts seeded from the private repository (`tooling/brand-seed.mjs`). Until the prompts are seeded, the gateway is `unavailable` for the task and every report shows from its scores, as today.
- A change to the facts' shape or the checks is a new `NARRATIVE_CONTRACT`, which writes every kept narrative again on its next open.
- The checks are strict on purpose. A false alarm costs a retry or the plain report; a word that slips through costs trust. The word lists live in the domain and are unit-tested, sample report by sample report.
- The eval set is the sample's ten reports (five tests, two levels): grounded words pass, and ungrounded, invented, clinical or generic ones fail, in the unit tests and through the gateway with the fake AI. Checking the real model against it is the maintainer's step before seeding a prompt change, as for the other prompts.
- Follow-ups: an eval script for the real model on the sample reports (like `tooling/brand-ai-eval.mjs` for the guardrail); words for the closed sections, if ever, only with their own consent and checks.

## Alternatives considered

- **The AI writes the whole report, replacing the deterministic text.** The person would lose the line-by-line basis the scores give, and a failure would leave a different page. Keeping the facts under the words, and the facts as the fallback, keeps one report with or without the AI.
- **Write the words when a level is finished.** Every finished level would cost a call, opened or not, and the finishing action would wait on a slow model. On demand costs a call only for reports people read, once.
- **Generate on every open, keep nothing.** A call per view, a budget spent in a day, and words that change between reloads.
- **Trust the prompt alone.** Models invent numbers and names; the grounding check is what makes "every sentence tied to a score" checkable.
- **Ask the model for a free text and match it to the facts afterwards.** Fuzzy, and unprovable sentence by sentence; fact ids per sentence make each claim checkable.
- **Send the closed sections and others' view too.** The most sensitive readings, and other people's words, to a processor for a nicer paragraph; not worth it.
