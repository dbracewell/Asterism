# Completed checklist: 2026-12-02

## One-command install

EPIC-137 is complete: every story was confirmed and merged on 2026-12-02 through pull requests #251 (US-137.1), #252 (US-137.2) and #254 (US-137.3), and released in 0.7.0 and 0.7.1. `curl -fsSL https://github.com/dbracewell/Asterism/releases/latest/download/install.sh | bash` installs a release without a checkout. The published command passed a clean-machine check with 0.7.0.

### [EPIC-137: One-command install](../epics/EPIC-137-ONE-COMMAND-INSTALL.md)

- [x] US-137.1: The install script (`scripts/install.sh`, stub-docker tests, `pnpm check:install`, `pnpm check:shell`)
- [x] US-137.2: Publish it with each release, and document it (stamped assets and `SHA256SUMS` on each release, docs, clean-machine check)
- [x] US-137.3: Don't start over another folder's Compose project (released in 0.7.1)
