# EPIC-138: Dependabot alerts (December 2026)

Status: complete (2026-12-25). Source: user request (2026-12-02), after the
v0.7.1 push reported 4 open alerts on `main` (1 critical, 1 moderate, 2 low).

## Objective

Close every open Dependabot alert with the smallest change that moves each
package to a fixed version. Ship the result in a patch release. Record in the
release notes any fix that changes what the image contains.

## Where things stand (verified 2026-12-02)

| Severity | Package                          | Locked  | Fixed in | Pulled in by                                         | Ships in the image?                         |
| -------- | -------------------------------- | ------- | -------- | ---------------------------------------------------- | ------------------------------------------- |
| critical | `cross-spawn` (npm)              | 7.0.6   | 7.1.0    | `eslint`, `@hey-api/openapi-ts` (dev dependencies)   | No: build and lint tools only               |
| medium   | `baseline-browser-mapping` (npm) | 2.10.33 | 2.11.0   | `next` 16.4.6 (asks for `^2.9.19`)                   | Data that Next reads at build time          |
| low      | `katex` (npm)                    | 0.16.47 | 0.18.2   | `rehype-katex` 7.0.1 and `remark-math` 6 (`^0.16.0`) | Yes: it renders math in chats               |
| low      | `setuptools` (Python)            | 83.0.0  | 84.1.0   | `torch`, only in the `local-image` extra             | Only in the GPU build (`TORCH_VARIANT=gpu`) |

- **cross-spawn**: command injection when spawning batch files on Windows. Every
  dependent asks for `^7.0`, so updating the lockfile reaches 7.1.0 without an
  override.
- **baseline-browser-mapping**: crashes on invalid input. The lockfile already
  holds 2.11.37 for `browserslist`, and Next's `^2.9.19` allows it, so this is a
  dedupe, not an override. Next 16.5.0 asks for the same range, so upgrading Next
  wouldn't fix it.
- **katex**: prototype pollution can bypass KaTeX's `trust` restrictions. There
  are three copies: 0.16.47 (through `rehype-katex` and `remark-math`), 0.18.11
  (through `mermaid`) and 0.19.1 (a direct dependency). **The copy that renders
  chat math is the vulnerable 0.16.47**, yet `markdown-viewer` loads
  `katex/dist/katex.min.css` from 0.19.1. The renderer and its stylesheet don't
  match today. `rehype-katex` 7.0.1 is the latest release and still asks for
  `^0.16.0`, so the fix is a pnpm override, the way `pnpm-workspace.yaml`
  already pins `js-yaml`, `minimatch` and `postcss-selector-parser`.
- **setuptools**: path escape on Windows during legacy wheel installs. It isn't
  in the default image. `uv lock --upgrade-package setuptools` should reach
  84.1.0 if torch allows it.

## Stories

### US-138.1: Move the npm packages to fixed versions

Confirmed complete (2026-12-02), without `cross-spawn`, which moved to US-138.3
because of the release-age policy.

- [x] Update `baseline-browser-mapping` in the lockfile (`pnpm -r update`), with
      no override: one version, 2.11.39.
- [x] Add a commented `katex` override in `pnpm-workspace.yaml` that makes
      `rehype-katex` and `remark-math` use the direct dependency's version (0.19.x),
      so one KaTeX renders and styles math.
- [x] Check math rendering: unit tests for the markdown viewer, plus an E2E or
      visual check of inline and display math, `\href`/`\url` (the `trust`
      path) and an invalid expression. Note anything that renders differently
      between 0.16 and 0.19.
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
- [x] Release note under Image (KaTeX in the frontend bundle) if math output
      changes; otherwise none.

