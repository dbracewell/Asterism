"use client";

import { ErrorScreen } from "@/components/error-screen";
import { APP_LOCALE } from "@/lib/formatters";
import "./globals.css";

/**
 * Replaces the root layout when it fails (US-139.3), so it brings its own
 * document. The theme comes from the root layout, so this uses the default
 * colors in globals.css.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang={APP_LOCALE} className="h-full antialiased">
      <body className="flex h-screen w-full flex-col">
        <title>Something went wrong · Asterism</title>
        <ErrorScreen error={error} retry={retry} />
      </body>
    </html>
  );
}
