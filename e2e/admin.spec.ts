import { expect, test } from "@playwright/test";
import { signInAs } from "./auth";

// Admin changes are shared, so these tests run once, in order, on desktop.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "Admin changes run once");

test("readers and admins without two-factor login cannot make changes", async ({ page, context }) => {
  await signInAs(context, "reader");
  await page.goto("/threads/2");
  await expect(page.getByRole("heading", { name: "Admin" })).toHaveCount(0);
  await expect(page.getByText("Admin:")).toHaveCount(0);
  await page.goto("/search?review=1");
  await expect(page.getByText("Needs review")).toHaveCount(0);

  await context.clearCookies();
  await signInAs(context, "admin_no_mfa");
  await page.goto("/threads/2");
  await expect(page.getByText(/Turn on two-factor login in Discord/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Admin" })).toHaveCount(0);
});

test("an admin corrects a title, and undo restores the forum's", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  await page.getByLabel("Title").fill("Gamma v. Delta [2031] FCR 8");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gamma v. Delta [2031] FCR 8");
  await expect(page.getByText("Forum title: Gamma v. Delta [2031] FCR 7")).toBeVisible();

  await page.goto("/search?q=%5B2031%5D+FCR+8");
  await expect(page.getByRole("link", { name: "Gamma v. Delta [2031] FCR 8" })).toBeVisible();

  // The correction changes only this Case's title.
  await page.goto("/browse?kind=court");
  await expect(page.getByRole("link", { name: "Gamma v. Delta [2031] FCR 8" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Alpha v. Beta [2031] FCR 7" })).toBeVisible();
  await page.goto("/threads/2");
  await expect(page.getByText(/2 Cases use/)).toHaveCount(0);

  await page.goto("/threads/3");
  await page.getByText(/Change history/).click();
  await page.getByRole("button", { name: "Undo this change" }).nth(1).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gamma v. Delta [2031] FCR 7");
});

test("an admin marks a Decision that has no verdict card", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  await expect(page.getByText("No Decision identified yet.")).toBeVisible();
  // Posts that are not Decisions start collapsed on the docket.
  await page.locator("ol > li details summary").first().click();
  await page.getByRole("button", { name: "Decision", exact: true }).first().click();
  await expect(page.getByText(/Read the verdict/)).toBeVisible();

  await page.goto("/search?q=%5B2031%5D+FCR+7&decision=yes");
  await expect(page.getByRole("link", { name: /Gamma v. Delta/ })).toBeVisible();

  await page.goto("/threads/3");
  await page.getByRole("button", { name: "Automatic" }).first().click();
  await expect(page.getByText("No Decision identified yet.")).toBeVisible();
  await page.goto("/search?q=%5B2031%5D+FCR+7&decision=yes");
  await expect(page.getByRole("link", { name: /Gamma v. Delta/ })).toHaveCount(0);
});

test("an admin moves a reply into an Act's text", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/1");
  const history = page.locator("section", { has: page.getByRole("heading", { name: "History" }) });
  await history.locator("details summary").first().click();
  await history.getByRole("button", { name: "Part of the Act" }).first().click();
  await expect(page.getByText(/Continued in a later post/)).toBeVisible();

  await page.getByRole("button", { name: "Automatic" }).first().click();
  await expect(page.getByText(/Continued in a later post/)).toHaveCount(0);
});

test("admins see what needs review", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/search?review=1");
  await expect(page.getByRole("heading", { name: /Needs review/ })).toBeVisible();
});

test("an admin picks a Judicial Officer from the people who posted", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  const officers = page.locator("section", { has: page.getByRole("heading", { name: "Judicial Officers", level: 2 }) });
  await expect(officers.getByText("None identified.")).toBeVisible();

  await page.getByRole("button", { name: "Add Author" }).click();
  await expect(page.getByRole("button", { name: "Add Author" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save officers" }).click();
  await expect(officers.getByText("Author")).toBeVisible();

  await page.getByText(/Change history/).click();
  await page.getByRole("button", { name: "Undo this change" }).first().click();
  await expect(officers.getByText("None identified.")).toBeVisible();
});

test("an admin gives people in a Case roles such as Plaintiff", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/2");
  const details = page.locator("section", { has: page.getByRole("heading", { name: "Case details", level: 2 }) });
  // Detected from the title and the complaint.
  await expect(details.getByText("Alpha")).toBeVisible();
  await expect(details.getByText("detected from the filings")).toBeVisible();
  await expect(page.getByLabel("Role for Author")).toHaveValue("Counsel for the Plaintiff");

  await page.getByLabel("Role for Author").fill("Witness");
  await page.getByRole("button", { name: "Save participants" }).click();
  await expect(details.getByText("Witness")).toBeVisible();
  await expect(details.getByText("detected from the filings")).toHaveCount(0);

  await page.getByText(/Change history/).click();
  await page.getByRole("button", { name: "Undo this change" }).first().click();
  await expect(details.getByText("detected from the filings")).toBeVisible();
});

test("an admin corrects a filing's type and the Case's type", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  const entry = page.locator("#post-30 summary");
  await expect(entry.getByText("Motion", { exact: true })).toBeVisible();

  await entry.click();
  await page.getByLabel("Filing type").first().selectOption("objection");
  await page.getByLabel("Filing detail").fill("Relevance");
  await page.getByLabel("Filing detail").press("Enter");
  await expect(entry.getByText("Objection: Relevance")).toBeVisible();

  await page.getByLabel("Case type").selectOption("criminal");
  const details = page.locator("section", { has: page.getByRole("heading", { name: "Case details", level: 2 }) });
  await expect(details.getByText("Criminal")).toBeVisible();
  await page.goto("/search?q=lighthouse&type=court&case=criminal&filing=objection");
  await expect(page.getByRole("link", { name: /Gamma v. Delta/ })).toBeVisible();

  await page.goto("/threads/3");
  await page.getByText(/Change history/).click();
  await page.getByRole("button", { name: "Undo this change" }).first().click();
  await expect(details.getByText("Lawsuit")).toBeVisible();
  // The type and its detail saved as two changes.
  await page.getByRole("button", { name: "Undo this change" }).first().click();
  await expect(entry.getByText("Objection", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo this change" }).first().click();
  await expect(entry.getByText("Motion", { exact: true })).toBeVisible();
});

test("an admin unlinks an Order from the motion it seemed to decide", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/5");
  const motion = page.locator("#post-51 summary");
  await expect(motion.getByText("Denied", { exact: true })).toBeVisible();

  const order = page.locator("#post-53");
  await order.locator("summary").click();
  await order.getByLabel("Answers").selectOption("none");
  await expect(motion.getByText("Denied", { exact: true })).toHaveCount(0);

  await page.getByText(/Change history/).click();
  await page.getByRole("button", { name: "Undo this change" }).first().click();
  await expect(motion.getByText("Denied", { exact: true })).toBeVisible();
});

test("an admin corrects a Case's outcome", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  const details = page.locator("section", { has: page.getByRole("heading", { name: "Case details", level: 2 }) });
  await expect(details.getByText("Pending", { exact: true })).toBeVisible();

  await page.getByLabel("Outcome").selectOption("settled");
  await expect(details.getByText("Settled or withdrawn")).toBeVisible();
  await page.goto("/search?q=Gamma&type=court&outcome=settled");
  await expect(page.getByRole("link", { name: /Gamma v. Delta/ })).toBeVisible();

  await page.goto("/threads/3");
  await page.getByText(/Change history/).click();
  await page.getByRole("button", { name: "Undo this change" }).first().click();
  await expect(details.getByText("Pending", { exact: true })).toBeVisible();
});

test("an admin unlinks an appeal from its original Case", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/6");
  const details = page.locator("section", { has: page.getByRole("heading", { name: "Case details", level: 2 }) });
  await expect(details.getByText("Appeal of")).toBeVisible();

  await page.getByRole("button", { name: "Not an appeal of any Case" }).click();
  await expect(details.getByText("Appeal of")).toHaveCount(0);
  await page.getByLabel("Appeal of").fill("https://www.democracycraft.net/threads/alpha-v-beta.2/");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(details.getByRole("link", { name: "Alpha v. Beta [2031] FCR 7" })).toBeVisible();

  await page.getByRole("button", { name: "Use automatic" }).click();
  await expect(details.getByRole("link", { name: "Eta v. Theta [2031] FCR 11" })).toBeVisible();
});

