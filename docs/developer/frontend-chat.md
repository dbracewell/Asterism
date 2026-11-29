# The chat screen

How the chat screen sends a message, receives the streamed reply and keeps its
cached data in step. Read this before changing the composer, the transcript or
the chat connection. The backend side of the same turn is in
[backend flows](backend-flows.md#a-chat-turn), and the packets and their rules
are in [Chat and WebSocket](../architecture/chat-and-websocket.md).

Paths below are relative to `apps/frontend/src/`.

## The component tree

```mermaid
flowchart TD
  page["ChatSessionPage<br/>server component: checks the id, gets the JWT"] --> session["ChatSession<br/>queries, send mutation, stream hook"]
  session --> canvas["CanvasProvider / CanvasLayout"]
  canvas --> transcript["ChatTranscript"]
  canvas --> input["ChatInput"]
  transcript --> item["MessageItem (saved messages)"]
  transcript --> streaming["MessageItem (incomingMessage, while streaming)"]
  transcript --> subagents["SubAgentActivityPanel"]
  item --> timeline["AgentTimeline"]
  item --> approvals["ToolApprovalCards"]
  item --> body["MessageBody → MarkdownViewer"]
```

- [`ChatSessionPage`](../../apps/frontend/src/app/(main)/c/[chatId]/page.tsx)
  is a server component. It checks that the id is a UUID, gets the backend
  JWT on the server and renders `ChatSession` with it.
- [`ChatSession`](../../apps/frontend/src/features/chat/components/chat-session.tsx)
  loads the chat with `chatSessionGetOneOptions`, plus the file scope, the
  models and image availability, owns the send mutation, and holds the stream
  hook.
- [`ChatTranscript`](../../apps/frontend/src/features/chat/components/chat-transcript.tsx)
  renders the saved messages, then the message being streamed and the
  sub-agent panel. [`MessageItem`](../../apps/frontend/src/features/chat/components/message/message-item.tsx)
  renders one message: its step timeline, any tool approval cards and its
  body.

## Sending and streaming

The socket is opened once, when the screen loads, and stays open. Sending is a
REST call; the reply arrives on the socket.

```mermaid
sequenceDiagram
  autonumber
  participant U as Person
  participant CI as ChatInput
  participant CS as ChatSession
  participant MC as mutation cache
  participant API as backend REST
  participant ST as useChatStream
  participant WS as useChatWebSocket
  participant SK as backend WebSocket
  participant QC as query cache

  CS->>WS: open on load, with the page's JWT
  WS->>SK: ws /api/py/chat/stream/{chatId}?token=...
  U->>CI: types and sends
  CI->>CI: submitPrompt(), request id per draft
  CI->>CS: addUserMessage()
  CS->>API: chatMessageSendMutation, request_id, expected_model_revision
  API-->>CS: accepted chat and message
  MC->>QC: invalidate MESSAGE_SEND_INVALIDATES
  CS->>ST: resume()
  ST->>QC: fetchQuery(chatSessionGetOneOptions)
  ST->>WS: send resume
  WS->>SK: resume
  loop the turn
    SK-->>WS: start, delta, tool_call, sub_agent, ...
    WS->>WS: AgentEventSchema.safeParse(), applyDelta()
    WS->>ST: onStreamUpdate() at most every 50 ms
    ST->>CS: incomingMessage
    opt a tool needs approval
      SK-->>WS: tool_permission_request
      U->>CS: approve or deny on the card
      CS->>SK: tool_approval
    end
  end
  SK-->>WS: complete, with last_messages
  WS->>ST: onStreamComplete()
  ST->>QC: setQueryData with last_messages, invalidate the chat
```

1. **Send.** [`submitPrompt`](../../apps/frontend/src/features/chat/components/chat-input.tsx)
   makes a request id with `crypto.randomUUID()` and keeps it for the same
   draft, so retrying a send can't create a second message. `ChatSession`'s
   `addUserMessage` calls the `chatMessageSendMutation` with the request id,
   the model revision it expects and the parent message. There is no
   optimistic message: the transcript shows the stored one.
2. **Refresh.** The mutation's `meta.invalidates` lists
   [`MESSAGE_SEND_INVALIDATES`](../../apps/frontend/src/features/chat/lib/send-invalidation.ts),
   and the shared [`handleMutationSuccess`](../../apps/frontend/src/lib/mutation-cache.ts)
   invalidates those queries after the send succeeds. Don't add your own
   invalidation in `onSuccess`.
3. **Start the turn.** [`useChatStream`](../../apps/frontend/src/features/chat/hooks/use-chat-stream.ts)'s
   `resume` refetches the chat and sends a `resume` packet on the open socket,
   which starts the pending turn on the server.
4. **Receive.** [`useChatWebSocket`](../../apps/frontend/src/features/chat/hooks/use-chat-websocket.tsx)
   connects to the URL from
   [`chatWebSocketUrl`](../../apps/frontend/src/lib/backend-url.ts), with the
   token in the query string. It reconnects with a fresh token from
   [`backendToken`](../../apps/frontend/src/lib/backend-token.ts), and sends a
   `ping` every 30 seconds. Each packet is checked against
   [`AgentEventSchema`](../../apps/frontend/src/features/chat/schemas.ts);
   unknown ones are dropped. Text deltas carry a sequence number, and
   [`applyDelta`](../../apps/frontend/src/features/chat/lib/text-stream.ts)
   asks the server to `resync` when one is missing. Updates are batched to
   at most one every 50 ms.
5. **Approve and cancel.** A `tool_permission_request` adds a card in
   [`ToolApprovalCards`](../../apps/frontend/src/features/chat/components/tool-approval-cards.tsx);
   the person's decision is sent once as `tool_approval`. The stop button
   sends `cancel`; regenerate and compact send `regenerate` and `compact`.
6. **Finish.** On `complete`, `useChatStream` clears the streamed message,
   splices the saved `last_messages` into the cached chat, and invalidates it
   so the transcript matches the database.

Sub-agent packets are merged into the sub-agent activity list by
[`updateSubAgentActivities`](../../apps/frontend/src/features/chat/types.ts)
and drawn by
[`SubAgentActivityPanel`](../../apps/frontend/src/features/chat/components/sub-agent-activity.tsx).
A message's own steps (thinking and tool calls) are drawn by
[`AgentTimeline`](../../apps/frontend/src/features/chat/components/agent-timeline.tsx).

## Files to read first

1. [`app/(main)/c/[chatId]/page.tsx`](../../apps/frontend/src/app/(main)/c/[chatId]/page.tsx)
2. [`features/chat/components/chat-session.tsx`](../../apps/frontend/src/features/chat/components/chat-session.tsx)
3. [`features/chat/hooks/use-chat-stream.ts`](../../apps/frontend/src/features/chat/hooks/use-chat-stream.ts)
4. [`features/chat/hooks/use-chat-websocket.tsx`](../../apps/frontend/src/features/chat/hooks/use-chat-websocket.tsx),
   with [`lib/text-stream.ts`](../../apps/frontend/src/features/chat/lib/text-stream.ts)
   and [`schemas.ts`](../../apps/frontend/src/features/chat/schemas.ts)
5. [`features/chat/lib/send-invalidation.ts`](../../apps/frontend/src/features/chat/lib/send-invalidation.ts)
   and [`lib/mutation-cache.ts`](../../apps/frontend/src/lib/mutation-cache.ts)
6. [`features/chat/components/chat-input.tsx`](../../apps/frontend/src/features/chat/components/chat-input.tsx)
7. [`features/chat/components/chat-transcript.tsx`](../../apps/frontend/src/features/chat/components/chat-transcript.tsx)
   and [`message/message-item.tsx`](../../apps/frontend/src/features/chat/components/message/message-item.tsx)

The [chat feature page](generated/frontend/chat.md) lists every file and the
backend operations the screen calls.
