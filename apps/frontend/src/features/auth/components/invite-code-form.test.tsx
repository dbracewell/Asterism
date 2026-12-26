import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { InviteCodeForm } from "./invite-code-form";

const { signUp } = vi.hoisted(() => ({ signUp: vi.fn() }));
vi.mock("@/features/auth/server/actions", () => ({
  signUpWithInviteCode: signUp,
}));

beforeEach(() => signUp.mockReset());

async function fill(code: string) {
  const user = userEvent.setup();
  render(<InviteCodeForm />);
  await user.type(screen.getByLabelText("Invite code"), code);
  await user.type(screen.getByLabelText("Your name"), "Ed");
  await user.type(screen.getByLabelText("Email"), "ed@example.test");
  await user.type(screen.getByLabelText("Password"), "ValidPassword123!");
  await user.click(screen.getByRole("button", { name: "Create account" }));
}

it("catches a mistyped code without sending it", async () => {
  await fill("ABCD-EFGH");
  expect(
    screen.getByText("Enter the 16-character code from your invite"),
  ).toBeVisible();
  expect(signUp).not.toHaveBeenCalled();
});

it("shows and focuses the server's refusal", async () => {
  signUp.mockResolvedValue({ ok: false, error: "Too many failed sign-ups." });
  await fill("abcd efgh jkmn 2345");
  const error = await screen.findByText("Too many failed sign-ups.");
  await waitFor(() => expect(error).toHaveFocus());
});
