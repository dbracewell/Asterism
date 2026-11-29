# Backend flows

The three call paths that touch the most code: one chat turn, a file upload
through to search, and a sub-agent call. Each is drawn at the level of
functions, then the steps are listed with links to the code. Read the flow
before changing any function on it. The rules each flow enforces, and why, are
in the architecture guides linked under each heading.

Paths in the diagrams are relative to `apps/backend/asterism/domains/`.

## A chat turn

Sending a message and generating the reply are separate. A REST call stores the
message; the browser's WebSocket then starts the turn and receives the stream.
See [Chat and WebSocket](../architecture/chat-and-websocket.md) and
[Agent runtime](../architecture/agent-runtime.md).

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant R as chat/routes/messages.py
  participant S as chat/sending.py
  participant W as chat/router.py
  participant C as ChatController
  participant J as ChatJob
  participant O as ChatOrchestrator
  participant A as Agent
  participant L as LLMClient
  participant T as tool_registry
  participant Q as chat stream queue

  B->>R: POST /chat/{chat_id}/message
  R->>S: send_message()
  S->>S: check receipt, lock chat, resolve_send_files()
  S->>S: persist_user_send(), one commit
  R-->>B: accepted chat and message
  B->>W: WebSocket /chat/stream/{chat_id}?token=...
  W->>W: verify_jwks_token, admit_controller
  W->>C: ChatController.run()
  C->>Q: subscribe
  C->>J: start(resume_pending_turn())
  J->>O: resume_pending_turn()
  O->>O: run_agent()
  O->>A: prepare_execution()
  A->>A: record chat_executions row, commit
  O->>A: prepare_execution_scope()
  O->>A: run(messages)
  loop each step, up to max_steps
    A->>L: chat(messages, tools)
    L-->>A: LLMEvent stream
    A-->>O: DELTA events
    O->>Q: packets
    Q-->>C: packets
    C-->>B: send_json
    opt the model called tools
      A->>O: approval request when needed
      O-->>B: tool_permission_request
      B->>C: tool_approval
      C->>O: resolve_tool_approval()
      A->>T: invoke_tool() for each call, in parallel
      T-->>A: tool results
    end
    A-->>O: COMPLETE for the step
    O->>O: _record_step() saves an assistant message
  end
  O->>Q: COMPLETE
  Q-->>B: COMPLETE