Done (2026-12-02): the override `"katex@<0.18.2": ^0.19.1` leaves one KaTeX,
0.19.1 (mermaid's 0.18.11 deduped too). The existing 111 markdown viewer tests
(math, macros, size limits, math fences, the trust policy on
`\includegraphics`) pass unchanged. `katex-trust.test.ts` adds two: the KaTeX
installed next to `rehype-katex` is the app's version and at least 0.18.2
(without the override it fails with "expected '0.16.47' to be '0.19.1'"), and
with `Object.prototype.trust` set, `\href`, `\url`, `\htmlClass` and
`\htmlData` produce no link or attribute under the app's math options. A
polluted prototype can't be tested through a full render: `tailwind-merge`
breaks first. The full isolated E2E suite, including the macOS screenshot
comparisons, showed no rendering change; one unrelated case
(`chat-review-my-work`) failed once and passed 3 of 3 on rerun. The release note
records the KaTeX change because it is the security fix that ships in the image.

### US-138.2: Move setuptools to a fixed version

Confirmed complete (2026-12-02).

- [x] `uv lock --upgrade-package setuptools` in `apps/backend`; confirm 84.1.0
      or later in `uv.lock`. If torch's range holds it back, add a constraint
      with a comment, as for the npm overrides.
- [x] Backend tests, and `uv sync --extra local-image --locked` resolves.
- [x] Release note under Image (GPU build only).

Done (2026-12-02): `uv lock --upgrade-package setuptools` moved 83.0.0 to
84.2.1 with no constraint; torch 2.13.0 allows it. `uv lock --check` passes,
and `uv sync --extra local-image --locked --dry-run` installs it. The backend
tests (2141), lint and typecheck pass. uv has no release-age setting, and
Dependabot's one-week cooldown doesn't hold back security updates.

### US-138.3: Confirm the alerts closed

Confirmed complete (2026-12-25).

- [x] `cross-spawn`: `@hey-api/shared` 0.5.0 pins 7.0.6 exactly, so it needs an
      override, but every fixed release (7.1.0, 7.1.1, 7.1.2) was published on
      2026-11-28, inside `minimumReleaseAge` (one week); pnpm refuses them
      until about 2026-12-05. Add the override then (or an explicit exception),
      and confirm one version with `pnpm why -r cross-spawn`.
- [x] After both stories merge, every alert above is closed on GitHub (Dependabot
      reruns on the push to `main`). Record the result here.
- [x] Release a patch version (0.7.2) so the published image carries the KaTeX
      fix.

Done (checked 2026-12-25): the `cross-spawn` override leaves one version, 7.1.2,
and GitHub closed its alerts on 2026-12-08. The `katex`,
`baseline-browser-mapping` and `setuptools` alerts closed on 2026-12-03 (UTC).
0.7.2 was released on 2026-12-05.

Two newer moderate alerts were open at that check:

- **semver** (#331, slow range parsing): the only affected copy, 7.8.4, came
  through `@hey-api/openapi-ts`, a dev dependency. An override in
  `pnpm-workspace.yaml` leaves 7.8.6; the generated API client is unchanged.
- **pillow** (#332, a crash in `ImageMath` on a crafted image): every release up
  to 13.0.0 is affected and the advisory names no fixed version. The backend's
  own code doesn't use `ImageMath`; its dependencies weren't checked. The alert
  stays open until there is a fix to take.

### US-138.4: Fixable image vulnerabilities found on 2026-12-05

Confirmed complete (2026-12-05).

Added 2026-12-05: the image scan began failing every pull request (#271 to
#273, and Dependabot's base update #264) on three critical or high findings
with a fix.

- [x] OpenSSL 3.5.10-1~deb13u1 (CVE-2026-107494, CVE-2026-124709): add
      `libssl3t64`, `openssl` and `openssl-provider-legacy` to
      `BASE_LAG_UPGRADES`; the newest base still had 3.5.9.
- [x] DOMPurify 3.5.0 (CVE-2026-144292), the direct dependency that mermaid
      shares; 3.5.1 is inside `minimumReleaseAge`.
- [x] Image builds and `pnpm check:vulns --image` finds no fixable critical or
      high; markdown-viewer and image tests pass; release note under Image.

Done (2026-12-05): locally, the image scan and lockfile scan find no critical
or high with a fix, `pnpm check:image` reports the four upgraded packages and
renders a mermaid diagram, and 113 markdown-viewer and image tests pass.

### US-138.5: Stay on better-sqlite3 12

Confirmed complete (2026-12-05).

Dependabot's #268 (better-sqlite3 12.10.0 → 13.1.1) failed all four E2E
shards at install: 13.x dropped `prebuild-install`, so pnpm runs `node-gyp
rebuild`, and the E2E container has no Python (`gyp ERR! find Python`). It
installs on a developer Mac only because Xcode's tools are there.

- [x] Close #268 with the reason.
- [x] Dependabot ignores better-sqlite3 major updates; minor and patch 12.x
      updates still come in the npm group.

## Risks

- **KaTeX 0.16 → 0.19 inside `rehype-katex`.** Out-of-range versions can change
  rendering or options. The checks in US-138.1 cover what chats use; if 0.19
  breaks `rehype-katex`, fall back to the newest version that works and also
  fixes the alert (0.18.2 or later).
- **Overrides go stale.** Each override's comment names the alert and the
  dependent, so a later `rehype-katex` release that accepts a fixed KaTeX can
  remove it.
