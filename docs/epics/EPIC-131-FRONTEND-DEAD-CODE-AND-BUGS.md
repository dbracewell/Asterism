# EPIC-131: Frontend dead code and bugs

Status: complete pending confirmation (US-131.1 to US-131.3 done). Source: [frontend cleanup audit](../reviews/2026-11-29-frontend-cleanup-audit.md)
(2026-11-29), sections 1 and 2, and the raw `error.detail` reads in section 3.

## Objective

Remove frontend code and dependencies that nothing uses, and fix the small
display and connection bugs the audit found.

Out of scope: merging duplicated helpers (EPIC-132 and EPIC-133) and React
pattern changes (EPIC-134). Where a bug lives in a helper EPIC-132 will merge,
fix it here in place, with a test, so the fix doesn't wait for the merge.

## Stories

### US-131.1: Remove unused code

- [x] Remove `nav-profile-selector.tsx` and the commented-out use in
      `app-sidebar.tsx`.
- [x] Remove the `zustand` dependency and update the lockfile.
- [x] Remove the `loadTheme` server action; move its security tests to the
      catalog read they exercise, or drop the ones only the action needed.
- [x] Remove the unused exports in audit section 1 (`UserAccountSchemaType`,
      `CANVAS_READ`, `ToolResultSchema`, `ScrollState`, `StepState`,
      `MAX_DRAFT_FILES`, the default export of `FileManagerProvider`).
      `projectHref` stays for EPIC-133.
- [x] Re-run the import-graph check; lint, typecheck and tests pass;
      `pnpm docs:generate` if modules moved.

Outcome (2026-11-29): also removed `UserAccountSchema`, which only the removed
type used. The `loadTheme` tests now read through `readCatalogTheme`; the
repository applies the same id check, so the traversal tests still cover it.

### US-131.2: Fix the display bugs

- [x] `formatCost` (`run-usage.ts`) never shows exponent form; a test covers
      $0.00000042, $0.0042, $0.50 and $12.
- [x] Attachment sizes of 1 MiB and more show in MB correctly (test 5 MiB).
- [x] The ten sites that read `error.detail` directly use `errorDetail()`, and
      the five hand-written copies use `errorMessage()`; a test shows a 422
      list detail in one of them without throwing.
- [x] Study notes, quizzes and decks lists, and the deck and quiz pages, move
      back a page when their last page empties.
- [x] ~~Previews in `memory-list.tsx` and `study-deck-page.tsx` stay within their
      limit including the ellipsis.~~ Moved to US-132.1's shared `truncate`.
- [x] `groups-settings.tsx` stops building singulars with `slice(0, -1)`.
- [x] Release note under Behavior for the visible fixes.

Outcome (2026-11-29): the exponent form starts below a millionth of a dollar,
not a ten-thousandth as the audit first said (corrected there). Besides the ten
listed sites, `general-sub-agents.tsx` read `.detail` raw too, and
`auth/server/actions.ts` and `account-lifecycle.ts` now use `errorDetail`.
`auth-form.tsx` and `actions.ts:140` keep their own checks: they treat an
empty error message as missing, which `errorMessage` doesn't. The study
pagers were worse than the audit said: they hide when one page is left, so the
empty page had no way back. The two previews are aria-labels and move to
US-132.1's shared `truncate` rather than being edited twice.
`lib/utils.ts` now imports `ErrorDetail` as a type. (The E2E failures first
blamed on that import, React error 441 in sign-in, sign-up and account resets,
were a `database is locked` error in the Better Auth SQLite database under
parallel E2E workers, which `main` shows too; see the US-132.1 outcome.)

### US-131.3: Fix the connection and URL bugs

- [x] The chat WebSocket heartbeat: either make `returnMessage` match the
      server's pong or drop the option and keep the explicit pong handling,
      with the heartbeat timeout still reset by any message (test both).
- [x] The diagram render timeout clears its timer once the race settles.
- [x] `use-read-write-search-params` writes the bare path when no parameters
      remain.
- [x] Lint, typecheck, unit tests and the full isolated E2E suite pass.

Outcome (2026-11-29): the heartbeat drops `returnMessage` and sets
`filter: () => false`. The library compares `returnMessage` with the raw frame
(`{"type":"pong"}`), so it never matched, and storing each frame as
`lastMessage`, which nothing reads, re-rendered the chat hook's component on
every pong and every streamed delta. The library runs `onMessage` and resets
the heartbeat clock before the filter, so any message still keeps the
connection alive.
