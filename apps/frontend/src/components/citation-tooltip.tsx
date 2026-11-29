import { TooltipContent } from "@/components/ui/tooltip";
import type { ReactNode } from "react";

/** A cited source's tooltip: its name, a quoted excerpt and a details line. */
export function CitationTooltipContent({
  name,
  excerpt,
  details,
}: {
  name: ReactNode;
  excerpt: string | null;
  details: ReactNode;
}) {
  return (
    <TooltipContent
      side="top"
      className="max-w-sm flex-col items-start gap-1 text-left"
    >
      <span className="font-medium [overflow-wrap:anywhere]">{name}</span>
      {excerpt && (
        <span className="[overflow-wrap:anywhere] whitespace-normal opacity-90">
          “{excerpt}”
        </span>
      )}
      <span className="opacity-75">{details}</span>
    </TooltipContent>
  );
}
