import { expect, test } from "@playwright/test";
import { signInAs } from "./auth";

test("signed-out visitors only see the login page", async ({ page, request }) => {
  for (const path of ["/", "/search?q=harbour", "/threads/1", "/saved", "/browse", "/people"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login/);
  }
  await expect(page.getByRole("button", { name: "Sign in with Discord" })).toBeVisible();
  await expect(page.getByText("Sample Harbour Act")).toHaveCount(0);

  const attachment = await request.get("/attachments/1", { maxRedirects: 0 });
  expect([307, 404]).toContain(attachment.status());
});

test("an invalid session cookie does not give access", async ({ page, context }) => {
  await context.addCookies([
    { name: "better-auth.session_token", value: "forged.c2lnbmF0dXJl", domain: "127.0.0.1", path: "/" },
  ]);
  await page.goto("/threads/1");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText("Sample Harbour Act")).toHaveCount(0);
});

test("someone who lost their role is refused", async ({ page, context }) => {
  await signInAs(context, "former");
  await page.goto("/threads/1");
  await expect(page).toHaveURL(/\/login\?reason=denied/);
  await expect(page.getByText("You don't have access")).toBeVisible();
});

test("readers see their name and can sign out", async ({ page, context, isMobile }) => {
  test.skip(isMobile, "Signing out ends the test person's sessions, so it runs once");
  await signInAs(context, "leaver");
  await page.goto("/");
  await page.getByRole("button", { name: "Account: Test leaver" }).click();
  await expect(page.getByRole("menu").getByText("Test leaver")).toBeVisible();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/threads/1");
  await expect(page).toHaveURL(/\/login/);
});
