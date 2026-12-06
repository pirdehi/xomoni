# ADR-0052: Non-clinical psychometrics: public-domain or Xomoni's own instruments, for people 18 or over

- Status: Accepted
- Date: 2026-12-01

## Context

The brand book starts from who a person is: their brand archetype, their personality and their values, measured by tests they take on xomoni.com (#541). Psychometric tests come with three risks:

- **Clinical claims.** A personality result read as a diagnosis, or advice that sounds like therapy, can hurt someone and is not what Xomoni does.
- **Licences.** Many well-known instruments are proprietary: their items, scoring and names may not be copied or used without a licence.
- **Weak validity.** Some popular instruments have weak evidence behind them, and a brand built on them is built on sand.

The tests' results also feed an AI that writes about the person ([ADR-0051](0051-a-trained-domain-only-brand-ai.md)), and the super-admin can read them ([ADR-0050](0050-brand-data-on-xomonis-server.md)).

## Decision

1. **Every result is personality and brand insight, never a diagnosis.** The test pages, the analyses and the book say so. The brand AI's output check refuses clinical or diagnostic statements (BB.3, #540), and its prompts and evals hold it to that.
2. **The instruments are public domain or Xomoni's own:**

   | Test | Key | Instrument |
   | --- | --- | --- |
   | Brand archetype | `archetypes` | Xomoni's own inventory of the 12 brand archetypes, after Mark and Pearson. The proprietary PMAI is not used. |
   | Personality | `big-five` | The IPIP 50-item Big-Five Factor Markers (Goldberg, 1992), public domain ([ipip.ori.org](https://ipip.ori.org/)). |
   | Values and motivations | `values` | Xomoni's own exercise, informed by Schwartz's theory of basic human values. The PVQ is not copied. |
   | Professional | `professional` | Xomoni's own questionnaire: role, expertise, achievements, goals, audience. It has no scores; the answers are kept. |

   **Not used:** MBTI, DiSC, CliftonStrengths, the VIA Survey and the PMAI, which are proprietary, or weak on validity, or both.
3. **People must be 18 or over.** The consent says so, with what is stored, who can see it and which AI processor reads the answers. `brand_start` records the time of the consent and the version of its text (`consent_at`, `consent_version`), and `brand_start_test` refuses a test until it is given.
4. **One scoring rule, kept in the database.** The rule is fixed for every Likert test:
   - a reverse-keyed item counts as `min + max − v`;
   - a dimension's score is the mean of its items, scaled to 0–100 with one decimal, a half rounding up;
   - for the archetypes, the primary is the highest dimension and the secondary the next, a tie going to the dimension listed first;
   - a test is complete only when every item is answered (a questionnaire's every required item).

   The database scores a test when it is finished (`brand_score_session`, called by `brand_complete_test`). So which dimension an item measures, and whether it is reversed, is never shown to the person taking the test: `brand_instrument(key)` leaves it out, and nobody can steer a result by reading it. The website's scoring engine (`modules/brand/domain/scoring.ts`) is the same rule, for previews and checks. Both are tested on the same case with the same numbers, and both work in whole numbers, so they agree to the last decimal.
5. **A version that people have taken never changes.** A changed instrument is a new version, and each session keeps the version it was taken on ([ADR-0051](0051-a-trained-domain-only-brand-ai.md)).

## Consequences

- No licence fee and no licence risk for the tests. Their quality is Xomoni's to show: the archetype inventory and the values exercise are Xomoni's own work, and their items and keying stay private.
- The pages and the book carry a short non-clinical note. A person who seems to need more than brand advice is pointed back to the brand work, never assessed.
- Changing how a test is scored means changing the database's function and the domain's engine together, with their shared test case.
- The age rule is stated and agreed to, not verified: Xomoni doesn't ask for proof of age.

## Alternatives considered

- **Licensed instruments (MBTI, CliftonStrengths, the PMAI).** Licence costs and terms, and for some, weak validity.
- **No tests, only an interview.** The interview alone gives the AI less to stand on, and the person no results they can compare when they retake a test.
- **Score in the browser.** The browser would need the scoring key, and a person could read it and steer their result.
