import { expect, test } from "./support/test";

// US-139.3: a Server Component error in a production build shows a plain
// message and a reference, never Next's generic text or the real message.
// React logs minified error 441 to the console for this deliberate failure;
// the page text is checked here instead.
test.use({ errorTextExpected: true });

test("a failing page shows a plain message and a reference", async ({
  page,
}) => {
  await page.goto("/e2e/server-error");

  await expect(
    page.getByRole("heading", { name: "Something went wrong" }),
  ).toBeVisible();
  const reference = page.locator("code");
  await expect(reference).toHaveText(/^\S+$/);
  await expect(page.locator("body")).not.toContainText("private detail");
  await expect(page.locator("body")).not.toContainText(
    "Server Components render",
  );
  await expect(page.locator("body")).not.toContainText("Minified React error");
  await expect(page.getByRole("link", { name: "Go to App" })).toHaveAttribute(
    "href",
    "/",
  );
});
