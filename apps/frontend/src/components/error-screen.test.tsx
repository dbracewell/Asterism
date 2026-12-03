import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import GlobalError from "@/app/global-error";
import { ErrorScreen } from "./error-screen";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

// What a production build hands the boundary for a Server Component error.
const serverError = Object.assign(
  new Error(
    "An error occurred in the Server Components render. The specific message is omitted in production builds to avoid leaking sensitive details.",
  ),
  { digest: "1234567890" },
);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("shows a plain message and the reference in production, never the generic text", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const retry = vi.fn();
  render(<ErrorScreen error={serverError} retry={retry} />);

  expect(
    screen.getByRole("heading", { name: "Something went wrong" }),
  ).toBeVisible();
  expect(screen.getByText("1234567890")).toBeVisible();
  expect(document.body).not.toHaveTextContent("Server Components render");
  expect(log).toHaveBeenCalledWith("Page error, reference 1234567890");
  expect(log.mock.calls.flat().join(" ")).not.toMatch(/Server Components/);
  expect(screen.getByRole("link", { name: "Go to App" })).toHaveAttribute(
    "href",
    "/",
  );
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("shows the real message in development", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(
    <ErrorScreen error={new Error("Backend unreachable")} retry={vi.fn()} />,
  );
  expect(screen.getByText("Backend unreachable")).toBeVisible();
});

it("handles a thrown value that isn't an Error", () => {
  vi.stubEnv("NODE_ENV", "production");
  render(<ErrorScreen error="plain string" retry={vi.fn()} />);
  expect(
    screen.getByRole("heading", { name: "Something went wrong" }),
  ).toBeVisible();
  expect(document.body).not.toHaveTextContent("plain string");
});

it("renders its own document for a root layout error", () => {
  vi.stubEnv("NODE_ENV", "production");
  const markup = renderToStaticMarkup(
    <GlobalError error={serverError} retry={vi.fn()} />,
  );
  expect(markup).toMatch(/^<html lang="en-US"/);
  expect(markup).toContain("<body");
  expect(markup).toContain("Something went wrong");
  expect(markup).toContain("1234567890");
  expect(markup).not.toContain("Server Components render");
});