```

1. **Send.** [`send_message`](../../apps/backend/asterism/domains/chat/routes/messages.py)
   (`POST /chat/{chat_id}/message`) calls the service of the same name in
   [`sending.py`](../../apps/backend/asterism/domains/chat/sending.py). It
   returns the stored result for a repeated request id, locks the chat, and
   checks the model revision, branch tip and that no turn is pending.
   [`resolve_send_files`](../../apps/backend/asterism/domains/chat/sending.py)
   merges attached and draft files, and
   [`persist_user_send`](../../apps/backend/asterism/domains/chat/sending.py)
   writes the budget check, file bindings, the pending user message, the
   receipt and the consumed draft in one commit. Nothing is generated yet.
2. **Connect.** [`chat`](../../apps/backend/asterism/domains/chat/router.py),
   the WebSocket route, checks the token from the query string, admits the
   connection through
   [`ChatJobManager.admit_controller`](../../apps/backend/asterism/domains/chat/jobs.py)
   (which enforces per-user and global limits), builds an `Agent`, and gets the
   chat's [`ChatJob`](../../apps/backend/asterism/domains/chat/jobs.py) with
   `get_or_create`. [`ChatController.run`](../../apps/backend/asterism/domains/chat/controller.py)
   subscribes to the chat's outbound queue, starts its heartbeat, status and
   send loops, and starts the pending turn.
3. **Prepare.** [`ChatOrchestrator.run_agent`](../../apps/backend/asterism/domains/chat/orchestrator.py)
   finds the pending message. [`Agent.prepare_execution`](../../apps/backend/asterism/domains/agent/agent.py)
   calls [`prepare_execution`](../../apps/backend/asterism/domains/chat/execution.py),
   which builds the prompt snapshot and provenance and records them as a
   `chat_executions` row before the model is called; a resumed turn reuses
   that record. [`Agent.prepare_execution_scope`](../../apps/backend/asterism/domains/agent/agent.py)
   resolves the tools and calls
   [`resolve_execution_scope`](../../apps/backend/asterism/domains/agent/execution_scope.py),
   which returns the [`ExecutionScope`](../../apps/backend/asterism/domains/agent/execution_scope.py):
   the files, sub-agents and internal tools this turn may use.
4. **Run.** [`Agent.run`](../../apps/backend/asterism/domains/agent/agent.py)
   is an async generator. Each step calls
   [`LLMClient.chat`](../../apps/backend/asterism/domains/llm/client.py), whose
   [`StreamHandler.process`](../../apps/backend/asterism/domains/llm/client.py)
   turns provider chunks into events. Tools are offered only while another step
   remains, so the last step must answer in text, and the loop ends at the
   first step with no tool calls.
5. **Tools.** `Agent` extends [`ToolDispatch`](../../apps/backend/asterism/domains/agent/tool_dispatch.py).
   [`ToolDispatch._step_tools`](../../apps/backend/asterism/domains/agent/tool_dispatch.py)
   asks the approval policy; for the main agent that's
   [`InteractiveApprovalPolicy`](../../apps/backend/asterism/domains/agent/approval.py),
   which sends `tool_permission_request` and waits up to 60 seconds before
   denying. [`ToolDispatch._run_tools`](../../apps/backend/asterism/domains/agent/tool_dispatch.py)
   then runs the accepted calls in parallel through
   [`ToolRegistry.invoke_tool`](../../apps/backend/asterism/domains/tools/registry.py).
6. **Stream and save.** The orchestrator inherits from
   [`ReplyRecorder`](../../apps/backend/asterism/domains/chat/reply_recording.py),
   which inherits from [`TurnStream`](../../apps/backend/asterism/domains/chat/turn_stream.py).
   [`TurnStream._emit`](../../apps/backend/asterism/domains/chat/turn_stream.py)
   puts each packet on the chat's queue, which fans it out to every open tab;
   [`ChatController._message_queue_processing_loop`](../../apps/backend/asterism/domains/chat/controller.py)
   sends it. On each step's `COMPLETE`,
   [`ReplyRecorder._record_step`](../../apps/backend/asterism/domains/chat/reply_recording.py)
   saves an assistant message.
7. **Cancel.** A `cancel` packet reaches
   [`ChatController._accept_commands_loop`](../../apps/backend/asterism/domains/chat/controller.py),
   which calls [`ChatJob.cancel`](../../apps/backend/asterism/domains/chat/jobs.py).
   [`ReplyRecorder.cancel_active_generation`](../../apps/backend/asterism/domains/chat/reply_recording.py)
   saves what was generated as cancelled and closes the turn.

## A file upload, through to search

Upload stores the bytes and the row, then queues ingestion. Conversion to text
happens inside the ingestion job, not during the upload. See
[File knowledge processing](../architecture/file-knowledge-processing.md) and
[Knowledge retrieval](../architecture/knowledge-retrieval.md).

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant FR as files/router.py
  participant FS as files/service.py
  participant ST as FileStore
  participant KA as knowledge/artifacts.py
  participant JM as JobManager
  participant IN as knowledge/ingestion.py
  participant P as files/processor.py
  participant CW as convert_worker.py
  participant E as embedding_provider
  participant V as vector_store

  B->>FR: POST /files/
  FR->>FS: upload_files()
  FS->>FS: size budget, sha256, detect type, thumbnail
  FS->>ST: save_off_loop()
  FS->>KA: ensure_artifact(), pending rows
  FS->>FS: commit
  FS->>KA: start_ingestion()
  KA->>JM: enqueue("ingestion-{artifact_id}", ingest)
  FR-->>B: the file rows
  JM->>IN: ingest()
  IN->>IN: ingest_file(), mark running
  IN->>P: read_source(), ensure_file_processed()
  P->>CW: convert_file() in a subprocess, with a timeout
  CW-->>P: text
  P->>P: content_cache and content_status, commit
  IN->>IN: chunk_text()
  IN->>E: embed_passage(chunks)
  IN->>V: delete_file_generation(), add(chunks)
  IN->>IN: promote the artifact, mark ready
  opt an image
    IN->>JM: enqueue("caption-{artifact_id}", caption)
  end
```

