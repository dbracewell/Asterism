"use client";

import { Button } from "@/components/ui/button";
import { OctagonXIcon } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

/**
 * What an error boundary shows (US-139.3). A production build replaces a
 * Server Component error's message with generic text and a digest, so people
 * see a plain explanation and the digest as a reference an administrator can
 * find in the server log. The real message shows only in development.
 */
export function ErrorScreen({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest =
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string"
      ? error.digest
      : undefined;
  const development = process.env.NODE_ENV === "development";
  useEffect(() => {
    if (development) console.error(error);
    else if (digest) console.error(`Page error, reference ${digest}`);
  }, [development, digest, error]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center p-4">
      <div className="bg-card border-destructive rounded-surface shadow-raised mx-auto flex w-full max-w-xl flex-col gap-3 border-2 p-10 text-center">
        <h2 className="text-destructive flex items-center justify-center gap-3 text-xl font-bold">
          <OctagonXIcon aria-hidden="true" /> Something went wrong
        </h2>
        <p className="text-sm">
          This page couldn&apos;t load. Try again, or go back to Asterism.
        </p>
        {development && error instanceof Error && error.message && (
          <p className="text-muted-foreground font-mono text-xs wrap-anywhere">
            {error.message}
          </p>
        )}
        {digest && (
          <p className="text-muted-foreground text-xs">
            If it keeps happening, give your administrator this reference:{" "}
            <code className="font-mono">{digest}</code>
          </p>
        )}
        <div className="mt-2 flex items-center justify-center gap-2">
          <Button size="lg" variant="ghost" onClick={() => retry()}>
            Try again
          </Button>
          <Button variant="destructive" size="lg" asChild>
            <Link href="/">Go to App</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
