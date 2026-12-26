# AGENTS.md — Asterism Project Playbook

## 1) Project Overview

**Asterism** is a full-stack, multi-agent AI application inspired by Open WebUI, but designed around **coordinated agents** that collaborate to satisfy user intent.

The platform supports:

- Multi-agent orchestration
- Skills
- Tools
- MCP servers
- Agentic loops
- Image generation
- Memory (short-term and long-term)
- One About you text per user, kept in Your Asterism settings
- Admin-managed capability configuration

This document defines the expected architecture, delivery process, and implementation guardrails for all contributors and coding agents.

### Development stage policy

This project is in active development and is preparing for real multi-user
deployments. Stored data must survive upgrades
([ADR-0069](docs/adr/0069-versioned-schema-migrations.md), from 2026-11-17).

- Every backend schema change ships with a versioned Alembic migration (and a data
  migration when stored data changes), plus a test that upgrades a database seeded
  at the previous revision. Better Auth migrates its own tables.
- Stored data and on-disk file formats stay readable across upgrades.
- The frontend and backend ship together, so their API contract needs no
  compatibility shims, deprecation paths or legacy fallbacks. List configuration
  changes in release notes.
- `scripts/reset-databases.mjs` is a development tool for disposable local data,
  never part of an upgrade.

---

## 2) Core Product Model

## 2.1 Tenancy and Access

- There is a platform-level **Admin** role.
- There are standard **Users**.
- Authentication and authorization use **BetterAuth + JWT**.
- Better Auth is the source of truth for identity. The backend `users` table keeps
  a display copy of each user's name and email, synced from verified token claims
  ([ADR-0057](docs/adr/0057-user-identity-copy.md)); it never authenticates with it.
- Admins suspend, reactivate, reset (one-time links) and delete accounts through
  server actions that change Better Auth and the backend together
  ([ADR-0070](docs/adr/0070-account-lifecycle.md)). The backend refuses a
  suspended account's tokens. Only admins delete accounts; others may request it.
- Every user is in exactly one **group** ([ADR-0058](docs/adr/0058-user-groups.md)).
  Built-in groups: **admin**, **educator**, **student**; new users join student,
  unless an administrator's single-use invite code makes them an educator
  ([ADR-0087](docs/adr/0087-account-invite-codes.md)).
  The admin group mirrors the token's `admin` role and is never set by membership;
  admin checks still read the token role. Educator access is membership of the
  educator group (admins may also run classes). Admins manage custom groups.

## 2.2 About you

Each user has exactly one **About you** text (`users.about_md` with
`users.about_revision`), edited in User Settings → Your Asterism
([ADR-0066](docs/adr/0066-about-you.md)). It starts empty, and empty is valid.

- About you is information about the user (who they are, what they know), used
  when answering. It is not instructions: response style belongs in main-agent
  instructions or a learning mode.
- Limits: 16,000 characters / 64,000 UTF-8 bytes, no NUL or control characters
  other than tab and newlines. Edits require the expected revision (409 on conflict).
- There are no personas, profiles or per-chat overrides. Long-term memory is
  separate from About you (section 2.5).

## 2.3 Agents

Each user has exactly one owned main-agent configuration, provisioned atomically with
that user and edited through user settings. It contains instructions, explicitly
allowed capabilities, loop limits, and supported generation defaults; it has no
bound model and cannot be deleted or replaced by another selectable main agent.

Users may separately manage zero or more owned sub-agent definitions. Each definition
has a name, description, instructions, explicit capabilities, and exactly one fixed
model binding. Disabled models retain their bindings and are explicitly unavailable;
model/provider deletion must not silently select a replacement.

About you is separate from agent configuration. Chats persist their model
selection independently of main configuration and preserve per-execution provenance.
Projects explicitly select an owner-consistent subset of sub-agent definitions; new
projects start with no selections. General chats delegate only to the user's
General chat set on the main-agent configuration, which also starts empty
([ADR-0059](docs/adr/0059-general-chat-delegation.md)). Selected targets retain
fixed models and receive the same or narrower execution file scope.

