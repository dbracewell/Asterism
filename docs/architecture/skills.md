# Skills

This guide explains skills: private, Markdown instruction documents that a user
writes once and switches on when they need them. It covers how skills are stored,
assigned to the main agent or to sub-agents, switched on in a chat with `/`, and
pinned on each message, and why a skill can never grant a capability. Read it
before changing the skills domain, the Skills settings or slash commands.

A skill is instructions only. It grants no tools, files, MCP servers or
delegation, and the admin's Skills policy (off by default) decides whether skills
can be used at all.

- **A skill document** is a `SKILL.md`-style file: YAML frontmatter with a `name`
  and `description`, then Markdown instructions.
- **An assignment** makes a skill available to one agent: the main agent, for `/`
  in chats, or a sub-agent, which loads it itself with `load_skill`.
- **Activation** is switching a skill on in a chat with `/name`. The active set is
  ordered, belongs to one branch, and is pinned on each message.
- **A skill draft** is a skill the main agent writes from a description, in a
  hidden chat; it becomes a skill only when the user saves it.

## Document contract

The `skills` domain owns the `skills` table and derives indexed `name` and
`description` metadata from the canonical `content` source. Clients write only
that complete SKILL.md-style document, not its owner or metadata. Source text,
including CRLF and Markdown whitespace, round-trips unchanged.

A document starts with a line containing exactly `---`, followed by YAML `name`
and `description` fields, a closing `---` line, and nonempty Markdown instructions.
Only those two frontmatter fields are accepted. Name is 1–64 lowercase ASCII
letters/digits separated by single hyphens; description is nonblank and at most
1,024 characters. Documents are limited to 65,536 UTF-8 bytes, frontmatter to
8,192 UTF-8 bytes. Null characters and invalid UTF-8 are rejected.

The bounded parser reads scalar YAML nodes, without object construction. It
rejects tags, anchors, aliases, sequences, nested mappings, duplicate keys,
nonstring metadata, and unsupported declarations such as `allowed-tools` or
`scripts`. Markdown body text is stored as instructions; it cannot grant tools,
MCP, file access, delegation, or executable resources. The UI preview uses the shared Markdown trust policy: raw HTML is skipped,
unsafe URLs are removed, and remote images are omitted. Storing a document does
not render HTML or run code.

## APIs and ownership

All routes require authentication. Only the owner can read or mutate a skill;
admins have no cross-user skill-document exception. Foreign and missing IDs
return the same 404. Owning CRUD remains available when activation policy is off.

| Route                                     | Contract                                                      |
| ----------------------------------------- | ------------------------------------------------------------- |
| `GET /skills/`                            | Owner-scoped metadata, `query`, `page` and `page_size`        |
| `POST /skills/`                           | Create from `{content}`, return full skill with 201           |
| `GET /skills/{id}`                        | Read full canonical source and derived metadata               |
| `PUT /skills/{id}`                        | Replace `{content, expected_revision}`                        |
| `DELETE /skills/{id}?expected_revision=N` | Revision-checked deletion, 204                                |
| `GET /settings/user/main-agent/skills`    | Assigned skill IDs and main-agent configuration `revision`    |
| `PUT /settings/user/main-agent/skills`    | Replace `{skill_ids, expected_revision}`                      |
| `GET /skills/eligible`                    | Eligible metadata page, `policy_enabled` and `agent_revision` |
| `GET /settings/app/skills`                | Admin-only `{enabled}` activation policy                      |
| `PUT /settings/app/skills`                | Admin-only strict-boolean `{enabled}` replacement             |
| `POST /skills/drafts`                     | Start a drafting run; returns the hidden drafting chat (201)  |
| `GET /skills/drafts/{chat_id}`            | The validated draft in the run's latest reply                 |

Skill IDs are UUIDs. Search is bounded to 200 characters and treats SQL wildcard
characters literally. Page is at least 1; page size is 1–100. Owner filters,
search, assignment eligibility and deterministic updated-time/ID ordering are
applied in the database before pagination. Lists defer the document source column
and return metadata only.

Expected revision inputs are bounded to positive 32-bit integers to reject
oversized JSON values before storage binding. A skill starts at revision 1; each accepted replacement increments it, including
metadata/name changes. Updates and deletes use compare-and-set and reject stale
requests with 409. Per-owner name uniqueness is enforced in the database;
duplicate creates/renames return 409 without changing the existing document.
The owner ID comes from verified authentication. Mutation audit logs contain IDs
and owner information, not instruction content.

