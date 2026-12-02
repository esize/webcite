import { expect, test } from "@playwright/test";
import { signInAs } from "./auth";

test.beforeEach(async ({ context }) => {
  await signInAs(context, "reader");
});

test("drafts a filing, saves it automatically and copies it as BBCode", async ({ page }) => {
  await page.goto("/drafts");
  await page.getByRole("button", { name: "New draft" }).click();
  await expect(page).toHaveURL(/\/drafts\/\d+$/);

  const title = `Motion ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.click();
  await page.keyboard.type("IN THE FEDERAL COURT");
  await page.keyboard.press("Enter");
  await page.keyboard.type("1. Typed [b] stays text.");
  await editor.getByText("IN THE FEDERAL COURT").selectText();
  await page.getByRole("button", { name: "Bold" }).click();
  await page.getByRole("button", { name: "Centre" }).click();

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toHaveText(
    "[CENTER][B]IN THE FEDERAL COURT[/B][/CENTER]\n1. Typed [PLAIN][[/PLAIN]b] stays text.",
  );
  await page.getByRole("tab", { name: "Forum preview" }).click();
  await expect(page.getByRole("region", { name: "Forum preview" })).toHaveText("IN THE FEDERAL COURT1. Typed [b] stays text.");

  await page.reload();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(title);
  await expect(page.getByRole("textbox", { name: "Draft text" })).toContainText("1. Typed [b] stays text.");

  await page.goto("/drafts");
  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Mark as filed" }).click();
  await expect(page.getByRole("heading", { name: /^Filed/ })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Not filed" })).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("refuses to overwrite a draft changed in another tab", async ({ page, context }) => {
  await page.goto("/drafts");
  await page.getByRole("button", { name: "New draft" }).click();
  await expect(page).toHaveURL(/\/drafts\/\d+$/);
  const other = await context.newPage();
  await other.goto(page.url());

  await page.getByRole("textbox", { name: "Draft text" }).click();
  await page.keyboard.type("First tab");
  await expect(page.getByRole("status")).toHaveText("Saved");

  await other.getByRole("textbox", { name: "Draft text" }).click();
  await other.keyboard.type("Second tab");
  await expect(other.getByRole("alert").filter({ hasText: "changed in another tab" })).toBeVisible();
  await other.getByRole("button", { name: "Reload" }).click();
  await expect(other.getByRole("textbox", { name: "Draft text" })).toContainText("First tab");

  await page.goto("/drafts");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("listitem").filter({ hasText: "Untitled draft" }).first().getByRole("button", { name: "Delete" }).click();
});
