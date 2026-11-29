# EPIC-135: Auth database locking

Status: complete pending confirmation (2026-11-29). Source: the full isolated E2E runs during
EPIC-131 and EPIC-132, which fail at random with
`SqliteError: database is locked` (`SQLITE_BUSY`) from Better Auth's database
under nine parallel workers, on `main` as well.

## Objective

Better Auth's SQLite database (`users.db`) opens with SQLite's defaults: a
rollback journal, where a reader blocks a writer, and better-sqlite3's 5 s busy
timeout. Concurrent sign-ins, session writes and account actions can then fail
with "database is locked", in tests and on a busy server. Open it the way the
backend opens its own database: WAL, so readers don't block the writer, and an
explicit busy timeout.

Already WAL-safe: backups use SQLite's backup API and write a self-contained
copy, the reset script removes `-wal`, `-shm` and `-journal`, and restore needs
an empty storage root.

## Stories

### US-135.1: Open the auth database in WAL mode

- [x] One `openAuthDatabase(path)` in `lib/auth-core.ts` opens `users.db`
      with `journal_mode=WAL` and a busy timeout, and Better Auth uses one
      shared connection per path.
- [x] A test opens a database through it and reads back WAL and the timeout,
      and a second connection can read while the first holds a write.
- [x] The deployment and backup docs say `users.db` has `-wal` and `-shm`
      files next to it, and to back up with the backup command, not by
      copying `users.db` alone.
- [x] Release note under Data.
- [x] The full isolated E2E suite passes without "database is locked".

Outcome (2026-11-29): WAL alone still left one or two locks per full E2E run.
Next builds load `auth-core` once per server bundle (route handlers, and pages
with their server actions), so one process held two Better Auth instances with
two connections. A sign-up transaction reads, then writes; if the other
connection commits in between, SQLite refuses the upgrade at once with
"database is locked", and the busy timeout doesn't apply. `sharedAuthDatabase`
keeps one connection per path on `globalThis`, as the theme repository shares
its write queue, so Kysely queues every auth query in the process. Two full
runs after that logged no locks (365 passed; one run had an unrelated
`study-quizzes` keyboard flake, also seen before this story).
