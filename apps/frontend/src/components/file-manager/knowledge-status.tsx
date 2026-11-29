"use client";

import { Badge } from "@/components/ui/badge";
import { QueryError } from "@/components/query-error";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { client } from "@/lib/api";
import {
  fileKnowledgeCancelMutation,
  fileKnowledgeGetStatusOptions,
  fileKnowledgeRegenerateMutation,
} from "@/lib/client/@tanstack/react-query.gen";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { FileKnowledgeArtifact, FileProjectSummary } from "@/lib/client";
import { extractionStatus, hasActiveExtraction } from "@/lib/knowledge";
import { CircleStop, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { projectHref } from "@/features/projects/routes";

type BadgeVariant = "secondary" | "destructive" | "outline";

const variantFor = (status: string): BadgeVariant => {
  if (status === "failed") return "destructive";
  if (status === "ready") return "secondary";
  return "outline";
};

const POLL_INTERVAL_MS = 2000;

export function KnowledgeStatus({
  filename,
  projects,
  initialData,
  canRegenerate = true,
}: {
  filename: string;
  projects: FileProjectSummary[];
  initialData?: FileKnowledgeArtifact | null;
  canRegenerate?: boolean;
}) {
  const { data, error, isFetching, refetch } = useQuery({
    ...fileKnowledgeGetStatusOptions({ client, path: { filename } }),
    initialData: initialData ?? undefined,
    staleTime: initialData && !hasActiveExtraction(initialData) ? 30_000 : 0,
    // No push channel exists; poll only while work is in flight.
    refetchInterval: (query) =>
      hasActiveExtraction(query.state.data) ? POLL_INTERVAL_MS : false,
  });
  const regenerate = useMutation({
    ...fileKnowledgeRegenerateMutation({ client }),
    onSuccess: () => {
      void refetch();
    },
    onError: () => toast.error("Unable to regenerate embedding and caption."),
  });
  const cancel = useMutation({
    ...fileKnowledgeCancelMutation({ client }),
    onError: () => toast.error("Unable to cancel processing."),
  });
  const embeddingStatus = extractionStatus(data?.extractions, "embedding");
  const captionStatus = extractionStatus(data?.extractions, "captioning");
  const active = hasActiveExtraction(data);
  const busy = regenerate.isPending || active;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs [&_[data-slot=badge]]:max-w-full [&_[data-slot=badge]]:[overflow-wrap:anywhere] [&_[data-slot=badge]]:whitespace-normal">
      {error && (
        <QueryError
          error={error}
          message="Unable to load file processing status."
          retry={refetch}
          isRetrying={isFetching}
        />
      )}
      {!data && !error && <span role="status">Loading processing status…</span>}
      {data && (
        <>
          <Badge variant={variantFor(embeddingStatus)}>
            Embedding: {embeddingStatus}
          </Badge>
          <Badge variant={variantFor(captionStatus)}>
            Caption: {captionStatus}
          </Badge>
          {canRegenerate && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Regenerate embedding and caption"
                  onClick={() => regenerate.mutate({ path: { filename } })}
                  disabled={busy || !!error}
                >
                  <RotateCcw />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Regenerate embedding and caption</TooltipContent>
            </Tooltip>
          )}
          {canRegenerate && active && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Cancel processing"
                  onClick={() => cancel.mutate({ path: { filename } })}
                  disabled={cancel.isPending || !!error}
                >
                  <CircleStop />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Cancel processing</TooltipContent>
            </Tooltip>
          )}
        </>
      )}
      {projects.map((project) => (
        <Badge variant="outline" key={project.id} asChild>
          <Link href={projectHref(project.id)}>{project.name}</Link>
        </Badge>
      ))}
    </div>
  );
}
