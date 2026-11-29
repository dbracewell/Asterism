# EPIC-130: Unused API endpoints

Status: complete pending confirmation (US-130.1 and US-130.2 done). Source: the generated
[API map](../developer/generated/api.md) (EPIC-129), which lists 17 operations
that no frontend code names through the generated client.

## Objective

Remove backend routes nothing calls, and make the API map tell the rest apart:
an operation with no generated-client caller must either be removed or have its
other caller recorded, so dead routes can't build up again.

The frontend and backend ship together, so a route only the generated client
could call has no other client to keep working (CLAUDE.md, development stage
policy).

## What the search found (2026-11-28)

Searched: frontend code outside the generated client, Playwright tests,
repository scripts, backend tests, and the architecture guides, user guide and
ADRs.

**Reached another way (keep, record why):**

| Operation                       | Caller                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------- |
| `callback_chatgpt_callback_get` | The ChatGPT OAuth redirect lands on it.                                          |
| `classInviteCheck`              | `features/auth/server/invites.ts`, a server-side `fetch` with the system key.    |
| `classInviteRedeem`             | The same, when an invited person signs up.                                       |
| `dataExportDownload`            | The browser follows the ticketed archive URL the export status returns.          |
| `userCreateUser`                | `features/auth/server/actions.ts`, a server-side `fetch` at install and sign-up. |

**No caller anywhere (remove, unless the check below says otherwise):**

| Operation                             | Route                                                              | Notes                                                                           |
| ------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `agentsGetSubAgentTraces`             | `GET /agents/traces/{parent_message_id}`                           | Has a backend test.                                                             |
| `chatDraftModelUpdate`                | `PUT /chat/drafts/{draft_id}/model`                                | Named in the chat and agent runtime guides as how a draft changes model.        |
| `fileDelete`                          | `DELETE /files/{filename}`                                         | The UI deletes with `fileDeleteMany`. Named in the data and storage guide.      |
| `fileKnowledgeCancel`                 | `POST /files/{filename}/knowledge/cancel`                          | The cancel function is also used by other code; only the route may go.          |
| `appKnowledgeProcessingProfileUpdate` | `PUT /settings/app/knowledge-processing-profile`                   | The `GET` on the same path is used and pinned by the product contract test.     |
| `promptFrameworkGetOne`               | `GET /prompt-templates/frameworks/{framework_id}`                  | Named in the prompt templates guide.                                            |
| `rubricBundledGetOne`                 | `GET /rubrics/bundled/{rubric_id}`                                 | Named in the prompt templates guide and ADR-0044.                               |
| `appSettingsBulkUpdate`               | `PATCH /settings/app`                                              |                                                                                 |
| `appProviderModelsDiscover`           | `POST /settings/app/providers/discover`                            |                                                                                 |
| `appSettingDelete`                    | `DELETE /settings/app/{key}`                                       |                                                                                 |
| `userSettingDelete`                   | `DELETE /settings/user/{key}`                                      |                                                                                 |
| `studyCardGetOne`                     | `GET /projects/{project_id}/study/decks/{deck_id}/cards/{card_id}` | Named in the study tools guide. `PATCH` and `DELETE` on the same path are used. |

## Stories

### US-130.1: Remove the dead routes

- [x] For each route in the second table, check once more that nothing calls
      it, and that the UI already does what it offers another way. For
      `chatDraftModelUpdate` and `fileKnowledgeCancel`, find how the UI picks a
      draft's model and whether it can cancel processing; if a route backs a
      capability the UI should have but doesn't, list it for the user instead
      of removing it.
- [x] Remove each confirmed route, then any service, schema or query that only
      it used, and the tests of the removed route. Keep shared functions.
- [x] Update the architecture guides and ADR references that name a removed
      route.
- [x] Regenerate the frontend client and the developer docs; frontend
      typecheck, backend and frontend tests pass.
- [x] Release note under Behavior only if a removed route was documented for
      administrators.

Outcome (2026-11-28): eleven routes removed. `fileKnowledgeCancel` stayed and
the file manager gained a Cancel button, as the guide already described. The
draft model route was redundant: the frontend creates drafts without a model
and sends the model with the first message, so the send-time mismatch check
never fires for it. `BulkUpdateSettingRequest` and the services only these
routes used were removed; tests that went through the removed routes now use
the ones the app uses.

### US-130.2: Record the other callers, and keep the list empty

- [x] `docs/developer/api-callers.yml` names each operation that is reached
      without the generated client, and how (OAuth redirect, server `fetch`,
      ticketed URL).
- [x] The API map shows those as "Reached another way" with the reason, and
      lists only the rest under "no caller".
- [x] `pnpm docs:check` fails when an operation has no generated-client caller
      and no recorded reason, or when a recorded operation no longer exists.
