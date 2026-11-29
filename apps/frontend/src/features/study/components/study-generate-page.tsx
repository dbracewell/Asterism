"use client";

import { InlineError } from "@/components/inline-error";
import { PageHeader, PageLayout } from "@/components/page-layout";
import { projectHref } from "@/features/projects/routes";
import { errorDetail } from "@/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";
import { PendingStatus } from "./pending-status";

/**
 * A page that generates a study draft from the project's files: back link,
 * heading, the form, progress, the failure and the result. The page owns
 * its request and what the result is.
 */
export function StudyGeneratePage({
  projectId,
  title,
  description,
  form,
  pending,
  pendingMessage,
  error,
  errorMessage,
  result,
}: {
  projectId: string;
  title: string;
  description: string;
  form: ReactNode;
  pending: boolean;
  pendingMessage: string;
  error: unknown;
  /** Shown when the error carries no detail of its own. */
  errorMessage: string;
  /** The draft or result; hidden while a new one is being made. */
  result: ReactNode;
}) {
  return (
    <PageLayout>
      <Link
        href={projectHref(projectId, "study")}
        className="text-muted-foreground text-sm hover:underline"
      >
        Back to project
      </Link>
      <PageHeader title={title} description={description} />
      {form}
      {pending && <PendingStatus>{pendingMessage}</PendingStatus>}
      {!!error && <InlineError>{errorDetail(error, errorMessage)}</InlineError>}
      {!pending && result}
    </PageLayout>
  );
}
