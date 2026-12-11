# ADR-0051: A trained, domain-only brand AI, with its knowledge and prompts kept private in the database

- Status: Accepted
- Date: 2026-12-01

## Context

The brand book's analyses, its twenty sections, the interview's questions and the brand coach's answers are written by an AI (#538 to #548). A general chat model, asked plainly, writes plausible but shallow branding advice, answers anything it is asked, and may slip into claims about a person's mental health. Xomoni needs an AI that:

- knows personal branding, branding and the psychology behind them, from sources Xomoni has read and can name;
- answers only within that domain, and politely declines everything else;
- never says anything clinical or diagnostic ([ADR-0052](0052-non-clinical-psychometrics.md));
- costs nothing to run while the brand book is being proven.

Fine-tuning a hosted model isn't free, and a model fine-tuned on too little would be worse than a good model kept on a short leash. The material that makes the AI good — the notes, the prompts, the instruments' items, the gold examples, the rubric and the evals — is Xomoni's own work. Some of it draws on copyrighted sources, which a public repository can't hold, and all of it would be copied by anyone who wanted a ready-made brand AI. The code is public under the MIT licence; this content isn't code.

## Decision

1. **"Trained" means constrained to a body of knowledge Xomoni owns. There is no fine-tuning for now.**
   - **A knowledge base:** notes written in Xomoni's own words, each citing its scientific or professional sources, tagged by the brand framework's layer, by topic and by the brand book's sections. A section's request retrieves its notes by tag. A coach question retrieves by Postgres full-text search, so no embeddings service is needed.
   - **The framework as prompts:** one prompt per task (each analysis, the interview, the coach, the guardrail, each of the twenty sections), versioned.
   - **Gold examples:** a few brand books written by Xomoni, used as references.
   - **A rubric and evals:** a quality rubric per section, an in-domain and out-of-domain eval set with jailbreaks and prompt injections, and a regression run before each change of a prompt.
   - **A guardrail in and out:** a classification step decides whether a request is about the person's brand, career positioning, self-presentation or their own results. Anything else gets a fixed, polite refusal that points back to the brand work. The output is checked too: within the domain, and never clinical or diagnostic.

   Fine-tuning an open-weights model of the same family on this material is for later, once there is enough of it.
2. **The model is GLM-4.7-Flash, through Z.ai's OpenAI-compatible API**, free to use. The gateway (BB.3, #540) is server-only and is configured by `ZAI_API_KEY`, `BRAND_AI_BASE_URL` (Z.ai's API by default) and `BRAND_AI_MODEL` (`glm-4.7-flash` by default). It validates the model's JSON against the brand module's schemas, with time-outs, back-off on 429, a daily budget per person (`brand_ai_usage`, [ADR-0050](0050-brand-data-on-xomonis-server.md)) and a size cap per request. Tests and CI use a deterministic fake, selected with `BRAND_AI_FAKE=1`; they never call the real API. The person's answers go to the AI processor only to make their own analyses, book and coach answers.
3. **The content is private, and lives only in the database.** `brand_instruments`, `brand_kb_entries` and `brand_prompts` hold it, one row per version. It is seeded from a private repository with `tooling/brand-seed.mjs`:
   - The seed directory's layout is `instruments/<key>.json`, `kb/<slug>.md` and `prompts/<key>.md`, each Markdown file with a YAML frontmatter. _Amended on 2026-12-08 (#619):_ and `rater-forms/<key>.json`, the form raters answer ([ADR-0061](0061-raters-answer-by-link-pseudonymous-released-at-three.md)), optional.
   - The tool checks every file with the brand module's own schemas (`apps/web/src/modules/brand/domain`) and the seed as a whole: the four tests with their kinds, every prompt key, at least one note. It reports every problem at once.
   - It prints SQL, or applies it with `psql`: one transaction of upserts by key or slug and version, which change a row only where it differs. Running it twice changes nothing.
   - For an instrument or a prompt, the version seeded becomes the key's active one. For a note, the readers take its newest version.
   - An instrument's version that people have taken is frozen: a trigger refuses to change it, so every result stays explainable by the version it was scored on. A change is a new version. A changed prompt gets a new version too, so each analysis's `prompt_version` names what made it.
4. **Nobody reads the content through the Data API.** Those tables have Row Level Security with no policy. Security-definer readers, callable by signed-in people only, return what one task needs:
   - `brand_active_instruments()`: the active tests, without their items;
   - `brand_instrument(key)`: the active version of one test as a person taking it sees it, without its scoring key ([ADR-0052](0052-non-clinical-psychometrics.md));
   - `brand_kb_search(query, tags, max_entries)`: the newest version of the notes with any of the tags and matching the question, best first, 1 to 20 at a time;
   - `brand_prompt(key)`: the active version of one prompt.

   **The limit of this.** The website's server reads them with the person's session, so a signed-in person could call them too. The readers stop the tables being read whole, in one request, by anyone who opens the site. They don't hide a prompt from a determined person who asks for it by name. The value is in the whole body of work and in how it is kept up, not in any one prompt.
5. **The public repository holds only a synthetic seed.** `apps/web/test/fixtures/brand-seed/` has made-up instruments, notes and prompts, with every prompt key and all four tests, for the tool's and the module's tests. Real content never enters the repository.

## Consequences

- The brand AI's quality comes from content Xomoni keeps improving, and the evals guard it. A prompt change is a new version, run against the evals first.
- Seeding production is a step of its own, after the migration is pushed: the maintainer runs the tool against the private repository (`supabase/README.md`).
- The tool bundles the module's TypeScript with esbuild, so the tool and the module check the same rules. The frontmatter is read with `yaml` (eemeli/yaml, ISC, no dependencies), a new development dependency of the website.
- A free model has limits: about one request at a time, and no promise of uptime. The gateway backs off and says so; nothing is lost, since every step is saved and resumable.
- Changing the model is a setting, not a migration. Fine-tuning later starts from the same knowledge base, gold books and approved books.

## Alternatives considered

- **Fine-tune a hosted model now.** It isn't free, there isn't enough material yet, and a fine-tuned model is still not domain-only without a guardrail.
- **Embeddings and a vector store for retrieval.** Another service and its cost, for a few hundred notes that tags and full-text search find well.
- **The content in the public repository.** Copyrighted sources can't go there, and the work would be copied whole.
- **A service-role key on the website to read the content.** It would hide prompts from people better, but one leaked key would open every table ([ADR-0050](0050-brand-data-on-xomonis-server.md)).
- **A general model with no guardrail.** It would answer anything, and could say something clinical about a person.
