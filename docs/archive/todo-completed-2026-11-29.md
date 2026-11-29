# Completed checklist: 2026-11-29

## Frontend dead code and bugs

EPIC-131 is complete: every story was confirmed and merged on 2026-11-29 through pull requests #234 (US-131.1), #235 (US-131.2) and #236 (US-131.3). Unused code, `zustand` and the unused `loadTheme` server action are gone; tiny costs, attachment sizes, validation errors, emptied study pages, the chat heartbeat, the diagram timer and the trailing `?` are fixed.

### [EPIC-131: Frontend dead code and bugs](../epics/EPIC-131-FRONTEND-DEAD-CODE-AND-BUGS.md)

- [x] US-131.1: Remove unused code (`nav-profile-selector`, `zustand`, `loadTheme`, unused exports)
- [x] US-131.2: Fix the display bugs (cost exponent, attachment MB, raw `error.detail`, study pager clamp, previews, plurals)
- [x] US-131.3: Fix the connection and URL bugs (heartbeat pong, diagram timer, trailing `?`)

## Shared frontend formatting and limits

EPIC-132 is complete: every story was confirmed and merged on 2026-11-29 through pull requests #237 (US-132.1), #239 (US-132.2) and #240 (US-132.3). Numbers, costs, sizes, plurals and dates format through `lib/formatters.ts` and `lib/relative-time.ts` with one `APP_LOCALE` (en-US) and the person's saved time zone, and about 30 form limits are read from the generated zod schemas.

### [EPIC-132: Shared frontend formatting and limits](../epics/EPIC-132-SHARED-FRONTEND-FORMATTING.md)

- [x] US-132.1: Numbers, costs, sizes and plurals
- [x] US-132.2: Dates and labels
- [x] US-132.3: Validation limits from the generated schemas

## Shared frontend components and hooks

EPIC-133 is complete: every story was confirmed and merged on 2026-11-29 through pull requests #241 (US-133.1), #242 (US-133.2), #243 (US-133.3) and #244 (US-133.4). One `Pager` serves 23 lists; `InlineError`, `QueryError query={q}` and `LoadingState` replace hand-written copies; shared hooks, route helpers and fields replace small duplicates; and the templates/rubrics, image model and study generate screens share one implementation each.

### [EPIC-133: Shared frontend components and hooks](../epics/EPIC-133-SHARED-FRONTEND-COMPONENTS.md)

- [x] US-133.1: One pager
- [x] US-133.2: Errors and loading states
- [x] US-133.3: Small shared pieces
- [x] US-133.4: Merge the near-clone screens

## Frontend React patterns

EPIC-134 is complete: every story was confirmed and merged on 2026-11-29 through pull requests #246 (US-134.1) and #247 (US-134.2). Effects that copied state are gone, search parameters are written with the history API, and the agent profile form uses react-hook-form.

### [EPIC-134: Frontend React patterns](../epics/EPIC-134-FRONTEND-REACT-PATTERNS.md)

- [x] US-134.1: Derived state instead of syncing effects
- [x] US-134.2: Forms, caches and small swaps

## Auth database locking

EPIC-135 is complete: both stories were confirmed and merged on 2026-11-29 through pull requests #238 (US-135.1) and #245 (US-135.2). Better Auth's `users.db` uses WAL with a busy timeout, and the process shares one connection and one Better Auth instance, so the full E2E suite no longer logs "database is locked" or overlapping transactions.

### [EPIC-135: Auth database locking](../epics/EPIC-135-AUTH-DATABASE-LOCKING.md)

- [x] US-135.1: Open the auth database in WAL mode
- [x] US-135.2: One Better Auth per process (fixes a US-135.1 regression)

## Flaky E2E specs

EPIC-136 is complete: US-136.1 was confirmed and merged on 2026-11-29 through pull request #249. The quiz keyboard spec holds the arrow key until focus moves, and the mobile composer spec scrolls until the message box stays in view; two full isolated E2E runs passed 365 of 365.

### [EPIC-136: Flaky E2E specs](../epics/EPIC-136-FLAKY-E2E-SPECS.md)

- [x] US-136.1: Hold the arrow key; scroll until the composer stays in view
