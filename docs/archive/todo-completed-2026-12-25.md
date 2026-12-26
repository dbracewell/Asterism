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
