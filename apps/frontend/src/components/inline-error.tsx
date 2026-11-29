import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/** A short error next to the control it concerns, announced when it appears. */
export function InlineError({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p role="alert" className={cn("text-destructive text-sm", className)}>
      {children}
    </p>
  );
}
