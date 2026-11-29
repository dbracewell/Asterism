# EPIC-127: Use the standard library and installed libraries

Status: complete pending confirmation (US-127.1 through US-127.3 done). Source: [backend cleanup audit](../reviews/2026-11-28-backend-cleanup-audit.md)
(2026-11-28), section 2.

## Objective

Replace hand-written backend code that Python 3.13 or an already-installed
library does for us. Behavior stays the same except where a story says
otherwise.

Depends on: EPIC-126 (US-126.2 removes `collection_utils.search` and
`hashing.verify_file`, which this epic would otherwise touch).

## Stories

### US-127.1: Caches

- [x] `common/log.py`: drop the `__existing_loggers` cache and rely on
      `logging.getLogger(name)`; handlers are still added once per logger.
- [x] `files/processor.py`: replace the `OrderedDict` LRU of verified files with
      `cachetools.LRUCache(maxsize=_VERIFIED_LIMIT)`.
- [x] `image_generation/comfyui/provider.py`: replace `_PROBES` with a
      `cachetools.TTLCache(ttl=PROBE_TTL_SECONDS)`. `None` (probe passed) is a
      valid cached value, so test with `key in cache`. `clear_probes` keeps
      working.
- [x] `image_generation/local/hardware.py`: replace `_CACHE`/`cached_detect`/
      `clear_cache` with `@functools.cache` and `.cache_clear()`.
- [x] `knowledge/model_download.py`: bound `_manifest_cache` with
      `cachetools.LRUCache`; verification stays outside
      `_manifest_cache_lock`.
- [x] Tests cover eviction or expiry for the caches whose behavior changes.

### US-127.2: Concurrency helpers

- [x] `llm/client.py`: `LLMRequestLimiter` uses `asyncio.Semaphore` with
      `async with` directly, or is replaced by one. Update the monkeypatch in
      `tests/test_llm_text_tool_calls.py`.
- [x] `common/concurrency.safe_async_call` (one caller, `web_search.py`):
      keep it unless the replacement still lets `CancelledError` propagate.
      `asyncio.gather(..., return_exceptions=True)` swallows cancellation, so
      it is not a drop-in replacement. Write down the decision in the commit.
      (Decision: replaced. Cancelling the outer gather still raises
      `CancelledError` in the caller and cancels every fetch; a test covers
      it.)
- [x] Tests pass, including a cancelled web search.

### US-127.3: I/O and small modernizations

- [x] `common/hashing.sha256_file` uses `hashlib.file_digest`.
- [x] `backup/restore.py` uses `shutil.copyfileobj(reader, file, _CHUNK)`.
- [x] `files/models.py`: `FileKind`, `FileContentStatus` and `FileOrigin`
      become `enum.StrEnum`. The columns store `enum_values`, so stored data
      doesn't change; `alembic check` shows no difference, and nothing
      depends on `str(member)` returning the qualified name.
- [x] `tools/builtin/date.py` uses `datetime.UTC`.
- [x] `common/collection_utils.index_of`: inline it at its 4 callers in
      `domains/chat/`, or keep it if inlining hurts readability, and delete the
      module once it's empty. (Kept: two callers search from the end, and the
      inlined `next(...)` over a reversed range reads worse.)
- [x] `common/images.py` thumbnail: switch to `Image.thumbnail` only if not
      upscaling images under 128 px is acceptable; otherwise keep `resize` and
      add a comment explaining why. (Switched: the docstring already said
      "at most 128 px"; release note under Behavior.)
- [x] Lint, typecheck and tests pass.
