"use client";

import { useEffect, useState } from "react";

/**
 * Copies text and remembers, for `resetMs`, which item was copied (`copied`)
 * or which copy the browser refused (`failed`), so a button can say so. `key`
 * tells several copy buttons apart.
 */
export function useCopyToClipboard(resetMs = 2000) {
  const [state, setState] = useState<{ key: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(null), resetMs);
    return () => clearTimeout(timer);
  }, [state, resetMs]);
  const copy = async (text: string, key = "copy") => {
    try {
      await navigator.clipboard.writeText(text);
      setState({ key, ok: true });
    } catch {
      setState({ key, ok: false });
    }
  };
  return {
    copy,
    copied: state?.ok ? state.key : null,
    failed: state && !state.ok ? state.key : null,
    reset: () => setState(null),
  };
}
