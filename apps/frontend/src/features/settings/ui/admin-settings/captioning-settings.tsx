"use client";

import { FormSkeleton } from "@/components/loading-skeletons";
import { Button } from "@/components/ui/button";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  SettingsPane,
  SettingsSection,
} from "@/features/settings/ui/settings-section";
import { useSetupDraft } from "@/features/setup/setup-draft";
import { client } from "@/lib/api";
import {
  appCaptioningGetOptions,
  appCaptioningProviderModelsGetOptions,
  appCaptioningUpdateMutation,
  appCaptionModelCancelMutation,
  appCaptionModelDownloadMutation,
  appCaptionModelStatusOptions,
  appImageSearchStatusOptions,
  appKnowledgeEmbeddingStatusOptions,
} from "@/lib/client/@tanstack/react-query.gen";
import { useMutation, useQuery } from "@tanstack/react-query";
import { TriangleAlertIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { errorMessage } from "@/lib/utils";
import { formatBytes } from "@/lib/formatters";

const MODES: { mode: string; label: string; description?: string }[] = [
  {
    mode: "disabled",
    label: "Disabled",
    description: "No captions, so search can't find images.",
  },
  { mode: "provider", label: "Configured vision provider" },
  { mode: "local", label: "Local SmolVLM2 (CPU)" },
];

/** "3 images have no caption…", with how many are waiting for one. */
export function uncaptionedSummary(count: number, waiting: number): string {
  const images =
    count === 1 ? "1 image has no caption" : `${count} images have no caption`;
  const queued =
    waiting === 0
      ? ""
      : waiting === count
        ? count === 1
          ? " It is waiting for one."
          : " They are all waiting for one."
        : ` ${waiting} of them ${waiting === 1 ? "is" : "are"} waiting for one.`;
  return `${images}, so search can't find ${count === 1 ? "it" : "them"}.${queued}`;
}

function CaptioningSettingsPane() {
  const modeId = useId();
  const configuration = useQuery(appCaptioningGetOptions({ client }));
  const visionModelsQuery = useQuery(
    appCaptioningProviderModelsGetOptions({ client }),
  );
  const modelStatus = useQuery({
    ...appCaptionModelStatusOptions({ client }),
    refetchInterval: (query) =>
      ["downloading", "verifying"].includes(query.state.data?.status ?? "")
        ? 1000
        : false,
  });
  const embeddingStatus = useQuery({
    ...appKnowledgeEmbeddingStatusOptions({ client }),
    refetchInterval: (query) =>
      ["downloading", "verifying"].includes(query.state.data?.status ?? "")
        ? 1000
        : false,
  });
  // ADR-0079: images are found only by their caption.
  const imageSearch = useQuery(appImageSearchStatusOptions({ client }));
  const update = useMutation(appCaptioningUpdateMutation({ client }));
  const download = useMutation(appCaptionModelDownloadMutation({ client }));
  const cancel = useMutation(appCaptionModelCancelMutation({ client }));

  const visionModels = visionModelsQuery.data ?? [];
  const current = configuration.data;

  const [draftMode, setDraftMode] = useState<string>("disabled");
  useEffect(() => {
    if (current) setDraftMode(current.mode);
  }, [current]);

  const localStatus = modelStatus.data;
  const updateError = update.error;
  const updateErrorMessage = errorMessage(
    updateError,
    "The captioning configuration could not be saved.",
  );

  // Other modes save as they are chosen; only "provider" waits for a model.
  useSetupDraft({
    dirty: !!current && draftMode !== current.mode,
    save: () =>
      Promise.reject(new Error("Choose a vision model to caption with.")),
    blocked: "Choose a vision model for captioning, or choose another mode.",
  });

  if (configuration.isLoading)
    return <FormSkeleton label="Loading knowledge processing settings…" />;
  if (configuration.isError || !current) {
    return (
      <p role="alert">Knowledge processing settings could not be loaded.</p>
    );
  }

  return (
    <SettingsPane
      title="Knowledge processing"
      description="Image captioning is one part of the platform-wide knowledge-processing policy. Changing its mode or provider creates replacement knowledge generations for eligible files; current ready generations remain searchable until each replacement succeeds."
    >
      <SettingsSection title="Knowledge embeddings">
        <p className="text-sm">
          Model status:{" "}
          <strong>{embeddingStatus.data?.status ?? "unknown"}</strong>
          {embeddingStatus.data?.total_bytes
            ? ` (${formatBytes(embeddingStatus.data.bytes_downloaded ?? 0)} of ${formatBytes(embeddingStatus.data.total_bytes)})`
            : ""}
        </p>
        {embeddingStatus.data?.error ? (
          <p role="alert" className="text-destructive text-sm">
            {embeddingStatus.data.error}
          </p>
        ) : embeddingStatus.data?.status === "ready" ? (
          <p className="text-muted-foreground text-sm">
            The multilingual embedding model is ready for file processing.
          </p>
        ) : (
          <p className="text-muted-foreground text-sm">
            Asterism downloads the multilingual embedding model automatically.
            Files uploaded while it is preparing remain queued and are processed
            when it is ready.
          </p>
        )}
      </SettingsSection>

      <SettingsSection title="Image captioning">
        <div
          role="note"
          className="text-foreground rounded-surface border-primary/40 bg-primary/10 flex items-start gap-2 border p-3 text-sm"
        >
          <TriangleAlertIcon
            aria-hidden="true"
            className="text-primary mt-0.5 size-4 shrink-0"
          />
          <p>
            Search finds images only by their caption. With captioning off,
            images are stored and can be attached to chats, but search
            won&apos;t find them.
          </p>
        </div>
        {!!imageSearch.data?.uncaptioned_images && (
          <p role="status" className="text-sm">
            {uncaptionedSummary(
              imageSearch.data.uncaptioned_images,
              imageSearch.data.waiting_for_caption,
            )}
          </p>
        )}
        <FieldSet className="gap-2" disabled={update.isPending}>
          <FieldLegend>Mode</FieldLegend>
          <RadioGroup
            value={draftMode}
            disabled={update.isPending}
            onValueChange={(mode) => {
              setDraftMode(mode);
              if (mode !== "provider") {
                update.mutate({
                  body: {
                    mode: mode as "disabled" | "local",
                    provider_model_id: null,
                  },
                });
              }
            }}
          >
            {MODES.map(({ mode, label, description }) => (
              <div className="flex items-start gap-2" key={mode}>
                <RadioGroupItem
                  id={`${modeId}-${mode}`}
                  value={mode}
                  className="mt-0.5"
                  aria-describedby={
                    description ? `${modeId}-${mode}-description` : undefined
                  }
                />
                <div className="grid gap-0.5">
                  <Label
                    htmlFor={`${modeId}-${mode}`}
                    className="cursor-pointer font-normal"
                  >
                    {label}
                  </Label>
                  {description && (
                    <p
                      id={`${modeId}-${mode}-description`}
                      className="text-muted-foreground text-xs"
                    >
                      {description}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </RadioGroup>
        </FieldSet>

        {draftMode === "provider" && (
          <div className="space-y-2">
            <div
              role="note"
              className="text-foreground rounded-surface border-primary/40 bg-primary/10 flex items-start gap-2 border p-3 text-sm"
            >
              <TriangleAlertIcon
                aria-hidden="true"
                className="text-primary mt-0.5 size-4 shrink-0"
              />
              <p>
                Selecting a provider sends source images to that provider for
                caption generation. Save only if this external processing is
                appropriate for your files.
              </p>
            </div>
            <Label htmlFor="caption-provider-model">Vision model</Label>
            <Select
              value={current.provider_model_id ?? ""}
              onValueChange={(value) => {
                update.mutate({
                  body: {
                    mode: "provider",
                    provider_model_id: value,
                  },
                });
              }}
            >
              <SelectTrigger
                id="caption-provider-model"
                className="w-full md:w-lg"
              >
                <SelectValue placeholder="Select a discovered vision model" />
              </SelectTrigger>
              <SelectContent>
                {visionModels.map((model) => (
                  <SelectItem key={model.id} value={model.id}>
                    {model.provider_name} — {model.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {visionModels.length === 0 && (
              <p role="alert" className="text-destructive text-sm">
                No active discovered vision-capable models are available.
              </p>
            )}
          </div>
        )}

        {draftMode === "local" && (
          <div className="space-y-2">
            <p className="text-sm">
              Model status: <strong>{localStatus?.status ?? "unknown"}</strong>
              {localStatus?.total_bytes
                ? ` (${formatBytes(localStatus.bytes_downloaded ?? 0)} of ${formatBytes(localStatus.total_bytes)})`
                : ""}
            </p>
            {localStatus?.error && (
              <p role="alert" className="text-destructive text-sm">
                {localStatus.error}
              </p>
            )}
            {localStatus?.status === "downloading" ||
            localStatus?.status === "verifying" ? (
              <Button
                variant="outline"
                onClick={() => cancel.mutate({})}
                disabled={cancel.isPending}
              >
                Cancel download
              </Button>
            ) : localStatus?.status !== "ready" ? (
              <Button
                onClick={() => download.mutate({})}
                disabled={download.isPending}
              >
                Download model
              </Button>
            ) : (
              <p className="text-muted-foreground text-sm">
                The verified local model is ready. CPU inference is bounded to
                one concurrent caption by default.
              </p>
            )}
          </div>
        )}

        {update.isError && (
          <p role="alert" className="text-destructive text-sm">
            {updateErrorMessage}
          </p>
        )}
      </SettingsSection>
    </SettingsPane>
  );
}

export function CaptioningSettings() {
  return <CaptioningSettingsPane />;
}
