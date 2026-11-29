# EPIC-129: Developer docs

Status: complete pending confirmation (US-129.1 through US-129.6 done). Source: user request (2026-11-28).

## Objective

Add code-level developer docs in `docs/developer/` that show how the code fits
together: packages and their dependencies, the data model, the API, the main
classes and the call paths. Every area maps to the feature it serves and to its
architecture guide, so a person or an AI agent can go from "what does this
feature do" to "which code does it" and back.

The architecture guides in `docs/architecture/` stay concept-level: what a part
does and the rules it keeps. The developer docs are code-level: which modules,
classes and functions do it, and how they call each other. Each links to the
other.

## Decisions

- **Generated and checked.** Diagrams and maps that can be read from the code
  are generated from it: the module dependency graph, the database diagram, the
  API routes and the frontend → API calls. `pnpm docs:generate` writes them, and
  `pnpm docs:check` (already in CI) fails when they're stale, so they can't
  drift. Hand-written pages explain what the generated ones can't.
- **Mermaid.** Diagrams are Mermaid in Markdown, like the existing guides, so
  they render on GitHub and in the editor and stay readable as text for an AI.
  Generated diagrams that would be too dense are split per domain.
- **One feature map.** A single source file, `docs/developer/features.yml`,
  maps each feature to its architecture guide, ADRs, backend domains, frontend
  features and entry points. The check fails if a backend domain or frontend
  feature folder is in no feature, or if a path it names doesn't exist.
- **Docs only.** No runtime code changes; no release note.

## Stories

### US-129.1: Generator, check and the module map

- [x] `scripts/developer-docs/` generators and `pnpm docs:generate`, writing
      `docs/developer/generated/`. Output is deterministic (sorted, no dates).
- [x] `pnpm docs:check` regenerates in memory and fails, naming the stale file
      and the command to run, when a generated page differs.
- [x] Backend module map: the layers (`core`, `db`, `common`, `domains`,
      `backup`) and a domain dependency graph built with
      `tests/import_graph.py`, plus one page per domain listing its modules
      with the first line of each module docstring and its domain neighbors.
- [x] Frontend module map: `app/` routes, `features/`, `components/`, `lib/`,
      and which features import which.
- [x] `docs/developer/README.md`: what's here, how to read it (for people and
      AI agents), and how to regenerate.

### US-129.2: Data model

- [x] A generated Mermaid `erDiagram` per domain from SQLAlchemy
      `Base.metadata` (tables, key columns, foreign keys), and an overview of
      which domain owns which table.
- [x] The Better Auth tables are named as owned by the frontend, with a link to
      the user identity ADR.
- [x] `pnpm docs:check` also parses every Mermaid diagram in `docs/` with the
      app's `mermaid`, which found and fixed two broken sequence diagrams in
      the architecture guides.

### US-129.3: API map

- [x] A generated table per domain of the backend routes: method, path,
      operation ID, and whether it's admin-only, from the FastAPI app.
- [x] A generated table per frontend feature of the Hey API operations it
      calls, so each screen maps to its endpoints and each endpoint to its
      callers. Operations no frontend code calls are listed.

### US-129.4: Feature map

- [x] `docs/developer/features.yml` lists each feature (chat, projects,
      knowledge, study, canvas, image generation, memory, skills, classes, …)
      with its architecture guide, ADRs, backend domains, frontend features and
      entry points.
- [x] A generated feature index page renders it and links every entry to the
      generated module, data and API pages.
- [x] The check fails for an unmapped backend domain or frontend feature, or a
      missing path, guide or ADR.

### US-129.5: Backend code walkthroughs

- [x] How a backend domain is laid out (router → service → queries → models,
      schemas, policy) and the dependency rules `test_architecture_boundaries`
      enforces, with a Mermaid class diagram of one typical domain.
- [x] Class diagrams of the main abstractions: the storage interfaces (file
      store, vector store, database session), the component registry and
      providers, the LLM client and the tool registry.
- [x] Sequence diagrams at function level: a chat turn from the WebSocket
      handler through the orchestrator, agent loop, tools and streaming back;
      file upload through conversion and ingestion; a sub-agent delegation.
- [x] Startup and shutdown (`core/lifespan`) and background jobs.
- [x] `pnpm docs:check` verifies that every code name linked from a hand-written
      developer page is still defined in the file it links to.

### US-129.6: Frontend code walkthroughs and cross-links

- [x] How a frontend feature is laid out, how server state flows (Hey API
      client → TanStack Query hooks → components, the shared mutation cache),
      auth and the server/client split, with diagrams.
- [x] Sequence diagram of the chat screen: sending a message, the socket
      stream and query updates.
- [x] Every architecture guide links its developer pages and back; the
      architecture README and `docs/architecture/CONTRIBUTING.md` say where
      code-level detail goes and how to regenerate.
- [x] `CLAUDE.md` points AI agents at `docs/developer/` before they explore
      the code.
