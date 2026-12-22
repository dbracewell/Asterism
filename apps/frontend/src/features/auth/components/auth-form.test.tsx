import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { AuthForm, sanitizeRedirectPath } from "./auth-form";

const { installApp, signIn } = vi.hoisted(() => ({
  installApp: vi.fn(),
  signIn: vi.fn(),
}));
vi.mock("@/features/auth/server/actions", () => ({ installApp }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { signIn: { email: signIn } },
}));
beforeEach(() => vi.clearAllMocks());
const fillCredentials = () => {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "person@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "Reachability-321!" },
  });
};
it("focuses setup validation errors, including repeated failures, without losing field values", async () => {
  render(<AuthForm view="install" />);
  fillCredentials();
  const submit = screen.getByRole("button", { name: "Sign up" });
  fireEvent.click(submit);
  const summary = await screen.findByRole("alert");
  expect(summary).toHaveFocus();
  expect(summary).toHaveTextContent("Name and admin passkey required");
  expect(
    screen.getByRole("form", { name: "Administrator setup" }),
  ).toHaveAttribute("aria-describedby", summary.id);
  submit.focus();
  fireEvent.click(submit);
  expect(summary).toHaveFocus();
  expect(screen.getByLabelText("Email")).toHaveValue("person@example.test");
  expect(installApp).not.toHaveBeenCalled();
});
it("associates the passkey label with its own control", async () => {
  render(<AuthForm view="install" />);
  await userEvent.click(
    screen.getByText("Admin passkey", { selector: "label" }),
  );
  expect(screen.getByLabelText("Admin passkey")).toHaveFocus();
  expect(screen.getByLabelText("Name")).not.toHaveFocus();
});
it("focuses a long setup failure and retains editable credentials", async () => {
  installApp.mockResolvedValueOnce({
    ok: false,
    error: "Setup failed: " + "long-message-".repeat(50),
  });
  render(<AuthForm view="install" />);
  fillCredentials();
  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: "Administrator" },
  });
  fireEvent.change(screen.getByLabelText("Admin passkey"), {
    target: { value: "wrong-passkey" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  // The alert takes focus in an effect after it renders, so wait for the
  // focus rather than assert it the moment the alert appears.
  const alert = await screen.findByRole("alert");
  await waitFor(() => expect(alert).toHaveFocus());
  expect(screen.getByRole("alert")).toHaveTextContent("Setup failed:");
  expect(screen.getByLabelText("Admin passkey")).toHaveValue("wrong-passkey");
  expect(screen.getByRole("button", { name: "Sign up" })).toBeEnabled();
});
it("focuses a rejected login without changing authentication behavior", async () => {
  signIn.mockImplementationOnce(
    async (
      _data: unknown,
      callbacks: { onError: (context: { error: { message: string } }) => void },
    ) => callbacks.onError({ error: { message: "Invalid email or password" } }),
  );
  render(<AuthForm view="login" />);
  fillCredentials();
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  // The alert takes focus in an effect after it renders, so wait for the
  // focus rather than assert it the moment the alert appears.
  const alert = await screen.findByRole("alert");
  await waitFor(() => expect(alert).toHaveFocus());
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Invalid email or password",
  );
  expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
});
it("rejects external, protocol-relative, and javascript redirect targets", () => {
  expect(sanitizeRedirectPath("https://evil.example/phish")).toBe("/");
  expect(sanitizeRedirectPath("//evil.example/phish")).toBe("/");
  expect(sanitizeRedirectPath("/\\evil.example/phish")).toBe("/");
  expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/");
  expect(sanitizeRedirectPath("/sign-in?redirect=/")).toBe("/");
  expect(sanitizeRedirectPath("/c/123?tab=files#top")).toBe(
    "/c/123?tab=files#top",
  );
});
it("passes sanitized callbackURL to signIn.email", async () => {
  signIn.mockResolvedValueOnce(undefined);
  render(<AuthForm view="login" referer="https://evil.example/steal" />);
  fillCredentials();
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(signIn).toHaveBeenCalledWith(
    expect.objectContaining({
      callbackURL: "/",
    }),
    expect.any(Object),
  );
});
it("shows the branded wordmark and the first-run steps without adding tab stops", async () => {
  render(<AuthForm view="install" />);
  expect(screen.getByRole("heading", { name: "Asterism" })).toBeVisible();
  expect(screen.getByText("Set up your Asterism instance")).toBeVisible();
  const steps = within(
    screen.getByRole("list", { name: "First-run setup" }),
  ).getAllByRole("listitem");
  expect(steps).toHaveLength(4);
  expect(steps[0]).toHaveAttribute("aria-current", "step");
  expect(steps[0]).toHaveTextContent("Create the administrator account");
  // The walkthrough after the provider step is shown up front (US-102.2).
  expect(steps[2]).toHaveTextContent(
    "Review the remaining settings (optional)",
  );
  expect(steps[2]).toHaveTextContent(
    "Groups and budgets, Tools and search, Image captioning, and 8 more.",
  );
  expect(steps[3]).toHaveTextContent("Start your first chat");
  await userEvent.tab();
  expect(screen.getByLabelText("Name")).toHaveFocus();
});
it("greets returning users without setup steps", async () => {
  render(<AuthForm view="login" />);
  expect(
    screen.getByText("Where will your curiosity lead you today?"),
  ).toBeVisible();
  expect(
    screen.queryByRole("list", { name: "First-run setup" }),
  ).not.toBeInTheDocument();
  await userEvent.tab();
  expect(screen.getByLabelText("Email")).toHaveFocus();
});
it("tells visitors from a class join link how to get an account", () => {
  render(<AuthForm view="login" referer="/classes?join=ABC123" />);
  expect(
    screen.getByText("No account? Ask your educator for an invite link."),
  ).toBeVisible();
});
it.each([
  ["a normal sign-in", "login", undefined],
  ["the classes page without a code", "login", "/classes"],
  ["another page", "login", "/chat/abc?join=ABC123"],
  ["first-run setup", "install", "/classes?join=ABC123"],
] as const)("hides the invite link note for %s", (_name, view, referer) => {
  render(<AuthForm view={view} referer={referer} />);
  expect(screen.queryByText(/No account\?/)).not.toBeInTheDocument();
});
