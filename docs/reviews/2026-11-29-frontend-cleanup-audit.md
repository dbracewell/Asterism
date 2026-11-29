# Frontend cleanup audit

Findings across the Next.js frontend (`apps/frontend/src/`, 732 source files),
excluding the generated client (`lib/client/`) and the shadcn/ui kit
(`components/ui/`). Paths below are relative to `apps/frontend/src/`.

How it was done (2026-11-29):

- An import graph built with the project's own TypeScript compiler, from the
  Next.js entry files (`app/**/page.tsx`, `layout.tsx`, `route.ts` and the rest)
  and `proxy.ts`. It lists files no entry reaches, exports nothing imports and
  dependencies nothing imports. Each result was then checked by hand.
- A read-through for duplicated helpers and components.
- A read-through for code that a browser builtin or an installed library already
  does, and for the frontend rules in `apps/frontend/AGENTS.md`.

Every bug below was reproduced or read in the code. Claims that turned out to
be wrong are listed at the end.

---

## 1. Unused code and dependencies

| What                                    | Where                                                    | Notes                                                                                                                    |
| --------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `NavProfileSelector`                    | `features/dashboard/components/nav-profile-selector.tsx` | Left over from personas (removed by ADR-0066). The sidebar has it commented out.                                         |
| `zustand`                               | `package.json`                                           | Nothing imports it.                                                                                                      |
| `loadTheme` server action               | `features/theme/server/actions.ts:9`                     | Only its tests call it. An exported server action can be called by any client, so an unused one is surface nobody needs. |
| `UserAccountSchemaType`                 | `features/auth/schemas.ts:36`                            |                                                                                                                          |
| `CANVAS_READ`                           | `features/canvas/lib/canvas.ts:8`                        |                                                                                                                          |
| `ToolResultSchema`                      | `features/chat/schemas.ts:20`                            |                                                                                                                          |
| `ScrollState`                           | `features/chat/types.ts:23`                              |                                                                                                                          |
| `StepState`                             | `features/setup/walkthrough.ts:7`                        |                                                                                                                          |
| `MAX_DRAFT_FILES`                       | `features/study/components/card-draft-review.tsx:45`     |                                                                                                                          |
| default export of `FileManagerProvider` | `components/file-manager/context.tsx:298`                | Callers use the named export.                                                                                            |
| `projectHref`                           | `features/projects/components/project-workspace.tsx:66`  | Unused, while study pages build the same URL by hand six times (section 3). Use it rather than delete it.                |

Not unused, though the scan flagged them: `lib/auth-cli.ts` and the `auth`
package (the `migrate:db` script), `tw-animate-css` (imported by
`app/globals.css`), `components/markdown-viewer/test-content.ts` (the E2E
harness pages).

About 140 more exports are used only inside their own file, and about 80 only
by tests. Exporting a helper so a test can reach it is the project's pattern, so
these are not listed for removal. The shadcn/ui kit has 15 files with unused
parts (for example `DropdownMenuSub*`); the kit is kept whole.

---

## 2. Bugs found along the way

| Bug                                                                                                                                                                                                                  | Where                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Costs under a millionth of a dollar show in exponent form: `(0.00000042).toPrecision(2)` is `"4.2e-7"`, so the run usage shows "$4.2e-7".                                                                            | `features/chat/lib/run-usage.ts:151` `formatCost`                                                     |
| Attachment sizes of 1 MiB and more divide by 1024 once, so a 5 MiB file shows as "5120 MB".                                                                                                                          | `features/chat/components/message-attachments.tsx:7`                                                  |
| The WebSocket heartbeat's `returnMessage: "pong"` never matches, because the library compares it to the raw frame and the server sends `{"type":"pong"}`. The option does nothing; pongs are filtered by hand later. | `features/chat/hooks/use-chat-websocket.tsx:218`                                                      |
| Study lists (notes, quizzes, decks, deck and quiz pages) don't move back a page when the last item on a page is deleted, so you can be left on an empty page. Eight other lists do.                                  | `features/study/components/project-study-*.tsx`, `study-deck-page.tsx`, `quiz-page.tsx`               |
| Two text previews cut at `slice(0, n)` and then add "…", one character over the limit.                                                                                                                               | `features/memory/components/memory-list.tsx:252`, `features/study/components/study-deck-page.tsx:262` |
| The diagram render timeout's timer is never cleared after the race.                                                                                                                                                  | `components/markdown-viewer/diagram.ts:73`                                                            |
| The search-param writer leaves a trailing `?` when the last parameter is removed.                                                                                                                                    | `hooks/use-read-write-search-params.ts:20`                                                            |
| `groups-settings.tsx` makes a singular with `noun.slice(0, -1)`, which breaks on irregular plurals.                                                                                                                  | `features/settings/ui/admin-settings/groups-settings.tsx:283`                                         |

