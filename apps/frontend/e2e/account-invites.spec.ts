import { expect, test, type BrowserContext, type Page } from "./support/test";
import type { Browser } from "@playwright/test";
import { randomInt, randomUUID } from "node:crypto";

// Real auth and backend: new people sign up with an administrator's code.
test.skip(
  process.env.ASTERISM_ISOLATED_E2E !== "true",
  "Use scripts/run-isolated-e2e.mjs for real authentication",
);

const PASSWORD = "Invited-pass-143!";

// The timeout counts by address, so each visitor group gets its own.
const newAddress = () =>
  `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;

function newContext(browser: Browser, address = newAddress()) {
  return browser.newContext({
    baseURL: "http://localhost:3100",
    extraHTTPHeaders: { "x-forwarded-for": address },
  });
}

async function registerAdmin(client: BrowserContext) {
  const query = `?adminKey=${encodeURIComponent(process.env.ADMIN_PASSPHRASE!)}&systemKey=${encodeURIComponent(process.env.SYSTEM_KEY!)}&role=admin`;
  const signup = await client.request.post(`/api/auth/sign-up/email${query}`, {
    data: {
      name: "Invite admin",
      email: `${randomUUID()}@example.test`,
      password: PASSWORD,
    },
  });
  expect(signup.ok()).toBeTruthy();
  const provision = await client.request.post("/api/py/users/", {
    data: {
      user_id: (await signup.json()).user.id,
      system_key: process.env.SYSTEM_KEY,
    },
  });
  expect(provision.ok()).toBeTruthy();
}

async function createCode(admin: Page, label: string, group: string) {
  await admin.goto("/settings?t=admin&setting=user-permissions");
  await admin.getByRole("button", { name: "Invite someone" }).click();
  await admin.getByLabel("Who it's for").fill(label);
  if (group !== "Student") {
    await admin.getByLabel("They join as").click();
    await admin.getByRole("option", { name: group }).click();
  }
  await admin.getByRole("button", { name: "Create invite code" }).click();
  const code = await admin
    .getByRole("textbox", { name: "Invite code" })
    .inputValue();
  expect(code).toMatch(/^([2-9A-HJ-NP-Z]{4}-){3}[2-9A-HJ-NP-Z]{4}$/);
  await admin.getByRole("button", { name: "Done" }).click();
  return code;
}

async function signUp(page: Page, code: string, name = "Someone") {
  await page.getByLabel("Invite code").fill(code);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(`${randomUUID()}@example.test`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

const inviteRow = (admin: Page, label: string) =>
  admin
    .getByRole("list", { name: "Invites" })
    .getByRole("listitem")
    .filter({ hasText: label });

test("a student and an educator sign up with single-use codes", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const contexts = await Promise.all(
    Array.from({ length: 4 }, () => newContext(browser)),
  );
  const [adminContext, educatorContext, studentContext, strangerContext] =
    contexts;
  try {
    const tag = randomUUID().slice(0, 8);
    await registerAdmin(adminContext);
    const admin = await adminContext.newPage();
    const educatorCode = await createCode(admin, `Ed ${tag}`, "Educator");
    const studentCode = await createCode(admin, `Stu ${tag}`, "Student");
    const spareCode = await createCode(admin, `Spare ${tag}`, "Student");

    // From the sign-in page; the educator can run a class straight away.
    const educator = await educatorContext.newPage();
    await educator.goto("/sign-in");
    await educator.getByRole("link", { name: "Create your account" }).click();
    await signUp(educator, educatorCode, `Educator ${tag}`);
    await expect(educator).not.toHaveURL(/sign-(up|in)/);
    await educator.goto("/classes");
    await educator.getByLabel("Class name").fill("Chemistry");
    await educator.getByRole("button", { name: "Create class" }).click();
    await expect(
      educator.getByRole("heading", { name: "Chemistry" }),
    ).toBeVisible();

    const student = await studentContext.newPage();
    await student.goto("/sign-up");
    await signUp(student, studentCode.toLowerCase().replaceAll("-", " "));
    await expect(student).not.toHaveURL(/sign-(up|in)/);
    await student.goto("/classes");
    await expect(
      student.getByRole("button", { name: "Request educator access" }),
    ).toBeVisible();
    await student.goto("/sign-up");
    await expect(student.getByText("You're already signed in.")).toBeVisible();

    // The administrator sees who used which, and withdraws the spare.
    await admin.reload();
    await expect(inviteRow(admin, `Ed ${tag}`)).toContainText(
      `Educator ${tag} joined on`,
    );
    await admin
      .getByRole("button", { name: `Withdraw invite for Spare ${tag}` })
      .click();
    await expect(inviteRow(admin, `Spare ${tag}`)).toContainText("Withdrawn");

    const stranger = await strangerContext.newPage();
    await stranger.goto("/sign-up");
    for (const code of [studentCode, spareCode]) {
      await signUp(stranger, code);
      const error = stranger.getByText(/This invite code can't be used/);
      await expect(error).toBeVisible();
      await expect(error).toBeFocused();
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("10 failed sign-ups block an address, and only that address", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const contexts = await Promise.all(
    Array.from({ length: 3 }, () => newContext(browser)),
  );
  const [adminContext, guesserContext, otherContext] = contexts;
  try {
    await registerAdmin(adminContext);
    const admin = await adminContext.newPage();
    const code = await createCode(admin, "Timeout", "Student");

    const guesser = await guesserContext.newPage();
    await guesser.goto("/sign-up");
    const submit = guesser.getByRole("button", { name: "Create account" });
    for (let attempt = 0; attempt < 10; attempt++) {
      await signUp(guesser, "2222-2222-2222-2222");
      await expect(
        guesser.getByText(/This invite code can't be used/),
      ).toBeVisible();
      await expect(submit).toBeEnabled();
    }
    await signUp(guesser, code);
    await expect(guesser.getByText(/Too many failed sign-ups/)).toBeVisible();

    // The refused attempt left the code unused for someone elsewhere.
    const other = await otherContext.newPage();
    await other.goto("/sign-up");
    await signUp(other, code);
    await expect(other).not.toHaveURL(/sign-(up|in)/);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
