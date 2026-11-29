import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { InlineError } from "./inline-error";
import { QueryError } from "./query-error";

it("takes a query and retries it", async () => {
  const refetch = vi.fn();
  render(
    <QueryError
      message="Could not load notes."
      query={{ error: { detail: "Server busy" }, refetch, isFetching: false }}
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Could not load notes.Server busy",
  );
  await userEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(refetch).toHaveBeenCalledOnce();
});

it("shows Retrying while the query fetches again", () => {
  render(
    <QueryError
      message="Could not load notes."
      query={{ error: new Error("x"), refetch: () => {}, isFetching: true }}
    />,
  );
  expect(screen.getByRole("button", { name: "Retrying…" })).toBeDisabled();
});

it("still takes an explicit retry for several queries", async () => {
  const retry = vi.fn();
  render(
    <QueryError
      message="Could not load the comparison."
      error={null}
      retry={retry}
      isRetrying={false}
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Check your connection, then retry.",
  );
  await userEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("announces an inline error", () => {
  render(<InlineError className="text-xs">Name is required.</InlineError>);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("Name is required.");
  expect(alert).toHaveClass("text-destructive", "text-xs");
  expect(alert).not.toHaveClass("text-sm");
});
