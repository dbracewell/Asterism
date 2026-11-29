# Asterism developer docs

These pages map Asterism's code: its packages and how they depend on each
other, and the files in each part. They're for anyone about to read or change
the code, whether a person who has just joined or an AI agent working on a
task. They complement the [architecture guides](../architecture/README.md):
a guide explains what a part of the system does and the rules it keeps, and
these pages show which code does it.

Most of these pages are generated from the source, so they stay true as the
code changes. Don't edit anything under `generated/` by hand.

## Where to start

1. [Backend module map](generated/backend.md): the five layers of the
   `asterism` package, how they depend on each other, and a table of the 30
   domains with what each owns, what it imports and what imports it.
2. [Frontend module map](generated/frontend.md): the top-level folders,
   every screen with the features its page uses, and how the 21 features
   depend on each other.
3. One page per [backend domain](generated/backend.md#domains) or
   [frontend feature](generated/frontend.md#features): its dependency graph,
   and its modules or files with a one-line summary of each.

Then read the architecture guide for the part you're changing.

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

`pnpm docs:check`, which CI runs, fails when a generated page is out of date.
It names the stale pages. To fix it, run:

```sh
pnpm docs:generate
```

and commit the result. A page goes stale only when the structure changes:
a module is added, moved or removed, a docstring's first paragraph changes, or
a new import crosses between domains or features. Ordinary edits inside a
module don't affect it.

The generator is [`scripts/developer_docs/generate.py`](../../scripts/developer_docs/generate.py).
It uses only the Python standard library and reads the backend with `ast`, so
it needs no backend environment.
