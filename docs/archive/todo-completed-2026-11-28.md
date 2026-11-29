# Completed checklist: 2026-11-28

## Test tooling

EPIC-124 is complete: every story was confirmed and merged on 2026-11-28 through pull requests #200 (US-124.1) and #201 (US-124.2). Development, CI and the image run Node 22.23.5, and the frontend unit tests run on Vitest 5.1.1, jsdom 31.0.1 and jest-dom 8.0.0. Dependabot pull requests #41 and #190 were closed in favor of #201.

### [EPIC-124: Vitest 5 and its test libraries](../epics/EPIC-124-VITEST-5.md)

- [x] US-124.1: Node 22.23 for development and CI
  - [x] `.node-version` moves to the newest Node 22 release at least a week old, and the Dockerfile's Node 22 base image is refreshed to match.
  - [x] CI, the image check and the E2E suite pass on it.
  - [x] Release note (Image), and the development guide names the version.
- [x] US-124.2: Vitest 5, jsdom 31 and jest-dom 8
  - [x] Vitest 5, jsdom 31, jest-dom 8 and `@testing-library/dom` are updated together, following Vitest 5's migration guide for the config and setup file.
  - [x] Every unit test passes unchanged, or with a change the migration guide calls for.
  - [x] Dependabot pull requests #41 and #190 are closed in favor of this one.

## Provider services

EPIC-125 is complete: every story was confirmed and merged on 2026-11-28 through pull requests #204 (US-125.1), #205 (US-125.2) and #206 (US-125.3). A provider is chosen by service from one dropdown that fills in its current base URL, from a backend catalog of 17 hosted APIs, aggregators and local servers checked against each service's documentation (ADR-0086). Each OpenAI-compatible provider records its service, and local servers and custom URLs work without an API key.

### [EPIC-125: Choose a provider by service](../epics/EPIC-125-PROVIDER-SERVICES.md)

- [x] US-125.1: A service catalog, recorded on each provider
  - [x] An ADR records the decisions: the column, the catalog and its fields, and which services need a key.
  - [x] The catalog lists each service with its base URL, each checked against the service's current documentation (with the date checked).
  - [x] A versioned migration adds `providers.service`, with a test that upgrades a database seeded at the previous revision; existing providers read as Custom.
  - [x] Provider reads and writes carry `service`; an unknown service, or one on a non-`generic_openai` provider, is refused with a clear message.
  - [x] An endpoint returns the catalog; the settings export and import carry `service`.
  - [x] Tests, regenerated client, and release note (Data).
- [x] US-125.2: The service dropdown
  - [x] Admin Settings → Providers and the setup step use one service dropdown, grouped as OpenAI, hosted, aggregators, local servers and Custom.
  - [x] Choosing a service fills in its name and base URL; switching services replaces only a name or URL that is empty or still the previous service's default.
  - [x] A saved provider reopens on its service; the provider list shows the service's name.
  - [x] Local servers explain that, when Asterism runs in Docker, `localhost` is the container, and suggest `host.docker.internal`.
  - [x] Unit and E2E tests, and release note (Behavior).
- [x] US-125.3: Local servers without an API key
  - [x] The API key is optional for local servers and Custom, and required for hosted services and aggregators, in the form and on the server.
  - [x] A provider without a key sends no `Authorization` header, for chats and for model discovery.
  - [x] A saved key stays redacted; clearing it is distinct from keeping it.
  - [x] Tests, and release note (Behavior).

## Backend cleanup

EPIC-126, EPIC-127 and EPIC-128 are complete: every story was confirmed and merged on 2026-11-28 through pull requests #212 (US-126.1, reopening #211, which had merged into the stacked docs branch), #213 (US-126.2), #214 (US-126.3), #215 (US-126.4), #216 (US-127.1), #217 (US-127.2), #218 (US-127.3) and #219 (US-128.1). Source: the [backend cleanup audit](../reviews/2026-11-28-backend-cleanup-audit.md), planned in #210. Shutdown now cancels ONNX downloads; unused code and the `html-to-markdown`, `num2words` and direct `requests` dependencies are gone; hand-written caches and helpers use the standard library, `cachetools` and Pillow; and duplicated helpers have one implementation in `common/`.

### [EPIC-126: Backend dead code and dependencies](../epics/EPIC-126-BACKEND-DEAD-CODE.md)

- [x] US-126.1: Stop ONNX downloads on shutdown
  - [x] `_shutdown_image_generation` also awaits `onnx.downloads.shutdown()`, and one download's failure doesn't stop the others from being shut down.
  - [x] A test starts an ONNX download service, runs the shutdown and checks that the download was cancelled.
  - [x] Release note under Behavior.
- [x] US-126.2: Remove unused functions, classes and constants
  - [x] Functions: `collection_utils.search`, `hashing.verify_file`, `canvas/policy.require_owned_chat`, `knowledge/artifacts.newest_artifact`, `knowledge/queries.select_newest_file_artifact`, `memory/proposals.proposal_events`, `study/insights.scores_by_cited_file`. (`canvas/diagrams.draw_diagram` stays: `scripts/check-image.mjs` calls it to check the image draws a diagram.)
  - [x] Classes: `chat/schemas.MessageList`, `files/processor.FileProcessor` (Protocol), `knowledge/ingestion.KnowledgeArtifactError`, `llm/draft.NoModelDefinedException`, `llm/schemas.ArgDesc`.
  - [x] Constants: `canvas/export_pdf._PDF_TEXT_WIDTH_MM`, `setup/schemas.StepId`, `study/models.STUDY_PROPOSAL_KINDS` and `STUDY_PROPOSAL_STATUSES`.
  - [x] Remove imports the deletions leave unused; the OpenAPI schema and generated client don't change (`MessageList` isn't in a route).
  - [x] Lint, typecheck and tests pass.
