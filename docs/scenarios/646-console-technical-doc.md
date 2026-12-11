---
task: 646
title: 'Console: Technical doc, the project''s technical documentation in the sidebar'
crud: none (view-only: the page shows the repository's technical documentation and takes nothing)
---

# Technical doc in the console

The super-admin console has a page for the project's technical documentation, _Technical doc_ in its sidebar right after _Sky material_, at `/product/technical-doc` (#646). It holds the technical handbook for developers, `docs/TECHNICAL.md`: the stack, the website, the extension, the backend, the shared packages, the external services, security, testing, CI/CD, releases, deployment, local development and the conventions of a change.

- **One source:** the page draws the same Markdown a developer reads on GitHub. `npm run technical-doc` writes it into `apps/web/src/modules/admin/server/technical-doc-source.ts`, and a test fails while the two differ. That copy is server-only: the browser gets the text only after the super-admin check, never in a static file anyone can download.
- **Drawn, never injected:** a small reader (`domain/markdown.ts`) turns the Markdown into headings, paragraphs, lists, tables, code, quotes and rules drawn as React elements; HTML in the text stays text.
- **Contents:** the sixteen sections, with their subsections, beside the text on a computer and above it on a phone; each heading's anchor is GitHub's, so a link to a section works in both places.
- **Links:** a link to another section stays on the page; a link to a file of the repository opens it on GitHub, and any other link opens its page, each in a new tab with no way back; a link to anything else is drawn as text.

The page is view-only. Only a super-admin sees it, as every console page. No test reaches GitHub: each answers it with a page of its own, or refuses it.

The tests run against the local stack, with a super-admin made as the maintainer makes one (ADR-0048).

```bash
supabase start
npm run test:e2e -w @xomoni/web -- --grep @task-646
```

CI runs every scenario in Chromium (`e2e`) and again in Microsoft Edge (`e2e-edge`).

## S646-01 · happy

- Given a super-admin in the console
- When they choose Technical doc in the sidebar, the entry right after Sky material
- Then the page opens at /product/technical-doc, Technical doc is marked in the sidebar, and its contents list the
  sixteen sections in order
- And each contents link brings its section's heading to just below the console's header, the address naming it
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-02 · happy

- Given the Technical doc page at the technology stack
- When the super-admin reads it
- Then the stack's table names Next.js, Fluent UI React v9, PostgreSQL on Supabase and GitHub Actions with Vercel and
  the Supabase CLI, the website, extension and backend have their sections, and CI/CD's table has a row for each job branch protection requires (verify, database, changes, e2e)
- And the system's diagram is drawn as code
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-03 · happy

- Given the Technical doc page
- When the super-admin opens the link to ARCHITECTURE.md
- Then the file opens on GitHub, on the repository's main branch, in a new tab
- And the link under the title opens docs/TECHNICAL.md itself, and the console stays where it was
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-04 · happy

- Given the Technical doc page at the repository's scripts
- When the super-admin follows the link §11.2 in the text
- Then the page moves to The local gate, in the same tab, the address naming it
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-05 · invalid

- Given a super-admin
- When they open an address under /product/technical-doc that doesn't exist, such as /product/technical-doc/ci-cd
- Then they get the site's 404 with a 404 status, and no word of the document
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-06 · invalid

- Given a super-admin
- When they open the page at an anchor it doesn't have, or with a query and an anchor holding markup
- Then the page opens as it is, at the top, with all its contents, and nothing of the markup is drawn or run
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-07 · invalid

- Given a super-admin
- When they open the address in other letters (/product/Technical-Doc, /product/TECHNICAL-DOC) or a near miss
  (/product/technical-docs, /product/technicaldoc)
- Then each is the site's 404 with a 404 status
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-08 · error

- Given GitHub can't be reached
- When a super-admin opens the Technical doc page
- Then every section is there, and nothing was asked of GitHub
- And opening the link to docs/TECHNICAL.md asks GitHub for that file in a new tab, leaving the console as it was
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-09 · error

- Given the Technical doc page is open
- When the network drops
- Then the page stays whole, and its contents still move to each section
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-10 · error

- Given the Technical doc page is open
- When the session ends elsewhere and the super-admin reloads
- Then they are on the console's sign-in, with no word of the document
- And signing in brings them back to Technical doc
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-11 · security

- Given a signed-in account that isn't a super-admin
- When it opens /product/technical-doc, at no section or at one
- Then it gets the site's 404 with a 404 status, with no console, no Technical doc and no word of the document
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-12 · security

- Given a signed-out visitor
- When they open /product/technical-doc
- Then they are sent to the console's sign-in, which will bring them back to it
- And the answer they got holds no word of the document
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-13 · security

- Given a super-admin on the Technical doc page
- When the page loads and they scroll to the end
- Then nothing is asked of any site but xomoni.com and its Supabase project
- And every link that leaves is https, opens in a new tab with no opener and no referrer, such as QUALITY-GATES.md on
  GitHub
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-14 · empty

- Given a super-admin who opens Technical doc for the first time, at no section
- When the page appears
- Then it is at the top, with its heading in view, no message, and nothing to fill in, press or send
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-15 · empty

- Given a super-admin just made, who has done nothing in the console yet
- When they open Technical doc
- Then the whole document is there, from its snapshot note to its last section, since nothing of it comes from the
  database
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-16 · cancel

- Given the super-admin followed a contents link to Local development
- When they press Back
- Then the page is at its top again, with the address of the page alone
- And Forward goes back to Local development
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-17 · cancel

- Given a phone, on the Technical doc page
- When the super-admin opens the console's menu and closes it with Escape
- Then the menu closes and they are still on Technical doc, which the menu marked
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-18 · a11y

- Given the Technical doc page, with the keyboard only
- When the super-admin tabs from the first contents link to the next and presses Enter
- Then the page moves to that section
- And a table and a block of code each take the focus, so the keyboard can scroll them
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-19 · a11y

- Given the Technical doc page in the light theme and in the dark
- When axe checks it
- Then there is no serious or critical violation
- And every link that opens a new tab says so in its name, and every table is a region named by its columns
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-20 · browser

- Given a phone 390 pixels wide
- When the super-admin opens Technical doc from the console's menu
- Then the menu closes, the contents come before the text, and the page doesn't scroll sideways, even at CI/CD's wide
  tables
- Test: apps/web/e2e/console-technical-doc.spec.ts

## S646-21 · persistence

- Given the Technical doc page at CI/CD
- When the super-admin reloads it, and opens the same address in a second tab
- Then both show CI/CD just below the console's header
- Test: apps/web/e2e/console-technical-doc.spec.ts
