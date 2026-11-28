# Backend Cleanup Audit

Findings across the Python backend (`apps/backend/asterism/` and `apps/backend/pyproject.toml`).

---

## 1. Unused Functions, Classes, Modules & Dependencies

### Modules

There are **no completely unused Python modules** in `asterism/`:

- Modules in `apps/backend/asterism/domains/tools/builtin/` and `apps/backend/asterism/domains/components/builtin/` are loaded dynamically via `pkgutil.iter_modules`.
- `apps/backend/asterism/domains/files/convert_worker.py` is invoked as a subprocess by `apps/backend/asterism/domains/files/conversion.py`.
- `apps/backend/asterism/domains/chat/diagram_evaluation.py`, `apps/backend/asterism/domains/chat/verification_eval.py`, and `apps/backend/asterism/domains/learning/evaluation.py` are evaluation harnesses used by `apps/backend/scripts/evaluate_*.py` and tests.

### Completely unused functions & classes (0 prod references, 0 test/script references)

| Symbol | Kind | Location | Notes |
|---|---|---|---|
| `search` | func | `apps/backend/asterism/common/collection_utils.py:5-21` | Never imported anywhere |
| `verify_file` | func | `apps/backend/asterism/common/hashing.py:43-78` | Never called |
| `draw_diagram` | async func | `apps/backend/asterism/domains/canvas/diagrams.py:230-233` | Callers all use `draw_diagrams` |
| `require_owned_chat` | async func | `apps/backend/asterism/domains/canvas/policy.py:50-58` | Never called |
| `MessageList` | class | `apps/backend/asterism/domains/chat/schemas.py:308-310` | Unused Pydantic model |
| `FileProcessor` | Protocol | `apps/backend/asterism/domains/files/processor.py:47-71` | `MarkItDownFileProcessor` is used directly |
| `shutdown` | async func | `apps/backend/asterism/domains/image_generation/onnx/downloads.py:37-39` | **Likely a missed wiring bug:** `apps/backend/asterism/core/lifespan.py:30-35` calls `local.downloads.shutdown()` but not `onnx.downloads.shutdown()` |
| `newest_artifact` | async func | `apps/backend/asterism/domains/knowledge/artifacts.py:112-132` | Never called |
| `select_newest_file_artifact` | func | `apps/backend/asterism/domains/knowledge/queries.py:65-79` | Never called (even `newest_artifact` inlined the query) |
| `KnowledgeArtifactError` | Exception | `apps/backend/asterism/domains/knowledge/ingestion.py:45-46` | Never raised or caught |
| `NoModelDefinedException` | Exception | `apps/backend/asterism/domains/llm/draft.py:23-29` | Docstring itself notes "Currently never raised" |
| `ArgDesc` | dataclass | `apps/backend/asterism/domains/llm/schemas.py:161-165` | Docstring itself notes "Currently unused" |
| `proposal_events` | async func | `apps/backend/asterism/domains/memory/proposals.py:227-235` | Never called |
| `scores_by_cited_file` | async func | `apps/backend/asterism/domains/study/insights.py:26-28` | Callers all use `learners_scores_by_cited_file` |

### Completely unused module-level constants / variables

- `_PDF_TEXT_WIDTH_MM` in `apps/backend/asterism/domains/canvas/export_pdf.py:30`
- `StepId` in `apps/backend/asterism/domains/setup/schemas.py:7`
- `STUDY_PROPOSAL_KINDS`, `STUDY_PROPOSAL_STATUSES` in `apps/backend/asterism/domains/study/models.py:366-367`

### Referenced only in tests or scripts (0 prod references)

