# EPIC-134: Frontend React patterns

Status: complete pending confirmation (US-134.1 and US-134.2 done). Source: [frontend cleanup audit](../reviews/2026-11-29-frontend-cleanup-audit.md)
(2026-11-29), section 4 items 2 to 9.

## Objective

Replace effects that copy state, hand-built caches and hand-written checks with
the React, TanStack Query, zod and builtin features the project already has.

## Stories

### US-134.1: Derived state instead of syncing effects

- [x] The effects listed in audit section 4 item 2 are removed: values are
      computed during render, or kept as "draft or null" state over the query
      data, as `compaction-settings` does.
- [x] Chat search resets its page when the query changes, without a request
      for the old page.
- [x] `use-mobile` uses `useSyncExternalStore` over `matchMedia`;
      `use-subscribe-event` uses `useEffectEvent`.
- [x] Search parameters are written one way per behaviour (replace or push),
      through `use-read-write-search-params`.

Outcome (2026-11-29): captioning keeps a chosen mode over the saved one; tools
settings drop their copying effect and hand-kept `isDirty` (dirty is computed,
and the form is keyed by the saved settings, so a save starts a fresh form and
an identical refetch keeps edits); the settings card and the providers tab
adjust state during render when the URL's request changes, instead of in an
effect; chat search resets its page in `onChange`. `use-mobile` reads
`matchMedia` through `useSyncExternalStore`; `use-subscribe-event` uses
`useEffectEvent`. `use-read-write-search-params` writes with the history API
(`replace` by default, `push` for project tabs) instead of `router.replace`,
and the project tabs and the first-chat tour use it. Kept: the skills page's
page clamp stays an effect, since it writes the URL; `use-skill-list-params`
keeps its copy of the URL, since reading the URL directly would need a
re-render the history API doesn't give its unit tests.

### US-134.2: Forms, caches and small swaps

- [x] `agent-profile-form` uses react-hook-form with a zod resolver.
- [x] The diagram cache uses TanStack Query, keeping the one-at-a-time render
      queue.
- [x] `theme/contrast.ts` uses the `color` package for luminance and contrast,
      keeping its opaque-hex check.
- [x] The stored skill draft is checked with a zod schema.
- [x] `toSorted`, `toReversed`, `.at(-1)`, push-based grouping and `cn()` where
      the audit lists them.
- [x] Lint, typecheck, unit tests and the full isolated E2E suite pass.

Outcome (2026-11-29): the agent profile form's ten text and number fields use
react-hook-form (`register`, `useWatch` for the name, which the React Compiler
accepts where `watch` isn't); the browser still checks required, min and max
before submit, so no zod resolver is needed, and the model picker, tool
checkboxes and skill picker keep their own state. `theme/contrast.ts` uses
`Color().contrast()`, which has the same unrounded WCAG arithmetic, behind the
opaque-hex check. The stored skill draft is checked by `StoredDraftSchema`.
`appendTo` (`lib/arrays.ts`) replaces three copy-on-insert grouping loops;
`toReversed`, `.at(-1)` and `cn()` where they type-check without assertions.
Kept: the diagram cache, a 40-line size-bounded store over
`useSyncExternalStore`; TanStack Query would need a `QueryClientProvider`
around every Markdown render and test and would evict by time instead of
size, for no fix. `[...set].sort()` stays where the source is a `Set`.
