# EPIC-132: Shared frontend formatting and limits

Status: proposed (2026-11-29). Source: [frontend cleanup audit](../reviews/2026-11-29-frontend-cleanup-audit.md)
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

- [ ] One `formatCost` and one `formatTokens` (different behaviours get
      different names); the run usage, usage pages, verification, disagreement
      and comparison lines use them and one "in · out" separator.
- [ ] One byte-size formatter with the short labels the screens use; the
      attachment, inline-file, captioning and image-model (`gb`) copies use it.
      Tests that assert size strings are updated on purpose.
- [ ] One `percent` helper; one `truncate(text, max)` that stays within `max`
      including the ellipsis, used by the memory and card previews (from
      US-131.2).
- [ ] Local plural helpers and ternaries use `formatPlural` (or a variant that
      formats the number), except where the wording differs (verb agreement).
- [ ] An `APP_LOCALE = "en-US"` constant; token and number formatting uses it
      everywhere.

### US-132.2: Dates and labels

- [ ] `formatDate(seconds, timeZone)` (and a date-and-time variant) in
      `lib/relative-time.ts`, using `APP_LOCALE` and the person's saved time zone; the
      `formatDate`/`day`/`firstSeen` copies and bare `toLocaleString` calls use
      them. Millisecond timestamps (verification, disagreements) are converted
      at the call.
- [ ] One exported calendar-day difference; `daysUntil` and `daySpan` use it.
- [ ] Future relative days ("tomorrow", "in 3 days") and study intervals use
      `Intl.RelativeTimeFormat`.
- [ ] `orList` and the setup step list use `Intl.ListFormat`.
- [ ] One `modelProviderLabel(model)` used by every "model (provider)" label,
      so the chat picker, project sub-agents and settings agree.

### US-132.3: Validation limits from the generated schemas

- [ ] A small helper reads a string or array maximum from a generated zod
      schema field.
- [ ] The `*_MAX` constants listed in the audit, `parseCompactionDraft`,
      `parseBudget` and the template `LIMITS` read their bounds from
      `lib/client/zod.gen.ts`, keeping their own messages; cross-field template
      checks stay hand-written.
- [ ] A test fails if a limit the UI shows differs from the schema.
- [ ] Lint, typecheck and tests pass.
