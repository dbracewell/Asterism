import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clientIpKey,
  createFailureLimiter,
  createRateLimiter,
} from "./rate-limit";

afterEach(() => vi.useRealTimers());

describe("createRateLimiter", () => {
  it("allows up to the limit per key, then resets after the window", () => {
    vi.useFakeTimers();
    const limiter = createRateLimiter({ max: 2, windowMs: 1_000 });
    expect([1, 2, 3].map(() => limiter.attempt("a"))).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.attempt("b")).toBe(true);
    vi.advanceTimersByTime(1_001);
    expect(limiter.attempt("a")).toBe(true);
  });

  it("forgets the oldest key when full of live entries", () => {
    const limiter = createRateLimiter({
      max: 1,
      windowMs: 60_000,
      maxEntries: 2,
    });
    expect(limiter.attempt("a")).toBe(true);
    expect(limiter.attempt("b")).toBe(true);
    // A new key still gets in, and "a" (the oldest) starts over.
    expect(limiter.attempt("c")).toBe(true);
    expect(limiter.attempt("b")).toBe(false);
    expect(limiter.attempt("c")).toBe(false);
    expect(limiter.attempt("a")).toBe(true);
  });

  it("evicts expired entries to admit a new key when full", () => {
    vi.useFakeTimers();
    const limiter = createRateLimiter({
      max: 5,
      windowMs: 1_000,
      maxEntries: 1,
    });
    expect(limiter.attempt("a")).toBe(true);
    vi.advanceTimersByTime(1_001);
    expect(limiter.attempt("b")).toBe(true);
    expect(limiter.attempt("b")).toBe(true);
  });

  it("keys by the first forwarded address", () => {
    expect(clientIpKey("1.2.3.4, 5.6.7.8")).toBe("1.2.3.4");
    expect(clientIpKey(null)).toBe("unknown");
    expect(clientIpKey("x".repeat(65))).toBe("unknown");
  });

  it("keys IPv6 addresses by their /64 network", () => {
    expect(clientIpKey("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(clientIpKey("2001:0db8:0001:0002:ffff:1:2:3")).toBe(
      "2001:db8:1:2::/64",
    );
    expect(clientIpKey("2001:db8::5")).toBe("2001:db8:0:0::/64");
    expect(clientIpKey("[2001:db8:1:2::9]")).toBe("2001:db8:1:2::/64");
    expect(clientIpKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(clientIpKey("::ffff:10.0.0.7")).toBe("10.0.0.7");
    expect(clientIpKey("not:an:address")).toBe("not:an:address");
  });
});

describe("createFailureLimiter", () => {
  const options = { max: 2, windowMs: 1_000, blockMs: 5_000 };

  async function attempt(
    limiter: ReturnType<typeof createFailureLimiter>,
    failed: boolean,
    key = "a",
  ) {
    const started = await limiter.begin(key);
    started?.settle(failed);
    return started !== null;
  }

  it("blocks for the full timeout from the last failure, then starts over", async () => {
    vi.useFakeTimers();
    const limiter = createFailureLimiter(options);
    await attempt(limiter, true);
    vi.advanceTimersByTime(900);
    await attempt(limiter, true);
    expect(await attempt(limiter, false)).toBe(false);
    expect(await attempt(limiter, false, "b")).toBe(true);
    vi.advanceTimersByTime(4_999);
    expect(await attempt(limiter, false)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(await attempt(limiter, true)).toBe(true);
    expect(await attempt(limiter, false)).toBe(true);
  });

  it("ignores successes and failures older than the window", async () => {
    vi.useFakeTimers();
    const limiter = createFailureLimiter(options);
    for (let n = 0; n < 20; n++) {
      expect(await attempt(limiter, false)).toBe(true);
    }
    await attempt(limiter, true);
    vi.advanceTimersByTime(1_000);
    await attempt(limiter, true);
    expect(await attempt(limiter, false)).toBe(true);
  });

  it("holds parallel attempts to the failures left, without refusing good ones", async () => {
    const limiter = createFailureLimiter(options);
    const run = async (failed: boolean) => {
      const started = await limiter.begin("a");
      if (!started) return "blocked";
      await Promise.resolve();
      started.settle(failed);
      return "ran";
    };
    expect(
      await Promise.all(Array.from({ length: 30 }, () => run(false))),
    ).toEqual(Array(30).fill("ran"));
    const guesses = await Promise.all(
      Array.from({ length: 30 }, () => run(true)),
    );
    expect(guesses.filter((result) => result === "ran")).toHaveLength(2);
  });

  it("counts an attempt once, and forgets the oldest key when full", async () => {
    const limiter = createFailureLimiter({ ...options, max: 2, maxEntries: 1 });
    const started = await limiter.begin("a");
    started?.settle(true);
    started?.settle(true);
    expect(await attempt(limiter, true)).toBe(true);
    expect(await attempt(limiter, true)).toBe(false);
    expect(await attempt(limiter, true, "b")).toBe(true);
    expect(await attempt(limiter, true)).toBe(true);
  });
});