## Model-written drafts

A user can describe a skill and have their main agent write the SKILL.md
([ADR-0061](../adr/0061-skill-drafting-runs.md)). `POST /skills/drafts` takes
`{request_id, model_id, description, examples?}` and starts a chat
with `purpose = "skill_draft"`. It is hidden from the chat list and search but
streams, cancels, revises (ordinary follow-up messages) and records runs through
the normal chat API. The writer runs under a fixed `task` prompt layer, with no
learning mode and no active skills, and delegates only through the General chat
sub-agent set. Each reply ends with one ` ```skill ` block; `GET
/skills/drafts/{chat_id}` validates it with `parse_document` and returns
`ready` (content, name, description), `invalid` (with the error), `pending` or
`none`. It reads the latest completed reply, so a cancelled turn (and any partial
reply) leaves the previous draft in place. Starting, reading and every turn require the `skills_enabled` policy
(403 when off). A draft is never stored as a skill; saving uses `POST /skills/`.

In User Settings → Skills, New skill offers **Write it** (the SKILL.md editor)
and **Describe it**. Describe it takes a description, optional examples
and a writer model, starts the draft, and follows the chat WebSocket with the
chat's `resume` and `cancel` commands (`useSkillDraft`), showing the streamed
text and sub-agent activity. A `ready` draft opens in the editor with its
preview; **Ask for changes** sends a follow-up whose prompt carries any edits
the user made. An `invalid` draft offers "Ask the writer to fix it" (a follow-up
with the validation error) or "Fix it myself". Saving creates the skill and
then deletes the hidden chat; **Discard draft** (after confirmation) stops the
run and deletes it.

## Assignments and policy

`agent_skills` records explicit assignments to the main agent or to a
sub-agent definition, not chat activation or ordering. Composite foreign keys
enforce the same owner for agent and skill and that the row's role matches the
agent's. At most 100 unique skills can be assigned per request. Another user's
skill ID cannot be assigned, even by an admin.

Assignment replacement uses the main agent's configuration revision as its
optimistic token and increments it atomically. Other main settings updates retain
assignments. Deleting a skill cascades its assignments and increments affected
main-agent revisions in the same transaction; a stale deletion rolls back both.
Deleting a user cascades their skills/assignments. Accepted chat/execution snapshots are independent of this deletion cascade.

`skills_enabled` is a strict-boolean application setting with a default of false.
The typed policy endpoints are registered before generic settings routes. Generic
admin setting writes and bulk writes also validate this key strictly; deleting
the setting restores the disabled default. Discovery treats malformed direct
storage values as disabled. Users can read the effective policy status through
eligible discovery, but only admins can modify policy.

Eligible skills are the intersection of the caller's owned skills, explicit main
assignments, and live enabled admin policy. Availability requires no model binding
or tool support: these are instruction skills. Assignment/eligibility never adds
tool permissions. Revoking policy hides eligibility without deleting documents or
assignments. Skill instructions do not expand any runtime capability.

## Sub-agent skills

Sub-agents use skills on their own, without `/`
([ADR-0062](../adr/0062-sub-agent-skills.md)). `GET/PUT
/agents/sub-agents/{agent_id}/skills` reads and replaces a sub-agent's skills
with the same contract as the main agent's, guarded by the definition's
`config_revision`; class-managed definitions refuse changes. Sub-agent
assignments never make a skill eligible for `/` in chats.

When a delegated sub-agent has at least one assigned skill, the policy is on and
its model supports tools, its prompt gains a `skill_catalog` layer (each skill's
name and description) and it gets the internal tool `load_skill(name)`. The
tool returns the skill's current instructions after a live check of the policy
and of the assignment to the calling definition, which comes from the server
tool scope. `load_skill` is gated by the Skills policy, not the Tools allowlist,
and is not listed among admin tools. The main agent never gets it.

Each successful load is recorded on the delegation record as `skill_loads`
(skill id, name, revision), and the child's capability manifest lists its
catalog skills with the grants `agent_assignment` and `admin_policy`. A pack
sub-agent can request pack skills (`requested_skills`); import assigns only
those the user approves (`approved_skills`) and imports, while the policy is on.

In the UI, the sub-agent editor has a searchable, paged **Skills**
picker under its tools. Saving stores the definition first, then the skills
against the revision that save returned; unchanged skills are not sent. It
warns when the chosen model can't use tools. Timelines name each `load_skill`
call "Loaded skill <name>" (or "Loading…"/"Could not load…") in the live
sub-agent panel, the run graph and the delegation details. Pack import review
lists a sub-agent's requested skills; each can be approved only while that
skill is imported and skills are on.

## Module and storage boundaries

Document validation, owner-scoped base queries, the lifecycle service, the
assignment service and policy access are separate modules. The agent runtime never
imports skill storage, services or policy; an architecture test enforces this, and
the chat composition roots inject already authorized skill snapshots instead. The
policy is an ordinary application setting. Schema changes ship as migrations, and
the generated Hey API client covers every route above.

## Settings UI and draft lifecycle

`/settings?t=user&setting=skills` uses the existing settings navigation and URL
utility, retaining unrelated/repeated query parameters. The list is searchable
and paginated; create/detail dialogs edit canonical source and preview only the
Markdown body. Source validation remains authoritative on the server. The UI
also counts UTF-8 bytes and blocks oversized saves. Initial loading, initial
failure/retry, empty/matching-empty, and cached refresh failure are distinct.

Dirty source retains its original revision through query refreshes and mutation
failures. A newer server revision produces a reload notice; explicit reload
confirms discarding edits. A pristine editor can adopt newer query data, including
when reopening immediately after a successful save. Save/delete controls wait
for detail refresh to finish; deletion is confirmed and uses the loaded revision.
Closing a dirty editor asks before discarding source. Deletion restores focus to
New skill, and removing the last row of a later page returns to a valid page.

A full-width notice above the list says whether the admin policy is on and that
a skill needs a main-agent assignment before chats can use it. Each row has an
"Assigned to main agent" switch. A switch change submits the loaded
assigned IDs with that one skill added or removed, plus the loaded
configuration revision, and it disables the other switches until it finishes.
A conflict shows the server message and reloads the assignments, so the
switches show the live state. The list shows its range ("11–20 of 34") and
offers 10, 25 or 50 per page. Search, page and page size are stored in the
`skills_q`, `skills_page` and `skills_size` URL parameters with
`history.replaceState`, so a reload or shared link opens the same page.

Agents settings also has a main-agent skill dialog with a bottom-right
Save assignments action. Selection persists across result pages and search,
including IDs outside the visible page. It submits only skill IDs plus the
captured configuration revision; it never overwrites other main settings. Dirty
selections survive background reads/conflicts until the user explicitly reloads
or discards. Policy status is read through eligible discovery, so ordinary users
do not call admin policy mutation endpoints. Administrators manage the global activation switch under Admin Settings → Skills
(`/settings?t=admin&setting=skills`). The lazy pane and policy reads/writes are
admin-only. Saving uses the generated strict-boolean policy mutation and shared
cache invalidation to refresh discovery and chat state. Failed saves preserve the
pending switch value; read failures offer retry without guessing policy state.

All API state uses generated Hey API query/mutation options and TanStack Query.
Owner-specific query-key fields prevent cache reuse between signed-in users while
preserving generated prefixes for shared mutation-cache invalidation. The owner
comes from authenticated user context, not a potentially stale main-agent query.
An identity change closes and clears open drafts; it never carries private edits
into another owner's session. Mutation metadata uses the existing shared
invalidation handler without duplicate component-level invalidation calls.

## Branch-local activation and execution

`POST /chat/` and `POST /chat/{id}/message` accept an optional `skills` object:

```json
{
  "expected_revision": 0,
  "skill_ids": ["00000000-0000-0000-0000-000000000001"],
  "refresh_ids": []
}
```

Omitting it retains the active branch's accepted set; providing it replaces the
ordered set, including `skill_ids: []` to remove the last skill. Refresh IDs must
be unique selected IDs. New activation/refresh resolves the current server-owned
document. Retained IDs reuse their pinned canonical source, name and revision.
Clients cannot supply source text, digests or revisions. An explicit nonempty
selection permits a skill-only send with an empty user prompt.

Acceptance, branch pointer updates, source-file binding, draft consumption and
send receipts share one transaction. The request fingerprint includes selection,
order, refreshes and the expected revision. Replaying the same request returns its
original accepted message; reusing its ID with different inputs returns 409.
Failed selection does not consume the draft or change accepted state.

Each user message stores a private immutable `AcceptedSkills` value. A nonnegative
chat counter allocates unique revisions for explicit replacements; unchanged
follow-ups retain the revision. Reading the active branch finds its latest user
turn's value, so branch switching restores that branch's set. Internal fork
creation inherits its source ancestry, never the currently selected sibling.
The existing parent-message check also rejects sends against a stale branch.
New chats start empty and never inherit another chat/project's activations.

At most eight active skills are allowed, each at most 65,536 UTF-8 bytes, with a
131,072-byte aggregate source budget. Oversized selections return 422 before
acceptance; instructions are never silently truncated. Ownership, main-agent
assignment and admin policy are checked at acceptance and execution. Deleted,
unassigned or policy-disabled skills block affected execution/follow-ups with 409
and actionable removal guidance; an explicit replacement can remove them.

`ChatInfo.active_skills` exposes revision plus ordered identity/digest metadata,
`available`, and `update_available`. Messages and execution metadata expose IDs,
pinned names, revisions and SHA-256 digests, without instruction source. History
remains readable when a skill becomes unavailable; token estimation is skipped
for unavailable state. Historical source remains protected by chat ownership.

The prompt has one named `skills` layer after project and before runtime metadata;
its entries preserve selected order. Platform/agent/profile/project constraints
remain authoritative. Private execution prompts retain exact source. Resume and
regeneration reuse the source turn's pinned skill snapshots; regeneration can
capture other current settings without silently refreshing skills. A refreshed
set requires an explicit accepted selection. Live checks also run before provider
output and tool operations, so revocation during streaming blocks later output.
Delegates receive their own prompt composition without the parent's skills.

See [ADR-0023](../adr/0023-branch-local-skill-execution.md) for the storage and
replay decision. Schema changes ship as versioned migrations
([ADR-0069](../adr/0069-versioned-schema-migrations.md)).

## Chat composer and slash commands

General and project chat entry points pass authenticated ownership and current
accepted branch state into `SkillComposer`. API state uses generated eligible
queries with owner-scoped keys. Discovery queries return metadata only; exact typed
names are resolved through the same API immediately before sending. At most 100
skills can be assigned, matching the discovery page size, so exact resolution
never relies on a truncated assigned catalog. No document text enters the send
payload; the backend resolves and authorizes IDs again.

A leading run of whitespace-separated `/name` commands activates ordered unique
skills. Selecting from the popup consumes the current command and resolves earlier
leading commands in order. URLs, slash paths with additional separators, inline
code and later prose remain literal. Unknown names and lookup failures preserve
original text; literal sending is explicit. Arrow keys/Enter select, Escape closes,
and Shift+Enter/IME composition retain text-entry behavior. The message field uses
combobox semantics with a labelled list and active descendant; highlighted options
scroll into view. Touch selection restores focus to the message field.

The accepted set remains visible across follow-ups. New chips display pending
state; accepted chips display pinned revisions. Remove/reorder/refresh changes
are staged, and selecting an already active updated skill explicitly requests
refresh. A stale revision preserves text and pending changes until a confirmed
reload of accepted skills. Unavailable chips can be removed without discarding
other selections. Only an accepted send changes server state. Each message shows
its recorded skill names/revisions, including historical assistant executions.

The local draft stores only prompt text, identity metadata, pending refresh IDs,
accepted-state revision and literal-mode choice in versioned `sessionStorage`.
Keys include authenticated owner plus workspace for new chats or chat/branch tip
for existing chats. Switching users/branches remounts the composer; reload restores
only the matching draft. Storage is read after hydration, never during server
render, and unavailable/malformed storage falls back to a usable empty draft.
Drafts remain in the current browser tab; this is not cross-device synchronization.
Skill source is never stored by the composer. Server validation remains authoritative.

Submission resolves commands before uploading attachments. Its stable request
signature includes effective skill IDs/order/refresh/revision along with prompt,
attachments and model scope. Failures retain prompt, selections, and attachments;
acknowledgement clears only the submitted draft. Existing sends read the
server's accepted branch state before resuming generation, so allocated revisions
are never guessed. Completion clears the busy state even when an intermediate
status event was missed. Shared mutation-cache invalidation remains in use.

## Where the code lives

**Code map:** [Skills](../developer/generated/features.md#skills) in the [developer docs](../developer/README.md) lists the modules, tables, routes and files to read first behind this guide.
