"use client";

import { useEffect, useRef, useState } from "react";

/** A form's error summary, focused whenever an error is shown or repeats. */
export function useFormError() {
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // After the summary renders; a new error isn't in the page before that.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const showError = (message: string) => {
    setError(message);
    // The same message again doesn't rerender, so focus what is there.
    errorRef.current?.focus();
  };
  return { error, errorRef, showError, clearError: () => setError(null) };
}
