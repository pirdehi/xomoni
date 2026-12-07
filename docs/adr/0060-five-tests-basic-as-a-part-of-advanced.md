# ADR-0060: The five tests, basic as a part of advanced, every item Xomoni's own

- Status: Accepted
- Date: 2026-12-07

## Context

The brand book starts from four tests (#541, [ADR-0052](0052-non-clinical-psychometrics.md)): the archetypes, personality, values and a professional questionnaire, each one kind of instrument, a Likert inventory or a questionnaire. Phase 23 ([milestone](https://github.com/pirdehi/xomoni/milestone/16)) replaces them with five deeper tests: personality, values and the why, strengths and career interests, archetype and shadow, and brand perception, which asks other people too (#619). Each has a free **basic** level and a paid **advanced** one (#620).

Three things the first contract can't hold:

- **One test mixes kinds of question.** The values test has statements on a 6-point scale, cards sorted into piles and ranked, two-pole sliders and written prompts; the archetype test has statements, scenarios to choose from, most-and-least blocks and an opt-in reflection.
- **Levels.** Someone who moves from basic to advanced must never be asked again what they answered.
- **Sensitive sections.** The reflections on the unlived life and on the shadow need an opt-in, the age confirmed again, and a mood check before and after, so the person can be offered support (#622).

Most items are Xomoni's own work. The founder decided on 2026-12-07 that the personality test uses a public-domain item pool verbatim, credited, and that its reports show the person against published norms as well as against themselves. The same day, the founder decided that every test's results page lists its scientific and research sources.

## Decision

1. **The five tests and their keys:** `personality`, `values-why`, `strengths-career`, `archetype-shadow` and `brand-perception`. They are written in **contract v2** (`modules/brand/domain/instrument-v2.ts`, `"schema": 2`), beside the first contract, which the four tests keep until the five are switched on (#617).
2. **A test is made of parts.** A part is one of eight kinds: `likert` (statements on a scale of 2 to 11 points, such as 1–5, 1–6, 1–7, 0–10 or −3 to 3, named by a label per point or by anchors; scored by dimension, centred on the person's own mean, or not at all; optionally answered once per column, such as now and in a year), `choice` (one or several options, each of which may score a dimension), `forced-choice` (blocks of 3 to 6 statements, most and least like me, each statement a different dimension), `cards` (sorted into 2 to 5 piles, then the top ones ranked), `sliders` (two poles on a scale centred on 0), `written` (prompts, skippable and private unless they say otherwise), `gated` (an opt-in section for people 18 or over, with a mood check before and after) and `rater-form` (what other people answer, #619). Dimensions are the test's own and may be grouped into domains (facets and domains, strengths and their families, values and their groups).
3. **Basic is a part of advanced.** Every part and every question has a level. Advanced asks every question; basic asks only the basic ones. An advanced part can't hold a basic question, and the basic level must ask something. So the basic level's questions are always among the advanced level's, in the same order, and moving up asks only the rest (`levelKeys`, `advancedOnlyKeys`).
4. **Every item is Xomoni's own, unless it says whose it is, and every test names its sources.** A test carries its `references`: the scientific and research sources its results page lists under *Scientific and research sources*, each a citation in plain text and an https link or none, the links opened in a new tab with `rel="nofollow noopener noreferrer"` (#617). A test whose items come from elsewhere (a public-domain pool used verbatim) carries an `attribution` too, its credit with its links, shown in that same list rather than as a line of its own; a norm sample's credit is one of its references. The names a person sees for its dimensions and domains are Xomoni's own, non-clinical words, whoever wrote the items. No proprietary or licensed test is copied, named in product text or used.
5. **Norms are optional.** A test may carry the norms it is scored against (#618): the norm sample (its name, size, source and licence), its groups (such as sex and age band), and for each scored dimension or domain a percentile table from the raw mean score, for everyone or per group. A test of Xomoni's own items has none yet, and its results are shown against the person's own profile only.
6. **What stays private:** the items' words, the scoring key (which dimension an item, option, statement, card or pole measures, which items are reversed, the piles' points, the tags), the norms, and the reports' rules. They are seeded from the private repository into `brand_instruments` ([ADR-0051](0051-a-trained-domain-only-brand-ai.md)), never into this one, whose fixtures are synthetic. A person taking a test sees its words but not its scoring key or norms (`publicInstrumentV2`); the server scores it (#618).
7. **The database holds both contracts.** `brand_instruments.schema_version` is 1 for the four tests and 2 for the five, whose kind is `parts`. The seed tool checks every rule of the contract before it writes; the database checks the frame (`brand_valid_instrument_v2`): the schema, key and version, a title and intro, one to twenty parts of known kinds with keys and levels, a basic part, a gated section's age, opt-in and mood checks, and a rater form's minimum of three. A version people have taken stays frozen, its contract included.
8. **The four tests keep working until the five are switched on.** Until #617, `brand_active_instruments`, `brand_instrument` and `brand_start_test` read only the first contract, so a v2 test seeded active is never listed, shown or started.

## Consequences

- The private drafts become seed files that the same checker reads; a draft that doesn't fit is refused with every problem at once, by path.
- The pages (#617) draw one component per kind and save answers under the keys the contract names: a Likert, choice, slider or written item's key, a forced-choice block's, a card's (its pile) and a cards part's own (its ranking), and for a gated section its own key (the opt-in) and its mood checks'. Answers to columns, sliders' importance and card notes are values under those keys.
- The pages (#617) keep one take per test and level it: a take starts at basic, and continuing to advanced opens the same take again at advanced (`brand_continue_advanced`, when the access port says `active`; the founder decided on 2026-12-07 that payment comes last, so it is open to everyone until the payment task, #620), so nothing answered is asked again. The database checks every answer against its kind, the take's level and a gated section's opt-in (`brand_v2_checked_answer`), with the same rules as `domain/answers-v2.ts`. The five tests sit behind their own switch, `BRAND_TESTS_V2`, until #621 moves the brand book to them.
- Scoring (#618) reads the scoring key, the norms and the tags on the server only. Changing how a kind is scored changes the domain's engine and the database's together, as for the first tests.
- A part kind or a field the contract doesn't name is refused, so a new kind of question is a change to the contract, its checker, the database's frame and this record.
- Norms add a licence to keep: the norm sample's source and licence are in the test, and the credit is shown wherever its results are.

## Alternatives considered

- **Five tests per contract-v1 instrument, one kind each.** One test would be several instruments, with no shared dimensions, levels or order, and the person's journey would split.
- **Basic and advanced as two instruments.** Moving up would ask everything again, or need a mapping between two versions of every item.
- **The whole contract checked in SQL.** The checker would exist twice in two languages; the database checks the frame, and the one checker is the seed tool's, which runs before anything is written.
- **Norms in their own table.** They belong to the version of the test they were made for, so they are frozen with it.
