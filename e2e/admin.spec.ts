import { expect, type Page, test } from "@playwright/test";
import { signInAs } from "./auth";

// Admin changes are shared, so these tests run once, in order, on desktop.
test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "Admin changes run once");

/** Turns the admin bar's Edit switch on or off. It is remembered for later pages. */
async function edit(page: Page, isOn = true) {
  const toggle = page.getByRole("switch", { name: "Edit" });
  if ((await toggle.getAttribute("aria-checked")) !== String(isOn)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(isOn));
}

async function undoLatest(page: Page) {
  await page.getByRole("button", { name: /^History/ }).click();
  await page.getByRole("button", { name: "Undo this change" }).first().click();
  await page.keyboard.press("Escape");
}

const caseDetails = (page: Page) => page.locator("#case-details");

test("readers and admins without two-factor login cannot make changes", async ({ page, context }) => {
  await signInAs(context, "reader");
  await page.goto("/threads/2");
  await expect(page.getByRole("region", { name: "Admin" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Edit" })).toHaveCount(0);
  await page.goto("/search?review=1");
  await expect(page.getByText("Needs review")).toHaveCount(0);

  await context.clearCookies();
  await signInAs(context, "admin_no_mfa");
  await page.goto("/threads/2");
  await expect(page.getByText(/Turn on two-factor login in Discord/)).toBeVisible();
  await expect(page.getByRole("switch", { name: "Edit" })).toHaveCount(0);
});

test("an admin corrects a title and status in place, and undo restores the forum's", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  await expect(page.getByRole("button", { name: "Edit title and status" })).toHaveCount(0);
  await edit(page);
  await page.getByRole("button", { name: "Edit title and status" }).click();
  await page.getByRole("textbox", { name: "Title" }).fill("Gamma v. Delta [2031] FCR 8");
  await page.getByRole("textbox", { name: "Status" }).fill("Under appeal");
  await page.getByRole("button", { name: "Save title" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gamma v. Delta [2031] FCR 8");
  await expect(page.getByText(/· Under appeal$/)).toBeVisible();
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
  await undoLatest(page);
  await expect(page.getByText(/· Under appeal$/)).toHaveCount(0);
  await undoLatest(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gamma v. Delta [2031] FCR 7");
});

test("an admin corrects an Act's Short Titles, and undo restores the detected ones", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/1");
  await edit(page);
  await page.getByRole("button", { name: "Edit title and status" }).click();
  await expect(page.getByText("Found in the text: Sample Harbour Act · SHA")).toBeVisible();
  await page.getByRole("textbox", { name: "Short Titles" }).fill("Sample Harbour Act\nHarbour Code");
  await page.getByRole("button", { name: "Save title" }).click();
  await expect(page.getByText("Also cited as Harbour Code")).toBeVisible();

  await page.goto("/search?q=%22Harbour+Code%22");
  await expect(page.getByRole("link", { name: "Sample Harbour Act" })).toBeVisible();

  await page.goto("/threads/1");
  await undoLatest(page);
  await expect(page.getByText("Also cited as SHA")).toBeVisible();
});

test("an admin marks a Decision from the docket without opening the entry", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  await edit(page);
  await expect(page.getByText("No Decision identified yet.")).toBeVisible();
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
  await edit(page);
  const history = page.locator("section", { has: page.getByRole("heading", { name: "History" }) });
  await history.locator("[data-slot=collapsible-trigger]").first().click();
  await history.getByRole("button", { name: "Part of the Act" }).first().click();
  await expect(page.getByText(/Continued in a later post/)).toBeVisible();

  await page.getByRole("button", { name: "Automatic" }).first().click();
  await expect(page.getByText(/Continued in a later post/)).toHaveCount(0);
});

test("admins see what needs review", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/search?review=1");
  await expect(page.getByRole("heading", { name: /Needs review/ })).toBeVisible();

  // Each page lists what to check on it, and each item jumps to the fact.
  await page.goto("/threads/3");
  await page.getByRole("button", { name: /^To check/ }).click();
  await page.getByRole("link", { name: "No Judicial Officers identified" }).click();
  await expect(page).toHaveURL(/#people$/);
  await expect(page.getByRole("switch", { name: "Edit" })).toHaveAttribute("aria-checked", "true");
});

test("an admin makes someone who posted the Case's judge", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  await edit(page);
  const people = page.locator("#people");
  await expect(people.getByText("Judge:")).toHaveCount(0);

  await page.getByRole("button", { name: "Edit People" }).click();
  await page.getByRole("button", { name: "Give Author another Role" }).click();
  await page.getByLabel("Role for Author").last().click();
  await page.getByRole("option", { name: "Judge", exact: true }).click();
  await page.getByRole("button", { name: "Save people" }).click();
  await expect(people.getByText("Judge:")).toBeVisible();
  await page.keyboard.press("Escape");

  await undoLatest(page);
  await expect(people.getByText("Judge:")).toHaveCount(0);
});

test("an admin gives people in a Case roles such as Plaintiff", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/2");
  const people = page.locator("#people");
  // Detected from the title and the complaint.
  await expect(people.getByText("Alpha")).toBeVisible();
  await expect(people.getByText("detected from the filings")).toBeVisible();

  await edit(page);
  await page.getByRole("button", { name: "Edit People" }).click();
  // Author posted the Decision as well as filing the complaint, so they hold two Roles.
  const counsel = page.getByLabel("Role for Author").last();
  await expect(page.getByLabel("Role for Author").first()).toHaveValue("Judge");
  await expect(counsel).toHaveValue("Counsel for the Plaintiff");
  await counsel.click();
  await page.getByRole("option", { name: "Witness", exact: true }).click();
  await page.getByRole("button", { name: "Save people" }).click();
  await expect(people.getByText("Witness")).toBeVisible();
  await expect(people.getByText("detected from the filings")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await undoLatest(page);
  await expect(people.getByText("detected from the filings")).toBeVisible();
});

test("an admin links a name from the title to a new Person", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/2");
  await edit(page);
  await page.getByRole("button", { name: /^To check/ }).click();
  await expect(page.getByRole("link", { name: /Not linked to a Person: .*Alpha/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Edit People" }).click();
  await page.getByRole("button", { name: "Link Alpha to a Person" }).click();
  await page.getByRole("option", { name: /Create a Person named .Alpha./ }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("button", { name: "Link Alpha to a Person" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // The name is now an Alias, so the detected Role links to the new Person without saving.
  await page.reload();
  await page.getByRole("button", { name: /^To check/ }).click();
  await expect(page.getByRole("link", { name: /Not linked to a Person: .*Alpha/ })).toHaveCount(0);
});

test("a Person's page lists their names and Cases, and admins add names", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/2");
  await page.locator("#people").getByRole("link", { name: "Author" }).first().click();
  await expect(page.getByRole("heading", { name: "Author", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: /Alpha v\. Beta/ })).toBeVisible();

  await edit(page);
  await page.getByLabel("Where the name is used").click();
  await page.getByRole("option", { name: "Discord", exact: true }).click();
  await page.getByLabel("New name").fill("author_dc");
  await page.getByRole("button", { name: "Add" }).click();
  const names = page.getByRole("region", { name: "Names" });
  await expect(names.getByText("author_dc", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove author_dc" }).click();
  await expect(names.getByText("author_dc", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Removed author_dc/)).toBeVisible();
});

test("an admin corrects a filing's type and the Case's type", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  const entry = page.locator("#post-30 [data-slot=collapsible-trigger]");
  await expect(entry.getByText("Motion", { exact: true })).toBeVisible();

  await edit(page);
  // The entry's controls show without opening it.
  await page.locator("#post-30").getByLabel("Filing type").click();
  await page.getByRole("option", { name: "Objection", exact: true }).click();
  await page.locator("#post-30").getByLabel("Filing detail").fill("Relevance");
  await page.locator("#post-30").getByLabel("Filing detail").press("Enter");
  await expect(entry.getByText("Objection: Relevance")).toBeVisible();

  await page.getByLabel("Case type").click();
  await page.getByRole("option", { name: "Criminal", exact: true }).click();
  await expect(page.getByLabel("Case type")).toHaveValue("Criminal");
  await edit(page, false);
  await expect(caseDetails(page).getByText("Criminal")).toBeVisible();
  await page.goto("/search?q=lighthouse&type=court&case=criminal&filing=objection");
  await expect(page.getByRole("link", { name: /Gamma v. Delta/ })).toBeVisible();

  await page.goto("/threads/3");
  await undoLatest(page);
  await expect(caseDetails(page).getByText("Lawsuit")).toBeVisible();
  // The type and its detail saved as two changes.
  await undoLatest(page);
  await expect(entry.getByText("Objection", { exact: true })).toBeVisible();
  await undoLatest(page);
  await expect(entry.getByText("Motion", { exact: true })).toBeVisible();
});

test("an admin unlinks an Order from the motion it seemed to decide", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/5");
  const motion = page.locator("#post-51 [data-slot=collapsible-trigger]");
  await expect(motion.getByText("Denied", { exact: true })).toBeVisible();

  await edit(page);
  await page.locator("#post-53").getByLabel("Answers").click();
  await page.getByRole("option", { name: "Nothing", exact: true }).click();
  await expect(motion.getByText("Denied", { exact: true })).toHaveCount(0);

  await undoLatest(page);
  await expect(motion.getByText("Denied", { exact: true })).toBeVisible();
});

test("an admin corrects a Case's outcome", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/3");
  await expect(caseDetails(page).getByText("Pending", { exact: true })).toBeVisible();

  await edit(page);
  await page.getByLabel("Outcome").click();
  await page.getByRole("option", { name: "Settled or withdrawn", exact: true }).click();
  await expect(page.getByLabel("Outcome")).toHaveValue("Settled or withdrawn");
  await edit(page, false);
  await expect(caseDetails(page).getByText("Settled or withdrawn")).toBeVisible();
  await page.goto("/search?q=Gamma&type=court&outcome=settled");
  await expect(page.getByRole("link", { name: /Gamma v. Delta/ })).toBeVisible();

  await page.goto("/threads/3");
  await undoLatest(page);
  await expect(caseDetails(page).getByText("Pending", { exact: true })).toBeVisible();
});

test("an admin unlinks an appeal from its original Case", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/6");
  const appealOf = page.locator("#appeal-of");
  await expect(appealOf.getByRole("link", { name: "Eta v. Theta [2031] FCR 11" })).toBeVisible();

  await edit(page);
  await page.getByRole("button", { name: "Edit Appeal of" }).click();
  await page.getByRole("button", { name: "Not an appeal of any Case" }).click();
  await expect(appealOf.getByText("Not set")).toBeVisible();
  await page.getByRole("textbox", { name: "Appeal of" }).fill("https://www.democracycraft.net/threads/alpha-v-beta.2/");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(appealOf.getByRole("link", { name: "Alpha v. Beta [2031] FCR 7" })).toBeVisible();

  await page.getByRole("button", { name: "Use automatic" }).click();
  await expect(appealOf.getByRole("link", { name: "Eta v. Theta [2031] FCR 11" })).toBeVisible();
});

test("an admin corrects what an amendment bill amends, and Amended by follows", async ({ page, context }) => {
  await signInAs(context, "admin");
  await page.goto("/threads/8");
  await edit(page);
  const amends = page.locator("#amends");
  await amends.getByRole("checkbox", { name: "Sample Harbour Act" }).uncheck();
  await amends.getByLabel("Add a document by thread ID or forum link").fill("https://www.democracycraft.net/threads/sample-pier-act.7/");
  await amends.getByRole("button", { name: "Add document" }).click();
  await amends.getByRole("button", { name: "Save amends list" }).click();
  await expect(amends.getByRole("button", { name: "Use automatic" })).toBeVisible();

  await edit(page, false);
  await expect(amends.getByRole("link", { name: "Sample Pier Act" })).toBeVisible();
  await expect(amends.getByRole("link", { name: "Sample Harbour Act" })).toHaveCount(0);
  await expect(amends.getByText("Set by an admin.")).toBeVisible();

  await page.goto("/threads/7");
  await expect(page.getByRole("heading", { name: "Amended by", level: 2 })).toBeVisible();
  await page.goto("/threads/1");
  await expect(page.getByRole("heading", { name: "Amended by", level: 2 })).toHaveCount(0);

  await page.goto("/threads/8");
  await edit(page);
  await amends.getByRole("button", { name: "Use automatic" }).click();
  await edit(page, false);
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
