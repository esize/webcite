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

test("the home page's search opens the same palette as the header", async ({ page }) => {
  await page.goto("/");
  await page.locator("main").getByRole("button", { name: "Search the law" }).click();
  const input = page.getByRole("dialog").getByRole("combobox", { name: "Search the law" });
  await input.fill("Harbour");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=Harbour$/);
});
