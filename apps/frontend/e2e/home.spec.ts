import { expect, test } from "./support/test";
import { authViewports, exerciseAuth } from "./support/auth-reachability";

test("fresh installation renders administrator setup form", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "ASTERISM" })).toBeVisible();
  await expect(page.getByText("Set up your Asterism instance")).toBeVisible();
  const steps = page.getByRole("list", { name: "First-run setup" });
  await expect(steps.getByRole("listitem")).toHaveCount(4);
  await expect(steps.locator('[aria-current="step"]')).toContainText(
    "Create the administrator account",
  );
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByText("Admin passkey", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign up" })).toBeVisible();
});

// A production build hides a thrown server action message and shows minified
// React error #441 instead (US-139.1). The wrong key creates no account.
test("a wrong admin passkey says so in plain words", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Name").fill("Wrong Key");
  await page.getByLabel("Email").fill("wrong-key@example.test");
  await page.getByLabel("Password").fill("Wrong-Key-Password-1!");
  await page.getByLabel("Admin passkey").fill("not-the-admin-passphrase");
  await page.getByRole("button", { name: "Sign up" }).click();

  await expect(
    page.getByRole("form", { name: "Administrator setup" }).getByRole("alert"),
  ).toHaveText("Invalid admin key");
  await expect(page.getByText(/Minified React error/)).toHaveCount(0);
  await expect(page.getByText("Set up your Asterism instance")).toBeVisible();
});

// These cases run only in the fresh-install dependency project, before any
// account-creating Chromium specs. Failed setup validation creates no users.
test.use({ hasTouch: true });
for (const scenario of authViewports) {
  test(`setup controls, errors and keyboard focus at ${scenario.width}x${scenario.height}, ${(scenario.fontSize / 16) * 100}% text`, async ({
    page,
  }, info) => {
    await exerciseAuth(page, scenario, true, info);
  });
}
