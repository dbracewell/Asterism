"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The last page for `total` items, at least 1. */
export const lastPageOf = (total: number, pageSize: number) =>
  Math.max(1, Math.ceil(total / pageSize));

/**
 * Moves back when the current page no longer exists, such as after deleting
 * the last item on the last page. Pass the list's total once it has loaded.
 * Setting state during render is how React adjusts state to new data.
 */
export function useClampedPage(
  page: number,
  total: number | undefined,
  pageSize: number,
  setPage: (page: number) => void,
) {
  if (total == null) return;
  const lastPage = lastPageOf(total, pageSize);
  if (page > lastPage) setPage(lastPage);
}

/**
 * Previous, "Page N of M" and Next for a paged list. When everything fits on
 * one page it shows only the `summary`, or nothing. With a `label` it is its own landmark (`nav`); without
 * one it is a group to place inside another.
 */
export function Pager({
  page,
  total,
  pageSize,
  onPageChange,
  noun,
  previousLabel = `Previous ${noun}`,
  nextLabel = `Next ${noun}`,
  label,
  summary,
  busy = false,
  className,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  /** Named on the buttons: "Previous notes", "Next notes". */
  noun: string;
  /** Button text when it isn't "Previous …"/"Next …", such as "Newer attempts". */
  previousLabel?: string;
  nextLabel?: string;
  /** The landmark's name, such as "Note pages". */
  label?: string;
  /** Shown after the page number: "Page 1 of 3 · 52 users". */
  summary?: string;
  /** Disables both buttons, such as while the next page loads. */
  busy?: boolean;
  className?: string;
}) {
  const lastPage = lastPageOf(total, pageSize);
  if (lastPage <= 1)
    return summary ? (
      <p className={cn("text-muted-foreground text-sm", className)}>
        {summary}
      </p>
    ) : null;
  const Wrapper = label ? "nav" : "div";
  return (
    <Wrapper
      aria-label={label}
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy || page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        {previousLabel}
      </Button>
      <span className="text-muted-foreground text-sm">
        Page {Math.min(page, lastPage)} of {lastPage}
        {summary && ` · ${summary}`}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy || page >= lastPage}
        onClick={() => onPageChange(page + 1)}
      >
        {nextLabel}
      </Button>
    </Wrapper>
  );
}
