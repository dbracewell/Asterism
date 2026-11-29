# EPIC-133: Shared frontend components and hooks

Status: complete pending confirmation (US-133.1 to US-133.4 done). Source: [frontend cleanup audit](../reviews/2026-11-29-frontend-cleanup-audit.md)
(2026-11-29), section 3 items 1 to 3 and 8.

## Objective

Replace repeated UI with shared components and hooks, and merge the
near-clone screens, without changing what people see except where the copies
disagreed.

## Stories

### US-133.1: One pager

- [x] `components/pager.tsx` (Previous, "Page N of M", Next, in a labelled
      `nav`) and a `useClampedPage(total, pageSize)` hook that moves back when
      the last page empties.
- [x] The about 25 hand-written pagers use them; project sub-agents stops
      hard-coding its page size.
- [x] E2E specs that find pager buttons by name still pass.

Outcome (2026-11-29): `components/pager.tsx` has `Pager` (with `noun`,
optional `previousLabel`/`nextLabel` for "Newer/Older", a `label` that makes
it a `nav` landmark, a `summary` shown after the page and on its own when one
page holds everything, and `busy`), `lastPageOf` and `useClampedPage`. 23
pagers use it, and the clamp now also covers memories, projects, project
chats, chat destinations and project sub-agents. Kept as they are: the usage
report's "Users 1–50 of N" control, the two cursor-paged model catalogs
(providers and setup), which have no page count, and the sidebar workspace
arrows, an icon-only compact design. The sub-agents page's "No sub-agents on
this page" notes are gone, since the clamp makes that state unreachable.

### US-133.2: Errors and loading states

- [x] An `InlineError` component for the `role="alert"` error paragraph, used
      by the about 90 copies.
- [x] `QueryError` takes the query (`query={q}`) so callers stop passing
      error, refetch and fetching state; the three pickers that build their own
      query error use it.
- [x] The bare skeletons in the audit use `LoadingState`, so screen readers
      announce them.

Outcome (2026-11-29): `components/inline-error.tsx` replaces 95 inline error
paragraphs in 62 files. `QueryError` takes `query={q}` (its error, `refetch`
and `isFetching`) and 94 call sites in 68 files use it; the explicit
`error`/`retry`/`isRetrying` form stays for the 17 that destructure a query,
retry several queries or a mutation, or add a fallback error. The two composer pickers
keep a compact notice rather than `QueryError`'s block, which would crowd the
composer; they share `ComposerRetryNotice`. The skill writer's model error sits
in a form field and stays an `InlineError`. Six bare skeletons are wrapped in
`LoadingState`.

### US-133.3: Small shared pieces

- [x] One `useObjectUrl(data, mime)` hook for the two image hooks and the
      download blob conversion.
- [x] A `useCopyToClipboard()` hook from `CopyButton`, used by the class and
      invite copy buttons (resetting "Copied", handling a refused clipboard).
- [x] `ConfirmationDialog` in the class delete, canvas discard and skill
      composer (replacing `window.confirm`).
- [x] Study and project route helpers (`projectHref`, deck/quiz links) used by
      the hand-built routes; one `fileHref`; one citation preview and tooltip;
      one Set toggle in `lib/arrays.ts`; one UTF-8 byte counter; shared memory
      fields; one password hint.

Outcome (2026-11-29): `hooks/use-displayable-image-url.ts` (with `toBlob`)
serves both image previews and the download; `hooks/use-copy-to-clipboard.ts`
backs `CopyButton` and the class and invite copy buttons, with a refused
clipboard reported and `reset()`; class delete, canvas discard and the skill
reload use `useConfirmationDialog`. `features/projects/routes.ts`
(`projectHref`, moved out of the workspace component), `features/study/lib/routes.ts`
(`deckHref`, `quizHref`, `studyItemHref`) and `features/files/routes.ts`
(`fileHref`) replace 34 hand-built project, deck and quiz links and four file
links; deeper study paths (take, review, attempts) stay literal.
`CitationTooltipContent` and `previewText` serve both citation kinds;
`withMember` replaces seven Set toggles; `utf8Length` and `formatByteUsage`
the byte counters (the skill limit is a named constant: the backend checks
encoded size, not the schema's character bound); `MemoryFields` and
`memoryDraft` both memory forms; `PASSWORD_HINT` both password fields.

### US-133.4: Merge the near-clone screens

- [x] Templates and rubrics settings share one catalog-and-library section and
      one editor loading/saving hook; the form bodies stay separate.
- [x] ONNX and local image models share one catalog component with a slot for
      the device picker and licence text.
- [x] The three study generate pages share one page shell.
- [x] Lint, typecheck, unit tests and the full isolated E2E suite pass;
      `pnpm docs:generate` for moved modules.

Outcome (2026-11-29): `templates/components/library-settings.tsx`
(`LibrarySettings`, `LibraryRows`, `LibraryRow`) holds the catalog, the
person's searchable paged library, and the empty and error states; the
templates and rubrics screens pass their wording, queries and editor. The two
editor dialogs stay separate: their outer loader is alike, but their save logic
differs (only the template editor adopts a newer cached revision while
pristine, and reload state is tracked differently), and one hook would need a
flag for each (CLAUDE.md §6.8). `admin-settings/image-model-row.tsx`
(`ImageModelRow`, `LicenseDialog`, `isDownloading`) serves both image model
catalogs; each keeps its header, hardware panel, detail line and select body.
`study/components/study-generate-page.tsx` is the guide, summary and quiz
pages' shell; each keeps its request, its draft and, for guide and summary,
the Replace confirmation.
