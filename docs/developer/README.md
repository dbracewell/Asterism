# Asterism developer docs

These pages map Asterism's code: its packages and how they depend on each
other, and the files in each part. They're for anyone about to read or change
the code, whether a person who has just joined or an AI agent working on a
task. They complement the [architecture guides](../architecture/README.md):
a guide explains what a part of the system does and the rules it keeps, and
these pages show which code does it.

Most of these pages are generated from the source, so they stay true as the
code changes. Don't edit anything under `generated/` by hand. Two inputs
are kept by hand. [`features.yml`](features.yml) is the feature map; the check
fails when it names something that doesn't exist or leaves a backend domain or
frontend feature out. [`api-callers.yml`](api-callers.yml) records the few
operations reached without the generated client (a redirect, a download link,
a server-side fetch); the check fails on any other operation nothing calls, so
an unused route is removed instead of left behind.

## Where to start

1. [Feature map](generated/features.md): each product feature with its
   architecture guides, ADRs, the backend domains and frontend features that
   implement it, and the files to read first. Start here if you know what you
   want to change but not where it lives.
2. [Backend module map](generated/backend.md): the five layers of the
   `asterism` package, how they depend on each other, and a table of the 30
   domains with what each owns, what it imports and what imports it.
3. [Frontend module map](generated/frontend.md): the top-level folders,
   every screen with the features its page uses, and how the 21 features
   depend on each other.
4. [Data model](generated/data-model.md): which domain owns each of the
   backend's tables, and the foreign keys between domains.
5. [API map](generated/api.md): the backend's routes by domain and access
   level, and the few operations reached without the generated client.
6. One page per [backend domain](generated/backend.md#domains) or
   [frontend feature](generated/frontend.md#features): its dependency graph,
   its modules or files with a one-line summary of each, and the API routes it
   serves or calls (with their callers or owning domain). A backend domain page
   also has an ER diagram of its tables.

Then read the architecture guide for the part you're changing.

### How the backend works

These pages are written by hand, with diagrams of the main classes and call
paths:

- [How a backend domain is built](backend-domains.md): the layers inside a
  domain, the shared building blocks, and the import rules between domains.
- [Backend abstractions](backend-abstractions.md): class diagrams of the
  storage interfaces, components, the LLM client, tools, events and jobs.
- [Backend flows](backend-flows.md): function-level sequence diagrams of a
  chat turn, a file upload through to search, and a sub-agent call.
- [Backend lifecycle and background work](backend-lifecycle.md): startup,
  every background job and its limits, shutdown, and the per-request
  dependencies.

### How the frontend works

- [How the frontend is built](frontend.md): a feature folder, server state
  through the generated client and TanStack Query, sign-in and the backend
  token, the proxy, and server events.
- [The chat screen](frontend-chat.md): the component tree, and a sequence
  diagram of sending a message and streaming the reply.

## How to read these pages

- **Arrows point from importer to imported.** `chat --> llm` means code in the
  `chat` domain imports code in the `llm` domain.
- **Summaries come from docstrings.** A backend module's summary is the first
  paragraph of its docstring, and a domain's description is its package
  docstring (`domains/<name>/__init__.py`). An empty summary means the module
  has no docstring.
- **Dependencies are static imports.** They include imports inside functions,
  which the backend uses to break import cycles. They don't include calls made
  through the event bus or the component registry.
- **Tests and test harnesses are left out**, except the Playwright harness
  pages, which are counted on the frontend map.

### For AI agents

Start from the module map of the side you're changing, then the domain or
feature page, to find the files worth reading before you search the tree. The
pages are plain Markdown with Mermaid diagrams, and every path in them links
to the file.

## Keeping them current

`pnpm docs:check`, which CI runs, checks every link in `docs/`, parses every
Mermaid diagram with the same `mermaid` version the app uses, and fails when a
generated page is out of date, naming the stale pages. It also checks the
hand-written pages: a link whose text names code, like
``[`Agent.run`](../../apps/backend/asterism/domains/agent/agent.py)``, must
point to a file that still defines that name, so a rename can't leave a page
pointing at nothing. To fix a stale page, run:

```sh
pnpm docs:generate
```

and commit the result. A page goes stale only when the structure changes:
a module is added, moved or removed, a docstring's first paragraph changes, or
a new import crosses between domains or features, the database schema
changes, or a route or a frontend call to one is added or removed. Ordinary edits inside a module don't affect it.

The generator is [`scripts/developer_docs/generate.py`](../../scripts/developer_docs/generate.py).
It reads modules and imports with `ast`, the database schema from
SQLAlchemy's metadata and the routes from the FastAPI app, so it runs in the backend environment with the test
configuration profile; the pnpm scripts set that up.
