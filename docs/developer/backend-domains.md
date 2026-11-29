# How a backend domain is built

Every product area in the backend is a package under
`apps/backend/asterism/domains/`, and they all follow the same layout. Read
this page before adding a route, a table or a query to a domain. The
[backend module map](generated/backend.md) lists the 30 domains; this page
explains what you'll find inside one, using
[`reflections`](generated/backend/reflections.md) as the example because it's
small and has every layer.

## The layers inside a domain

A request flows through a domain from the outside in. Each module has one job,
and a module only imports the ones below it.

```mermaid
flowchart TD
  router["router.py<br/>HTTP: routes, auth, status codes"] --> service["service.py<br/>rules, ownership, transactions"]
  router --> schemas["schemas.py<br/>Pydantic request and response models"]
  service --> queries["queries.py<br/>owner-scoped base selects"]
  service --> models["models.py<br/>SQLAlchemy tables"]
  service --> schemas
  queries --> models
  service --> pagination["db/queries.py<br/>paginate_select"]
```

| Module       | What it holds                                                                                                                                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `router.py`  | An `APIRouter` and its routes. Each route declares its `operation_id` (the name the frontend's generated client uses), takes the user and the database session as dependencies, and calls one service function.   |
| `service.py` | The domain's rules: who may read or change what, validation that needs the database, and the transaction. Services commit; routes never do.                                                                      |
| `queries.py` | Functions that build a `select()` already limited to what one owner may see. Callers add their own filters before paging, so ownership is never forgotten.                                                        |
| `models.py`  | The SQLAlchemy models, one per table, built on `Base` and the shared mixins.                                                                                                                                        |
| `schemas.py` | Pydantic models for request bodies and responses. These, not the ORM models, are what the API returns, and they become the frontend's TypeScript types.                                                          |
| others       | Anything that is its own responsibility gets its own module: [`draft.py`](../../apps/backend/asterism/domains/reflections/draft.py) asks a model to draft a reflection. Larger domains also have `policy.py` (an admin switch) and `router` modules per area. |

## Worked example: reflections

```mermaid
classDiagram
  direction LR
  class reflections_router {
    <<router.py>>
    draft()
    list_reflections()
    create()
    update()
    delete()
  }
  class service {
    <<service.py>>
    require_owned_chat(user_id, chat_id, session) ChatModel
    create_reflection(user_id, payload, session) Reflection
    list_reflections(...) ReflectionPage
    update_reflection(...) Reflection
    delete_reflection(...)
  }
  class queries {
    <<queries.py>>
    select_owned_reflections(user_id)
    select_scoped_reflections(user_id, project_id)
  }
  class ReflectionModel {
    <<models.py, table reflections>>
    uuid id
    str user_id
    uuid project_id
    uuid chat_id
    str learned
    str unclear
    int revision
    int created_at
    int updated_at
  }
  class Reflection {
    <<schemas.py>>
  }
  class ReflectionCreate {
    <<schemas.py>>
  }
  reflections_router --> service : calls
  service --> queries : builds selects
  service --> ReflectionModel : reads and writes
  service --> Reflection : returns
  reflections_router --> ReflectionCreate : request body
  queries --> ReflectionModel
```

Creating a reflection goes like this:

1. `POST /reflections/` reaches [`create`](../../apps/backend/asterism/domains/reflections/router.py)
   in the router. FastAPI has already resolved `AuthedUserDep`, which verifies the
   token and refuses a suspended account, and `DBSessionDep`, a session for this
   request.
2. The route calls [`create_reflection`](../../apps/backend/asterism/domains/reflections/service.py),
   which checks that any chat it names belongs to the user
   ([`require_owned_chat`](../../apps/backend/asterism/domains/reflections/service.py)),
   adds a [`ReflectionModel`](../../apps/backend/asterism/domains/reflections/models.py)
   row, commits and returns the [`Reflection`](../../apps/backend/asterism/domains/reflections/schemas.py)
   schema.
3. A list call builds [`select_scoped_reflections`](../../apps/backend/asterism/domains/reflections/queries.py)
   for the owner and project, and the service pages it with
   [`paginate_select`](../../apps/backend/asterism/db/queries.py).

## Shared building blocks

| Building block                                                                                     | Use it for                                                                                                                                  |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [`Base`](../../apps/backend/asterism/db/base_model.py)                                             | The declarative base every model extends. Register a new model module in `db/model_registry.py` so migrations and tests see it.             |
| [`UuidPrimaryKeyMixin`](../../apps/backend/asterism/db/mixins.py), [`TimestampMixin`](../../apps/backend/asterism/db/mixins.py) | A UUID `id`, and `created_at` / `updated_at` as Unix seconds.                                                    |
| [`DBSessionDep`](../../apps/backend/asterism/db/dependencies.py)                                   | A session per request. It rolls back on an exception and closes when the response is done; it never commits.                               |
| [`AuthedUserDep`](../../apps/backend/asterism/domains/user/dependencies.py), [`AdminUserDep`](../../apps/backend/asterism/domains/user/dependencies.py) | The signed-in user, or the signed-in admin. The [API map](generated/api.md) shows which routes use which.             |
| [`paginate_select`](../../apps/backend/asterism/db/queries.py)                                     | Paging any select with a total count. It holds no domain policy.                                                                            |
| [`CodedException`](../../apps/backend/asterism/core/exceptions.py) and its subclasses               | Errors with an HTTP status: `NotFoundException`, `ForbiddenException`, `ConflictException`, `BadDataException`. A handler in `main.py` turns them into responses, so a service just raises. |
| [`get_logger`](../../apps/backend/asterism/common/log.py)                                          | A named logger. Logs name ids, never user content.                                                                                          |

## Rules between domains

[`test_architecture_boundaries.py`](../../apps/backend/tests/test_architecture_boundaries.py)
fails the build when an import breaks one of these rules. It reads every
import, including ones inside functions and in subpackages.

- **`common` is a leaf.** It imports nothing else from `asterism`.
- **`db` stays neutral.** Only its named composition roots (the model registry,
  database initialization and the Alembic environment) import domain models,
  and nothing else in `db` imports those roots.
- **The agent works on injected inputs.** `domains/agent` doesn't read skill
  storage or policy, the files domain, or project data; it gets snapshots, a
  file reader and a retrieval service from the chat domain. Only its loop and
  tool dispatch may wire the chat readers the test names, and only the agent
  loop and agent service may open database sessions.
- **Retrieval works on injected scope.** `domains/retrieval` doesn't import the
  database, configuration, chat, projects, files or knowledge storage. It's
  handed the live file scope and the providers to search with.

Other imports between domains are allowed. The
[backend module map](generated/backend.md#domains) shows the ones that exist.

## Adding to a domain

- **A route:** add it to the domain's router with an `operation_id`, call a
  service function, then regenerate the frontend client
  (`pnpm --filter @asterism/frontend codegen`) and the developer docs
  (`pnpm docs:generate`).
- **A table or column:** change `models.py`, add an Alembic migration with a
  test that upgrades a database seeded at the previous revision
  ([ADR-0069](../adr/0069-versioned-schema-migrations.md)), and add a release
  note under Data.
- **A query:** build it on the domain's owner-scoped select in `queries.py`,
  and filter in the database before paging.
- **A new domain:** give its `__init__.py` a docstring (the module map shows
  it), mount its router in `main.py`, and add it to a feature in
  [`features.yml`](features.yml).

## Related

- [Data and storage](../architecture/data-and-storage.md): the database,
  vector store and file store, and their interfaces.
- [Authentication and security](../architecture/auth-and-security.md): what
  `AuthedUserDep` checks.
- [Backend abstractions](backend-abstractions.md) and
  [backend flows](backend-flows.md): the shared classes and the main call
  paths.