---

## 3. Duplicated code

Most valuable first.

1. **Pagers: about 25 hand-written Previous / Page N / Next controls**, with
   different labels, wrappers and disable rules, and only some clamping the page
   (section 2). No shared component exists. Locations include the study lists,
   templates and rubrics settings, skills settings and pickers, sub-agent and
   agent settings, users, usage and providers admin, reflections, memories,
   projects, chat search, chat file context, setup and the file manager footer.
2. **Inline error paragraphs: about 90 copies** of
   `<p role="alert" className="text-destructive text-sm">…</p>`. Ten sites read
   `error.detail` directly instead of `errorDetail()` (`lib/utils.ts`). A 422
   validation error's `detail` is a list of objects: rendered as a React child
   it throws, and in a toast's template string it reads `[object Object]`:
   `chat-model-picker.tsx:166`, `project-sub-agents.tsx:123`,
   `new-project-wizard.tsx:340`, `project-workspace.tsx:403` and `:448`,
   `move-chat-dialog.tsx:194`, `chat-session-action-menu.tsx:215`,
   `nav-chat-sessions.tsx:147`, `components/file-manager/hooks.ts:29`,
   `components/file-manager/ribbon.tsx:251`. Five more hand-write
   `errorMessage()` (`skill-composer.tsx:265`, `:319`, `auth-form.tsx:103`,
   `auth/server/actions.ts:140`, `account-lifecycle.ts:76`).
3. **Near-clone screens**:
   - `templates-settings.tsx` and `rubrics-settings.tsx` (about 230 lines each)
     differ only in the queries and the wording. The two editor dialogs share
     the same loading and saving shell.
   - `onnx-image-models.tsx` and `local-image-models.tsx` (about 250 lines
     each) share the catalog list, the four mutations, the download progress and
     the licence flow. Local adds a device picker.
   - The study `guide-generate`, `summary-generate` and `quiz-generate` pages
     share one page shell.
4. **Number formatting**:
   - Two `formatCost` functions that behave differently (`run-usage.ts:151`
     shows "$0.0042"; `usage/format.ts:9` shows "< $0.01").
   - Two `formatTokens` functions, one returning a number and one adding
     "tokens".
   - Four byte-size formatters besides `formatFileSize` (`lib/formatters.ts`),
     with different units and labels, including two copies of `gb()` in the
     image model screens.
   - Three `percent` helpers.
   - The "X in / Y out" token line is built five times with two separators.
   - Token counts use `"en-US"` in some places and the browser's locale in
     others, so a German browser shows "1.234" next to "1,234".
5. **Plurals:** about 20 local helpers and inline ternaries do what
   `formatPlural` (`lib/formatters.ts`) does.
6. **Dates:**
   - Four identical `formatDate`/`day` helpers (`dateStyle: "medium"`), plus
     bare `toLocaleString()` calls. All of them use the browser's time zone,
     while `lib/relative-time.ts` uses the person's saved one.
   - Day-difference arithmetic is written three times.
   - `project-goal.tsx:17` and `study/lib/intervals.ts:17` hand-write
     "tomorrow / in N days", which `Intl.RelativeTimeFormat` produces.
7. **Model label:** "name (provider)" is built eight ways. Some use the
   display name and some the raw name, so the chat picker and project
   sub-agents label a model differently from settings.
