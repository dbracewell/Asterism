# EPIC-139: Readable errors in production builds

Status: in progress (2026-12-02): US-139.1 complete; US-139.4 complete; US-139.2 complete; US-139.3 awaiting confirmation. Source: user request (2026-12-02): "checking
for minified React errors throughout". It started on 2026-12-02 when a wrong
admin passphrase on the install form showed "Minified React error #441; visit
https://react.dev/errors/441 …" instead of "Invalid admin key".

## Objective

In a production build, nobody sees a minified React error or Next's generic
"An error occurred in the Server Components render" text in place of a message
meant for them. The E2E suite, which already runs a production build, fails if
one appears.

## Where things stand (verified 2026-12-02)

- **What #441 is.** In production, Next.js removes the message from an error
  thrown by a server action or Server Component and sends only a digest. React's
  client rebuilds the error without a message, and in a production build that
  rebuilt error is reported as minified error #441 (in development: "An error
  occurred in the Server Components render but no message was provided"). So
  whenever a server action _throws_ a message meant for the user, the user sees
  #441.
- **The rest of the app already avoids this.** `signUpWithInvite` returns
  `{ ok: false, error }` "because production builds hide server action error
  messages". `saveTheme` returns a `ThemeSaveResult`, and the account-lifecycle
  actions return `LifecycleResult` / `ResetLinkResult`.
- **The one action that throws messages for the user is `installApp`**
  (`src/features/auth/server/actions.ts`). It throws for:
  - a validation failure;
  - too many sign-ups;
  - "Application is already installed";
  - any Better Auth sign-up error, including "Invalid admin key", which
    `decideSignupRole` throws in the user-create hook
    (`src/lib/auth-core.ts:57`).

  `auth-form.tsx` catches the error and shows `error.message`, which in
  production is the #441 text. Its unit tests and `actions.test.ts` expect
  rejections, so they pass while production is broken.

- **`requireThemeAdmin`** throws "Authentication required" and "Administrator
  required" inside `saveTheme`. Only an admin UI calls it, so a signed-out or
  demoted admin would see #441. That's rare, but it should get the same result
  shape.
- **`src/app/error.tsx`** shows `error.message`. For a Server Component error in
  production that is Next's generic "omitted in production builds" text, not
  something meant for people. There is no `global-error.tsx`, so an error in
  the root layout gets Next's bare default page.
- **The E2E safety net has a gap.** `e2e/support/test.ts`'s auto fixture
  `browserErrors` fails a case on unhandled `pageerror`s and CSP refusals.
  Errors that are caught and shown (a toast, a form message, `error.tsx`) are
  never unhandled, and the fixture ignores `console.error`. No spec signs up
  through the install form with a wrong key: E2E sets up accounts through
  `/api/auth/sign-up/email`.
- **Server pages.** 19 async `page.tsx`/`layout.tsx` files run on the server.
  Anything they throw reaches `error.tsx` with the generic message.

## Stories

### US-139.1: Return the install form's errors instead of throwing them

Confirmed complete (2026-12-02).

- [x] `installApp` returns `{ ok: true } | { ok: false, error }`, as
      `signUpWithInvite` does. The errors are the validation message, too many
      sign-ups, already installed, "Invalid admin key" (or another Better Auth
      message, read from its `APIError`), and a fallback for anything else.
- [x] `auth-form.tsx` shows `result.error`; update its tests and
      `actions.test.ts` to the result shape.
- [x] E2E (production build): on a fresh, not yet installed app, the install
      form with a wrong admin key shows "Invalid admin key", and no page shows
      "Minified React error". If a fresh install can't fit the shared suite,
      make it an isolated spec.

Found while doing it: fixing `installApp` alone showed "Failed to create user".
Better Auth's sign-up passes an `APIError` from the user-create hook through
but replaces any other error with that text, so `decideSignupRole` now throws
`APIError("FORBIDDEN", { message: "Invalid admin key" })`. A wrong key on
`/api/auth/sign-up/email` now answers 403 "Invalid admin key" instead of 422
"Failed to create user"; no spec relied on the old answer. The validation
error is the first issue's message, not Zod's JSON list of issues.

The new case in `e2e/home.spec.ts` (fresh-install project) failed against the
old code with the alert reading "Minified React error #441", and passes with the
fix. The full isolated suite passed (366).

### US-139.2: Find every other place a production build hides a message

Confirmed complete (2026-12-02).

- [x] Audit every `"use server"` export and every function a server action
      calls for a `throw` whose message is meant for a person. Change each to
      a result. Include `requireThemeAdmin`: `saveTheme` returns an
      `UNAUTHORIZED` result.
- [x] Audit the 19 async server pages and layouts for errors people should
      read. Expected cases (not found, no access) use `notFound()` / `redirect()`
      or a rendered message instead of a throw.
- [x] Add a unit-level guard: a test that lists the `"use server"` modules and
      fails when one throws a string literal, so new actions return results.
      Prefer an ast-grep rule if it reads more simply.
- [x] Record the audit's findings and decisions here.

Findings (2026-12-02):

