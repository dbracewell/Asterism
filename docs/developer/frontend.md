# How the frontend is built

The frontend is a Next.js App Router app in `apps/frontend/src/`. This page
explains how a feature is laid out, how data gets from the backend to a
component and back, how sign-in and the backend token work, and how server
events reach the browser. Read it before adding a screen, a query or a
mutation. The [frontend module map](generated/frontend.md) lists every route and
feature; the rules for the UI (shadcn/ui, TanStack Query, no `useEffect`
loaders) are in [`apps/frontend/AGENTS.md`](../../apps/frontend/AGENTS.md) and
the [Frontend guide](../architecture/frontend.md). The chat screen has its own
page: [the chat screen](frontend-chat.md).

Paths below are relative to `apps/frontend/src/`.

## A feature folder

Each product area is a folder under `features/`. Most follow this layout,
though small features have only a file or two and `settings` keeps its
components in `ui/`:

| Path            | What it holds                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `components/`   | React components for the feature.                                                                                   |
| `hooks/`        | `use-*.ts` hooks, such as [`useChatStream`](../../apps/frontend/src/features/chat/hooks/use-chat-stream.ts).        |
| `lib/`          | Plain TypeScript helpers with no React, such as the chat's invalidation list.                                      |
| `queries.ts`    | Query option wrappers built on the generated client (in skills, reflections, templates and others).                |
| `schemas.ts`    | Zod schemas for forms and for data that doesn't come from the generated client, such as socket packets.           |
| `types.ts`      | TypeScript types.                                                                                                   |
| `server/`       | Server-only code: server actions and reads that need the session.                                                  |

Pages in `app/` are thin: most are async server components that read route
parameters and render one client view from a feature.

## Server state

All backend data goes through the Hey API client generated from the backend's
OpenAPI schema into `lib/client/` (`pnpm --filter @asterism/frontend codegen`),
and through TanStack Query.

```mermaid
flowchart LR
  subgraph browser [Browser]
    comp["component"] -->|"useQuery(xOptions())"| qc["QueryClient<br/>one per tab"]
    comp -->|"useMutation(xMutation())"| mc["MutationCache<br/>handleMutationSuccess"]
    mc -->|"invalidate meta.invalidates, or everything"| qc
    qc --> client["lib/api.ts client<br/>Bearer backendToken()"]
  end
  client -->|"/api/py/..."| backend["FastAPI backend"]
  token["lib/backend-token.ts<br/>authClient.token(), cached"] --> client
```

- **The query client.** [`getQueryClient`](../../apps/frontend/src/app/providers.tsx)
  returns one client per tab in the browser and a new one for every server
  render, so two people's requests never share a cache.
  [`Providers`](../../apps/frontend/src/app/providers.tsx) mounts it. Queries
  stay fresh for ten minutes by default.
- **Reading.** Spread the generated options into `useQuery`, for example
  `useQuery({ ...chatSessionGetOneOptions({ path: { chat_id } }) })`, and add
  `staleTime` where the default doesn't fit.
- **Writing.** Spread the generated mutation into `useMutation`, for example
  `useMutation({ ...userSettingUpdateMutation({ client }) })`. After any
  mutation succeeds, [`handleMutationSuccess`](../../apps/frontend/src/lib/mutation-cache.ts)
  invalidates queries for you: the keys in `meta.invalidates` if the mutation
  lists them, otherwise every query, and nothing if it sets
  `meta.skipGlobalInvalidation`. It first cancels queries that are still on
  their first load. So don't invalidate in your own `onSuccess`; list keys in
  `meta.invalidates` when "everything" is too much, as the chat send does with
  [`MESSAGE_SEND_INVALIDATES`](../../apps/frontend/src/features/chat/lib/send-invalidation.ts).
- **The browser client.** [`lib/api.ts`](../../apps/frontend/src/lib/api.ts)
  points the generated client at `/api/py` on the page's own origin, adds
  `Authorization: Bearer` with [`backendToken`](../../apps/frontend/src/lib/backend-token.ts),
  and forgets the cached token on a 401. `backendToken` caches the JWT until a
  minute before it expires and shares one request among concurrent callers.
- **The server client.** In a server component or action,
  [`getApiClient`](../../apps/frontend/src/lib/api-server.ts) builds a client
  for the backend's internal URL with the signed-in person's token, once per
  request, and redirects to `/` when there is no session. Nothing is
  prefetched and hydrated: server components pass small values as props, and
  client components load the rest.

