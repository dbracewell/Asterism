import { APP_LOCALE } from "@/lib/formatters";
/** Display helpers for usage and budgets (US-86.3). */

/** A reset moment (Unix seconds) in the instance usage timezone, named. */
export function formatResetTime(seconds: number, timeZone: string): string {
  return new Intl.DateTimeFormat(APP_LOCALE, {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(seconds * 1000));
}

/** Percent of a budget used, 0–100; null when there is no budget. */
export function budgetPercent(
  used: number,
  budget: number | null | undefined,
): number | null {
  if (budget == null || budget <= 0) return null;
  return Math.min(100, Math.round((used / budget) * 100));
}
