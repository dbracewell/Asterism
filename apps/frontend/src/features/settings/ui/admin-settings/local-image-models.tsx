"use client";

import { QueryError } from "@/components/query-error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { SettingsSection } from "@/features/settings/ui/settings-section";
import { client } from "@/lib/api";
import type { LocalModel, LocalOverview } from "@/lib/client";
import {
  localImageCancelDownloadMutation,
  localImageDownloadMutation,
  localImageOverviewOptions,
  localImageOverviewQueryKey,
  localImageRemoveMutation,
  localImageSelectMutation,
} from "@/lib/client/@tanstack/react-query.gen";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { errorMessage } from "@/lib/utils";
import { formatGigabytes } from "@/lib/formatters";
import { InlineError } from "@/components/inline-error";
import { ImageModelRow, isDownloading, LicenseDialog } from "./image-model-row";

const DEVICE_LABELS: Record<string, string> = {
  auto: "Automatic",
  cuda: "NVIDIA GPU (CUDA)",
  mps: "Apple GPU (Metal)",
  cpu: "CPU",
};

/** Hardware, the model catalog and downloads for the local diffusers generator. */
export function LocalImageModels() {
  const queryClient = useQueryClient();
  const overview = useQuery({
    ...localImageOverviewOptions({ client }),
    staleTime: 0,
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.models.some(isDownloading) ? 1500 : false,
  });
  const apply = (data: LocalOverview) =>
    queryClient.setQueryData(localImageOverviewQueryKey({ client }), data);
  const select = useMutation({
    ...localImageSelectMutation({ client }),
    onSuccess: apply,
  });
  const download = useMutation({
    ...localImageDownloadMutation({ client }),
    onSuccess: apply,
  });
  const cancel = useMutation({
    ...localImageCancelDownloadMutation({ client }),
    onSuccess: apply,
  });
  const remove = useMutation({
    ...localImageRemoveMutation({ client }),
    onSuccess: apply,
  });
  const [license, setLicense] = useState<LocalModel | null>(null);

  if (!overview.data)
    return (
      <SettingsSection title="Local models">
        {overview.isError ? (
          <QueryError
            query={overview}

            message="The local model list could not be loaded."
          />
        ) : (
          <Spinner />
        )}
      </SettingsSection>
    );

  const { hardware, models, recommended_id, settings } = overview.data;
  if (!overview.data.installed || !hardware)
    return (
      <SettingsSection title="Local models">
        <Alert>
          <AlertDescription data-testid="local-image-unavailable">
            Local image generation is not available in this image. It is
            included only in the GPU build of Asterism. Use a ComfyUI server
            instead, or build the GPU image.
          </AlertDescription>
        </Alert>
      </SettingsSection>
    );
  const failure =
    select.error ?? download.error ?? cancel.error ?? remove.error;
  const pending =
    select.isPending ||
    download.isPending ||
    cancel.isPending ||
    remove.isPending;
  const startDownload = (model: LocalModel, accept = false) =>
    download.mutate({
      path: { model_id: model.id },
      body: { accept_license: accept },
    });

  return (
    <SettingsSection
      title="Local models"
      description="Models run on this server in a separate worker process. Pick one that fits the hardware; the first image after a start takes longer while the model loads."
    >
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <dl className="text-sm">
          <dt className="text-muted-foreground">Detected hardware</dt>
          <dd data-testid="hardware">
            {hardware.name} · {formatGigabytes(hardware.memory_gb)}
            {hardware.device === "cuda"
              ? " GPU memory"
              : hardware.device === "mps"
                ? " unified memory"
                : " memory"}
          </dd>
        </dl>
        <div className="flex flex-col gap-1">
          <Label htmlFor="local-image-device">Run on</Label>
          <Select
            value={settings.device ?? "auto"}
            disabled={pending}
            onValueChange={(device) =>
              select.mutate({
                body: {
                  model_id: settings.model_id ?? null,
                  device: device as "auto" | "cuda" | "mps" | "cpu",
                },
              })
            }
          >
            <SelectTrigger id="local-image-device" className="min-w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["auto", ...hardware.available].map((device) => (
                <SelectItem key={device} value={device}>
                  {DEVICE_LABELS[device] ?? device}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {!recommended_id && (
        <p role="note" className="text-muted-foreground text-sm">
          No catalog model fits this hardware. Use a ComfyUI server instead, or
          add memory.
        </p>
      )}
      {failure && (
        <InlineError>
          {errorMessage(failure, "The local model could not be changed.")}
        </InlineError>
      )}
      <ul aria-label="Local models" className="min-w-0 divide-y border-y">
        {models.map((model) => {
          const inUse = settings.model_id === model.id;
          return (
            <ImageModelRow
              key={model.id}
              model={model}
              recommended={model.id === recommended_id}
              inUse={inUse}
              pending={pending}
              badges={
                !model.commercial_use && (
                  <Badge variant="outline">Non-commercial</Badge>
                )
              }
              details={
                <p className="text-sm">
                  {formatGigabytes(model.disk_gb)} download · {model.license} ·{" "}
                  <span className={model.plan.fits ? "" : "text-destructive"}>
                    {model.plan.detail}
                  </span>
                </p>
              }
              onDownload={() =>
                model.license_accepted
                  ? startDownload(model)
                  : setLicense(model)
              }
              onCancel={() => cancel.mutate({ path: { model_id: model.id } })}
              onSelect={() =>
                select.mutate({
                  body: {
                    model_id: model.id,
                    device: settings.device ?? "auto",
                  },
                })
              }
              onRemove={() => remove.mutate({ path: { model_id: model.id } })}
            />
          );
        })}
      </ul>
      <LicenseDialog
        model={license}
        terms=". It may not be used commercially."
        onAccept={(model) => startDownload(model, true)}
        onCancel={() => setLicense(null)}
      />
    </SettingsSection>
  );
}
