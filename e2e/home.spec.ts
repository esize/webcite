import { expect, test } from "@playwright/test";
import { signInAs } from "./auth";

test.beforeEach(async ({ context }) => {
  await signInAs(context, "reader");
});

test("home page is marked unofficial and hidden from search engines", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Webcite", level: 1 })).toBeVisible();
  await expect(page.locator("main").getByText(/unofficial/i)).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});