## Sign-in, the backend token and the proxy

Better Auth owns identity in the frontend, with its own SQLite database. The
backend only ever sees a short-lived JWT.

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant P as proxy.ts
  participant BA as Better Auth /api/auth
  participant FE as page or component
  participant BE as backend /api/py

  B->>P: any page
  P->>P: session? else redirect to /sign-in
  P-->>B: page with a per-request CSP nonce
  B->>BA: sign in (email and password)
  BA-->>B: session cookie
  FE->>BA: authClient.token() (browser) or api.getToken() (server)
  BA-->>FE: RS256 JWT
  FE->>BE: Authorization: Bearer JWT
  BE->>BA: verify against the JWKS keys
```

- [`createAuth`](../../apps/frontend/src/lib/auth-core.ts) configures Better
  Auth: email and password, the `jwt` plugin (RS256, keys rotated every 30
  days), the `admin` plugin for roles and suspension, and the extra `role` and
  `timezone` fields. [`getAuth`](../../apps/frontend/src/lib/auth-core.ts)
  returns the one instance, and `app/api/auth/[...all]/route.ts` serves it.
  The browser side is [`authClient`](../../apps/frontend/src/lib/auth-client.ts).
- [`proxy`](../../apps/frontend/src/proxy.ts) runs before every page. It
  redirects to `/sign-in` when there is no session and the path isn't public,
  and sets a per-request nonce Content Security Policy. It doesn't touch
  `/api/py`: in development `next.config.ts` rewrites that to the backend, and
  in the container nginx does.
- Route groups split the layouts: `(auth)` for sign-in, invites, password
  reset and setup, and `(main)` for everything after sign-in, which wraps
  pages in the server-event provider and the dashboard shell.
- Changes that must update Better Auth and the backend together run as server
  actions in `features/auth/server/`: first-run install and invite sign-up in
  `actions.ts`, and suspend, reactivate, delete and reset links in
  `account-lifecycle.ts`. Theme saving is a server action too.

## Server events

Some updates start on the server rather than from a request the page made,
such as a chat getting its title. The backend posts them to the frontend, which
pushes them to every open tab.

```mermaid
sequenceDiagram
  autonumber
  participant BE as backend EventBus
  participant ST as app/api/stream/route.ts
  participant EM as sseEmitter
  participant W as SharedWorker sse-worker.js
  participant T as each tab
  participant H as useSubscribeEvent handler

  W->>ST: GET /api/stream (one EventSource for all tabs)
  BE->>ST: POST /api/stream with the system key
  ST->>EM: emit(message)
  EM-->>ST: to each listener whose user matches
  ST-->>W: text/event-stream
  W-->>T: postMessage
  T->>T: eventRouter checks the payload, eventBus.emit()
  T->>H: handler(event)
  H->>H: invalidate or patch queries
```

- The backend's `WEBHOOK_*` events are posted to
  [`app/api/stream/route.ts`](../../apps/frontend/src/app/api/stream/route.ts)
  with the system key. Its `GET` side streams each event to the signed-in
  person's listeners only, with a cap on listeners per person.
- [`WorkerProvider`](../../apps/frontend/src/features/sse/components/worker-provider.tsx)
  starts a shared worker so all tabs share one connection, and falls back to
  an `EventSource` per tab where shared workers aren't available.
- [`useSubscribeEvent`](../../apps/frontend/src/features/sse/hooks/use-subscribe-event.ts)
  subscribes a component to one event type. Handlers update the query cache:
  the sidebar invalidates the chat list, and the chat screen patches the
  title in place.
- The emitter lives in one Node process, which is why the frontend runs as a
  single instance ([ADR-0019](../adr/0019-single-process-runtime-and-storage-seams.md)).

## Adding to the frontend

- **A screen:** add `app/(main)/<route>/page.tsx` that renders a component from
  a feature, and add the feature to [`features.yml`](features.yml) if it's new.
- **Data from a new endpoint:** add the route to the backend, regenerate the
  client, then use its `…Options` or `…Mutation` helper. Never call `fetch`
  for backend data.
- **Then** run `pnpm docs:generate`, so the module and API maps pick up the
  new route, feature and calls.

## Related

- [Frontend guide](../architecture/frontend.md): the rules and conventions.
- [Authentication and security](../architecture/auth-and-security.md): what
  the backend checks on each token.
- [The chat screen](frontend-chat.md) and [backend flows](backend-flows.md).
