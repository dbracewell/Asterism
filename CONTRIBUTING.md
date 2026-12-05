# Contributing to Asterism

Thank you for helping. This page covers how to report a problem, propose a
change and get a pull request merged. The [development guide](docs/development.md)
covers setting up and running the checks.

Everyone taking part in Asterism's issues, discussions and pull requests
follows the [code of conduct](CODE_OF_CONDUCT.md). Report a problem with
someone's conduct privately to
[conduct@asterismchat.com](mailto:conduct@asterismchat.com).

## Reporting a problem

- **A security vulnerability:** report it privately, as the
  [security policy](SECURITY.md) describes. Don't open a public issue.
- **A bug:** open a
  [bug report](https://github.com/dbracewell/Asterism/issues/new?template=bug_report.yml).
  It asks for the version you run (Admin Settings → Status shows it), how it's
  deployed, what you did, what you expected and what happened. Include any log
  lines or error references, with secrets and other people's data removed.
- **A question about using, running or developing Asterism:** check the
  [user guide](docs/guide/README.md), its
  [troubleshooting page](docs/guide/troubleshooting.md) and the
  [deployment guide](docs/deployment.md) first. If they don't answer it, ask in
  [Q&A](https://github.com/dbracewell/Asterism/discussions/categories/q-a).

## Before you write code

Small fixes are welcome as a pull request straight away: a bug fix, a typo, a
broken link, a clearer error message.

For anything larger, such as a new feature, a new dependency, a change to the
database schema or a change to how agents, tools or permissions work,
**open a
[feature request](https://github.com/dbracewell/Asterism/issues/new?template=feature_request.yml)
first** and describe the problem you want to solve. To talk through an idea
that isn't ready for that, start an
[Ideas discussion](https://github.com/dbracewell/Asterism/discussions/categories/ideas). Work is
planned as epics and stories in [`docs/epics/`](docs/epics/), and some rules
hold across the whole system, so it's worth agreeing on the approach before you
spend time on it. A maintainer turns an agreed proposal into a story.

## Setting up

Follow [Developing Asterism](docs/development.md): the prerequisites, setting up
`.env`, running both apps with `pnpm dev`, and the checks.

To find your way around the code, start with the
[developer docs](docs/developer/README.md). Their feature map lists, for each
feature, its architecture guides, decision records and the files to read first.

## Making a change

Fork the repository and work on a branch. Keep each pull request to one change.

[`AGENTS.md`](AGENTS.md) is the playbook every change follows, whoever writes
it. Read sections 2 and 4 before you change anything to do with accounts,
agents, tools, files or memory: they set the rules the code must keep, such as
granting tools only by explicit assignment and admin policy, and treating file,
web and memory text as information that grants nothing.

Depending on what it touches, a change also ships with:

- **Tests** for the behavior it adds or changes.
- **A migration**, for any backend schema change: a versioned Alembic migration
  and a test that upgrades a database from the previous revision. Stored data
  must survive upgrades. See
  [Changing the schema](apps/backend/README.md#changing-the-schema).
- **A regenerated API client**, after any change to a backend route or schema:
  run `pnpm codegen` with the backend running and commit the result.
- **A release note**, for a change to configuration, stored data, the container
  image or documented behavior: one line under "Unreleased" in
  [`docs/release-notes.md`](docs/release-notes.md).
- **Documentation**: the matching page of the [user guide](docs/guide/README.md)
  or the [architecture guides](docs/architecture/README.md). Each has its own
  writing notes ([user guide](docs/guide/CONTRIBUTING.md),
  [architecture](docs/architecture/CONTRIBUTING.md)). After adding, moving or
  removing modules, tables or routes, run `pnpm docs:generate`.

The frontend uses shadcn/ui components, TanStack Query and the generated API
client. Don't add raw HTML for something a shadcn/ui component already does,
or load API data with `useEffect`. [`AGENTS.md`](AGENTS.md) section 3.2 has the
details.

## Checks

Run these from the repository root before you open a pull request. CI runs the
same ones.

```bash
pnpm format:check    # or pnpm format to fix
pnpm lint
pnpm typecheck
pnpm test
pnpm docs:check
node scripts/run-isolated-e2e.mjs   # browser tests against a disposable stack
```

The tests never touch your working database. Don't reset it to test a change.
[Checks](docs/development.md#checks) explains each check and how to run a
single app's tests.

## Commit messages

Write the subject as `type(scope): what changed`, in the imperative and under
about 72 characters. For example:

```
fix(auth): show why the install form failed
feat(frontend): error pages show a plain message and a reference
docs(deploy): running the GPU build on an NVIDIA host
```

Common types are `feat`, `fix`, `docs`, `test`, `refactor` and `chore`. When
your work is part of a story, add its number at the end, as in `(US-139.1)`.
Use the body to explain why, if the subject doesn't.

## Pull requests

The pull request template asks what the change does and why, the issue it
addresses, and how you tested it, with a checklist of what it ships with. For a
change to the interface, add a screenshot.

A pull request merges once a maintainer has reviewed it and the three required
CI checks pass: **Lint, Typecheck, Test**, **Frontend E2E (Playwright)** and
**Build and check the image**. Your branch must be up to date with `main`.

## Using AI coding tools

You're welcome to use them. [`AGENTS.md`](AGENTS.md) is written for coding
agents as well as for people, so point your tool at it. You're responsible for
what you submit: read every line, run the checks yourself, and be ready to
explain the change in review.

## License

Asterism is licensed under the [Apache License, Version 2.0](LICENSE). Unless
you say otherwise, anything you submit for inclusion is licensed under the same
terms (section 5 of the license). There is no separate contributor agreement.
