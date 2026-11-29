import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useIsMobile } from "./use-mobile";

afterEach(() => vi.unstubAllGlobals());

it("follows the mobile media query", () => {
  let matches = true;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      return matches;
    },
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  }));
  const { result, unmount } = renderHook(() => useIsMobile());
  expect(result.current).toBe(true);
  matches = false;
  act(() => listeners.forEach((notify) => notify()));
  expect(result.current).toBe(false);
  unmount();
  expect(listeners.size).toBe(0);
});
