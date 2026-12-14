# ADR-0067: The plan lives in the product console, not in the repository

- Status: Accepted
- Date: 2026-12-13

## Context

Xomoni kept its plan in two roadmaps: `docs/ROADMAP.md` in the repository (English, phase by phase, every task ticked with its pull request) and a Persian roadmap on Claude. The Claude roadmap had been out of reach since 2026-11-03 and stopped at Phase 8; the founder deleted it on 2026-12-13. Meanwhile the founder plans and follows the product in the super-admin console on xomoni.com ([ADR-0048](0048-a-private-product-document-for-super-admins.md)): the product document at `/product/document`, the project's management, and `/product/roadmap`, published from the private PM dashboard. Keeping `docs/ROADMAP.md` in step with them was a third copy of the same plan, ticked by every pull request, which nobody read.

## Decision

- The plan, its phases and what comes next live in the product console: the product document at `/product/document` and the console's `/product/roadmap`. They are updated there, never in the repository.
- `docs/ROADMAP.md` is deleted. No pull request ticks a roadmap. A task is a GitHub issue; a phase is a GitHub milestone; a pull request links its issue (`Closes #N` or `Part of #N`), and merging it closes the issue.
- The PM dashboard reads the phases from the milestones and their issues, not from a file.

## Consequences

- One place for the plan, in the founder's language, where the founder reads it.
- `AGENTS.md`, `CONTRIBUTING.md`, `docs/QUALITY-GATES.md`, `docs/TECHNICAL.md`, the pull request and release templates and the docs map no longer ask for a roadmap tick. `tooling/check-docs.mjs` no longer requires the file.
- An issue must be in its phase's milestone to count in that phase.
- Older reports in `docs/reports/` mention the roadmap as it was; their links to the file are now plain text.

## Alternatives considered

- Keep `docs/ROADMAP.md` as the public plan: a copy nobody read, and one more step in every pull request.
- Move the file to the private product repository: a fourth place for the same plan.
