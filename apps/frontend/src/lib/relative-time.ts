import { APP_LOCALE } from "./formatters";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Validates an IANA time zone, falling back to UTC so a bad stored value never
 * breaks rendering.
 */
export function resolveTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/** The calendar date of `date` in `timeZone` as `YYYY-MM-DD`. */
export function dayInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Whole days from one `YYYY-MM-DD` date to another; NaN if either is invalid. */
export function daysBetween(start: string, end: string): number {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  return Math.round((to - from) / (24 * HOUR));
}

/** Days between the calendar dates of `from` and `to` in `timeZone`. */
export function calendarDayDiff(from: Date, to: Date, timeZone: string) {
  return daysBetween(dayInZone(from, timeZone), dayInZone(to, timeZone));
}

/** "today", "tomorrow", "in 3 days", "yesterday", "4 days ago". */
export function formatRelativeDays(days: number): string {
  return new Intl.RelativeTimeFormat(APP_LOCALE, { numeric: "auto" }).format(
    days,
    "day",
  );
}

/** A wait from now in words: "in 10 minutes", "in 1 day". */
export function formatWait(
  value: number,
  unit: Intl.RelativeTimeFormatUnit,
): string {
  return new Intl.RelativeTimeFormat(APP_LOCALE, { numeric: "always" }).format(
    value,
    unit,
  );
}

// `timeZone` is the person's saved zone (`useTimeZone`); without one, the
// browser's.
const zoneOption = (timeZone: string | null | undefined) =>
  timeZone ? { timeZone: resolveTimeZone(timeZone) } : {};

// Intl throws on an invalid date; one bad timestamp shouldn't break a screen.
const formatIn = (
  timestamp: Date,
  options: Intl.DateTimeFormatOptions,
): string =>
  Number.isNaN(timestamp.getTime())
    ? "unknown date"
    : new Intl.DateTimeFormat(APP_LOCALE, options).format(timestamp);

/** A date such as "Nov 29, 2026". */
export function formatDate(timestamp: Date, timeZone?: string | null): string {
  return formatIn(timestamp, { ...zoneOption(timeZone), dateStyle: "medium" });
}

/** A date and time such as "Nov 29, 2026, 4:05 PM". */
export function formatDateTime(
  timestamp: Date,
  timeZone?: string | null,
): string {
  return formatIn(timestamp, {
    ...zoneOption(timeZone),
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** A time of day such as "4:05 PM". */
export function formatTime(timestamp: Date, timeZone?: string | null): string {
  return formatIn(timestamp, {
    ...zoneOption(timeZone),
    hour: "numeric",
    minute: "2-digit",
  });
}

/** A `YYYY-MM-DD` date (no time, no zone shift) such as "Nov 29, 2026". */
export function formatCalendarDate(
  value: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
): string {
  return formatIn(new Date(`${value}T00:00:00Z`), {
    ...options,
    timeZone: "UTC",
  });
}

/** Unix seconds as a Date. */
export const fromSeconds = (seconds: number) => new Date(seconds * 1000);

/**
 * Short relative label for a past timestamp: "now", "5 minutes ago",
 * "3 hours ago", "yesterday", "4 days ago", then a calendar date. Day
 * boundaries follow the user's time zone, not the browser's.
 */
export function formatRelativeTime(
  timestamp: Date,
  now: Date,
  timeZone: string,
  locale: string = APP_LOCALE,
): string {
  const zone = resolveTimeZone(timeZone);
  const elapsed = Math.max(0, now.getTime() - timestamp.getTime());
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  if (elapsed < 45_000) return relative.format(0, "second");
  if (elapsed < HOUR) {
    return relative.format(
      -Math.max(1, Math.round(elapsed / MINUTE)),
      "minute",
    );
  }
  const days = calendarDayDiff(timestamp, now, zone);
  if (elapsed < 6 * HOUR || days <= 0) {
    return relative.format(-Math.round(elapsed / HOUR), "hour");
  }
  if (days < 7) return relative.format(-days, "day");

  const year = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
  });
  const sameYear = year.format(timestamp) === year.format(now);
  return new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(timestamp);
}

/** Full date and time with zone name, for tooltips. */
export function formatFullTimestamp(
  timestamp: Date,
  timeZone: string,
  locale: string = APP_LOCALE,
): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: resolveTimeZone(timeZone),
    dateStyle: "full",
    timeStyle: "long",
  }).format(timestamp);
}
