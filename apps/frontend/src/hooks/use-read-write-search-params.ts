import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";

/**
 * Reads and writes the page's query parameters. Writes use the browser's
 * history API, which Next keeps `useSearchParams` in step with, so changing a
 * parameter needs no server round trip, keeps scroll position and focus, and
 * never remounts the page. `history: "push"` adds a Back-button entry (tabs);
 * the default replaces the current one.
 */
export const useReadWriteSearchParams = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const setSearchParams = useCallback(
    (
      params: Record<string, string | undefined>,
      { history = "replace" }: { history?: "replace" | "push" } = {},
    ) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(params).forEach(([key, value]) => {
        if (value === undefined) next.delete(key);
        else next.set(key, value);
      });
      const search = next.toString();
      const url = search ? `${pathname}?${search}` : pathname;
      if (history === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [pathname, searchParams],
  );

  const getSearchParam = useCallback(
    (param: string) => searchParams.get(param),
    [searchParams],
  );

  const getSearchParams = useCallback(
    (params: string[]) =>
      params.map((param) => searchParams.get(param) ?? undefined),
    [searchParams],
  );

  return { getSearchParam, getSearchParams, setSearchParams };
};
