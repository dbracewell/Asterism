"use client";

import { QueryError } from "@/components/query-error";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { SettingsSection } from "@/features/settings/ui/settings-section";
import { client } from "@/lib/api";
import type { OnnxModel, OnnxOverview } from "@/lib/client";
import {
  onnxImageCancelDownloadMutation,
  onnxImageDownloadMutation,
  onnxImageOverviewOptions,
  onnxImageOverviewQueryKey,
  onnxImageRemoveMutation,
  onnxImageSelectMutation,
} from "@/lib/client/@tanstack/react-query.gen";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { errorMessage } from "@/lib/utils";
import { formatGigabytes } from "@/lib/formatters";
import { InlineError } from "@/components/inline-error";
import { ImageModelRow, isDownloading, LicenseDialog } from "./image-model-row";

/** The ONNX generator's catalog: CPU models in every build (US-94.4). */
export function OnnxImageModels() {
  const queryClient = useQueryClient();
  const overview = useQuery({
    ...onnxImageOverviewOptions({ client }),
    staleTime: 0,
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.models.some(isDownloading) ? 1500 : false,
  });
  const apply = (data: OnnxOverview) =>
    queryClient.setQueryData(onnxImageOverviewQueryKey({ client }), data);
  const select = useMutation({
    ...onnxImageSelectMutation({ client }),
    onSuccess: apply,
  });
  const download = useMutation({
    ...onnxImageDownloadMutation({ client }),
    onSuccess: apply,
  });
  const cancel = useMutation({
    ...onnxImageCancelDownloadMutation({ client }),
    onSuccess: apply,
  });
  const remove = useMutation({
    ...onnxImageRemoveMutation({ client }),
    onSuccess: apply,
  });
  const [license, setLicense] = useState<OnnxModel | null>(null);

  if (!overview.data)
    return (
      <SettingsSection title="ONNX models">
        {overview.isError ? (
          <QueryError
            query={overview}

            message="The ONNX model list could not be loaded."
          />
        ) : (
          <Spinner />
        )}
      </SettingsSection>
    );

  const { memory_gb, models, recommended_id, settings } = overview.data;
  const failure =
    select.error ?? download.error ?? cancel.error ?? remove.error;
  const pending =
    select.isPending ||
    download.isPending ||
    cancel.isPending ||
    remove.isPending;
  const startDownload = (model: OnnxModel, accept = false) =>
    download.mutate({
      path: { model_id: model.id },
      body: { accept_license: accept },
    });

  return (
    <SettingsSection
      title="ONNX models"
      description="Small, fast models that run on this server's CPU, with no GPU. The first image after a start takes longer while the model loads."
    >
      <dl className="text-sm">
        <dt className="text-muted-foreground">Server memory</dt>
        <dd data-testid="server-memory">{formatGigabytes(memory_gb)}</dd>
      </dl>
      {!recommended_id && (
        <p role="note" className="text-muted-foreground text-sm">
          No ONNX model fits this server&apos;s memory. Use a ComfyUI server
          instead, or add memory.
        </p>
      )}
      {failure && (
        <InlineError>
          {errorMessage(failure, "The ONNX model could not be changed.")}
        </InlineError>
      )}
      <ul aria-label="ONNX models" className="min-w-0 divide-y border-y">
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
                  <Badge variant="outline">License to accept</Badge>
                )
              }
              details={
                <>
                  <p className="text-sm">
                    {formatGigabytes(model.download_gb)} download ·{" "}
                    {formatGigabytes(model.memory_gb)} memory ·{" "}
                    <a
                      href={model.license_url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                    >
                      {model.license}
                    </a>{" "}
                    ·{" "}
                    <span className={model.plan.fits ? "" : "text-destructive"}>
                      {model.plan.detail}
                    </span>
                  </p>
                  {model.attribution && (
                    <p
                      className="text-muted-foreground text-xs"
                      data-testid="attribution"
                    >
                      {model.attribution}
                    </p>
                  )}
                </>
              }
              onDownload={() =>
                model.license_accepted
                  ? startDownload(model)
                  : setLicense(model)
              }
              onCancel={() => cancel.mutate({ path: { model_id: model.id } })}
              onSelect={() => select.mutate({ body: { model_id: model.id } })}
              onRemove={() => remove.mutate({ path: { model_id: model.id } })}
            />
          );
        })}
      </ul>
      <LicenseDialog
        model={license}
        terms=", which limits how it may be used. Read it before you download."
        onAccept={(model) => startDownload(model, true)}
        onCancel={() => setLicense(null)}
      />
    </SettingsSection>
  );
}
