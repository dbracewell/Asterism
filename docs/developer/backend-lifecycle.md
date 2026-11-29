# Backend lifecycle and background work

How the backend process starts, what runs in the background while it's up, and
how it stops. Read this before adding anything that runs outside a request: a
job, a loop, a cache rebuilt at startup, or a resource that must be closed. The
deployment side (one process, one worker) is in the
[operations guide](../architecture/operations.md).

## The process

[`serve.py`](../../apps/backend/asterism/serve.py) starts uvicorn with
`asterism.main:app` and refuses more than one worker, because the backend keeps
chat jobs, queues and caches in memory
([ADR-0019](../adr/0019-single-process-runtime-and-storage-seams.md)).
[`main.py`](../../apps/backend/asterism/main.py) builds the FastAPI app under
the root path `/api/py`, adds the CORS and request-id middleware, registers the
exception handlers and mounts every domain's routers. The app's `lifespan` runs
startup and shutdown.

## Startup

```mermaid
sequenceDiagram
  autonumber
  participant U as uvicorn
  participant L as core/lifespan.py
  participant C as config
  participant M as db/migrate.py
  participant D as db_session_manager
  participant K as knowledge runtime
  participant X as data export
  participant R as registries
  participant E as event_bus

  U->>L: lifespan()
  L->>L: init_system()
  L->>C: validate_runtime(), prepare_storage()
  L->>M: verify_database_revision()
  L->>D: init()
  L->>K: initialize_knowledge_runtime(FileSourceReader())
  K->>K: open the vector store, recover interrupted jobs
  K->>K: resume ingestion, or start the model download
  L->>K: retire_previous_embedding_model()
  L->>X: recover_exports()
  L->>R: import event_handlers
  L->>R: load_builtin_components(), load_builtin_tools()
  L->>E: emit SYSTEM_START
  E->>E: memory vector rebuild in the background
```

[`init_system`](../../apps/backend/asterism/core/lifespan.py) runs these steps
in order:

1. **Configuration.** `Config.validate_runtime` checks the settings and limits,
   and `Config.prepare_storage` creates the storage folders.