- **Intentional test/script helpers:**
  - `clear_join_failures` (`apps/backend/asterism/domains/classes/service.py:70`)
  - `clear_probes` (`apps/backend/asterism/domains/image_generation/comfyui/provider.py:31`)
  - `clear_suspension_cache` (`apps/backend/asterism/domains/user/lifecycle.py:42`)
  - `clear_user_cache` (`apps/backend/asterism/domains/user/service.py:312`)
  - `message_queue_count` (`apps/backend/asterism/domains/chat/message_queue.py:133`)
  - `encoding_cache_size` (`apps/backend/asterism/domains/llm/token_counting.py:29`)
  - `EventBus.pending_task_count` (`apps/backend/asterism/core/events.py:153`)
  - `DatabaseSessionManager.is_initialized` (`apps/backend/asterism/db/database.py:95`)
  - `initialize_search_index` (`apps/backend/asterism/domains/chat/search_index.py:63`)
  - `pack_json_schema` (`apps/backend/asterism/domains/packs/documents.py:345`, used by `apps/backend/scripts/export_pack_schema.py`)
- **Worth a look (no prod callers):**
  - `DerivedContextKey` & `MemoryNamespace.for_user` (`apps/backend/asterism/domains/agent/context_provenance.py:65-95` — explicitly marked for future caches)
  - `serialize_pack` (`apps/backend/asterism/domains/packs/documents.py:337-342`)
  - `coverage_for` (`apps/backend/asterism/domains/settings_transfer/coverage.py:81`)
  - `text_content` (`apps/backend/asterism/domains/llm/schemas.py:241-249`)

### Unused direct dependencies in `pyproject.toml`

- **`html-to-markdown>=3.10.2`** (`apps/backend/pyproject.toml:15`): never imported anywhere. Meanwhile, `apps/backend/asterism/domains/tools/builtin/fetch.py:18` imports `markdownify` (not declared in `pyproject.toml`; only present transitively via `markitdown`).
- **`num2words>=0.5.14`** (`apps/backend/pyproject.toml:24`): leftover from when SmolVLM2 captioning used `SmolVLMProcessor`; `apps/backend/asterism/domains/knowledge/onnx_captioning.py:150-154` now loads `AutoTokenizer` + `SmolVLMImageProcessorPil` directly, neither of which imports `num2words`.

---

## 2. Functionality Already Built Into Python 3.13 or Installed Libraries

1. **Redundant logger cache (`logging.getLogger`)**
   - `apps/backend/asterism/common/log.py:143-166`: `__existing_loggers` re-caches loggers by name, which stdlib `logging.getLogger(name)` already does internally via `logging.Logger.manager.loggerDict`.

2. **Manual file-hashing loop (`hashlib.file_digest`)**
   - `apps/backend/asterism/common/hashing.py:12-25`: `sha256_file` loops `source.read(SHA256_BLOCK_SIZE)` + `digest.update(chunk)`. Python 3.11+ has `hashlib.file_digest(source, "sha256").hexdigest()` in C.

3. **Manual `OrderedDict` LRU cache (`cachetools.LRUCache`)**
   - `apps/backend/asterism/domains/files/processor.py:29-41` and `apps/backend/asterism/domains/files/processor.py:162-167`: hand-rolled 4096-entry LRU using `OrderedDict`, `move_to_end`, and `popitem(last=False)`. `cachetools` is already installed (`cachetools.LRUCache(maxsize=_VERIFIED_LIMIT)`).

4. **Manual unbounded TTL dict (`cachetools.TTLCache`)**
   - `apps/backend/asterism/domains/image_generation/comfyui/provider.py:26-32`: `_PROBES` stores `(timestamp, error)` tuples and checks `PROBE_TTL_SECONDS` manually without evicting expired entries. `cachetools.TTLCache` is already used in `apps/backend/asterism/domains/user/lifecycle.py` and `apps/backend/asterism/domains/user/service.py` (just check `key in cache` since `None` is a valid cached value).

5. **Manual memoization dict (`functools.cache`)**
   - `apps/backend/asterism/domains/image_generation/local/hardware.py:118-130`: `_CACHE`, `cached_detect`, and `clear_cache` reimplement `@functools.cache` (with `.cache_clear()`).

6. **Unbounded manifest cache dict (`cachetools.LRUCache`)**
   - `apps/backend/asterism/domains/knowledge/model_download.py:105-106` and `apps/backend/asterism/domains/knowledge/model_download.py:200-216`: `_manifest_cache` is an unbounded dict behind `_manifest_cache_lock`; swapping the dict for `cachetools.LRUCache(maxsize=...)` bounds memory while keeping verification outside the lock.