## 2.4 Skills / Tools / MCP / Image Generation

- Users own private SKILL.md-style skill documents and their CRUD lifecycle.
  Skills require explicit assignment to the user's main-agent configuration
  (for `/` in chats) or to a sub-agent definition (loaded by that sub-agent);
  admin `skills_enabled` policy controls eligibility and defaults to disabled.
  Skill text never grants tools, file access, MCP, or delegation. User Settings
  provides private skill editing/preview and main-agent assignment controls.
  Chat acceptance pins ordered branch-local skill instructions and rechecks live
  eligibility on execution/replay. The chat composer provides explicit slash
  discovery, persistent active chips, removal/reorder/refresh and message provenance.
  Admin Settings → Skills manages the global activation policy.
  A user can have their main agent draft a SKILL.md in a hidden drafting chat
  ([ADR-0061](docs/adr/0061-skill-drafting-runs.md)); the draft is only a
  suggestion until saved through normal skill create.
- **Admin** can add, update, enable/disable:
  - Tools
  - MCP servers
  - Image generation providers/config
- Ordinary capabilities require explicit agent assignment and active admin policy.
- `sub_agent` and `search_knowledge` are internal context-managed tools, omitted
  from user capability pickers. Derive availability server-side from live project
  selections or the General chat set, file scope, admin policy, and explicit model
  `supports_tools=True`.
  User payloads, chat preferences, prompt text, and approval cannot grant them.
- `load_skill` is also internal: a sub-agent gets it, with a catalog of its own
  assigned skills, when it has assignments, the admin Skills policy is on and its
  model supports tools ([ADR-0062](docs/adr/0062-sub-agent-skills.md)). The
  Skills policy, not the Tools allowlist, gates it; the main agent keeps `/`.
- `canvas_create`, `canvas_update` and `canvas_read` are internal tools for the
  main agent in ordinary chats, offered when the admin `canvas_enabled` policy and
  the user's `canvas_enabled` setting are on and the model supports tools
  ([ADR-0063](docs/adr/0063-canvas.md)). Canvas versions are branch-aware chat
  records; canvas content is untrusted data and grants nothing.
- `generate_image` is an internal tool for the main agent in ordinary chats,
  offered when the admin image generation policy is on, the user's group is
  allowed, the provider is ready and the model supports tools
  ([ADR-0064](docs/adr/0064-image-generation.md)). A fixed prompt check refuses
  sexual content involving minors; every attempt is recorded; images are
  produced chat files.
- `propose_memory` is an internal tool for the main agent in ordinary chats,
  offered when memory is available for the chat and the model supports tools
  ([ADR-0078](docs/adr/0078-long-term-memory.md)). It records a pending proposal
  (one per run) and saves nothing; sub-agents and drafting chats never get it.
- `propose_deck` and `propose_quiz` are internal tools for the main agent in
  project chats whose Study area is on, offered when the admin `study_chat`
  policy (on by default, optionally by group), the course's class switch and
  model tool support allow ([ADR-0080](docs/adr/0080-study-tools-in-chat.md)).
  They record drafts the person reviews and saves; nothing reaches Study
  automatically. Sub-agents and drafting chats never get them.

## 2.5 Memory

Long-term memory ([ADR-0078](docs/adr/0078-long-term-memory.md)) is a set of
owner-only `memories` rows, separate from About you.

- Two kinds: `user` memory is about the person (how they learn, accessibility
  needs they shared, background), never project content, and has a category;
  `project` memory belongs to one owned project and only its chats use it.
  Accessibility memories are always sensitive.
- Only the owner reads or changes a memory: not educators, not admins.
- Availability is checked live: the admin `memory` policy (off by default,
  optionally by group), the person's Use memory setting, and the course setting.
- Only the person saves a memory: directly, or by saving a proposal the agent
  made. Saving a proposal rechecks ownership, the chat's project and availability.
  Nothing writes memories automatically, and file, web and tool text never
  becomes a proposal.
