# Backend abstractions

The backend keeps storage, model providers, pluggable services and tools behind
a few shared classes, so each can be swapped or tested on its own. This page
draws those classes and says where to get each one. Read it before you add a
storage backend, a provider, a component or a tool. The reasons for the seams
are in [Data and storage](../architecture/data-and-storage.md) and
[ADR-0019](../adr/0019-single-process-runtime-and-storage-seams.md).

## Storage

Three interfaces hide where data lives: the database session, the file store
and the vector stores. Each has one implementation today: SQLite, the local
disk and LanceDB.

```mermaid
classDiagram
  direction LR
  class DatabaseSessionManager {
    init()
    session() AsyncSession
    connect() AsyncConnection
    close()
    is_initialized bool
  }
  class FileStore {
    <<Protocol>>
    save(...)
    read_bytes(user_id, storage_key, limit) bytes
    exists(...) bool
    local_path(...) Path
    delete(...)
    delete_user(user_id)
  }
  class LocalFileStore {
    root Path
  }
  class VectorStore {
    <<Protocol>>
    initialize()
    add(chunks)
    search(...) list~VectorSearchResult~
    delete_file_generation(...)
    get_file_chunks(...)
    delete_user(user_id)
    close()
  }
  class LanceDbVectorStore {
    table per embedding model
  }
  class MemoryVectorStore {
    <<Protocol>>
    write(row)
    search(...)
    delete_memories(...)
    list_revisions(...)
  }
  class LanceDbMemoryVectorStore
  class VectorChunk {
    id
    user_id
    file_id
    artifact_generation
    chunk_ordinal
    content
    vector
  }
  FileStore <|.. LocalFileStore
  VectorStore <|.. LanceDbVectorStore
  MemoryVectorStore <|.. LanceDbMemoryVectorStore
  LanceDbVectorStore ..> VectorChunk
```

| Interface                                                                                             | Implementation                                                                                     | How to get it                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`DatabaseSessionManager`](../../apps/backend/asterism/db/database.py)                                | SQLAlchemy async engine on SQLite                                                                  | In a route, `DBSessionDep`. Elsewhere, [`get_async_db_session`](../../apps/backend/asterism/db/database.py). The singleton is [`db_session_manager`](../../apps/backend/asterism/db/database.py).                                               |
| [`FileStore`](../../apps/backend/asterism/domains/files/store.py)                                     | [`LocalFileStore`](../../apps/backend/asterism/domains/files/store.py)                             | [`get_file_store`](../../apps/backend/asterism/domains/files/store.py), which returns a new store on the files root each call. [`save_off_loop`](../../apps/backend/asterism/domains/files/store.py) saves without blocking the event loop.     |
| [`VectorStore`](../../apps/backend/asterism/domains/knowledge/vector_store.py)                        | [`LanceDbVectorStore`](../../apps/backend/asterism/domains/knowledge/vector_store.py)              | The module singleton [`vector_store`](../../apps/backend/asterism/domains/knowledge/vector_store.py). Each embedding model gets its own table, so changing models never mixes vectors.                                                         |
| [`MemoryVectorStore`](../../apps/backend/asterism/domains/memory/vectors.py)                          | [`LanceDbMemoryVectorStore`](../../apps/backend/asterism/domains/memory/vectors.py)                | [`memory_vector_store`](../../apps/backend/asterism/domains/memory/vectors.py). A separate interface from `VectorStore`: memory vectors are a cache rebuilt from the `memories` rows.                                                           |
| [`EmbeddingProvider`](../../apps/backend/asterism/domains/knowledge/embedding.py)                     | [`OnnxE5EmbeddingProvider`](../../apps/backend/asterism/domains/knowledge/e5_embedding.py)         | [`embedding_provider`](../../apps/backend/asterism/domains/knowledge/embedding.py).                                                                                                                                                             |
| [`SourceReader`](../../apps/backend/asterism/domains/knowledge/sources.py)                            | [`FileSourceReader`](../../apps/backend/asterism/domains/files/sources.py)                         | Registered at startup, so the knowledge domain reads file text without importing the files domain.                                                                                                                                             |

## Components

A component is a pluggable service that an admin chooses and configures, such
as a web search engine or an image generator. Each one is a class registered
under a component type, with a Pydantic model for its settings.