1. **Upload.** [`upload_files`](../../apps/backend/asterism/domains/files/router.py)
   calls [`upload_files`](../../apps/backend/asterism/domains/files/service.py),
   which enforces one size budget across the request, hashes each file with
   [`sha256_bytes`](../../apps/backend/asterism/common/hashing.py) (reusing a
   row whose name and content already match), classifies it, makes a thumbnail
   for an image, saves the bytes with
   [`save_off_loop`](../../apps/backend/asterism/domains/files/store.py) and
   adds a `user_files` row. [`ensure_artifact`](../../apps/backend/asterism/domains/knowledge/artifacts.py)
   creates a pending knowledge artifact for the next generation. If anything
   fails, the transaction rolls back and the saved bytes are deleted. Only
   after the commit does it call
   [`start_ingestion`](../../apps/backend/asterism/domains/knowledge/artifacts.py).
2. **Queue.** [`start_file_ingestion_job`](../../apps/backend/asterism/domains/knowledge/runtime.py)
   returns without queueing while the embedding model is still downloading;
   pending artifacts resume when it's ready. Otherwise it enqueues a job keyed
   by artifact on the knowledge
   [`JobManager`](../../apps/backend/asterism/common/job_queue.py), which runs
   at most `MAX_CONCURRENT_KNOWLEDGE_JOBS` at once and ignores a key already
   queued.
3. **Convert.** [`ingest_file`](../../apps/backend/asterism/domains/knowledge/ingestion.py)
   reads the source through [`FileSourceReader.read_source`](../../apps/backend/asterism/domains/files/sources.py),
   which calls [`ensure_file_processed`](../../apps/backend/asterism/domains/files/processor.py).
   [`MarkItDownFileProcessor.ensure_processed`](../../apps/backend/asterism/domains/files/processor.py)
   re-verifies the hash, then reads plain text directly or calls
   [`convert_file`](../../apps/backend/asterism/domains/files/conversion.py),
   which runs [`convert_worker.py`](../../apps/backend/asterism/domains/files/convert_worker.py)
   in its own process and kills it on timeout. The text is cached on the row.
4. **Embed and store.** [`chunk_text`](../../apps/backend/asterism/domains/knowledge/ingestion.py)
   cuts fixed-size overlapping chunks,
   [`embed_file`](../../apps/backend/asterism/domains/knowledge/ingestion.py)
   embeds them, and the vectors replace that generation's in the vector store.
   If the file was cancelled meanwhile, its vectors are deleted instead. The
   artifact is then marked current and searchable, and older generations are
   pruned. An image gets a caption job, which embeds the caption as one chunk.
5. **Search.** In a chat, [`create_retrieval_service`](../../apps/backend/asterism/domains/chat/retrieval.py)
   gives the agent a [`RetrievalService`](../../apps/backend/asterism/domains/retrieval/service.py)
   bound to the turn's file scope. [`RetrievalService.search`](../../apps/backend/asterism/domains/retrieval/service.py)
   re-reads the live scope before and after the vector search, drops any match
   whose owner or generation no longer fits, and gives each result a
   [`citation_token`](../../apps/backend/asterism/domains/retrieval/citations.py).
6. **Cancel.** [`cancel_file_knowledge_processing`](../../apps/backend/asterism/domains/files/knowledge_processing.py)
   calls [`cancel_processing`](../../apps/backend/asterism/domains/knowledge/artifacts.py),
   which cancels and awaits the ingestion and caption jobs and marks the
   artifact cancelled.

## A sub-agent call

The main agent delegates by calling the internal `sub_agent` tool. Whether that
tool is offered, and to which sub-agents, is derived on the server from the
live project or General chat selections. See
[Agent runtime](../architecture/agent-runtime.md) and
[Tool authorization](../architecture/tool-authorization.md).