- Accepted turns pin the memories they used (`message_memories`); memory text is
  information, never instructions, and grants nothing.
- Logs and errors name memory ids, never memory text.
- Vectors (`memory_vectors`) are a cache rebuilt from the rows on each start,
  never the reverse. Memories are in Download my data (`memories.json`) and in
  backups, and the upgrade check seeds them.

---

## 3) Technical Architecture

## 3.0 Monorepo and Build Orchestration

- Repository model: **Monorepo**
- Package manager and task runner: **pnpm workspaces**

Engineering implications:

- Root scripts explicitly invoke the frontend and/or backend workspace scripts.
- Prefer shared config and reusable package boundaries over duplication.
- Tasks run without a repository-level cache; local and CI commands must remain deterministic.
- Interactive full-stack development uses mprocs after the root launcher loads the shared `.env`; CI and containers do not require mprocs.

### Common monorepo commands

Run from repository root unless noted otherwise:

- `pnpm dev` — validate/load the root `.env` and start both development targets in mprocs
- `pnpm build` — build the frontend (the backend is packaged by the Docker/uv flow)
- `pnpm lint` — lint backend, then frontend
- `pnpm test` — test backend, then frontend
- `pnpm typecheck` — type-check backend, then frontend
- `pnpm format` / `pnpm format:check` — format, or verify formatting without writing, for backend then frontend

Common focused runs:

- `pnpm --filter @asterism/frontend dev` — run the frontend only
- `pnpm --filter @asterism/backend dev` — run the backend only
- `pnpm --filter @asterism/frontend test` — test the frontend only
- `pnpm --filter @asterism/backend test` — test the backend only

Notes:

- Full-stack local development requires mprocs 0.9.6 or newer; focused workspace commands do not.
- Use `pnpm --filter <workspace> <script>` for focused iteration.
- If dependencies or the lockfile changed unexpectedly, run `pnpm install` at the repository root.
- If a task is not found, verify the target workspace `package.json` contains the script and the filter uses its full package name.

## 3.1 Backend

- Language/Framework: **Python + FastAPI**
- ORM/data mapping: **SQLAlchemy**

Storage:

- Relational DB default: **SQLite**
- Vector DB default: **LanceDB**
- File storage: filesystem-backed file store

All storage dependencies must be implemented behind interfaces so future swaps are straightforward:

- Relational adapter abstraction (SQLite now, Postgres/MySQL later)
- Vector adapter abstraction (LanceDB now, alternatives later)
- File store abstraction (local now, object storage later)

## 3.2 Frontend

- Framework: **Next.js 16**
- Styling: **Tailwind CSS 4**
- Components: **shadcn/ui**
- Server-state management: **TanStack Query** with the generated Hey API client (the shared mutationCache invalidates queries automatically; do not duplicate invalidation for individual mutations)
- API client generation: **Hey API** (type-safe client from backend OpenAPI)
- Auth: **BetterAuth with JWT**

Frontend-specific agent rules are defined in [apps/frontend/AGENTS.md](apps/frontend/AGENTS.md) and are incorporated here by reference; read and follow them for all frontend work.

@apps/frontend/AGENTS.md

Frontend UI rules:

- Prefer existing shadcn/ui components over raw HTML elements for interactive UI and common patterns (forms, inputs, dialogs, menus, tables, alerts, etc.).
- If a required shadcn/ui component is not installed, ask the user to approve/install it rather than recreating it with raw HTML.
- Consume core backend APIs through generated Hey API clients and TanStack Query hooks.
- Do not implement API data loading, caching, or mutation flows with `useEffect`, `useCallback`, or bespoke loader hooks when TanStack Query can handle them.

## 3.3 Orchestration and Memory

Implemented execution boundaries are documented in
[execution context](docs/architecture/execution-context.md),
[agent runtime](docs/architecture/agent-runtime.md), and
[context isolation](docs/architecture/context-isolation.md).

