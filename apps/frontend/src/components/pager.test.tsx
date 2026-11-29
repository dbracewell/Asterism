import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { lastPageOf, Pager, useClampedPage } from "./pager";

it("pages forward and back, naming the buttons and the landmark", async () => {
  const onPageChange = vi.fn();
  render(
    <Pager
      page={2}
      total={45}
      pageSize={20}
      onPageChange={onPageChange}
      noun="notes"
      label="Note pages"
    />,
  );
  const nav = screen.getByRole("navigation", { name: "Note pages" });
  expect(nav).toHaveTextContent("Page 2 of 3");
  await userEvent.click(screen.getByRole("button", { name: "Previous notes" }));
  await userEvent.click(screen.getByRole("button", { name: "Next notes" }));
  expect(onPageChange.mock.calls).toEqual([[1], [3]]);
});

it("disables the ends and both buttons while busy", () => {
  const { rerender } = render(
    <Pager
      page={1}
      total={45}
      pageSize={20}
      onPageChange={() => {}}
      noun="x"
    />,
  );
  expect(screen.getByRole("button", { name: "Previous x" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next x" })).toBeEnabled();
  rerender(
    <Pager
      page={3}
      total={45}
      pageSize={20}
      onPageChange={() => {}}
      noun="x"
    />,
  );
  expect(screen.getByRole("button", { name: "Next x" })).toBeDisabled();
  rerender(
    <Pager
      page={2}
      total={45}
      pageSize={20}
      onPageChange={() => {}}
      noun="x"
      busy
    />,
  );
  expect(screen.getByRole("button", { name: "Previous x" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next x" })).toBeDisabled();
});

it("shows only the summary, or nothing, when one page holds everything", () => {
  const { container, rerender } = render(
    <Pager page={1} total={4} pageSize={20} onPageChange={() => {}} noun="x" />,
  );
  expect(container).toBeEmptyDOMElement();
  rerender(
    <Pager
      page={1}
      total={4}
      pageSize={20}
      onPageChange={() => {}}
      noun="users"
      summary="4 users"
    />,
  );
  expect(screen.getByText("4 users")).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("uses custom button text", () => {
  render(
    <Pager
      page={2}
      total={45}
      pageSize={20}
      onPageChange={() => {}}
      noun="attempts"
      previousLabel="Newer attempts"
      nextLabel="Older attempts"
    />,
  );
  expect(screen.getByRole("button", { name: "Newer attempts" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Older attempts" })).toBeEnabled();
});

it("moves back to the last page that still exists", () => {
  expect(lastPageOf(0, 20)).toBe(1);
  expect(lastPageOf(41, 20)).toBe(3);
  const setPage = vi.fn();
  renderHook(() => useClampedPage(3, 40, 20, setPage));
  expect(setPage).toHaveBeenCalledWith(2);
  setPage.mockClear();
  renderHook(() => useClampedPage(3, undefined, 20, setPage));
  renderHook(() => useClampedPage(2, 40, 20, setPage));
  expect(setPage).not.toHaveBeenCalled();
});
