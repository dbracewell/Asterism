"use client";

import { InlineError } from "@/components/inline-error";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatGigabytes } from "@/lib/formatters";
import type { ReactNode } from "react";

/** What the ONNX and local diffusers catalogs have in common. */
export type CatalogModel = {
  id: string;
  name: string;
  description: string;
  license: string;
  license_accepted: boolean;
  plan: { fits: boolean };
  download: {
    status: string;
    bytes_downloaded: number;
    total_bytes: number;
    error?: string | null;
  };
};

/** The model's files are being fetched or checked. */
export const isDownloading = (model: CatalogModel) =>
  model.download.status === "downloading" ||
  model.download.status === "verifying";

/**
 * One catalog model: its badges, description, details, download progress and
 * the actions its state allows (download, cancel, use, remove).
 */
export function ImageModelRow({
  model,
  recommended,
  inUse,
  pending,
  badges,
  details,
  onDownload,
  onCancel,
  onSelect,
  onRemove,
}: {
  model: CatalogModel;
  recommended: boolean;
  inUse: boolean;
  pending: boolean;
  /** Extra badges, such as a license to accept. */
  badges?: ReactNode;
  /** Size, license and fit, and anything else the catalog shows. */
  details: ReactNode;
  onDownload: () => void;
  onCancel: () => void;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const { download } = model;
  const downloading = isDownloading(model);
  const percent = download.total_bytes
    ? Math.min(100, (download.bytes_downloaded / download.total_bytes) * 100)
    : 0;
  return (
    <li aria-label={model.name} className="flex min-w-0 flex-col gap-2 py-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{model.name}</span>
        {recommended && <Badge>Recommended</Badge>}
        {inUse && <Badge variant="secondary">In use</Badge>}
        {badges}
      </div>
      <p className="text-muted-foreground text-sm text-pretty">
        {model.description}
      </p>
      {details}
      {downloading && (
        <div className="flex flex-col gap-1">
          <Progress value={percent} aria-label={`Downloading ${model.name}`} />
          <p className="text-muted-foreground text-xs">
            {download.status === "verifying"
              ? "Checking the files…"
              : `${formatGigabytes(download.bytes_downloaded / 1e9)} of ${formatGigabytes(download.total_bytes / 1e9)}`}
          </p>
        </div>
      )}
      {download.status === "failed" && (
        <InlineError>{download.error ?? "The download failed."}</InlineError>
      )}
      <div className="flex flex-wrap gap-2">
        {downloading ? (
          <Button variant="outline" disabled={pending} onClick={onCancel}>
            Cancel download
          </Button>
        ) : download.status === "ready" ? (
          <>
            {!inUse && (
              <Button disabled={pending || !model.plan.fits} onClick={onSelect}>
                Use this model
              </Button>
            )}
            <Button variant="outline" disabled={pending} onClick={onRemove}>
              Remove files
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            disabled={pending || !model.plan.fits}
            onClick={onDownload}
          >
            {download.status === "failed" ? "Retry download" : "Download"}
          </Button>
        )}
      </div>
    </li>
  );
}

/** Asks before downloading a model whose license limits its use. */
export function LicenseDialog<M extends CatalogModel>({
  model,
  terms,
  onAccept,
  onCancel,
}: {
  model: M | null;
  /** What the license means, after "… is released under the X." */
  terms: string;
  onAccept: (model: M) => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog
      open={model !== null}
      onOpenChange={(open) => !open && onCancel()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Accept the license?</AlertDialogTitle>
          <AlertDialogDescription>
            {model?.name} is released under the {model?.license}
            {terms} Downloading records that you accepted it for this
            installation.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              if (model) onAccept(model);
              onCancel();
            }}
          >
            Accept and download
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
