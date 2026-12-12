# User scenarios

Every user-facing task is proven by at least 20 user scenarios, each run in a real browser (ADR-0038, #338). A task is user-facing when it changes what a person sees or does on xomoni.com or in the extension. Its scenarios are written with the task, before or with the code, and reviewed in the same pull request. They are the task's acceptance criteria, and they stay as its regression suite: a later fix to the feature adds its scenario to the same file.

This page is the standard, for people and for AI agents. `npm run scenarios:check` (a step of `npm run verify`) enforces it.

## One file per task

`docs/scenarios/<issue>-<slug>.md`, such as `299-install-page.md`, starting with front matter:

```markdown
---
task: 299
title: Install with one click · 1: a simpler /install now
feature: install-guide
---
```

- `task`: the issue number, the same as in the file's name.
- `title`: the task's title.
- `feature` (optional): the feature's id in `docs/features.json`, once that registry exists (#337).
- `crud` (for a feature that takes or shows a person's data): the operations it offers on that data, `create, read, update, delete` or some of them, or `none (why)` ([below](#a-feature-that-takes-or-shows-a-persons-data)).

After the front matter, a title and a short paragraph may say what the file covers. Then come the scenarios, each under its own heading.

## A scenario

```markdown
## S299-02 · happy

- Given a visitor on /install, at step 1
- When they press Download the latest version at the top
- Then xomoni-extension.zip downloads
- And the guide moves on to step 3 of 5, with the focus on its title
- Test: apps/web/e2e/install.spec.ts
```

- **The heading** is `## S<issue>-NN · <category>`: the id, then one category below. A scenario that proves an operation on the person's data adds it: `## S600-04 · happy · create`. Ids are unique in the file, and their number is the file's task.
- **The steps** are `Given`, `When` and `Then` lines, in that order, each as a list item; `And` adds to the line before it. A long line may go on, indented, on the next.
- **The last line** is either `Test: <path>`, the Playwright spec that proves the scenario, from the repository's root, or `Manual: <reason>`, why no browser test can prove it. A file may have 3 manual scenarios at most.

Describe what the page or the extension really does, from what the person sees: read the code before you write. Never invent behavior to fill a category. If a category can't be met honestly by an automated test, write a manual scenario and give the reason.

## Categories

Each file has at least 20 scenarios, with at least this many in each category:

| Category | What happens to the person | Minimum |
| --- | --- | --- |
| `happy` | The main path works | 3 |
| `invalid` | Wrong or edge-case input | 3 |
| `error` | The network, X, GitHub or Supabase fails | 3 |
| `security` | Another user, signed out, data that must not leave the browser | 3 |
| `empty` | First run, nothing yet | 2 |
| `cancel` | Cancel, confirm, undo | 2 |
| `a11y` | Keyboard only, accessible names, no serious violation | 2 |
| `browser` | Another browser, system or screen size | 1 |
| `persistence` | Reload, a second tab, sign out and in | 1 |

Twenty copies of one test would pass a bare count; the categories make each file cover the different things that happen to a person.

## A feature that takes or shows a person's data

A feature that takes data from a person (a form, a field, an editor, an upload, a setting or switch that is saved) or shows them data they own proves the data's whole life, end to end in a real browser against the local Supabase stack ([ADR-0057](../adr/0057-data-features-prove-their-whole-lifecycle.md), #600). For each operation it offers:

| Operation | Succeeds when | Refused when |
| --- | --- | --- |
| `create` | Valid input is saved: read it back after a reload, or in the database with the test's service role (`e2e/support/admin.ts`), never from a success message alone | The input is invalid (nothing is saved, and the page says why), the visitor is signed out, or Supabase or the network fails (nothing half-saved) |
| `read` | The person sees exactly what was saved, after a reload and in a second tab or session | Another person, or a visitor, asks for it (Row Level Security) |
| `update` | The new value replaces the old everywhere it is shown, and survives a reload | The new value is invalid, the record is another person's, or a save fails (the old value stays) |
| `delete` | The record is gone from every view and from the database; the page's confirmation or undo works; what depends on it goes with it or says so | The record is another person's, the person cancels, or the delete fails (the record stays) |

Declare the operations in the front matter, and mark each scenario that proves one:

```markdown
---
task: 600
title: Saved searches
crud: create, read, update, delete
---

## S600-01 · happy · create

- Given a signed-in person on Watch
- When they save the search "design systems"
- Then it is listed under Your searches, and still there after a reload
- Test: apps/web/e2e/saved-searches.spec.ts

## S600-05 · security · read

- Given a search saved by another account
- When this person opens its address
- Then the page says it isn't found, and nothing of it is shown
- Test: apps/web/e2e/saved-searches.spec.ts
```

- Each declared operation needs at least one scenario where it succeeds (`happy`, `empty`, `cancel`, `a11y`, `browser` or `persistence`) and at least one where it is refused (`invalid`, `error` or `security`). They count towards the twenty and the categories' minimums as any scenario does.
- Declare only what the feature offers. An operation it deliberately leaves out (an audit log that can't be edited) is left out; where a person could try it, a scenario proves it is refused, marked with the declared operation it guards (a `security · read` that shows there's no edit control, for example).
- A feature with fields that keep nothing (a search box, a filter, a calculator) says so: `crud: none (search only: nothing is saved)`.
- From task #600 on, a file whose tests type into a field, choose a file or an option, or tick a box must declare `crud:`. Files written before it are checked once they declare it, and are backfilled when their feature is next changed.

## The test that proves it

Each automated scenario is one Playwright test. Its title starts with the scenario's id, and it carries the tag `@task-<issue>`:

```ts
test('S299-02 the download moves the guide on to unzipping', { tag: ['@task-299'] }, async ({ page }) => {
  // …
});
```

So a task's scenarios run on their own:

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-299
```

The website's tests live in `apps/web/e2e/`, with their helpers in `apps/web/e2e/support/`: the extension played at the page, browsers told apart by their user agent, store listings chosen per test, seeded accounts ([testing](../TESTING.md)).

### The extension's scenarios

A task in the extension proves its scenarios against the built extension in a real browser ([ADR-0040](../adr/0040-test-the-extension-against-recorded-x-fixtures.md), #342). Its tests live in `apps/web/e2e/extension/<slug>.spec.ts` and use the harness instead of the website's `test`:

```ts
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { expect, openXWindow, tabTo, test } from '../support/extension';
import { FIXTURE_ACCOUNT } from '../support/x-fixtures';

test('S400-01 the X window opens, and Home names the account', { tag: ['@task-400'] }, async ({ dashboard }) => {
  await openXWindow(dashboard);
  await expect(dashboard.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  // …
});
```

- Each test gets a fresh install: Xomoni's `dashboard` as it opens itself, with no account until the test opens the X window or an X page.
- x.com is served from synthetic fixtures (`apps/web/e2e/fixtures/x`). A scenario that needs X to answer otherwise (an `error`: a rate limit, X down, a page X changed) adds its own route over the harness's, with `answerWithRate` (X's rate-limit headers and clock, a 429 or a 503), `answerWithLikes`, `answerFrom` (another answer from the fixtures) and `servePage` from `x-fixtures.ts`. `test.use({ xSignedIn: false })` shows X signed out, `setXSession` signs in or out, or in as the other made-up account, during a test, and `test.use({ xHistory: 'long' })` gives the account years of posts, replies, a repost and likes.
- A scenario about a cleanup goes through it as the person does with `apps/web/e2e/support/cleanup.ts`: browsing the profile, Cleanup and its keep rules, the typed DELETE, the risks, and the job's card.
- Nothing reaches the network, and a request to any host but x.com fails the test, which proves `security` scenarios about data that must stay in the browser.
- `a11y`: `tabTo(locator)` for keyboard-only paths, and `expectNoSeriousA11yViolations(page)` for "no serious violation".
- `browser`: CI runs every test again in Microsoft Edge (`e2e-edge`); `test.use({ colorScheme: 'dark' })` is another system setting.

Run a task's extension scenarios with no Supabase:

```bash
npm run test:e2e:extension -w @xomoni/web -- --grep @task-400
```

What only a real X account can show (X's own pages changing, a real rate limit) stays manual, within the 3 a file may have.

## What the check fails on

`npm run scenarios:check` ([`tooling/check-scenarios.mjs`](../../tooling/check-scenarios.mjs), rules in [`tooling/scenarios-lib.mjs`](../../tooling/scenarios-lib.mjs)) lists every problem it finds, file and line:

- front matter that is missing or malformed, a task that isn't the issue in the file's name, a name that isn't `<issue>-<slug>.md`, or a `feature` that isn't in `docs/features.json`;
- fewer than 20 scenarios, or a category under its minimum;
- a `crud:` that isn't some of `create, read, update, delete` or `none (why)`; a declared operation without a scenario where it succeeds, or without one where it is refused; a scenario that names an operation the file doesn't declare, or one with no `crud:` at all; and, from task #600 on, a file whose tests type into a field, choose a file or an option, or tick a box, without `crud:`;
- a heading that isn't `## S<issue>-NN · <category>`, an unknown category, a duplicate id, or an id whose number isn't the file's task;
- steps that aren't Given, When and Then in that order, or a line that is none of a scenario's parts;
- no `Test:` or `Manual:` line, or both; more than 3 manual scenarios, or one without its reason;
- a `Test:` path that isn't a Playwright spec in the repository, or a spec with no test whose title starts with the id;
- that test marked `skip`, `fixme`, `only` or `fail` (on itself, on a group around it, or by a `test.skip()` inside), or without the tag `@task-<issue>` (on itself or on a group around it);
- the other way round, a test whose title starts with an id no scenario has, or that carries `@task-<issue>` without an id of that task, so `--grep @task-<issue>` runs exactly the task's scenarios.

The check reads the files; it doesn't run the tests. CI's `e2e` job does, the website's and the extension's, and `e2e-edge` again in Edge.

## Files

- [`299-install-page.md`](299-install-page.md): the install page, /install, while no store lists Xomoni (#44, #299, #306).
- [`199-cleanup-by-date.md`](199-cleanup-by-date.md): cleanup by date, from the preview and the typed DELETE to the job's pace and its stops, in the extension (#199, #345).
- [`367-keep-rules.md`](367-keep-rules.md): the keep rules of a cleanup, likes, words, pasted links and the person's own threads, at their edges and in what the preview, the backup and the job leave out, in the extension (#367, #345).
- [`17-x-pacing.md`](17-x-pacing.md): within one fifth of X's limits, from the caps and the warm-up the dashboard shows to the waits for X's live limits and the risk ladder's stops, in the extension (#17, #345).
- [`305-one-click-updates.md`](305-one-click-updates.md): updating a zip install in one click, from the folder and the signed release to everything it refuses to install, in the extension as it will run once the release key is set up (#305, #345).
- [`226-sign-out.md`](226-sign-out.md): signing out of Xomoni, with or without the account's data and X's own sign-out, the signed-out page and signing in again, and what a sign-out keeps from X and stops sending, in the extension (#226, #345).
- [`143-private-by-design.md`](143-private-by-design.md): private by design, no telemetry, the copy in this browser's own database and out of x.com's reach, what xomoni.com keeps and shows, and the messages Xomoni refuses, in the extension and on xomoni.com (#143, #149, #233, #345).
- [`185-library.md`](185-library.md): the Library, how much of X's count the copy holds and from where, browsing and searching it a page at a time, and the reads from X that complete it, at their edges and with X's failures, in the extension (#185, #203, #345).
- [`39-live-job-status.md`](39-live-job-status.md): your jobs, live on xomoni.com, from what the extension sends, status only and never X's content, to what the dashboard shows and updates by itself, for whom, and when the network or the live feed fails (#39, #40, #345).
- [`232-one-sign-in.md`](232-one-sign-in.md): one sign-in for xomoni.com and Xomoni, each side with the other played at it: signing in and out from either, the messages Xomoni refuses, and who may send them (#228, #232, #345).
- [`151-update-notice.md`](151-update-notice.md): hearing about new versions, the notice above every page and its security fix that can't be dismissed, and what xomoni.com's database answers a browser's report, in the extension and on xomoni.com (#151, #345).
- [`243-send-to-computer.md`](243-send-to-computer.md): *Send to my computer* on a phone or a tablet, by the share sheet, the clipboard or an email to oneself, each tried only when the one before failed, the link sent as it is with nothing reaching a server, and a computer offered nothing to send (#243, #345).
- [`34-dashboard.md`](34-dashboard.md): the dashboard, Home's status, steps and counts with the chart by year, Activity's jobs and log with its exports, and the themes, with X's warnings and the risks asked first, in the extension (#34, #201, #202, #204, #345).
- [`257-reports.md`](257-reports.md): reports on xomoni.com, weekly, monthly, the year in review, cleanup and the person's own, as tables, CSV or a print to PDF, and the weekly email with the link that stops it (#257, #345).
- [`249-daily-numbers.md`](249-daily-numbers.md): daily numbers, one row per X account per day kept in this browser, from the counts X showed and the likes received between two looks, at their edges, with X's failures, counts only, and deleted with the account's data, in the extension (#249, #345).
- [`97-archive-date-range.md`](97-archive-date-range.md): archiving a date range, the Library's *Download a copy* as a page or as JSON, its dates and kinds at their edges, the page that runs nothing, and a copy made on this computer whatever X or the network does, in the extension (#97, #185, #345).
- [`300-move-your-data.md`](300-move-your-data.md): moving data to a new Xomoni, from *Export everything* to the checked import, what it refuses, and what a file can never do: leave the computer, start a job, speed Xomoni up or lift a stop, in the extension (#300, #345).
- [`391-watch-about-you.md`](391-watch-about-you.md): Watch's ready searches about the person, Mentions of you and Replies to you, with posts from accounts made in the last 30 days marked from X's own answer and counted on the toolbar, in the extension (#391).
- [`304-store-install.md`](304-store-install.md): once a store lists Xomoni, /install as one button for each browser with the zip under *Advanced*, the home page's calls to action, listings that aren't the store's own refused, Xomoni found at its fixed id, and Home's card that moves a zip install to its store, each step the person's own, in the extension built as it will be then (#302, #304, #345).
- [`256-comments.md`](256-comments.md): Comments on xomoni.com, the person's replies found and picked for a cleanup that Xomoni starts only once they confirm, and the replies others wrote to them, kept on the computer for 90 days; on the website with Xomoni played at the page, and in the extension answering the website (#256, #345).
- [`158-watch.md`](158-watch.md): Watch, up to five searches on X's own Latest page, read-only and within Xomoni's read limits, with X's empty, failing and limited answers, in the extension (#158, #345).
- [`184-x-archive.md`](184-x-archive.md): X's archive, asked for on X's own page and imported as it is, dropped, chosen or from Downloads › Xomoni, and every archive it refuses, in the extension (#184, #186, #187, #196, #345).
- [`245-website-dashboard.md`](245-website-dashboard.md): the dashboard on xomoni.com, thirteen places each at its own address, the sidebar on a computer and the bottom bar on a phone, the account and period pickers kept in the address, what an address it can't read shows, and who may see a place (#245, #248, #345).
- [`250-numbers-on-website.md`](250-numbers-on-website.md): *Show my numbers on xomoni.com*, off until the person turns it on, on the website or in Xomoni: one choice for the account, the days Xomoni sends while it is on and everything xomoni.com refuses to store, and off, which deletes every day sent; on the website and in the extension (#250, #345).
- [`233-website-library.md`](233-website-library.md): the Library, Watch and account health on xomoni.com, read from Xomoni in the same browser and kept only in the page's memory: each kind and its search, the searches and what they found, each account's level and pace, what Xomoni refuses to answer, and what never reaches a server; on the website and in the extension (#233, #345).
- [`234-website-settings.md`](234-website-settings.md): Xomoni's settings on xomoni.com, read from Xomoni in the same browser and changed there within its rules: back to Careful but never faster, active hours, safety, notifications and Watch searches; on the website and in the extension (#234, #345).
- [`235-website-cleanup-plan.md`](235-website-cleanup-plan.md): a cleanup planned on xomoni.com, the three questions, what the plan matches in Xomoni's copy and how long it takes, the answers kept in the address, and the hand-over to Xomoni's Cleanup page, where nothing starts until the person confirms; on the website and in the extension (#235, #345).
- [`251-website-actions.md`](251-website-actions.md): Xomoni's actions on xomoni.com, a job's Pause, Cancel and Resume and Open in Xomoni, the dialog when Xomoni can't act from the page, and Xomoni acting only for its own device and never starting work, on the website with Xomoni played at the page and in the extension (#251, #345).
- [`173-two-step-verification.md`](173-two-step-verification.md): two-step verification on xomoni.com, adding and removing authenticator apps, the code after the password, the codes it refuses, and what a session with the password alone can't reach, against the local stack's Supabase Auth (#173, #148, #345).
- [`242-phone-menu.md`](242-phone-menu.md): xomoni.com on a phone, the header's links folded into one menu that opens and closes by pointer, touch or keyboard, its sections reached from any page, the screen turned while it is open, and the full footer under every page, for visitors and signed-in people, with Supabase, GitHub or JavaScript failing (#242, #345).
- [`244-welcome.md`](244-welcome.md): /welcome, the checklist that ticks itself from what the page sees, Xomoni installed, signed in to xomoni.com and Xomoni signed in with you, signing up or in from it and back, a Xomoni gone, silent or out of shape, and the tab Xomoni opens on install and never after an update, on the website with Xomoni played at the page and in the extension (#244, #345).
- [`252-website-analytics.md`](252-website-analytics.md): Overview, Audience, Content and Engagement on xomoni.com, each figure against the period before, the charts by pointer, keyboard and table, what was received marked as an estimate, and only the person's own counts, whatever Supabase or the live feed does (#252, #253, #254, #255, #345).
- [`407-health-alert.md`](407-health-alert.md): the email when X warns an account, turned on and off in Settings, queued once per rise to Retreat or above, made of the handle and fixed words, never sent without the Resend key, and stopped from its link without signing in (#407).
- [`24-preview-before-acting.md`](24-preview-before-acting.md): previewing before acting, what Cleanup's Review shows of the copy, the estimate at the pace a run would use now and over how many days, the JSON backup on this computer, the typed DELETE, and the risks read and I UNDERSTAND typed once for each X account, in the extension (#24, #345).
- [`23-resumable-jobs.md`](23-resumable-jobs.md): resumable jobs: paused, Xomoni closed and opened again, and resumed from where they stopped, with nothing done twice and nothing started by itself, and what interrupts a job waited out, never counted as a failure, in the extension (#23, #345).
- [`20-login-handoff.md`](20-login-handoff.md): the login and X's checks handed to the person: the job waits, says what to do on every page and in a desktop notification, and goes on by itself once X has been ready for 5 seconds, never typing or clicking anything on X's pages, in the extension (#20, #200, #345).
- [`15-beyond-profile-limit.md`](15-beyond-profile-limit.md): reaching past the ~3,200 posts X's profile shows, by searching X for the person's own posts above that count and sweeping the profile first below it, X's archive for what neither shows, and what a job says when search or X's count shows it can't reach everything, in the extension (#15, #345).
- [`21-verified-actions.md`](21-verified-actions.md): acting only on what Xomoni can verify, from what enters the copy a cleanup deletes from to what a job takes up on X's page, leaves alone or stops for, and what counts as removed, in the extension (#21, #345).
- [`430-algorithm-digest.md`](430-algorithm-digest.md): the digest of X's open ranking code on xomoni.com/algorithm, published digests only and as text, real 404s for a draft or an unknown month, no cookie and no request to anyone else, and Reach's link to it (#430).
- [`513-social-previews.md`](513-social-previews.md): links to xomoni.com as LinkedIn, Facebook, X, WhatsApp, Telegram, Slack, Discord, iMessage, Bluesky and Mastodon fetch them: each public page's own address, title, description and share card, the cards' size and weight, what other sites may load, and broken and signed-in links (#513).
- [`423-plan-in-xomoni.md`](423-plan-in-xomoni.md): the plan in Xomoni, heard with the status report, *Your plan* in Settings, Reach's Plus parts opening and closing with it, the 7 days of grace offline, a clock gone back, and nothing a page on x.com can set, in the extension (#423).
- [`541-brand-start-and-tests.md`](541-brand-start-and-tests.md): starting the brand book on xomoni.com, the goal, role and career stage, the age and the consent, then the four tests, each answer saved as it is given and picked up where it stopped, results scored in the database with the change since the take before, retakes that keep every earlier result, and what is refused: another person's test, a visitor, too many writes, and everything while the `BRAND_BOOK` switch is off (#541).
- [`544-my-brand-book.md`](544-my-brand-book.md): My Brand Book in the dashboard, first in its menus with a card on Overview, its journey and next step, steps not built yet never a link, and the sign-up journey: a new account lands on the brand book's start, a page it asked for wins, existing accounts land where they did, the landing never leaves the site, and nothing of it while the `BRAND_BOOK` switch is off (#544).
- [`617-brand-tests-v2.md`](617-brand-tests-v2.md): the five tests' pages behind `BRAND_TESTS_V2`, each started at basic, one part per page for every kind, each answer saved as given under the contract's keys and picked up on any device, a level finished and the same take continued to advanced (open to everyone until payment), a gated section with its mood checks and support card, the test's sources, the sample that saves nothing, and what is refused: answers that don't fit, another person's take, a visitor, another site, and everything while the brand book is off (#617).
- [`621-brand-tests-v2-results.md`](621-brand-tests-v2-results.md): the five tests' results pages, the person's latest finished level scored on the server as its basic or advanced report, the percentiles compared with the test's norm population or the group picked in the address, the lens and its echoes, the sides that start closed, the sources credited once, the finish-first page, and the synthetic sample of all five at both levels; and what is refused: a visitor, another account, an unknown test, a private written answer, and everything while the brand book is off (#621).
- [`622-tests-v2-consent-safety.md`](622-tests-v2-consent-safety.md): the five tests' consent on their overview (18 or over, versioned, asked again when the words change), the mood checks' and each opt-in section's consents at its gate, the support card from the two moods with the international helpline directory, *Your consents to the five tests* on /account withdrawing each and deleting what it covered, the download holding them, the super-admin's console withholding moods and private writing, and what is refused: an empty box, another account, a visitor, and every failure (#622).
- [`548-brand-home.md`](548-brand-home.md): the home page's way into the brand book, brand first (#548): *Get your brand book* through sign-up to the start page, the four steps with where each stands, what the book holds by its four layers with its two lines, its questions, and what stays on xomoni.com; the page with the brand book switched off is proven by unit tests, since the home page is static. The rest of the home page is [`528-home-brand-system.md`](528-home-brand-system.md)'s, rewritten for it.
- [`645-sky-material.md`](645-sky-material.md): Sky material on xomoni.com, Gloock only for display words of 32 px and up with Onest for the rest and Vazirmatn for Persian, Fluent on night, mist and ink with 4 px controls and a night focus ring, every font from the site itself, the tokens on every page, the painting unchanged, with fonts refused, slow or Supabase away (#645).