test("an admin corrects what an amendment bill amends, and Amended by follows", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/8");
  const admin = page.locator("section", { has: page.getByRole("heading", { name: "Admin", level: 2 }) });
  await admin.getByRole("checkbox", { name: "Sample Harbour Act" }).uncheck();
  await admin.getByLabel("Add a document by thread ID or forum link").fill("https://www.democracycraft.net/threads/sample-pier-act.7/");
  await admin.getByRole("button", { name: "Add document" }).click();
  await admin.getByRole("button", { name: "Save amends list" }).click();

  const amends = page.locator("section", { has: page.getByRole("heading", { name: "Amends", level: 2 }) });
  await expect(amends.getByRole("link", { name: "Sample Pier Act" })).toBeVisible();
  await expect(amends.getByRole("link", { name: "Sample Harbour Act" })).toHaveCount(0);
  await expect(amends.getByText("Set by an admin.")).toBeVisible();

  await page.goto("/threads/7");
  await expect(page.getByRole("heading", { name: "Amended by", level: 2 })).toBeVisible();
  await page.goto("/threads/1");
  await expect(page.getByRole("heading", { name: "Amended by", level: 2 })).toHaveCount(0);

  await page.goto("/threads/8");
  await admin.getByRole("button", { name: "Use automatic" }).click();
  await expect(amends.getByRole("link", { name: "Sample Harbour Act" })).toBeVisible();
});

test("only admins with two-factor login can change templates, and changes can be restored", async ({ page, context }) => {
  await signInAs(context, "reader");
  expect((await page.goto("/templates"))?.status()).toBe(404);

  await signInAs(context, "admin");
  await page.goto("/templates");
  await page.getByRole("link", { name: "Opening Statement" }).click();
  await page.getByRole("textbox", { name: "Description" }).fill("A changed description.");
  await page.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore" })).toHaveCount(1);

  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("(restored an earlier version)")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Description" })).toHaveValue("A party's opening statement at trial.");
});
