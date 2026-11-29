# EPIC-132: Shared frontend formatting and limits

Status: complete pending confirmation (US-132.1 to US-132.3 done). Source: [frontend cleanup audit](../reviews/2026-11-29-frontend-cleanup-audit.md)
(2026-11-29), section 3 items 4 to 7 and section 4 item 1.

## Objective

Give each kind of formatted value one owner: numbers, costs, sizes, plurals and
percentages in `lib/formatters.ts`, dates in `lib/relative-time.ts`, model
labels in `components/settings/model-identity.tsx`. Read validation limits from
the generated zod schemas instead of copying them.

Decision (user, 2026-11-29): the UI is English, so numbers, dates, relative
times and lists all format with one fixed locale, `"en-US"`, kept as a single
constant in `lib/formatters.ts` so a future translation changes one place.
Dates use the person's saved time zone.

## Stories

### US-132.1: Numbers, costs, sizes and plurals

- [x] One `formatCost` and one `formatTokens` (different behaviours get
      different names); the run usage, usage pages, verification, disagreement
      and comparison lines use them and one "in · out" separator.
- [x] One byte-size formatter with the short labels the screens use; the
      attachment, inline-file, captioning and image-model (`gb`) copies use it.
      Tests that assert size strings are updated on purpose.
- [x] One `percent` helper; one `truncate(text, max)` that stays within `max`
      including the ellipsis, used by the memory and card previews (from
      US-131.2).
- [x] Local plural helpers and ternaries use `formatPlural` (or a variant that
      formats the number), except where the wording differs (verb agreement).
- [x] An `APP_LOCALE = "en-US"` constant; token and number formatting uses it
      everywhere.

Outcome (2026-11-29): `lib/formatters.ts` owns `APP_LOCALE`, `formatNumber`,
`formatPlural` (which now formats the count), `formatTokenCount`,
`formatTokenFlow`, `formatCost` (cents) and `formatPreciseCost` (one run, two
significant digits), `formatBytes` (binary, short labels), `formatGigabytes`
(the catalogs' decimal GB), `formatPercent` and `truncate`. The usage and run
usage copies, four byte formatters, two `gb` helpers, three percent helpers,
four plural helpers and about 20 plural ternaries use them, and every plain
number `toLocaleString()` uses `formatNumber`. Kept by hand: wording with verb
agreement ("1 card returns", "has/have"), "N earlier messages", and the study
interval phrases (US-132.2). `isErrorDetail` became unused after US-131.2 and
is removed, so `lib/utils.ts` no longer imports the generated client.

The full E2E run fails at random when Better Auth's SQLite database reports
`database is locked` (`SQLITE_BUSY`) under nine parallel workers; `main` does
too. The database opens with SQLite defaults (no WAL, a 5 s busy timeout).

### US-132.2: Dates and labels

- [x] `formatDate(seconds, timeZone)` (and a date-and-time variant) in
      `lib/relative-time.ts`, using `APP_LOCALE` and the person's saved time zone; the
      `formatDate`/`day`/`firstSeen` copies and bare `toLocaleString` calls use
      them. Millisecond timestamps (verification, disagreements) are converted
      at the call.
- [x] One exported calendar-day difference; `daysUntil` and `daySpan` use it.
- [x] Future relative days ("tomorrow", "in 3 days") and study intervals use
      `Intl.RelativeTimeFormat`.
- [x] `orList` and the setup step list use `Intl.ListFormat`.
- [x] One `modelProviderLabel(model)` used by every "model (provider)" label,
      so the chat picker, project sub-agents and settings agree.

Outcome (2026-11-29): `lib/relative-time.ts` owns `formatDate`,
`formatDateTime`, `formatTime`, `formatCalendarDate` (a `YYYY-MM-DD` date),
`fromSeconds`, `dayInZone` (moved from `usage/format.ts`), `daysBetween`,
`calendarDayDiff`, `formatRelativeDays` and `formatWait`, all with
`APP_LOCALE`; `formatList` joined `lib/formatters.ts`. Components read the
zone with `useTimeZone()` (`user-context.tsx`), which is undefined outside a
`UserProvider`, where dates use the browser's zone as before. Invalid dates
read "unknown date" instead of throwing, since `Intl` throws where
`toLocaleString` returned "Invalid Date". `modelProviderLabel` in
`model-identity.tsx` replaces seven "name (provider)" builders; the chat
picker, project sub-agents and pack import used the raw name. The model
selector's own option layout keeps its styled parts.

### US-132.3: Validation limits from the generated schemas

- [x] A small helper reads a string or array maximum from a generated zod
      schema field.
- [x] The `*_MAX` constants listed in the audit, `parseCompactionDraft`,
      `parseBudget` and the template `LIMITS` read their bounds from
      `lib/client/zod.gen.ts`, keeping their own messages; cross-field template
      checks stay hand-written.
- [x] A test fails if a limit the UI shows differs from the schema.
- [x] Lint, typecheck and tests pass.

Outcome (2026-11-29): `lib/schema-limits.ts` reads `schemaMax`, `schemaMin`
and `elementOf` from the generated schemas' check definitions (through
`.optional()`, `.nullish()` and `.default()`), and throws when a field has no
such bound. About you, groups, budgets, compaction, decks, cards, notes,
quizzes, tags, reflections, invites and the template and rubric `LIMITS` read
their bounds from `lib/client/zod.gen.ts`; the second `CARD_SIDE_MAX` copy
imports the first. Four stay constants with a comment, because the backend
checks them in validators the schema doesn't carry: the memory text limit (the
schema's raw bound is twice it), tag length, study-plan days and the template
and rubric encoded size. `lib/schema-limits.test.ts` pins every derived value,
so a limit read from the wrong field, or a backend change, shows up there.
