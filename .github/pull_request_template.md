## What and why

<!-- What changes, and why. Link the issue: "Closes #123". -->

## How it was tested

<!-- Commands run, screenshots for UI changes, manual steps. -->

## Checklist

The [definition of done](https://github.com/pirdehi/xomoni/blob/main/docs/QUALITY-GATES.md#definition-of-done), item by item:

- [ ] The task is linked above: `Closes #N`, `Fixes #N` or `Part of #N`
- [ ] `npm run verify` passes (the pre-push hook runs its fast mode, `verify:changed`; CI runs all of it)
- [ ] Doc comments on new exports; unit README updated if responsibility, files or dependencies changed
- [ ] `docs/ARCHITECTURE.md` and an ADR updated if structure, rules or decisions changed
- [ ] Backend tests (rules, use cases, engine, database) cover the new behavior, including failure and security cases
- [ ] Frontend tests (dashboard or website components) cover what the person sees and does
- [ ] End-to-end test added when the change crosses the browser, the website and Supabase
- [ ] User-facing change: at least 20 scenarios, each with its browser test (ADR-0038), here or in a pull request after the merge (ADR-0068); for a form or data the person owns, create, read, update and delete proven, each succeeding and refused, with `crud:` (ADR-0057); a `CHANGELOG.md` line; the feature in `docs/features.json` and `npm run readme` (ADR-0039). Or the `no-changelog` / `no-scenarios` label, with the reason written here
- [ ] New environment variables documented in `apps/web/.env.example` and set in Vercel
- [ ] The task's issue is linked above and is in its phase's milestone

## Safety (see [docs/PLAYBOOK.md](https://github.com/pirdehi/xomoni/blob/main/docs/PLAYBOOK.md))

- [ ] Pacing, stop rules and item verification are unchanged, or the change is explained above
- [ ] No new extension permissions, or they are justified above
- [ ] No X content, credentials or cookies leave the browser
- [ ] No header forging, captcha solving, proxies, fingerprint spoofing or hidden automation
- [ ] The website still cannot start, resume or approve work on X
