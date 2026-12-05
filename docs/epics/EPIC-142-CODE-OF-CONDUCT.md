# EPIC-142: Code of conduct

Status: complete (2026-12-05). Source: user request (2026-12-05): "Let's
add a code of conduct", after the launch-readiness review found it was the one
gap in GitHub's community profile (85%).

## Objective

People taking part in the repository's issues, discussions and pull requests
know what behavior is expected and how to report a problem privately.

## Decisions (2026-12-05)

- Contributor Covenant 2.1, unchanged apart from the contact: the version
  GitHub's community profile recognizes and most projects use.
- Reports go to a dedicated address, `conduct@asterismchat.com`, not a
  personal one.

## Stories

### US-142.1: Adopt the Contributor Covenant

Confirmed complete (2026-12-05).

- [x] Root `CODE_OF_CONDUCT.md`: the 2.1 text from the Contributor Covenant
      repository, without its website front matter, with the contact filled in.
- [x] Link it from `CONTRIBUTING.md`, the README's documentation table and the
      new-issue page's contact links; include it in `pnpm docs:check`.
- [x] After merge, GitHub's community profile reports a code of conduct:
      it recognizes the Contributor Covenant, and health is 100% (2026-12-05).
