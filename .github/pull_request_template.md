## What and why

<!-- What the change does and the problem it solves. Link the issue: "Fixes #123". -->

## How you tested it

<!-- Commands you ran and what you checked by hand. Add a screenshot for a change to the interface. -->

## Checklist

See [CONTRIBUTING.md](https://github.com/dbracewell/Asterism/blob/main/CONTRIBUTING.md#making-a-change). Leave out what doesn't apply.

- [ ] Tests for the behavior added or changed
- [ ] `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm docs:check` pass
- [ ] Schema change: a migration and an upgrade test
- [ ] API change: client regenerated with `pnpm codegen`
- [ ] Configuration, stored data, image or documented behavior changed: a line under "Unreleased" in `docs/release-notes.md`
- [ ] User guide or architecture guide updated; `pnpm docs:generate` after moving modules, tables or routes
