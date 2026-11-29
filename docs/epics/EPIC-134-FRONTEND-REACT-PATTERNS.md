# EPIC-134: Frontend React patterns

Status: proposed (2026-11-29). Source: [frontend cleanup audit](../reviews/2026-11-29-frontend-cleanup-audit.md)
(2026-11-29), section 4 items 2 to 9.

## Objective

Replace effects that copy state, hand-built caches and hand-written checks with
the React, TanStack Query, zod and builtin features the project already has.

## Stories

### US-134.1: Derived state instead of syncing effects

- [ ] The effects listed in audit section 4 item 2 are removed: values are
      computed during render, or kept as "draft or null" state over the query
      data, as `compaction-settings` does.
- [ ] Chat search resets its page when the query changes, without a request
      for the old page.
- [ ] `use-mobile` uses `useSyncExternalStore` over `matchMedia`;
      `use-subscribe-event` uses `useEffectEvent`.
- [ ] Search parameters are written one way per behaviour (replace or push),
      through `use-read-write-search-params`.

### US-134.2: Forms, caches and small swaps

- [ ] `agent-profile-form` uses react-hook-form with a zod resolver.
- [ ] The diagram cache uses TanStack Query, keeping the one-at-a-time render
      queue.
- [ ] `theme/contrast.ts` uses the `color` package for luminance and contrast,
      keeping its opaque-hex check.
- [ ] The stored skill draft is checked with a zod schema.
- [ ] `toSorted`, `toReversed`, `.at(-1)`, push-based grouping and `cn()` where
      the audit lists them.
- [ ] Lint, typecheck, unit tests and the full isolated E2E suite pass.
