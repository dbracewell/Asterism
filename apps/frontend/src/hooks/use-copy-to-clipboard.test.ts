import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useCopyToClipboard } from "./use-copy-to-clipboard";

const writeText = vi.fn();
Object.defineProperty(navigator, "clipboard", {
  value: { writeText },
  configurable: true,
});

afterEach(() => {
  vi.useRealTimers();
  writeText.mockReset();
});

it("remembers which item was copied, then forgets it", async () => {
  vi.useFakeTimers();
  writeText.mockResolvedValue(undefined);
  const { result } = renderHook(() => useCopyToClipboard(1000));
  await act(() => result.current.copy("link", "invite-1"));
  expect(writeText).toHaveBeenCalledWith("link");
  expect(result.current.copied).toBe("invite-1");
  expect(result.current.failed).toBeNull();
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.copied).toBeNull();
});

it("says when the browser refuses, and can reset", async () => {
  writeText.mockRejectedValue(new Error("denied"));
  const { result } = renderHook(() => useCopyToClipboard());
  await act(() => result.current.copy("link"));
  expect(result.current.failed).toBe("copy");
  expect(result.current.copied).toBeNull();
  act(() => result.current.reset());
  expect(result.current.failed).toBeNull();
});
