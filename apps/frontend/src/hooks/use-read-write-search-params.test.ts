import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useReadWriteSearchParams } from "./use-read-write-search-params";

const nav = vi.hoisted(() => ({ search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const replaceState = vi.spyOn(window.history, "replaceState");
const pushState = vi.spyOn(window.history, "pushState");

beforeEach(() => {
  replaceState.mockClear();
  pushState.mockClear();
});

it("sets and removes parameters, keeping the others", () => {
  nav.search = "tab=admin&section=users";
  const { result } = renderHook(() => useReadWriteSearchParams());
  act(() => result.current.setSearchParams({ section: undefined, page: "2" }));
  expect(replaceState).toHaveBeenCalledWith(
    null,
    "",
    "/settings?tab=admin&page=2",
  );
});

it("writes the bare path when no parameters remain", () => {
  nav.search = "section=users";
  const { result } = renderHook(() => useReadWriteSearchParams());
  act(() => result.current.setSearchParams({ section: undefined }));
  expect(replaceState).toHaveBeenCalledWith(null, "", "/settings");
});

it("adds a Back-button entry when asked", () => {
  nav.search = "";
  const { result } = renderHook(() => useReadWriteSearchParams());
  act(() =>
    result.current.setSearchParams({ tab: "files" }, { history: "push" }),
  );
  expect(pushState).toHaveBeenCalledWith(null, "", "/settings?tab=files");
  expect(replaceState).not.toHaveBeenCalled();
});
