import { TargetIcon } from "lucide-react";
import {
  daysBetween,
  formatCalendarDate,
  formatRelativeDays,
} from "@/lib/relative-time";
import { isoDate } from "@/features/study/lib/dates";

/** Whole days from `today` to an ISO date (negative when it has passed). */
export function daysUntil(date: string, today: Date = new Date()) {
  return daysBetween(isoDate(today), date);
}

/** The project's learning goal on its overview (US-58.1). */
export function ProjectGoal({
  goal,
  targetDate,
  today,
}: {
  goal: string;
  targetDate: string | null | undefined;
  today?: Date;
}) {
  if (!goal.trim()) return null;
  return (
    <section
      aria-label="Learning goal"
      className="border-border rounded-surface flex min-w-0 items-start gap-3 border p-4"
    >
      <TargetIcon
        className="text-muted-foreground mt-0.5 size-5 shrink-0"
        aria-hidden
      />
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="text-sm font-medium">Learning goal</h2>
        <p className="wrap-anywhere whitespace-pre-wrap">{goal.trim()}</p>
        {targetDate && (
          <p className="text-muted-foreground text-sm">
            Target{" "}
            <time dateTime={targetDate}>{formatCalendarDate(targetDate)}</time>{" "}
            ({formatRelativeDays(daysUntil(targetDate, today))})
          </p>
        )}
      </div>
    </section>
  );
}
