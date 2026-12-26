import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { AccountInvites } from "./account-invites";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  revoke: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ client: {} }));
vi.mock("@/lib/client/@tanstack/react-query.gen", () => ({
  accountInviteGetManyOptions: (options: { query: unknown }) => ({
    queryKey: ["invites", options.query],
    queryFn: () => mocks.list(options.query),
  }),
  accountInviteCreateMutation: () => ({ mutationFn: mocks.create }),
  accountInviteRevokeMutation: () => ({ mutationFn: mocks.revoke }),
}));

const invite = (label: string, status: string, group = "student") => ({
  id: label,
  label,
  group,
  status,
  expires_at: 1_800_000_000,
  created_at: 1_798_000_000,
  redeemed_at: status === "used" ? 1_799_000_000 : null,
  redeemed_name: status === "used" ? "Priya Patel" : null,
});

function setup(items: ReturnType<typeof invite>[] = []) {
  mocks.list.mockResolvedValue({
    items,
    total: items.length,
    page: 1,
    page_size: 20,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AccountInvites />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

beforeEach(() => vi.clearAllMocks());

it("creates a student invite by default and shows its code once", async () => {
  mocks.create.mockResolvedValue({
    id: "1",
    label: "Priya",
    group: "student",
    code: "ABCD-EFGH-JKMN-2345",
    expires_at: 1_800_000_000,
  });
  const user = setup();
  await user.click(screen.getByRole("button", { name: "Invite someone" }));
  await user.click(screen.getByRole("button", { name: "Create invite code" }));
  expect(screen.getByText("Enter who the invite is for.")).toBeVisible();
  expect(mocks.create).not.toHaveBeenCalled();

  await user.type(screen.getByLabelText("Who it's for"), " Priya ");
  await user.click(screen.getByRole("button", { name: "Create invite code" }));
  expect(await screen.findByLabelText("Invite code")).toHaveValue(
    "ABCD-EFGH-JKMN-2345",
  );
  expect(mocks.create.mock.calls[0]?.[0]).toEqual({
    body: { label: "Priya", group: "student" },
  });
  await user.click(screen.getByRole("button", { name: "Copy code" }));
  expect(await navigator.clipboard.readText()).toBe("ABCD-EFGH-JKMN-2345");

  await user.click(screen.getByRole("button", { name: "Done" }));
  await user.click(screen.getByRole("button", { name: "Invite someone" }));
  expect(screen.getByLabelText("Who it's for")).toHaveValue("");
  expect(screen.queryByLabelText("Invite code")).toBeNull();
});

it("shows each invite's group and state, and withdraws only open ones", async () => {
  mocks.revoke.mockResolvedValue(undefined);
  const user = setup([
    invite("Ann", "unused", "educator"),
    invite("Bo", "used"),
    invite("Cy", "expired"),
    invite("Di", "revoked"),
    invite("Ed", "inactive"),
  ]);
  const rows = await screen.findAllByRole("listitem");
  const text = rows.map((row) => row.textContent);
  expect(text[0]).toMatch(/AnnEducatorNot used yetExpires/);
  expect(text[1]).toMatch(/BoStudentUsedPriya Patel joined on/);
  expect(text[2]).toMatch(/Expired/);
  expect(text[3]).toMatch(/Withdrawn/);
  expect(text[4]).toMatch(/no longer an active administrator/);
  expect(rows.map((row) => within(row).queryByRole("button") !== null)).toEqual(
    [true, false, false, false, true],
  );
  await user.click(
    screen.getByRole("button", { name: "Withdraw invite for Ann" }),
  );
  expect(mocks.revoke.mock.calls[0]?.[0]).toEqual({
    path: { invite_id: "Ann" },
  });
});