- **Server actions.** Three modules have `"use server"`, all at the top; none
  inside functions. After US-139.1 none has a `throw`. Expected failures already
  come back as results. Unexpected ones (an auth database error in a guard,
  `getApiClient` failing) can still throw from the helpers they call, so the
  rule has two halves: actions return what people should read, and callers
  turn any rejection into a plain message.
- **Callers.** The theme editor and the invite form already caught rejections
  with their own text. The account actions menu (`user-account-actions.tsx`)
  didn't: its `settle` helper passed a rejection through, and the menu showed
  its message, the #441 text in production. `settle` now turns a rejection into
  "Something went wrong. Try again in a moment.", and the reset link uses it too.
- **`saveTheme`.** `requireThemeAdmin` threw "Authentication required" and
  "Administrator required" before the action's try, so the editor's catch showed
  "Theme could not be saved… try again", which retrying can't fix. It is now
  `themeAdminRefusal()`, and `saveTheme` returns `UNAUTHORIZED` with "Sign in
  again to save themes." or "Only administrators can save themes.".
- **Server pages and layouts.** None throws on purpose. Expected cases already
  use `redirect()` (an invalid chat id or no token on `/c/[chatId]`, setup,
  sign-in, invites) or `notFound()` (files, guide pages). What remains is
  infrastructure failure (the backend or auth database unreachable while the
  root layout, setup, sign-in or invite page loads), which reaches `error.tsx`
  and is US-139.3's.
- **Guard.** `src/app/server-actions.test.ts` finds every module with the
  directive (and pins the list, so a new one is noticed) and fails on any
  `throw` outside comments. Plain source scanning, like `color-tokens.test.ts`,
  read more simply than an ast-grep rule. A throwaway `throw` added to
  `features/theme/server/actions.ts` failed it with that line.

### US-139.3: Error pages that never show minified or generic text

- [x] `src/app/error.tsx` shows a plain "Something went wrong" message and, in
      production, the error's `digest` as a reference to quote. It shows
      `error.message` only in development.
- [x] Add `src/app/global-error.tsx` with the same content for root-layout
      errors (it renders its own `<html>` and `<body>`).
- [x] The server logs each error with its digest, so an admin can match a
      reference to the log. Check what Next already logs; add an
      `instrumentation.ts` `onRequestError` only if the digest is missing.
- [x] Unit tests for both pages in production and development modes.

Done (2026-12-02):

- `src/components/error-screen.tsx` is shared by `error.tsx` and the new
  `global-error.tsx`. It says "This page couldn't load. Try again, or go back to
  Asterism." and shows the digest as a reference to give an administrator. The
  real message appears only in development. Try again uses Next 16's `retry()`
  (it refetches the segment) instead of `router.refresh()`. In production it
  logs only "Page error, reference <digest>" to the browser console.
- `global-error.tsx` renders its own `<html lang="en-US">` and `<body>`, imports
  `globals.css` and uses its default colors, since the theme comes from the
  root layout it replaces.
- **The server log already has the digest.** Checked against a production build:
  Next prints the original error (message and stack) followed by
  `digest: '<number>'`. So no `onRequestError` hook was added.
- `/e2e/server-error` (test profile only, public in the test proxy) throws in a
  Server Component. `e2e/error-pages.spec.ts` checks the page shows the heading,
  a reference and the Go to App link, and never the private message, the
  generic text or minified text. React itself logs minified error 441 to the
  console for a Server Component error; US-139.4's check caught it, and this
  deliberate case sets `errorTextExpected`. Any other spec that hits a server
  error still fails on that console line.
- Unit tests (`error-screen.test.tsx`): production and development modes, a
  thrown non-`Error`, and the global error document.

### US-139.4: Fail E2E on minified or generic error text anywhere

Confirmed complete (2026-12-02).

- [x] Extend `browserErrors` in `e2e/support/test.ts` to fail a case on any
      console message or visible text matching `Minified React error` or
      `Server Components render`, with an option like `cspViolationsExpected`
      for the specs that provoke one on purpose.
- [x] Run the full isolated E2E suite (all shards) and fix or record every case
      it finds.
- [x] Document the fixture in the E2E section of the frontend docs.

How it works: an init script's `MutationObserver` reports matching text through
an exposed function as it appears (outside `script`, `style`, `noscript` and
`template`), so a toast that disappears still counts and the watch survives
navigations; console messages of every type are checked too. The option is
`errorTextExpected`. A throwaway probe spec proved both paths fail a case: text
removed after 50 ms and a `console.error` of Next's generic message. The full
isolated suite then passed (366) with no case found: the suite's error states
come from mocked client requests, not server actions. The one known case, the
install form, is fixed in US-139.1, and its E2E case runs under this check.

Suggested order: US-139.1 (the reported bug) → 139.4 (the safety net, so
139.2's audit is checked) → 139.2 → 139.3.

## Risks

- **Messages that leak internals.** Returning errors means choosing what to
  show. Return messages written for people; log the rest on the server with the
  error and request, never in the result.
- **Hydration and other minified client errors.** US-139.4's check also catches
  minified errors that don't come from the server (for example hydration
  mismatches). Fix each one it finds, or give it its own story if it is large.