8. **Smaller copies:**
   - `useImageUrl` and `useFullImageUrl`, two object-URL image hooks
     (`markdown-viewer/inline-files.tsx:213`, `api-image.tsx:120`).
   - Citation preview text and tooltip (`retrieval-citations.tsx`,
     `markdown-viewer/span-citations.tsx`).
   - Copy-to-clipboard outside `CopyButton`, in `class-detail.tsx:46` and
     `student-invites.tsx:75`. Neither resets "Copied" or handles a refused
     clipboard.
   - Hand-built confirm dialogs where `ConfirmationDialog` fits:
     `class-detail.tsx:197`, `canvas-panel.tsx:329`, and
     `skill-composer.tsx:498`, which uses `window.confirm`.
   - Bare skeletons that screen readers don't announce, where `LoadingState`
     fits: `comparison-block.tsx:83`, `run-diff-dialog.tsx:182`,
     `canvas-panel.tsx:51`, `:91`, `:226`, and `class-course.tsx:115`.
   - The memory text, category and sensitivity fields, in
     `memory-proposal-card.tsx` and `memory-editor-dialog.tsx`.
   - Study routes built by hand in about 30 places, including three copies of
     the deck-or-quiz link.
   - `/files/${encodeURIComponent(name)}`, written four times.
   - A Set toggle, written four times.
   - The UTF-8 byte counter, written three times.
   - The password rule hint, written twice.

---

## 4. Code a builtin or installed library already does

1. **Validation limits copied from the generated zod schemas**
   (`lib/client/zod.gen.ts`), which can drift from the backend:
   - `parseCompactionDraft` in `compaction-settings.tsx:58`
   - `parseBudget` and its maximums in `group-budget-editor.tsx:14`
   - `LIMITS` in `templates/lib/draft.ts:42`
   - about 20 `*_MAX` constants, for decks, cards, notes, memories,
     reflections, tags, About you, group names and invites

   Read the limits from the schemas. The cross-field template checks stay
   hand-written.

2. **Effects that copy props or query data into state**, which React's guidance
   says to compute during render:
   - `settings-card.tsx:38`
   - `captioning-settings.tsx:90`
   - `tools-settings.tsx:62` and `:165`
   - `chat-search.tsx:30`, which also sends one request for the old page with
     the new query
   - `skills-settings.tsx:58`
   - `providers-tab.tsx:455`
   - `use-skill-list-params.ts:32`
3. **`theme/contrast.ts:23`** re-implements the `color` package's WCAG
   luminance and contrast arithmetic.
4. **`hooks/use-mobile.ts`** reads `innerWidth` in an effect. Use
   `useSyncExternalStore` over `matchMedia`, as `use-now.ts` does.
5. **`use-subscribe-event.ts:16`** keeps the latest handler in a ref.
   React 19's `useEffectEvent` does this. The refs in `use-chat-websocket.tsx`
   are justified: their callbacks run outside effects.
6. **Search parameters are written three ways:** `router.replace`,
   `history.pushState` and `history.replaceState`.
7. **Small swaps:**
   - `[...x].sort()` to `toSorted()`, in four places.
   - `.reverse()` to `toReversed()`.
   - `arr[arr.length - 1]` to `.at(-1)`, in three places.
   - The `orList` helper in `mode-policy-notice.tsx:79` to `Intl.ListFormat`.
   - Grouping that copies the array on every insert, in three places.
   - `skill-composer.tsx:139` checks a stored draft by hand, which a zod
     schema would do.
   - `help-center.tsx:233` and `:276` build class strings in template
     literals instead of using `cn()`.
8. **One form for react-hook-form:** `agent-profile-form.tsx:150` has twelve
   `useState` fields and converts numbers by hand. Most small forms in the app
   use `useState`, and that is fine; this one is large enough to move.
9. **Diagram cache:** `markdown-viewer/diagram.ts:137` is a hand-built async
   cache that TanStack Query could replace. Keep the one-at-a-time render
   queue.

Already clean:

- Cookies go through js-cookie.
- IDs come from `crypto.randomUUID`.
- Polling uses `refetchInterval`.
- Downloads go through `saveBlob`.
- There are no custom debouncers outside one justified 250 ms search.
- There are no raw `<button>`, `<input>`, `<select>` or `<dialog>` elements
  outside tests.
- Backend data is only fetched raw by the two server-side calls recorded in
  `docs/developer/api-callers.yml`.
- Manual query invalidations are all in server-event handlers, not mutations.

---

## 5. Claims checked and dropped

- `verification-panel.tsx:132` and `disagreements.tsx:210` call
  `new Date(created_at)` without `* 1000`. They are correct: those two
  timestamps are in milliseconds. Most others are in seconds, which is
  inconsistent but not a frontend bug.
- `skill-composer.tsx` compares id lists with `.join()`. That is
  order-sensitive on purpose.
- The three `statusLabel` maps cover different states.
