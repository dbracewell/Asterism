# Completed checklist: 2026-12-25

## Admin invite codes

EPIC-143 is complete: its one story was confirmed on 2026-12-25. Administrators create single-use codes in Admin Settings → Users that make one student or educator account, and repeated failed sign-ups block codes from that address for 15 minutes ([ADR-0087](../adr/0087-account-invite-codes.md)).

### [EPIC-143: Admin invite codes](../epics/EPIC-143-ADMIN-INVITE-CODES.md)

- [x] US-143.1: Invite a student or educator with a single-use code
  - [x] ADR-0087; update ADR-0053
  - [x] `account_invites` table, migration and upgrade test
  - [x] Admin create, list and withdraw routes; system-key check and redeem routes
  - [x] Regenerate the API client
  - [x] Failure-only sign-up timeout (10 failures in 15 minutes, then 15 minutes blocked)
  - [x] Sign-up page and server action, sharing steps with class invites
  - [x] Invite dialog and list in Admin Settings → Users
  - [x] Backend, frontend and E2E tests
  - [x] User guide, auth-and-security, `CLAUDE.md` group rule, generated docs
  - [x] Release notes (Data, Behavior)
  - [x] Quality gates
  - [x] Full isolated E2E suite

## Dependabot alerts, December 2026

EPIC-138 is complete: its last story, US-138.3, was confirmed on 2026-12-25. Every alert it set out to close is closed on GitHub, and 0.7.2 shipped the KaTeX fix.

### [EPIC-138: Dependabot alerts, December 2026](../epics/EPIC-138-DEPENDABOT-ALERTS-2026-12.md)

- [x] US-138.1: Move the npm packages to fixed versions (confirmed complete 2026-12-02; `cross-spawn` moved to US-138.3)
  - [x] Lockfile update for `baseline-browser-mapping` (2.11.39), no override
  - [x] Commented `katex` override so `rehype-katex` and `remark-math` use the direct 0.19.x
  - [x] Check math rendering (inline, display, `\href`/`\url`, invalid input)
  - [x] Lint, typecheck, test, build; release note under Image
- [x] US-138.2: Move setuptools to a fixed version (confirmed complete 2026-12-02)
  - [x] `uv lock --upgrade-package setuptools` (84.2.1), no constraint needed
  - [x] Backend tests; `uv sync --extra local-image --locked` resolves; release note (GPU build)
- [x] US-138.3: Confirm the alerts closed (confirmed complete 2026-12-25)
  - [x] `cross-spawn` override (pinned by `@hey-api/shared`)
  - [x] Every alert closed on GitHub after the merges; record it in the epic
  - [x] Release 0.7.2
  - [x] `semver` override for the newer alert #331; `pillow` #332 has no fix yet
- [x] US-138.4: Fixable image vulnerabilities found on 2026-12-05 (confirmed complete 2026-12-05)
  - [x] OpenSSL 3.5.10 through `BASE_LAG_UPGRADES`
  - [x] DOMPurify 3.5.0
  - [x] Image scan clean; tests; release note
- [x] US-138.5: Stay on better-sqlite3 12; Dependabot ignores major 13 (confirmed complete 2026-12-05)