```mermaid
classDiagram
  class Component~T~ {
    <<abstract>>
    component_type ComponentType
    name str
    parameters type
    singleton bool
    config T
    __call__()*
    test() ComponentTestResult
  }
  class ComponentRegistry {
    register()
    get_component(type, name, parameters)
    find(type, name)
    get_providers(type)
  }
  class SearchComponent~T~ {
    <<abstract>>
    __call__(args) list~SearchResult~
  }
  class WebsearchComponent
  class ImageSearchComponent
  class ImageGeneratorComponent~T~ {
    <<abstract>>
    status() ImageProviderStatus
    __call__(request, progress) ProviderResult
  }
  class Brave
  class Onnx
  class ComfyUI
  class Diffusers
  Component <|-- SearchComponent
  SearchComponent <|-- WebsearchComponent
  SearchComponent <|-- ImageSearchComponent
  WebsearchComponent <|-- Brave
  Component <|-- ImageGeneratorComponent
  ImageGeneratorComponent <|-- Onnx
  ImageGeneratorComponent <|-- ComfyUI
  ImageGeneratorComponent <|-- Diffusers
  ComponentRegistry o-- Component : registers
```

- [`Component`](../../apps/backend/asterism/domains/components/schemas.py) is the
  base class. The types are in
  [`ComponentType`](../../apps/backend/asterism/domains/components/schemas.py):
  web search, image search and image generator.
- [`ComponentRegistry`](../../apps/backend/asterism/domains/components/registry.py)
  holds them; use the singleton
  [`component_registry`](../../apps/backend/asterism/domains/components/registry.py).
  `register()` is a class decorator, and `get_component` validates the admin's
  settings into the component's `parameters` model before building it.
- Builtins live in `domains/components/builtin/` and are imported at startup by
  [`load_builtin_components`](../../apps/backend/asterism/domains/components/builtin/__init__.py),
  which walks the package with `pkgutil`. A new module there is picked up with
  no other registration. Image generators register from
  `domains/image_generation/`, and
  [`load_generator`](../../apps/backend/asterism/domains/image_generation/providers.py)
  picks the one the admin chose.

## The LLM client

Every model call goes through one interface, whatever the provider. A client
streams [`LLMEvent`](../../apps/backend/asterism/domains/llm/schemas.py)s:
`START`, text and thinking deltas, then exactly one `COMPLETE` or `ERROR`.

```mermaid
classDiagram
  class LLMClientProtocol {
    <<Protocol>>
    chat(messages, tools, response_model) AsyncGenerator~LLMEvent~
    generate(messages, tools, response_model) LLMEvent
  }
  class LLMClient {
    Chat Completions API
    model_name
    base_url
    max_retries
  }
  class ResponsesLLMClient {
    Responses API
  }
  class ChatGPTPlanClient {
    wraps ResponsesLLMClient
  }
  class StreamHandler~T~ {
    process(stream) AsyncGenerator~LLMEvent~
  }
  class LLMMessage {
    role
    content
    thinking
    tool_calls
    to_api_message()
  }
  class LLMEvent~T~ {
    type LLMEventType
    content
    tool_calls
    input_tokens
    output_tokens
  }
  LLMClientProtocol <|.. LLMClient
  LLMClientProtocol <|.. ResponsesLLMClient
  LLMClientProtocol <|.. ChatGPTPlanClient
  ChatGPTPlanClient --> ResponsesLLMClient
  LLMClient --> StreamHandler : parses chunks
  LLMClient ..> LLMMessage
  LLMClient ..> LLMEvent
```

- Get a client from
  [`create_llm_client`](../../apps/backend/asterism/domains/llm/factory.py).
  It picks [`LLMClient`](../../apps/backend/asterism/domains/llm/client.py) for
  OpenAI-compatible Chat Completions,
  [`ResponsesLLMClient`](../../apps/backend/asterism/domains/llm/responses.py)
  for the Responses API, and
  [`ChatGPTPlanClient`](../../apps/backend/asterism/domains/chatgpt/plan_client.py)
  for a ChatGPT plan, which adds token refresh and the plan's error rules.
