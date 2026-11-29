import { daysBetween, formatCalendarDate } from "@/lib/relative-time";
/** A local calendar date as `YYYY-MM-DD`, the wire format for `date` fields. */
export function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Days from `start` through `end` inclusive, for `YYYY-MM-DD` strings; NaN if either is invalid. */
export function daySpan(start: string, end: string) {
  return daysBetween(start, end) + 1;
}

/** A `YYYY-MM-DD` date as a heading, such as "Monday, November 2" (no time-zone shift). */
export function formatDay(value: string) {
  return formatCalendarDate(value, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}
