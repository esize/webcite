import { expect, test } from "@playwright/test";

test("home page is marked unofficial and hidden from search engines", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Webcite" })).toBeVisible();
  await expect(page.getByText(/unofficial/i)).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});