- Every provider call holds a slot of
  [`llm_request_limiter`](../../apps/backend/asterism/domains/llm/client.py), an
  `asyncio.Semaphore` sized by `MAX_CONCURRENT_LLM_REQUESTS`, until its stream
  ends.
- HTTP clients are shared per base URL and key by
  [`get_shared_openai_client`](../../apps/backend/asterism/domains/llm/client.py)
  and closed at shutdown.
- Messages are [`LLMMessage`](../../apps/backend/asterism/domains/llm/schemas.py);
  build them with `LLMMessage.user(...)`, `.system(...)` and so on.

## Tools

A tool is an async function the model may call. It is registered with a
decorator that reads its argument model from the `ToolContext[T]` type, so the
JSON schema the model sees always matches the code.

```mermaid
classDiagram
  class ToolRegistry {
    registry dict
    tool(name, description, component_type)
    active_tools(app_settings)
    schemas(tool_names)
    invoke_tool(tool_call, user, client, session, app_settings)
  }
  class LLMTool~T~ {
    name
    description
    schema
    arg_validator
    function
    policy ToolPolicy
  }
  class ToolContext~T~ {
    args T
    user AuthedUser
    session Chat
    client LLMClientProtocol
    tool_scope ContextToolScope
    execution_scope ExecutionScope
    retrieval_service
    file_reader
    event_sink
  }
  class ContextToolScope {
    user_id
    chat_id
    project_id
    caller_agent_id
    file_ids
    delegation
  }
  ToolRegistry o-- LLMTool
  LLMTool ..> ToolContext : called with
  ToolContext --> ContextToolScope
```

- Register a tool in a module under `domains/tools/builtin/` with
  `@tool_registry.tool(name=..., description=...)` on
  `async def my_tool(ctx: ToolContext[MyArgs])`. The singleton is
  [`tool_registry`](../../apps/backend/asterism/domains/tools/registry.py), and
  [`load_builtin_tools`](../../apps/backend/asterism/domains/tools/builtin/__init__.py)
  imports every module there at startup.
- [`ToolRegistry.invoke_tool`](../../apps/backend/asterism/domains/tools/registry.py)
  validates the arguments, builds the
  [`ToolContext`](../../apps/backend/asterism/domains/tools/registry.py) and
  runs the tool. For internal, context-managed tools it first re-checks the
  live scope.
- [`ToolPolicy`](../../apps/backend/asterism/domains/tools/catalog.py) says
  whether a tool is user-configurable (an admin allows it, then an agent is
  assigned it) or context-managed (derived from the live scope, like
  `sub_agent` and `search_knowledge`). See
  [Tool authorization](../architecture/tool-authorization.md).

## Events and background work

```mermaid
classDiagram
  class EventBus {
    on(event_type)
    emit(event)
    shutdown(timeout)
  }
  class Event~T~ {
    type EventType
    payload T
    user_id
  }
  class JobManager {
    enqueue(key, runnable)
    cancel_and_wait(key)
    shutdown()
    running
    queued
  }
  class BackgroundTaskManager {
    spawn(coro)
    shutdown()
  }
  class ChatJobManager {
    get_or_create(chat_id, orchestrator)
    admit_controller(...)
    shutdown()
  }
  EventBus ..> Event
```

- [`EventBus`](../../apps/backend/asterism/core/events.py) runs in-process
  handlers for [`EventType`](../../apps/backend/asterism/core/events.py)s such
  as system start and stop. Handlers register with `@event_bus.on(...)` in a
  module that [`event_handlers.py`](../../apps/backend/asterism/core/event_handlers.py)
  imports. `WEBHOOK_*` events are also posted to the frontend, which pushes
  them to the browser.
- [`JobManager`](../../apps/backend/asterism/common/job_queue.py) runs keyed,
  de-duplicated jobs with bounded concurrency. Knowledge ingestion and
  captioning share one; data exports have their own, one at a time.
- [`ChatJobManager`](../../apps/backend/asterism/domains/chat/jobs.py) is
  separate: it admits chat connections and runs one generation per chat, with
  per-user and global limits.
- [`BackgroundTaskManager`](../../apps/backend/asterism/core/tasks.py) tracks
  the loops of one chat connection.

The [backend lifecycle](backend-lifecycle.md) lists every background job and
when it starts and stops.
