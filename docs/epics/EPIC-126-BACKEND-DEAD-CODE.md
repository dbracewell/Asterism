# EPIC-126: Backend dead code and dependencies

Status: complete pending confirmation (US-126.1 through US-126.4 done). Source: [backend cleanup audit](../reviews/2026-11-28-backend-cleanup-audit.md)
(2026-11-28), section 1.

## Objective

Remove backend code and dependencies that nothing uses, and fix the one wiring
bug the audit found: shutdown stops the local image generation downloads but
not the ONNX ones.

Out of scope: replacing working code with stdlib or library equivalents
(EPIC-127) and merging duplicate helpers (EPIC-128).

## Stories

### US-126.1: Stop ONNX downloads on shutdown

`core/lifespan.py` `_shutdown_image_generation` calls
`local.downloads.shutdown()` but never
`image_generation/onnx/downloads.shutdown()`, so an ONNX model download still
running at shutdown is never cancelled.

- [x] `_shutdown_image_generation` also awaits `onnx.downloads.shutdown()`, and
      one download's failure doesn't stop the others from being shut down.
- [x] A test starts an ONNX download service, runs the shutdown and checks that
      the download was cancelled.
- [x] Release note under Behavior.

### US-126.2: Remove unused functions, classes and constants

Each symbol below has no production, test or script references. Check each
one again with `ast-grep`/`rg` before deleting it.

- [x] Functions: `collection_utils.search`, `hashing.verify_file`,
      `canvas/policy.require_owned_chat`,
      `knowledge/artifacts.newest_artifact`,
      `knowledge/queries.select_newest_file_artifact`,
      `memory/proposals.proposal_events`,
      `study/insights.scores_by_cited_file`. (`canvas/diagrams.draw_diagram`
      stays: `scripts/check-image.mjs` calls it to check the image draws a
      diagram.)
- [x] Classes: `chat/schemas.MessageList`, `files/processor.FileProcessor`
      (Protocol), `knowledge/ingestion.KnowledgeArtifactError`,
      `llm/draft.NoModelDefinedException`, `llm/schemas.ArgDesc`.
- [x] Constants: `canvas/export_pdf._PDF_TEXT_WIDTH_MM`,
      `setup/schemas.StepId`, `study/models.STUDY_PROPOSAL_KINDS` and
      `STUDY_PROPOSAL_STATUSES`.
- [x] Remove imports the deletions leave unused; the OpenAPI schema and
      generated client don't change (`MessageList` isn't in a route).
- [x] Lint, typecheck and tests pass.

### US-126.3: Decide on symbols used only by tests or scripts

The intentional test and script helpers (`clear_*` caches, `message_queue_count`,
`encoding_cache_size`, `EventBus.pending_task_count`,
`DatabaseSessionManager.is_initialized`, `initialize_search_index`,
`pack_json_schema`) stay.

- [x] `serialize_pack`, `coverage_for` and `llm/schemas.text_content`: remove
      each one, or move its test onto the production path that replaced it.
      (`serialize_pack`'s tests now check the export path through
      `parse_pack`; `text_content` moves to `tests/llm_text.py`.)
- [x] `DerivedContextKey` and `MemoryNamespace.for_user`
      (`agent/context_provenance.py`) are kept for future derived-memory caches
      (CLAUDE.md §3.3); say so in their docstrings.
- [x] Tests pass.

### US-126.4: Tidy direct dependencies

- [x] Remove `html-to-markdown` (never imported).
- [x] Remove `num2words` (SmolVLM captioning no longer loads
      `SmolVLMProcessor`); check that captioning still runs in its test and in
      `pnpm check:image`.
- [x] Declare `markdownify`, which `tools/builtin/fetch.py` imports but which
      is only installed through `markitdown`.
- [x] `core/events.post_webhook` uses `httpx` instead of `requests`, and
      `requests` is removed as a direct dependency (it may stay transitively).
- [x] `uv.lock` is updated; the image builds; release note under Image.
