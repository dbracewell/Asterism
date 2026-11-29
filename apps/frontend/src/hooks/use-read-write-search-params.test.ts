import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useReadWriteSearchParams } from "./use-read-write-search-params";

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  search: "",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  nav.replace.mockClear();
});

it("sets and removes parameters, keeping the others", () => {
  nav.search = "tab=admin&section=users";
  const { result } = renderHook(() => useReadWriteSearchParams());
  act(() => result.current.setSearchParams({ section: undefined, page: "2" }));
  expect(nav.replace).toHaveBeenCalledWith("/settings?tab=admin&page=2");
});

it("writes the bare path when no parameters remain", () => {
  nav.search = "section=users";
  const { result } = renderHook(() => useReadWriteSearchParams());
  act(() => result.current.setSearchParams({ section: undefined }));
  expect(nav.replace).toHaveBeenCalledWith("/settings");
});
