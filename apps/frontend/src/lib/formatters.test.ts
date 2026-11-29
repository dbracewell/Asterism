import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatCost,
  formatGigabytes,
  formatList,
  formatNumber,
  formatPercent,
  formatPlural,
  formatPreciseCost,
  formatTokenCount,
  formatTokenFlow,
  truncate,
} from "./formatters";

describe("numbers and counts", () => {
  it("uses en-US separators whatever the browser's locale", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
    expect(formatTokenFlow(1234, 56)).toBe("1,234 in · 56 out");
  });

  it("pluralizes with the formatted count", () => {
    expect(formatPlural(1, "file")).toBe("1 file");
    expect(formatPlural(0, "file")).toBe("0 files");
    expect(formatPlural(1500, "search", "searches")).toBe("1,500 searches");
    expect(formatTokenCount(1)).toBe("1 token");
    expect(formatTokenCount(2048)).toBe("2,048 tokens");
  });

  it("formats a ratio as a whole percent", () => {
    expect(formatPercent(0.634)).toBe("63%");
    expect(formatPercent(1)).toBe("100%");
  });
});

describe("costs", () => {
  it("rounds usage and budget costs to the cent", () => {
    expect(formatCost(null)).toBe("—");
    expect(formatCost(0)).toBe("$0.00");
    expect(formatCost(0.004)).toBe("< $0.01");
    expect(formatCost(1234.5)).toBe("$1,234.50");
  });

  it("gives one run's cost two significant digits under a dollar", () => {
    expect(formatPreciseCost(0)).toBe("$0.00");
    expect(formatPreciseCost(0.004213)).toBe("$0.0042");
    expect(formatPreciseCost(0.5)).toBe("$0.50");
    expect(formatPreciseCost(1.2749)).toBe("$1.27");
    expect(formatPreciseCost(12)).toBe("$12.00");
  });

  it("never shows a tiny cost in exponent form", () => {
    expect(formatPreciseCost(0.00000042)).toBe("$0.00000042");
  });
});

describe("sizes", () => {
  it.each([
    [0, "0 B"],
    [512, "512 B"],
    [2048, "2.0 KB"],
    [5 * 1024 * 1024, "5.0 MB"],
    [3.5 * 1024 ** 3, "3.5 GB"],
  ])("shows %i bytes as %s", (bytes, label) => {
    expect(formatBytes(bytes)).toBe(label);
  });

  it("rounds decimal gigabytes like the model catalogs", () => {
    expect(formatGigabytes(0.84)).toBe("0.8 GB");
    expect(formatGigabytes(12.4)).toBe("12 GB");
  });
});

describe("truncate", () => {
  it("stays within the limit, ellipsis included", () => {
    expect(truncate("short", 10)).toBe("short");
    expect(truncate("exactly ten", 11)).toBe("exactly ten");
    const cut = truncate("a long sentence that keeps going", 10);
    expect(cut).toBe("a long se…");
    expect(cut.length).toBeLessThanOrEqual(10);
  });
});

describe("lists", () => {
  it("joins with and, or or", () => {
    expect(formatList(["A"])).toBe("A");
    expect(formatList(["A", "B", "C"])).toBe("A, B, and C");
    expect(formatList(["A", "B"], "disjunction")).toBe("A or B");
  });
});
