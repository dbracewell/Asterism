import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { KnowledgeStatus } from "./knowledge-status";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { FileKnowledgeArtifact } from "@/lib/client";

const mockGetStatus = vi.fn();
const mockCancel = vi.fn();

vi.mock("@/lib/client/@tanstack/react-query.gen", () => ({
  fileKnowledgeGetStatusOptions: () => ({
    queryKey: ["file-knowledge", "test.png"],
    queryFn: mockGetStatus,
  }),
  fileKnowledgeRegenerateMutation: () => ({
    mutationFn: vi.fn(),
  }),
  fileKnowledgeCancelMutation: () => ({
    mutationFn: mockCancel,
  }),
}));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false },
  },
});

describe("KnowledgeStatus", () => {
  it("renders immediately with provided initialData without query fetch", () => {
    const initialData: FileKnowledgeArtifact = {
      id: "art-1",
      file_id: "file-1",
      generation: 1,
      processing_profile_generation: 1,
      status: "ready",
      is_current: true,
      chunk_count: 5,
      extractions: {
        embedding: {
          kind: "embedding",
          status: "ready",
          payload: { text_ready: true },
        },
        captioning: {
          kind: "captioning",
          status: "ready",
          payload: { text: "A diagram" },
        },
      },
      created_at: 100,
      updated_at: 100,
    };

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <KnowledgeStatus
            filename="test.png"
            projects={[]}
            initialData={initialData}
          />
        </TooltipProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText("Embedding: ready")).toBeInTheDocument();
    expect(screen.getByText("Caption: ready")).toBeInTheDocument();
    expect(mockGetStatus).not.toHaveBeenCalled();
  });

  const artifact = (status: "running" | "ready"): FileKnowledgeArtifact => ({
    id: "art-2",
    file_id: "file-2",
    generation: 1,
    processing_profile_generation: 1,
    status,
    is_current: status === "ready",
    chunk_count: 0,
    extractions: {
      embedding: { kind: "embedding", status, payload: {} },
    },
    created_at: 100,
    updated_at: 100,
  });

  const renderStatus = (data: FileKnowledgeArtifact, canRegenerate = true) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <KnowledgeStatus
            filename="test.png"
            projects={[]}
            initialData={data}
            canRegenerate={canRegenerate}
          />
        </TooltipProvider>
      </QueryClientProvider>,
    );

  it("offers cancel while processing runs and sends it for the file", async () => {
    mockGetStatus.mockResolvedValue(artifact("running"));
    mockCancel.mockResolvedValue(artifact("ready"));
    renderStatus(artifact("running"));

    fireEvent.click(screen.getByRole("button", { name: "Cancel processing" }));

    await vi.waitFor(() => expect(mockCancel).toHaveBeenCalled());
    expect(mockCancel.mock.calls[0][0]).toEqual({
      path: { filename: "test.png" },
    });
  });

  it("offers no cancel once processing is done", () => {
    mockGetStatus.mockResolvedValue(artifact("ready"));
    renderStatus(artifact("ready"));
    expect(
      screen.queryByRole("button", { name: "Cancel processing" }),
    ).not.toBeInTheDocument();
  });

  it("offers no cancel when the file's actions are turned off", () => {
    mockGetStatus.mockResolvedValue(artifact("running"));
    renderStatus(artifact("running"), false);
    expect(
      screen.queryByRole("button", { name: "Cancel processing" }),
    ).not.toBeInTheDocument();
  });
});