7. **Thin `asyncio.Semaphore` wrapper (`asyncio.Semaphore`)**
   - `apps/backend/asterism/domains/llm/client.py:68-90`: `LLMRequestLimiter` only wraps `asyncio.Semaphore` in an `@asynccontextmanager acquire()`, which `asyncio.Semaphore` already supports directly via `async with` (note: `apps/backend/tests/test_llm_text_tool_calls.py` currently monkeypatches `.acquire`).

8. **`requests.post` alongside `httpx` (`httpx.post`)**
   - `apps/backend/asterism/core/events.py:17` and `apps/backend/asterism/core/events.py:78-105`: the **only** import of `requests` in the entire codebase (`post_webhook_async` right below it already uses `httpx`). Switching `post_webhook` to `httpx.post` lets `requests` be dropped as a direct dependency in `apps/backend/pyproject.toml:37`.

9. **Manual chunked stream copy (`shutil.copyfileobj`)**
   - `apps/backend/asterism/backup/restore.py:96-99`: `while chunk := reader.read(_CHUNK): file.write(chunk)` can be `shutil.copyfileobj(reader, file, _CHUNK)` (`shutil` is already imported).

10. **`safe_async_call` (`asyncio.gather(..., return_exceptions=True)`)**
    - `apps/backend/asterism/common/concurrency.py:5-21`: used in only one place, `apps/backend/asterism/domains/tools/builtin/web_search.py:85-86`, right before `asyncio.gather(*tasks)`. Caveat: `return_exceptions=True` also catches `BaseException` (`CancelledError`), whereas `safe_async_call` catches only `Exception` so cancellation still propagates.

11. **Thin builtin wrappers & minor stdlib modernizations**
    - `apps/backend/asterism/common/collection_utils.py:5-50`: `search` is unused; `index_of` (4 callers in `apps/backend/asterism/domains/chat/`) is a thin wrapper over `next((i for i, x in enumerate(...) if ...), -1)`.
    - `apps/backend/asterism/common/images.py:51-57`: manual aspect-ratio resize vs `Image.thumbnail((128, 128), Image.Resampling.LANCZOS)` (caveat: `thumbnail` avoids upscaling `<128 px` images, whereas `resize` upscales them).
    - `apps/backend/asterism/domains/files/models.py:20-64`: `FileKind`, `FileContentStatus`, `FileOrigin` are the only remaining `(str, enum.Enum)` classes; every other string enum uses `enum.StrEnum`.
    - `apps/backend/asterism/domains/tools/builtin/date.py:24` and `apps/backend/asterism/domains/tools/builtin/date.py:62`: uses `timezone.utc` instead of `datetime.UTC`.

---

## 3. Notable Internal Duplications

- `_enum_values` in `apps/backend/asterism/domains/settings/models.py:40-42` (and an inline lambda in `apps/backend/asterism/domains/chatgpt/models.py:42`) duplicate `apps/backend/asterism/common/enums.py:6-15`.
- `_directory_size` in `apps/backend/asterism/domains/status/service.py:112-120` overlaps `calculate_directory_size` in `apps/backend/asterism/common/file_utils.py:4-25` (with `os.walk` vs `rglob`).
- The outermost-JSON-object extractor (`raw.find("{")` / `raw.rfind("}")` → `json.loads`) is duplicated 4× across `apps/backend/asterism/domains/chat/verification.py:117-125`, `apps/backend/asterism/domains/study/drafting.py:68-76`, `apps/backend/asterism/domains/prompt_templates/coach.py:98-105`, and `apps/backend/asterism/domains/reflections/draft.py:72-77`.
- Filename sanitization is duplicated between `apps/backend/asterism/domains/data_export/archive.py:75-79` (`safe_name`) and `apps/backend/asterism/domains/canvas/exports.py:69-73` (`file_stem`).