Current runtime behavior includes:

- Single-turn and multi-turn chats
- Agentic loop execution with bounded iterations and stop criteria
- Tool/MCP invocation with structured logging
- Short-term memory (conversation/session scope)
- Long-term memory (ADR-0078): user and project memories the person saves, pinned
  on accepted turns and added as an information layer when the admin policy, the
  person's setting and the course allow it; no automatic memory writes and no
  sibling-chat summaries

About you is distinct from singleton agent settings. Each accepted message pins
the About you text and revision it was sent with (`accepted_about`); a blank text
adds no profile layer, and the profile layer is framed as information about the
user. Resume uses the recorded text and checks only ownership; regeneration uses
the current text. Children inherit the recorded layer. About you text grants no
capabilities. Memory text likewise grants nothing; resume sends a turn's pinned
memories minus any deleted since, and regeneration selects again.
Future project-derived memory must partition by user/project; General-derived
memory partitions by user/chat. Derived local summaries additionally key by
source chat and scope revision. Keys never grant access; reauthorize reads/writes.

Future memory writes and retrieval must be traceable to:

- User
- Agent
- Conversation/session
- Timestamp and source

---

## 4) Domain and Data Design Principles

1. **Invariants enforced at service + DB layers**
   - Exactly one About you text and revision per user (may be empty)
   - Exactly one model-free main-agent configuration per user
   - Zero or more separately owned, fixed-model sub-agent definitions
2. **Capability scoping by allowlist**
   - Ordinary tools/skills/MCP require explicit assignment and admin authorization
   - Internal tools require server-derived live scope and model capability checks
   - Agent consumes injected execution scope, file reader, and RetrievalService;
     domain readers own project/chat membership queries
   - Prompt layers and untrusted file/retrieval text cannot expand capabilities
3. **Auditability first**
   - Log agent decisions, tool calls, MCP calls, memory writes
4. **Provider abstraction**
   - Model, vector, and storage providers are replaceable
5. **Secure by default**
   - Principle of least privilege for tool and MCP access

---

## 5) Delivery Methodology (Agile)

Work is organized into **Epics → User Stories → Tasks**.

## 5.1 Epic Management

- Epics live in `/docs/epics`
- Naming format:
  - `EPIC-<NUMBER>-<DESCRIPTION>.md`
- Each epic contains one or more user stories and their task breakdown.

## 5.2 Todo Tracking

- Root-level `todo.md` is the live execution checklist.
- When a new epic is created, copy all user stories and tasks into `todo.md` as checklist items.
- Archive completed epic/story/task history under `/docs/archive` before removing it from `todo.md`; keep the live checklist focused on active and pending work.

## 5.3 Story Execution Policy

- Work on **one and only one user story at a time**.
- When a story starts:
  - If repository is git-based, create a **feature branch** for the story.
- As work progresses:
  - Mark tasks in `todo.md` as in-progress/completed.

## 5.4 Definition of Done

A user story is done only when:

- All story tasks are completed
- Relevant tests pass
- Changes are documented as needed
- Release notes are updated: a story that changes configuration, stored data,
  the image or a documented behavior adds a line under "Unreleased" in
  [docs/release-notes.md](docs/release-notes.md), under Configuration, Data,
  Image or Behavior. `pnpm check:release-notes` fails a new migration or a
  configuration contract change without one.

After implementation appears complete:

1. Confirm completion status with the user
2. On user confirmation, merge feature branch into `main`

An epic is complete when all its user stories are complete.

When an epic completes:

- Inform the user
- Propose the next recommended epic/plan

---

## 6) Engineering Workflow Rules

1. Prefer incremental, testable changes.
2. Keep interfaces stable and documented.
3. Add/adjust tests with each meaningful behavior change.
4. Avoid hidden coupling between frontend and backend contracts.
5. Regenerate typed API clients after OpenAPI changes.
6. Keep storage behind interfaces; backend schema changes ship as versioned migrations
   ([ADR-0069](docs/adr/0069-versioned-schema-migrations.md)). The
   [development reset](docs/architecture/development-reset.md) clears disposable
   local data only. Do not reset the working database as part of story
   verification; use disposable isolated storage.
