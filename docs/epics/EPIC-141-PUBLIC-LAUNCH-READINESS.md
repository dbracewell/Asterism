# EPIC-141: Public launch readiness

Status: in progress (2026-12-05); US-141.3 awaiting confirmation. Source: user request (2026-12-05): "Examine
the project and see if we are at a good spot to announce it to the world",
then "Let's start by adding a CONTRIBUTING.md".

## Objective

Someone who finds the repository after the announcement can tell how to report
a problem, ask a question, propose a change and get a pull request merged,
without reading the internal planning documents first.

## Where things stand (verified 2026-12-05)

- The repository is public, Apache-2.0, with a README, user guide, deployment
  and development guides, `SECURITY.md` and private vulnerability reporting.
- There is no root `CONTRIBUTING.md`. The only file of that name,
  `docs/guide/CONTRIBUTING.md`, is about writing user-guide pages.
- There were no issue or pull request templates, and Discussions were off. The
  owner turned Discussions on (2026-12-05); its categories include Q&A
  (answerable) and Ideas.
- The README's "See what is being worked on" row links `todo.md`, which opens
  with paragraphs of epic-archive history.
- Releasing 0.7.2 and closing the open Dependabot alert belong to US-138.3.

## Stories

### US-141.1: A contributing guide

Confirmed complete (2026-12-05).

- [x] Add a root `CONTRIBUTING.md`: where to report bugs, security issues and
      questions; discussing larger changes first; setting up (linking the
      development guide); what a change ships with (tests, migrations, the
      regenerated client, release notes, docs); the checks; commit messages
      and pull requests; AI-assisted contributions; the license of
      contributions.
- [x] Link it from the README's documentation table, and include it in
      `pnpm docs:check`.

### US-141.2: Issue and pull request templates

Confirmed complete (2026-12-05).

- [x] Bug report and feature request issue forms; a config that sends security
      reports to private reporting and questions to Discussions.
- [x] A pull request template with the checklist from `CONTRIBUTING.md`.
- [x] Turn on Discussions (a repository setting the owner changes).
- [x] Point `CONTRIBUTING.md` at the forms, Q&A and Ideas.

### US-141.3: A public view of what is planned

- [x] A root `ROADMAP.md` (chosen 2026-12-05 over trimming `todo.md`): the
      directions the user agreed, without dates, inviting comment in Ideas.
      Sandboxed code execution, the README's one named plan, was tracked
      nowhere before this.
- [x] Point the README's planned-work line and documentation-table row at it,
      and include it in `pnpm docs:check`.