- [x] US-126.3: Decide on symbols used only by tests or scripts
  - [x] `serialize_pack`, `coverage_for` and `llm/schemas.text_content`: remove each one, or move its test onto the production path that replaced it. (`serialize_pack`'s tests now check the export path through `parse_pack`; `text_content` moves to `tests/llm_text.py`.)
  - [x] `DerivedContextKey` and `MemoryNamespace.for_user` (`agent/context_provenance.py`) are kept for future derived-memory caches (CLAUDE.md §3.3); say so in their docstrings.
  - [x] Tests pass.
- [x] US-126.4: Tidy direct dependencies
  - [x] Remove `html-to-markdown` (never imported).
  - [x] Remove `num2words` (SmolVLM captioning no longer loads `SmolVLMProcessor`); check that captioning still runs in its test and in `pnpm check:image`.
  - [x] Declare `markdownify`, which `tools/builtin/fetch.py` imports but which is only installed through `markitdown`.
  - [x] `core/events.post_webhook` uses `httpx` instead of `requests`, and `requests` is removed as a direct dependency (it may stay transitively).
  - [x] `uv.lock` is updated; the image builds; release note under Image.

### [EPIC-127: Use the standard library and installed libraries](../epics/EPIC-127-STDLIB-AND-LIBRARY-REPLACEMENTS.md)

- [x] US-127.1: Caches
  - [x] `common/log.py`: drop the `__existing_loggers` cache and rely on `logging.getLogger(name)`; handlers are still added once per logger.
  - [x] `files/processor.py`: replace the `OrderedDict` LRU of verified files with `cachetools.LRUCache(maxsize=_VERIFIED_LIMIT)`.
  - [x] `image_generation/comfyui/provider.py`: replace `_PROBES` with a `cachetools.TTLCache(ttl=PROBE_TTL_SECONDS)`. `None` (probe passed) is a valid cached value, so test with `key in cache`. `clear_probes` keeps working.
  - [x] `image_generation/local/hardware.py`: replace `_CACHE`/`cached_detect`/ `clear_cache` with `@functools.cache` and `.cache_clear()`.
  - [x] `knowledge/model_download.py`: bound `_manifest_cache` with `cachetools.LRUCache`; verification stays outside `_manifest_cache_lock`.
  - [x] Tests cover eviction or expiry for the caches whose behavior changes.
- [x] US-127.2: Concurrency helpers
  - [x] `llm/client.py`: `LLMRequestLimiter` uses `asyncio.Semaphore` with `async with` directly, or is replaced by one. Update the monkeypatch in `tests/test_llm_text_tool_calls.py`.
  - [x] `common/concurrency.safe_async_call` (one caller, `web_search.py`): keep it unless the replacement still lets `CancelledError` propagate. `asyncio.gather(..., return_exceptions=True)` swallows cancellation, so it is not a drop-in replacement. Write down the decision in the commit. (Decision: replaced. Cancelling the outer gather still raises `CancelledError` in the caller and cancels every fetch; a test covers it.)
  - [x] Tests pass, including a cancelled web search.
- [x] US-127.3: I/O and small modernizations
  - [x] `common/hashing.sha256_file` uses `hashlib.file_digest`.
  - [x] `backup/restore.py` uses `shutil.copyfileobj(reader, file, _CHUNK)`.
  - [x] `files/models.py`: `FileKind`, `FileContentStatus` and `FileOrigin` become `enum.StrEnum`. The columns store `enum_values`, so stored data doesn't change; `alembic check` shows no difference, and nothing depends on `str(member)` returning the qualified name.
  - [x] `tools/builtin/date.py` uses `datetime.UTC`.
  - [x] `common/collection_utils.index_of`: inline it at its 4 callers in `domains/chat/`, or keep it if inlining hurts readability, and delete the module once it's empty. (Kept: two callers search from the end, and the inlined `next(...)` over a reversed range reads worse.)
  - [x] `common/images.py` thumbnail: switch to `Image.thumbnail` only if not upscaling images under 128 px is acceptable; otherwise keep `resize` and add a comment explaining why. (Switched: the docstring already said "at most 128 px"; release note under Behavior.)
  - [x] Lint, typecheck and tests pass.

### [EPIC-128: Merge duplicated backend helpers](../epics/EPIC-128-SHARED-BACKEND-HELPERS.md)

- [x] US-128.1: One implementation per helper
  - [x] Enum values: `settings/models._enum_values` and the inline lambda in `chatgpt/models.py` use `common/enums.enum_values`. Column definitions are unchanged, and `alembic check` shows no difference.
  - [x] Directory size: `status/service._directory_size` uses `common/file_utils.calculate_directory_size`. Keep the behavior the status page needs (symlinks, unreadable files) and test it. (The shared version walks with `os.walk` and one `lstat` per file, and skips symlinks, so the status page no longer counts a link's own few bytes.)
  - [x] JSON object from model output: one `common` helper replaces the `find("{")`/`rfind("}")` + `json.loads` copies in `chat/verification.py`, `study/drafting.py`, `prompt_templates/coach.py` and `reflections/draft.py`. Each caller keeps its own error handling, and tests cover a fenced reply, prose around the object and no object at all.
  - [x] File name sanitizing: `data_export/archive.safe_name` and `canvas/exports.file_stem` share one helper. Existing export and download names don't change, or the release notes say how they changed.
  - [x] Lint, typecheck and tests pass.