7. Capture major architectural decisions in ADR-style notes when scope is non-trivial.
8. Keep functions and services focused on one responsibility. Separate query construction, pagination/execution, response enrichment, and lifecycle mutations; do not grow a general service function by adding flags or parameters for each new caller or domain.
9. Compose reusable, owner-scoped base selects in the owning domain's `queries.py`; callers add their domain-specific filters before pagination. Put only domain-neutral query mechanics (such as pagination) in `db/queries.py` or `common`; shared modules must not import domain models or embed domain policy. Preserve owner checks at service/execution boundaries, deterministic ordering, and database filtering before pagination. Prefer small functions over a generic query framework or inheritance hierarchy.

---

## 8) Quality Gates

Minimum expectations per story:

- Lint passes
- Type checks pass
- Formatting passes (`pnpm format:check`; fix with `pnpm format`)
- Unit/integration tests pass (or updated intentionally)
- API schema and generated clients synchronized
- No broken auth/permission paths

Expected CI status checks:

- `CI / Lint, Typecheck, Test` (job: `quality-gates`, which passes when
  `repository-checks`, `backend` and `frontend` pass)
- `CI / Frontend E2E (Playwright)` (job: `frontend-e2e`, which passes when the
  four `frontend-e2e-shard` jobs pass)
- `CI / Build and check the image` (job: `image-checks`)

---

## 9) Documentation Expectations

Keep documentation updated when behavior changes:

- `/docs/epics/*.md` for planning
- `/todo.md` for status
- Backend and frontend README sections for setup/runtime updates
- API docs/OpenAPI where contracts change

---

## 10) Non-Negotiable Invariants Summary

- Each user has exactly one About you text; it is information, not instructions, and grants nothing.
- Each user always has exactly one main-agent configuration; sub-agent definitions bind one fixed model.
- Ordinary capabilities require explicit assignment; internal tools require live server-derived context and admin policy.
- Story completion requires task completion + passing tests + user confirmation before merge.
- Only one user story is actively implemented at a time.

# Codebase Exploration & Search Rules

Do NOT read entire files or scan broad directories at the start of a session. Explore code in stages to minimize context usage:

0. **Read the developer docs first ([docs/developer/README.md](docs/developer/README.md))**:
   - The [feature map](docs/developer/generated/features.md) names, for each feature, its architecture guides, ADRs, backend domains, frontend features and the files to read first.
   - Each backend domain and frontend feature has a generated page (under `docs/developer/generated/`) listing its modules, dependencies, tables and API routes; the hand-written `backend-*.md` and `frontend*.md` pages draw the main classes and call paths.
   - After a change that adds, moves or removes modules, cross-domain imports, tables or routes, run `pnpm docs:generate`; `pnpm docs:check` fails while they are stale.

1. **Map Structure First (`ast-grep outline`)**:
   - Before reading any source file, get a cheap structural table of contents:
     `ast-grep outline <file-or-dir>`
   - To inspect a directory's public surface or dependencies without reading implementations:
     `ast-grep outline <dir> --items exports` or `ast-grep outline <dir> --items imports`
   - To view method/function signatures of a specific class or struct:
     `ast-grep outline <file> --type class,function --view signatures`

2. **Structural Search (`ast-grep run`)**:
   - For any search involving syntax, function calls, hooks, classes, or AST structure, default to `ast-grep` over `grep`/`rg`:
     `ast-grep run --lang <language> -p '<pattern>'`
   - Only use plain-text search (`rg`/`Grep`) for literal strings, comments, or file names.

3. **Targeted File Reads**:
   - Only after identifying the exact symbol and line numbers via `ast-grep outline` or `ast-grep run`, use the `Read` tool with specific `offset` and `limit` line ranges instead of reading the whole file.