2. **Database.** [`verify_database_revision`](../../apps/backend/asterism/db/migrate.py)
   refuses to start unless the database is exactly at the newest migration.
   **Startup never migrates**: migrations run through
   [`initialize_database`](../../apps/backend/asterism/db/init_db.py) before
   the server starts (`pnpm --filter @asterism/backend init:db` in
   development; the container's entry point runs it on every start). Then [`DatabaseSessionManager.init`](../../apps/backend/asterism/db/database.py)
   creates the engine.
3. **Knowledge.** [`initialize_knowledge_runtime`](../../apps/backend/asterism/domains/knowledge/runtime.py)
   registers the file source reader, opens the vector store, and returns
   artifacts that were running when the process stopped to pending (or failed).
   If the embedding model is downloaded it resumes pending ingestion;
   otherwise it starts the download. It also provisions the local caption
   model. [`retire_previous_embedding_model`](../../apps/backend/asterism/domains/knowledge/processing.py)
   cleans up after an embedding model change.
4. **Exports.** [`recover_exports`](../../apps/backend/asterism/domains/data_export/service.py)
   marks interrupted exports failed and removes expired archives.
5. **Registries.** Importing [`event_handlers.py`](../../apps/backend/asterism/core/event_handlers.py)
   registers every event handler.
   [`load_builtin_components`](../../apps/backend/asterism/domains/components/builtin/__init__.py)
   and [`load_builtin_tools`](../../apps/backend/asterism/domains/tools/builtin/__init__.py)
   import the builtin components and tools.
6. **Started.** [`lifespan`](../../apps/backend/asterism/core/lifespan.py)
   emits `SYSTEM_START`. Its handler rebuilds the memory vectors from the
   `memories` rows in the background, so a slow rebuild doesn't delay
   requests. The same handler runs again when the embedding model becomes
   ready.

Image generation has no startup step: its local runtime starts on first use.

## Background work

Everything below runs as asyncio tasks in the one process, except file
conversion and local image generation, which run in child processes so a crash
or a runaway library can't take the server down.

| Work                            | Runs on                                                                                                                | Limit                                                                                          | Code                                                                                                     |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Chat generation and titles      | [`ChatJobManager`](../../apps/backend/asterism/domains/chat/jobs.py), one job per chat                                 | Active jobs and open connections, in total and per user                                        | [`chat/jobs.py`](../../apps/backend/asterism/domains/chat/jobs.py)                                       |
| One chat connection's loops     | [`BackgroundTaskManager`](../../apps/backend/asterism/core/tasks.py), per connection                                   | Heartbeat, status every half second, outbound packets                                          | [`chat/controller.py`](../../apps/backend/asterism/domains/chat/controller.py)                           |
| Knowledge ingestion and captions | The knowledge [`JobManager`](../../apps/backend/asterism/common/job_queue.py), keyed by artifact                     | `MAX_CONCURRENT_KNOWLEDGE_JOBS` (4); embeddings and local captions have their own smaller limits | [`knowledge/runtime.py`](../../apps/backend/asterism/domains/knowledge/runtime.py)                     |
| File conversion                 | A child process per file                                                                                               | A timeout; the process is killed when it runs out                                              | [`files/conversion.py`](../../apps/backend/asterism/domains/files/conversion.py)                         |
| Data exports                    | A second `JobManager`                                                                                                  | One at a time                                                                                  | [`data_export/storage.py`](../../apps/backend/asterism/domains/data_export/storage.py)                   |
| Model downloads                 | [`ModelDownloadService`](../../apps/backend/asterism/domains/knowledge/model_download.py), one per model               | One download per model; cancelled with a flag the download thread checks                       | [`knowledge/model_download.py`](../../apps/backend/asterism/domains/knowledge/model_download.py)         |
| Local image generation          | A spawned worker process in [`LocalRuntime`](../../apps/backend/asterism/domains/image_generation/local/runtime.py)   | One image at a time per provider; the worker stops after 10 idle minutes                      | [`image_generation/local/runtime.py`](../../apps/backend/asterism/domains/image_generation/local/runtime.py) |
| Event handlers                  | [`EventBus`](../../apps/backend/asterism/core/events.py) tasks                                                         | 100 at once; more are dropped and counted                                                      | [`core/events.py`](../../apps/backend/asterism/core/events.py)                                           |
| Provider calls                  | [`llm_request_limiter`](../../apps/backend/asterism/domains/llm/client.py)                                             | `MAX_CONCURRENT_LLM_REQUESTS` (32) streams at once                                             | [`llm/client.py`](../../apps/backend/asterism/domains/llm/client.py)                                     |

There are no scheduled jobs. Apart from the image worker's idle timer,
background work starts because a request or an event asked for it.

## Shutdown

After the app stops taking requests, [`lifespan`](../../apps/backend/asterism/core/lifespan.py)
shuts things down in an order that lets work finish before what it depends on
closes:

1. Emit `SYSTEM_STOP`, then [`EventBus.shutdown`](../../apps/backend/asterism/core/events.py):
   handlers get up to five seconds, then are cancelled.
2. [`ChatJobManager.shutdown`](../../apps/backend/asterism/domains/chat/jobs.py)
   stops chat generation.
3. The export [`JobManager.shutdown`](../../apps/backend/asterism/common/job_queue.py).
4. [`shutdown_knowledge_runtime`](../../apps/backend/asterism/domains/knowledge/runtime.py):
   model downloads, the knowledge jobs, the caption and embedding providers,
   then the vector store.
5. [`_shutdown_image_generation`](../../apps/backend/asterism/core/lifespan.py):
   the local runtime, then the local and ONNX model downloads. Each step runs
   even if an earlier one fails.
6. Close the headless browser, the shared OpenAI clients, the ChatGPT OAuth and
   API clients, and finally the database engine with
   [`DatabaseSessionManager.close`](../../apps/backend/asterism/db/database.py).

When you add a long-lived resource, close it here, after everything that uses
it.

## Every request

Most routes take the same dependencies:

- [`get_current_user`](../../apps/backend/asterism/domains/user/dependencies.py)
  (`AuthedUserDep`) verifies the bearer token against the frontend's keys,
  creates the backend user row on first sight, refuses a suspended account,
  syncs the name and email, and mirrors the admin role.
- [`get_current_admin`](../../apps/backend/asterism/domains/user/dependencies.py)
  (`AdminUserDep`) does the same and refuses anyone who isn't an admin.
- [`get_db_session`](../../apps/backend/asterism/db/dependencies.py)
  (`DBSessionDep`) gives the request its own session.

The [API map](generated/api.md) shows which routes use which, and the few that
check access themselves.