```mermaid
sequenceDiagram
  autonumber
  participant P as parent Agent
  participant TP as chat/tool_policy.py
  participant D as ToolDispatch
  participant TR as tool_registry
  participant SA as tools/builtin/sub_agent.py
  participant DL as chat/delegation.py
  participant ES as ExecutionScope
  participant CH as child Agent
  participant O as ChatOrchestrator
  participant AS as agent/service.py

  P->>TP: resolve_effective_tools()
  TP->>DL: resolve_delegation_scope()
  TP-->>P: tools include sub_agent when a target is eligible
  P->>D: model calls sub_agent(agent_id, prompt)
  D->>TR: invoke_tool()
  TR->>TP: require_internal_tool(), live scope check
  TR->>SA: sub_agent(ctx)
  SA->>SA: cycle and depth checks
  SA->>DL: require_delegation_target()
  SA->>ES: narrow_for_sub_agent()
  SA->>CH: Agent(profile, fixed model, AllowlistApprovalPolicy)
  SA->>CH: run(parent context and prompt)
  loop child events
    CH-->>SA: events
    SA-->>D: SubAgentEventEnvelope
    D-->>O: SUB_AGENT event
    O-->>O: DelegationCollector.observe(), _emit_sub_agent()
  end
  SA->>AS: create_sub_agent_trace()
  SA-->>P: the child's answer as the tool result
```

1. **Offer.** [`resolve_effective_tools`](../../apps/backend/asterism/domains/chat/tool_policy.py)
   returns no tools at all unless the model supports them. It adds `sub_agent`
   only when the admin has the tool on and an eligible target other than the
   caller exists. [`resolve_delegation_scope`](../../apps/backend/asterism/domains/chat/delegation.py)
   reads the targets: the project's selected sub-agents, or the user's General
   chat set from [`read_general_set`](../../apps/backend/asterism/domains/agent/general_sub_agents.py).
   [`eligible_delegation_targets`](../../apps/backend/asterism/domains/chat/delegation.py)
   leaves out revoked definitions and ones whose model is unavailable.
2. **Authorize.** When the model calls the tool,
   [`ToolRegistry.invoke_tool`](../../apps/backend/asterism/domains/tools/registry.py)
   runs [`require_internal_tool`](../../apps/backend/asterism/domains/chat/tool_policy.py),
   which re-checks the live scope's revision and target. The tool itself,
   [`sub_agent`](../../apps/backend/asterism/domains/tools/builtin/sub_agent.py),
   refuses a cycle and a call deeper than the depth limit (`max_sub_agent_depth`
   in `core/config.py`, 3 by default), then
   [`require_delegation_target`](../../apps/backend/asterism/domains/chat/delegation.py)
   checks the target is still selected, still a sub-agent, unchanged, and that
   its fixed model is available.
3. **Narrow.** [`ExecutionScope.narrow_for_sub_agent`](../../apps/backend/asterism/domains/agent/execution_scope.py)
   gives the child the same file scope and no more internal tools, and removes
   the child from its own targets.
   [`Agent.prepare_execution_scope`](../../apps/backend/asterism/domains/agent/agent.py)
   rejects any child scope that is wider or in a different project.
4. **Run.** The child is a new `Agent` on its definition's fixed model, with
   [`AllowlistApprovalPolicy`](../../apps/backend/asterism/domains/agent/approval.py):
   it runs its own assigned tools without asking. Its input is a bounded
   block of the parent's recent context plus the prompt. Authorization is
   re-checked while it runs, so revoking the sub-agent stops it.
5. **Stream.** Child events are wrapped in a
   [`SubAgentEventEnvelope`](../../apps/backend/asterism/domains/agent/schemas.py)
   and reach the orchestrator as `SUB_AGENT` events.
   [`DelegationCollector.observe`](../../apps/backend/asterism/domains/chat/delegations.py)
   collects them for the saved reply, and
   [`TurnStream._emit_sub_agent`](../../apps/backend/asterism/domains/chat/turn_stream.py)
   streams them to the browser.
6. **Record.** [`create_sub_agent_trace`](../../apps/backend/asterism/domains/agent/service.py)
   writes a `sub_agent_traces` row with digests, steps, tokens, time, depth
   and the delegation scope.

A sub-agent with assigned skills also gets the internal `load_skill` tool,
when the admin Skills policy is on; it loads one of its own skills with
[`load_assigned_skill`](../../apps/backend/asterism/domains/skills/loading.py).
