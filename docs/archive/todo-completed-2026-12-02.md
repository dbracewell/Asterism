# Completed checklist: 2026-12-02

## One-command install

EPIC-137 is complete: every story was confirmed and merged on 2026-12-02 through pull requests #251 (US-137.1), #252 (US-137.2) and #254 (US-137.3), and released in 0.7.0 and 0.7.1. `curl -fsSL https://github.com/dbracewell/Asterism/releases/latest/download/install.sh | bash` installs a release without a checkout. The published command passed a clean-machine check with 0.7.0.

### [EPIC-137: One-command install](../epics/EPIC-137-ONE-COMMAND-INSTALL.md)

- [x] US-137.1: The install script (`scripts/install.sh`, stub-docker tests, `pnpm check:install`, `pnpm check:shell`)
- [x] US-137.2: Publish it with each release, and document it (stamped assets and `SHA256SUMS` on each release, docs, clean-machine check)
- [x] US-137.3: Don't start over another folder's Compose project (released in 0.7.1)

## Readable errors in production builds

EPIC-139 is complete: every story was confirmed on 2026-12-02 and merged through pull requests #257 (US-139.1), #258 (US-139.4), #259 (US-139.2) and the US-139.3 pull request. A production build no longer shows minified React errors or Next's generic Server Components text in place of a message, and the E2E suite fails if one appears.

### [EPIC-139: Readable errors in production builds](../epics/EPIC-139-PRODUCTION-ERROR-MESSAGES.md)

- [x] US-139.1: Return the install form's errors instead of throwing them ("Invalid admin key" instead of React error 441)
- [x] US-139.4: Fail E2E on minified or generic error text anywhere (`browserErrors` fixture, `errorTextExpected`)
- [x] US-139.2: Find every other place a production build hides a message (account actions menu, `saveTheme`, guard test)
- [x] US-139.3: Error pages that never show minified or generic text (`ErrorScreen`, `global-error.tsx`, digest as reference)
