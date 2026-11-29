/**
 * Display formatting for numbers, money, sizes and counts. The UI is English,
 * so everything formats with one locale; a translation changes `APP_LOCALE`.
 */
export const APP_LOCALE = "en-US";

export function prettyText(text: string) {
  return text
    .split(/[_-]+/)
    .map((word) => word[0].toLocaleUpperCase() + word.slice(1))
    .join(" ");
}

const integer = new Intl.NumberFormat(APP_LOCALE);

/** A number with thousands separators: "1,234". */
export function formatNumber(value: number): string {
  return integer.format(value);
}

/** "1 file", "1,234 files"; `plural` defaults to `singular + "s"`. */
export function formatPlural(count: number, singular: string, plural?: string) {
  return `${formatNumber(count)} ${count === 1 ? singular : (plural ?? singular + "s")}`;
}

/** "1,234 tokens". */
export function formatTokenCount(tokens: number): string {
  return formatPlural(tokens, "token");
}

/** Token use as "1,234 in · 56 out". */
export function formatTokenFlow(input: number, output: number): string {
  return `${formatNumber(input)} in · ${formatNumber(output)} out`;
}

const cents = new Intl.NumberFormat(APP_LOCALE, {
  style: "currency",
  currency: "USD",
});

/** Estimated US dollars to the cent; small non-zero amounts read "< $0.01". */
export function formatCost(usd: number | null | undefined): string {
  if (usd == null) return "—";
  if (usd > 0 && usd < 0.01) return "< $0.01";
  return cents.format(usd);
}

// Significant digits never switch to exponent form, as toPrecision does.
const twoDigits = new Intl.NumberFormat(APP_LOCALE, {
  style: "currency",
  currency: "USD",
  minimumSignificantDigits: 2,
  maximumSignificantDigits: 2,
});

/** One run's cost: two significant digits under a dollar ("$0.0042", "$0.50"), cents above. */
export function formatPreciseCost(usd: number): string {
  if (usd === 0) return "$0.00";
  return (usd < 1 ? twoDigits : cents).format(usd);
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];

/** Bytes in binary units with one decimal: "512 B", "2.0 KB", "5.0 MB". */
export function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${bytes} B` : `${value.toFixed(1)} ${BYTE_UNITS[unit]}`;
}

/** A size the backend gives in decimal gigabytes: "0.8 GB", "2.3 GB", "12 GB". */
export function formatGigabytes(gb: number): string {
  return `${gb >= 10 ? Math.round(gb) : Math.round(gb * 10) / 10} GB`;
}

/** A 0–1 ratio as a whole percent: "42%". */
export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

/** `text` cut to at most `max` characters, the ellipsis included. */
export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** "A, B, and C" or, as a disjunction, "A, B, or C". */
export function formatList(
  items: string[],
  type: Intl.ListFormatType = "conjunction",
): string {
  return new Intl.ListFormat(APP_LOCALE, { type }).format(items);
}

/** Text on one line, cut to `max` characters; null when nothing is left. */
export function previewText(
  text: string | null | undefined,
  max: number,
): string | null {
  const line = text?.replace(/\s+/g, " ").trim();
  return line ? truncate(line, max) : null;
}

const utf8 = new TextEncoder();

/** The text's size in UTF-8 bytes, as the backend counts document limits. */
export const utf8Length = (text: string) => utf8.encode(text).length;

/** "1,234 / 65,536 UTF-8 bytes". */
export const formatByteUsage = (used: number, limit: number) =>
  `${formatNumber(used)} / ${formatNumber(limit)} UTF-8 bytes`;
