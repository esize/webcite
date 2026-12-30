import { expect, test } from "@playwright/test";
import { signInAs } from "./auth";

test.beforeEach(async ({ context }) => {
  await signInAs(context, "reader");
});

test("drafts a filing, saves it automatically and copies it as BBCode", async ({ page }) => {
  await startBlank(page);

  const title = `Motion ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.click();
  await page.keyboard.type("IN THE FEDERAL COURT");
  await page.keyboard.press("Enter");
  await page.keyboard.type("1. Typed [b] stays text.");
  await editor.getByText("IN THE FEDERAL COURT").selectText();
  await page.getByRole("button", { name: "Bold" }).click();
  await page.getByRole("button", { name: "Alignment" }).click();
  await page.getByRole("menuitemradio", { name: "Align centre" }).click();

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toHaveText(
    "[CENTER][B]IN THE FEDERAL COURT[/B][/CENTER]\n1. Typed [PLAIN][[/PLAIN]b] stays text.",
  );
  await page.getByRole("tab", { name: "Forum preview" }).click();
  await expect(page.getByRole("region", { name: "Forum preview" })).toHaveText("IN THE FEDERAL COURT1. Typed [b] stays text.");

  await page.reload();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(title);
  // "1. " started a numbered list, which the BBCode above wrote as a typed number.
  await expect(page.getByRole("textbox", { name: "Draft text" }).locator("ol > li")).toHaveText("Typed [b] stays text.");

  await page.goto("/drafts");
  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Mark as filed" }).click();
  await expect(page.getByRole("heading", { name: /^Filed/ })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Not filed" })).toBeVisible();

  await page.getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete draft" }).click();
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
});

test("shows edits from another tab as they are typed", async ({ page, context }) => {
  await startBlank(page);
  const other = await context.newPage();
  await other.goto(page.url());

  await page.getByRole("textbox", { name: "Draft text" }).click();
  await page.keyboard.type("First tab");
  await expect(other.getByRole("textbox", { name: "Draft text" })).toContainText("First tab");

  await other.getByRole("textbox", { name: "Draft text" }).click();
  await other.keyboard.press("End");
  await other.keyboard.type(", second tab");
  await other.getByRole("textbox", { name: "Title" }).fill("Written together");
  await expect(page.getByRole("textbox", { name: "Draft text" })).toContainText("First tab, second tab");
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Written together");
  await expect(other.getByRole("status")).toHaveText("Saved");

  await page.goto("/drafts");
  await page.getByRole("listitem").filter({ hasText: "Written together" }).first().getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete draft" }).click();
});

/** Runs an action from the toolbar's Insert menu. */
type Page = import("@playwright/test").Page;

const openNewDraft = (page: Page) => page.getByRole("banner").getByRole("button", { name: "New draft" }).click();

/** Picks options in the open New draft menu, then gives a name for filings if asked. */
async function pick(page: Page, ...options: (string | RegExp)[]) {
  for (const name of options) await page.getByRole("option", { name }).click();
  const nameBox = page.getByRole("textbox", { name: "Name for filings" });
  await expect(nameBox.or(page.getByRole("textbox", { name: "Title" }))).toBeVisible();
  if (await nameBox.isVisible()) {
    await nameBox.fill("Reader_MC");
    await page.getByRole("button", { name: "Save and continue" }).click();
  }
  await expect(page).toHaveURL(/\/drafts\/\d+$/);
}

async function startBlank(page: Page) {
  await page.goto("/drafts");
  await openNewDraft(page);
  await pick(page, "Blank draft");
}

/** Starts a template from the Case page of Eta v. Theta. */
async function startInCase(page: Page, template: RegExp) {
  await page.goto("/threads/5");
  await page.getByRole("button", { name: "Draft a filing" }).click();
  await pick(page, template);
}

async function insert(page: import("@playwright/test").Page, label: string) {
  await page.getByRole("toolbar").getByRole("button", { name: "Insert", exact: true }).click();
  await page.getByRole("menuitem", { name: label }).click();
}

async function deleteDraft(page: import("@playwright/test").Page, title: string) {
  await page.goto("/drafts");
  await page.getByRole("listitem").filter({ hasText: title }).first().getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete draft" }).click();
  await expect(page.getByRole("link", { name: title })).toHaveCount(0);
}

test("drafts a motion from a Case, with the Case's details filled in", async ({ page }) => {
  await page.goto("/threads/5");
  await page.getByRole("button", { name: "Draft a filing" }).click();
  await expect(page.getByText("The court, case and parties fill in for you.")).toBeVisible();
  await expect(page.getByRole("option", { name: /^Bill/ })).toHaveCount(0);
  await pick(page, /^Motion/);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Motion: Eta v. Theta [2031] FCR 11");

  // Clicking an empty field selects it, so typing replaces it.
  await page.getByRole("textbox", { name: "Draft text" }).getByText("DISMISS", { exact: true }).click();
  await page.keyboard.type("COMPEL");
  await expect(page.getByRole("status")).toHaveText("Saved");

  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toContainText(
    "[motion]\nIN THE FEDERAL COURT OF THE COMMONWEALTH OF REDMONT\nMOTION TO COMPEL\n",
  );
  await deleteDraft(page, "Motion: Eta v. Theta");
});

test("the New draft menu asks which Case a motion is for, and Escape goes back", async ({ page }) => {
  await page.goto("/drafts");
  await openNewDraft(page);
  await page.getByRole("option", { name: /^Motion/ }).click();
  const caseBox = page.getByRole("combobox", { name: "Find a case" });
  await expect(caseBox).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox", { name: "Find a template" })).toBeVisible();

  await page.getByRole("option", { name: /^Motion/ }).click();
  await caseBox.fill("Eta v");
  await pick(page, /^Eta v\. Theta/);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Motion: Eta v. Theta [2031] FCR 11");
  await deleteDraft(page, "Motion: Eta v. Theta");
});

test("an Answer starts with the complaint's facts, each with buttons to affirm or deny it", async ({ page }) => {
  await startInCase(page, /^Answer to Civil Action/);

  const editor = page.getByRole("textbox", { name: "Draft text" });
  const claims = editor.locator("ol[data-fill='facts'] > li");
  await expect(claims).toHaveText([/^Theta blocked the sample pier\./, /^The pier stayed closed for a week\./]);
  await claims.nth(0).getByRole("button", { name: "Affirm", exact: true }).click();
  await claims.nth(1).getByRole("button", { name: "Neither", exact: true }).click();
  await claims.nth(1).getByRole("button", { name: "Deny", exact: true }).click();
  await expect(claims.nth(1).getByRole("button", { name: "Deny", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("toolbar").getByRole("button", { name: "Affirm" })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "In part" })).toHaveCount(0);

  await claims.nth(1).getByRole("button", { name: "Split", exact: true }).click();
  const split = claims.nth(1).locator("p");
  await expect(split).toHaveCount(2);
  await expect(split.nth(0)).toHaveAttribute("data-answer", "admit");
  await expect(split.nth(1)).toHaveAttribute("data-answer", "deny");
  for (let i = 0; i < "week.".length; i++) await page.keyboard.press("Backspace");
  await page.keyboard.type("day.");

  await page.getByRole("tab", { name: "BBCode" }).click();
  const bbcode = page.locator("pre");
  await expect(bbcode).toContainText("Eta\nPlaintiff\n\nv.\n\nTheta\nDefendant");
  await expect(bbcode).toContainText(
    "I. ANSWER TO COMPLAINT\n1. [COLOR=rgb(97, 189, 109)][B]AFFIRMS[/B][/COLOR] that Theta blocked the sample pier.\n2. [COLOR=rgb(97, 189, 109)][B]AFFIRMS[/B][/COLOR] that the pier stayed closed for a day.\n[COLOR=rgb(184, 49, 47)][B]DENIES[/B][/COLOR] that the pier stayed closed for a week.",
  );
  await expect(page.getByRole("status")).toHaveText("Saved");
  await deleteDraft(page, "Answer to Civil Action: Eta v. Theta");
});

test("moves between fields with Tab and picks the court from a list", async ({ page }) => {
  await page.goto("/drafts");
  await openNewDraft(page);
  await pick(page, /^Motion/, /^No case/);
  await page.getByRole("textbox", { name: "Title" }).fill(`Tab motion ${test.info().project.name}`);

  // Start of "MOTION TO …": Shift+Tab goes back to the court, listing its choices under it.
  await page.getByRole("textbox", { name: "Draft text" }).getByText("MOTION TO").click({ position: { x: 2, y: 5 } });
  await page.keyboard.press("Shift+Tab");
  const choices = page.getByRole("listbox", { name: "Choices for court" });
  await expect(choices.getByRole("option")).toHaveText(["SUPREME", "FEDERAL", "DISTRICT"]);
  await page.keyboard.press("ArrowDown");
  await expect(choices.getByRole("option", { name: "FEDERAL" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Enter");
  await expect(choices).toBeHidden();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Tab selects "DISMISS", typed over in place.
  await page.keyboard.press("Tab");
  await page.keyboard.type("COMPEL");

  // Shift+Tab wraps round to the last numbered line.
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("The filing was late.");

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toContainText("IN THE FEDERAL COURT OF THE COMMONWEALTH OF REDMONT\nMOTION TO COMPEL\n");
  await expect(page.locator("pre")).toContainText("1. (Reason 1)\n2. The filing was late.");
  await deleteDraft(page, `Tab motion ${test.info().project.name}`);
});

test("inserts a citation to a section, linked to the forum", async ({ page }) => {
  await startBlank(page);
  const title = `Citation ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  await page.getByRole("textbox", { name: "Draft text" }).click();
  await page.keyboard.type("Theta broke the [[");
  const picker = page.getByRole("dialog", { name: "Insert a citation" });
  await picker.getByRole("combobox", { name: "Search documents" }).fill("Harbour Act");
  await picker.getByRole("option", { name: /^Sample Harbour Act/ }).click();
  await picker.getByRole("option", { name: /2\(1\)\(a\)/ }).first().click();
  await expect(picker).toBeHidden();
  await page.keyboard.type(" again.");

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toHaveText(
    /^Theta broke the \[URL=https:\/\/www\.democracycraft\.net\/posts\/10\/\]Sample Harbour Act\[\/URL\], .*2\(1\)\(a\) again\.$/,
  );
  await deleteDraft(page, title);
});

test("cites an Act by the Short Title it was found by", async ({ page }) => {
  await startBlank(page);
  const title = `Short Title citation ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  await page.getByRole("textbox", { name: "Draft text" }).click();
  await page.keyboard.type("See the [[");
  const picker = page.getByRole("dialog", { name: "Insert a citation" });
  await picker.getByRole("combobox", { name: "Search documents" }).fill("SHA");
  await picker.getByRole("option", { name: /^Sample Harbour Act/ }).click();
  await expect(picker.getByRole("button", { name: "SHA", exact: true })).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("option", { name: /^Whole document/ }).click();

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toHaveText("See the [URL=https://www.democracycraft.net/posts/10/]SHA[/URL]");
  await deleteDraft(page, title);
});

test("cites a post in a Case from the toolbar", async ({ page }) => {
  await startBlank(page);
  const title = `Case citation ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  await page.getByRole("textbox", { name: "Draft text" }).click();
  await page.keyboard.type("See ");
  await page.getByRole("button", { name: "Insert a citation" }).click();
  const picker = page.getByRole("dialog", { name: "Insert a citation" });
  await picker.getByRole("combobox", { name: "Search documents" }).fill("Eta v. Theta");
  await picker.getByRole("option", { name: /^Eta v\. Theta/ }).click();
  await picker.getByRole("option", { name: /^Post #1/ }).click();

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toHaveText(
    "See [URL=https://www.democracycraft.net/posts/50/]Eta v. Theta [2031] FCR 11[/URL], Post #1",
  );
  await deleteDraft(page, title);
});

// A 1x1 PNG, pasted as an image file would be.
const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("pasting an image adds a numbered exhibit, shown when its number is hovered", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await startInCase(page, /^Motion/);
  const title = `Exhibit motion ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.getByText("MOTION TO").click({ position: { x: 2, y: 5 } });
  await page.keyboard.type("See ");
  await editor.evaluate((element, base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], "chat.png", { type: "image/png" }));
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, PNG_BASE64);

  const exhibit = editor.locator("section[data-exhibit='P-001']");
  await expect(exhibit.locator("img[data-draft-image]")).toBeVisible();
  await expect(editor.getByText("See P-001", { exact: false })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Saved");

  if (test.info().project.name === "desktop") {
    await editor.locator("[data-exhibit-ref='P-001']").hover();
    await expect(page.locator("[data-slot='hover-card-content']").getByRole("img", { name: "Exhibit image" })).toBeVisible();
  }

  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toContainText('[SPOILER="P-001"](image for P-001)[/SPOILER]');

  // The motion's reasons are still empty, so copying asks first.
  await page.getByRole("button", { name: "Copy BBCode" }).click();
  await expect(page.getByRole("alertdialog")).toContainText('"Reason 1"');
  await page.getByRole("button", { name: "Copy anyway" }).click();
  await expect(page.getByText("BBCode copied")).toBeVisible();
  const html = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return (await item.getType("text/html")).text();
  });
  expect(html).toContain('[SPOILER="P-001"]<img src="data:image/png;base64,');

  await deleteDraft(page, title);
});

test("shares a draft by a link anyone can open, until sharing stops", async ({ page, browser }) => {
  await startBlank(page);
  const title = `Shared ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.click();
  await page.keyboard.type("A shared motion.");
  await editor.evaluate((element, base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const data = new DataTransfer();
    data.items.add(new File([bytes], "chat.png", { type: "image/png" }));
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, PNG_BASE64);
  await expect(editor.locator("img[data-draft-image]")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Saved");

  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("switch", { name: "Share by link" }).click();
  const link = await page.getByRole("textbox", { name: "Link" }).inputValue();
  expect(link).toMatch(/\/shared\/[\w-]{32}$/);

  const visitor = await browser.newContext();
  const visit = await visitor.newPage();
  await visit.goto(link);
  await expect(visit).toHaveURL(link);
  await expect(visit.getByRole("heading", { name: title })).toBeVisible();
  await expect(visit.getByText("A shared motion.")).toBeVisible();
  // Exhibits are spoilers, closed as on the forum.
  await visit.getByText("Spoiler: P-001").click();
  await expect(visit.getByRole("img", { name: "Exhibit image" })).toBeVisible();
  await expect(visit.getByRole("textbox", { name: "Draft text" })).toHaveCount(0);
  await expect(visit.getByRole("link", { name: "Sign in to make a copy" })).toBeVisible();

  const colleague = await browser.newContext();
  await signInAs(colleague, "admin");
  const copier = await colleague.newPage();
  await copier.goto(link);
  await copier.getByRole("button", { name: "Make a copy to edit" }).click();
  await expect(copier).toHaveURL(/\/drafts\/\d+$/);
  await expect(copier.getByRole("textbox", { name: "Title" })).toHaveValue(`Copy of ${title}`);
  const copied = copier.getByRole("textbox", { name: "Draft text" });
  await expect(copied.locator("img[data-draft-image]")).toBeVisible();
  await copied.click();
  await copier.keyboard.press("ControlOrMeta+End");
  await copier.keyboard.type(" Edited.");
  await expect(copier.getByRole("status")).toHaveText("Saved");
  await deleteDraft(copier, `Copy of ${title}`);
  await colleague.close();
  await visit.reload();
  await expect(visit.getByText("Edited.")).toHaveCount(0);

  await page.getByRole("switch", { name: "Share by link" }).click();
  await expect(page.getByRole("textbox", { name: "Link" })).toHaveCount(0);
  const gone = await visit.goto(link);
  expect(gone?.status()).toBe(404);
  await visitor.close();

  await deleteDraft(page, title);
});

test("invites an editor, who edits live until removed", async ({ page, browser }) => {
  await startBlank(page);
  const title = `Together ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.click();
  await page.keyboard.type("Owner's text.");
  await expect(page.getByRole("status")).toHaveText("Saved");

  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("switch", { name: "Invite editors by link" }).click();
  const link = await page.getByRole("textbox", { name: "Edit link" }).inputValue();
  expect(link).toMatch(/\/drafts\/join\/[\w-]{32}$/);
  await page.keyboard.press("Escape");

  const colleague = await browser.newContext();
  await signInAs(colleague, "admin");
  const other = await colleague.newPage();
  await other.goto(link);
  await other.getByRole("button", { name: "Join as editor" }).click();
  await expect(other).toHaveURL(/\/drafts\/\d+$/);
  await expect(other.getByRole("textbox", { name: "Title" })).toHaveValue(title);
  await expect(other.getByText("Test reader's draft")).toBeVisible();
  // Only the owner shares or deletes it.
  await expect(other.getByRole("button", { name: "Share" })).toHaveCount(0);

  const shared = other.getByRole("textbox", { name: "Draft text" });
  await shared.click();
  await other.keyboard.press("ControlOrMeta+End");
  await other.keyboard.type(" Editor's text.");
  await expect(editor).toContainText("Owner's text. Editor's text.");
  await expect(page.getByRole("group", { name: "Also editing: Test admin" })).toBeVisible();
  await expect(page.locator(".collaboration-carets__label", { hasText: "Test admin" })).toBeVisible();
  await expect(other.getByRole("status")).toHaveText("Saved");

  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("button", { name: "Change Test admin's access" }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect(other.getByText("You can't edit this draft")).toBeVisible();
  await other.goto("/drafts");
  await expect(other.getByRole("heading", { name: /^Shared with me/ })).toHaveCount(0);
  await colleague.close();

  await deleteDraft(page, title);
});

test("the Parties list follows the caption, and more parties can be added", async ({ page }) => {
  await startInCase(page, /^Civil Action/);
  const title = `Parties ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  const editor = page.getByRole("textbox", { name: "Draft text" });
  const parties = editor.locator("ol[data-parties] > li");
  await expect(parties).toHaveText(["Eta (Plaintiff)", "Theta (Defendant)"]);

  await editor.getByText("Theta", { exact: true }).first().dblclick();
  await page.keyboard.type("Theta, Iota");
  await expect(parties).toHaveText(["Eta (Plaintiff)", "Theta (Defendant)", "Iota (Defendant)"]);

  await insert(page, "Add a party");
  await page.getByRole("textbox", { name: "Name" }).fill("Zeta");
  await page.getByRole("combobox", { name: "Role" }).fill("Witness");
  await page.getByRole("button", { name: "Add party" }).click();
  await expect(parties).toHaveText(["Eta (Plaintiff)", "Theta (Defendant)", "Iota (Defendant)", "Zeta (Witness)"]);

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toContainText(
    "Theta, Iota\nDefendant\n\nCOMPLAINT",
  );
  await expect(page.locator("pre")).toContainText(
    "I. PARTIES\n1. Eta (Plaintiff)\n2. Theta (Defendant)\n3. Iota (Defendant)\n4. Zeta (Witness)\n",
  );
  await deleteDraft(page, title);
});

test("charges crimes chosen from the Criminal Code Act", async ({ page }) => {
  await page.goto("/drafts");
  await openNewDraft(page);
  await pick(page, /^Criminal Action/);
  const title = `Charges ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  // The charge line lists the Act's crimes under it, and typing narrows them.
  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.locator('[data-field="charge"]').click();
  const crimes = page.getByRole("listbox", { name: /^Choices for The law/ });
  await expect(crimes.getByRole("option")).toHaveText([
    "Kite FlyingPart II § 1 · Summary · Up to 2 Penalty Units",
    "Bell RingingPart II § 2 · Indictable · Up to 9 Penalty Units; Up to 5 minutes imprisonment",
  ]);
  await page.keyboard.type("bell");
  await expect(crimes.getByRole("option")).toHaveText([/^Bell Ringing/]);
  await page.keyboard.press("Enter");
  await expect(crimes).toBeHidden();
  await expect(editor.locator("ol > li blockquote")).toContainText("(b) hides the bell.");

  // The line for how the Defendant meets the test is selected, to type over. Enter starts the next charge.
  await page.keyboard.type("The Defendant rang the bell at midnight.");
  await page.keyboard.press("Enter");
  await expect(crimes.getByRole("option")).toHaveCount(2);
  await page.keyboard.type("kite");
  await page.keyboard.press("Enter");
  await page.keyboard.type("The Defendant flew a kite.");

  // Enter on an empty line leaves the list without picking a crime, and Insert adds a charge to it again.
  await page.keyboard.press("Enter");
  await expect(crimes.getByRole("option", { selected: true })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(crimes).toBeHidden();
  await expect(editor.locator('ol:has([data-field="charge"]) > li')).toHaveCount(2);
  await insert(page, "Add a charge");
  await crimes.getByRole("option", { name: /^Bell Ringing/ }).click();

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  const act = "[URL=https://www.democracycraft.net/posts/4169/]Sample Criminal Code Act[/URL]";
  await expect(page.locator("pre")).toContainText(
    [
      "The Prosecution hereby alleges the following charges against the Defendant:",
      `1. Bell Ringing, ${act}, Part II § 2:`,
      "[QUOTE]A person commits an offence if the person:",
      "(a) rings the market bell at night; or",
      "(b) hides the bell.",
      "This offence shall not occur where:",
      "(c) the town crier asked for it.[/QUOTE]",
      "The Defendant rang the bell at midnight.",
      `2. Kite Flying, ${act}, Part II § 1:`,
      "[QUOTE]A person commits an offence if the person:",
      "(a) flies a kite in the market square.[/QUOTE]",
      "The Defendant flew a kite.",
      `3. Bell Ringing, ${act}, Part II § 2:`,
    ].join("\n"),
  );
  // Each charge's penalty in the Act is the sentence recommended, to edit down.
  await expect(page.locator("pre")).toContainText(
    [
      "The Prosecution hereby recommends the following sentence for the Defendant:",
      "1. Bell Ringing: Up to 9 Penalty Units; Up to 5 minutes imprisonment",
      "2. Kite Flying: Up to 2 Penalty Units",
      "3. Bell Ringing: Up to 9 Penalty Units; Up to 5 minutes imprisonment",
    ].join("\n"),
  );
  await deleteDraft(page, title);
});

test("claims violations chosen from the Redmont Civil Code Act", async ({ page }) => {
  await page.goto("/drafts");
  await openNewDraft(page);
  await pick(page, /^Civil Action/);
  const title = `Claims ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.locator('[data-field="claim"]').click();
  const violations = page.getByRole("listbox", { name: /^Choices for Why these facts/ });
  await expect(violations.getByRole("option")).toHaveText([
    "Stall CrowdingPart II § 1 · Negligent · Up to 3 Civil Penalty Units; Restitution",
    "Awning TearingPart II § 2 · Intentional · No Fixed Remedy",
  ]);
  await violations.getByRole("option", { name: /^Stall Crowding/ }).click();
  await page.keyboard.type("Theta set up across Eta's stall.");

  // A claim the Code doesn't list is typed instead, and the choices go once nothing matches.
  await insert(page, "Add a claim");
  await expect(violations).toBeVisible();
  await page.keyboard.type("Theta owes Eta a duty at common law.");
  await expect(violations).toBeHidden();

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toContainText(
    [
      "III. CLAIMS FOR RELIEF",
      "1. Stall Crowding, [URL=https://www.democracycraft.net/posts/3410/]Sample Civil Code Act[/URL], Part II § 1:",
      "[QUOTE]A person commits a violation if the person:",
      "(a) sets up a stall across another's.",
      "This violation shall not occur where:",
      "(b) the market warden allowed it.[/QUOTE]",
      "Theta set up across Eta's stall.",
      "2. Theta owes Eta a duty at common law.",
      "",
    ].join("\n"),
  );
  await deleteDraft(page, title);
});

test("adds a link from a popover, refusing addresses that aren't web links", async ({ page }) => {
  await startBlank(page);
  const title = `Link ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  await page.getByRole("textbox", { name: "Draft text" }).click();
  await page.keyboard.type("See ");
  await page.getByRole("button", { name: "Link", exact: true }).click();
  const popover = page.getByRole("dialog", { name: "Add a link" });
  await popover.getByRole("textbox", { name: "Address" }).fill("javascript:alert(1)");
  await popover.getByRole("button", { name: "Add link" }).click();
  await expect(popover.getByText("Links must start with https:// or http://.")).toBeVisible();
  await popover.getByRole("textbox", { name: "Address" }).fill("https://www.democracycraft.net/threads/1/");
  await popover.getByRole("textbox", { name: "Text" }).fill("the rules");
  await popover.getByRole("button", { name: "Add link" }).click();
  await expect(popover).toBeHidden();
  await page.keyboard.type(".");

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toHaveText("See [URL=https://www.democracycraft.net/threads/1/]the rules[/URL].");
  await deleteDraft(page, title);
});

test("warns before copying a draft that cites a repealed Act", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await startBlank(page);
  const title = `Repealed ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  await page.getByRole("textbox", { name: "Draft text" }).click();
  await page.keyboard.type("Under the [[");
  const picker = page.getByRole("dialog", { name: "Insert a citation" });
  await picker.getByRole("combobox", { name: "Search documents" }).fill("Lighthouse");
  await expect(picker.getByRole("option", { name: /^Sample Lighthouse Act/ })).toContainText("Repealed");
  await picker.getByRole("option", { name: /^Sample Lighthouse Act/ }).click();
  await picker.getByRole("option", { name: /^Whole document/ }).click();
  await expect(page.getByRole("status")).toHaveText("Saved");

  await page.getByRole("button", { name: "Copy BBCode" }).click();
  const warning = page.getByRole("alertdialog");
  await expect(warning).toContainText("It cites Sample Lighthouse Act, which is repealed.");
  await warning.getByRole("button", { name: "Keep editing" }).click();
  await expect(warning).toBeHidden();
  await expect(page.getByRole("button", { name: "Copy BBCode" })).toBeVisible();
  await deleteDraft(page, title);
});

test("responds to a filing from the Case, quoting it", async ({ page }) => {
  await page.goto("/threads/5");
  const motion = page.locator("#post-51");
  await motion.locator("[data-slot=collapsible-trigger]").first().click();
  await motion.getByRole("button", { name: "Respond to this filing" }).click();
  await expect(page.getByText(/^Responding to .* \(post #2\)$/)).toBeVisible();
  await expect(page.getByRole("option").first()).toHaveAccessibleName(/^(Response|Objection)/);
  await pick(page, /^Response/);
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(/^Response to .*: Eta v\. Theta \[2031\] FCR 11$/);
  await expect(page.getByRole("textbox", { name: "Draft text" }).locator("[data-forum-quote]")).toContainText("said:");

  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toHaveText(
    /^\[QUOTE="[^"]+, post: 51, member: \d+"\]\[motion\]MOTION TO DISMISS\nThe pier claim is frivolous\.\[\/motion\]\[\/QUOTE\]\n\[response\]\nIN THE FEDERAL COURT OF THE COMMONWEALTH OF REDMONT\nRESPONSE TO MOTION TO DISMISS\n/,
  );
  await deleteDraft(page, "Response to");
});

test("renumbers exhibits in order, with their mentions", async ({ page }) => {
  await startBlank(page);
  const title = `Renumber ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.click();
  await page.keyboard.type("See ");
  await insert(page, "New exhibit (or paste an image)");
  await expect(editor.locator("[data-exhibit-title]")).toHaveCount(1);
  await page.keyboard.type("First");
  await editor.getByText("See P-001").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" and ");
  await insert(page, "New exhibit (or paste an image)");
  await expect(editor.locator("[data-exhibit-title]")).toHaveCount(2);
  await page.keyboard.type("Second");

  await editor.locator("[data-exhibit-title]").first().click();
  await page.getByRole("textbox", { name: "Exhibit title" }).fill("P-009: First item");
  await page.getByRole("button", { name: "Save title" }).click();
  await expect(page.getByRole("textbox", { name: "Exhibit title" })).toBeHidden();
  await expect(editor.locator("[data-exhibit-title]")).toHaveText(["P-009: First item", "P-002"]);
  await editor.getByText("Second").click();
  await insert(page, "Rename this exhibit");
  await expect(page.getByRole("textbox", { name: "Exhibit title" })).toHaveValue("P-002");
  await page.keyboard.press("Escape");

  await insert(page, "Renumber exhibits in order");
  await expect(editor.locator("[data-exhibit-title]")).toHaveText(["P-001: First item", "P-002"]);
  await page.getByRole("region", { name: /Notifications/ }).getByRole("button", { name: "Undo" }).click();
  await expect(editor.locator("[data-exhibit-title]")).toHaveText(["P-009: First item", "P-002"]);
  await insert(page, "Renumber exhibits in order");
  await expect(editor.locator("[data-exhibit-title]")).toHaveText(["P-001: First item", "P-002"]);
  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toHaveText('See P-001 and P-002\n[SPOILER="P-001: First item"]First[/SPOILER]\n[SPOILER="P-002"]Second[/SPOILER]');
  await deleteDraft(page, title);
});

test("adds proof of representation, and says who counsel represents", async ({ page }) => {
  await startInCase(page, /^Civil Action/);
  const title = `Representation ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  await insert(page, "Proof of representation");
  await page.getByRole("combobox", { name: "You represent" }).click();
  await page.getByRole("option", { name: "Eta (Plaintiff)", exact: true }).click();
  await page.getByRole("textbox", { name: "Counsel" }).fill("Reader_MC");
  await page.getByRole("textbox", { name: "Firm" }).fill("Keystone Law");
  await page.getByRole("button", { name: "Add counsel" }).click();

  const editor = page.getByRole("textbox", { name: "Draft text" });
  await expect(editor.locator("ol[data-parties] > li")).toHaveText([
    "Eta (Plaintiff), represented by Reader_MC of Keystone Law",
    "Theta (Defendant)",
  ]);
  await expect(editor.locator("[data-exhibit-title]")).toHaveText(["Proof of Representation"]);
  await page.keyboard.type("Signed retainer.");

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toContainText('[SPOILER="Proof of Representation"]Signed retainer.[/SPOILER]');
  await expect(page.locator("pre")).toContainText("1. Eta (Plaintiff), represented by Reader_MC of Keystone Law\n2. Theta (Defendant)");
  await deleteDraft(page, title);
});

test("numbers a Bill's parts, sections and clauses, with Tab going in a level", async ({ page }) => {
  await page.goto("/drafts");
  await openNewDraft(page);
  await pick(page, /^Bill/);
  const title = `Sample bill ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  const editor = page.getByRole("textbox", { name: "Draft text" });
  await expect(editor.locator("p[data-division='part']")).toHaveCount(2);
  await expect(editor.locator("p[data-division='section']")).toHaveCount(3);

  // A new clause after (2), moved in a level to become (2)(a).
  const enacted = editor.getByText("This Act shall be enacted immediately upon its signage.");
  const box = (await enacted.boundingBox())!;
  await enacted.click({ position: { x: box.width - 2, y: box.height - 4 } });
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Except on holidays.");

  // "Reasons and Intent" stops being a Section, so the sections after it move up.
  await editor.getByText("Reasons and Intent").click();
  await page.getByRole("button", { name: "Style: Section" }).click();
  await page.getByRole("menuitemradio", { name: "Text" }).click();

  await page.getByRole("tab", { name: "BBCode" }).click();
  const bbcode = page.locator("pre");
  await expect(bbcode).toContainText("[B]PART I — PRELIMINARIES[/B]\n[B]1. Short Title and Enactment[/B]\n(1) This Act");
  await expect(bbcode).toContainText("(2) This Act shall be enacted immediately upon its signage.\n\n(a) Except on holidays.\n\n(3) This Act has been authored by");
  await expect(bbcode).toContainText("Reasons and Intent\n(1)");
  await expect(bbcode).toContainText("[B]PART II — (PART TITLE)[/B]\n[B]2. (Section title)[/B]");
  await expect(page.getByRole("status")).toHaveText("Saved");
  await deleteDraft(page, title);
});

test("writes a Bill's Short Titles into its \"may be cited as\" line", async ({ page }) => {
  await page.goto("/drafts");
  await openNewDraft(page);
  await pick(page, /^Bill/);
  const title = `Short Titles bill ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  await page.getByRole("textbox", { name: "Draft text" }).click();
  await insert(page, "Short Titles");
  await page.getByRole("textbox", { name: "Short Titles" }).fill("Sample Pier Fees Act\nSPFA");
  await page.getByRole("button", { name: "Save Short Titles" }).click();

  await expect(page.getByRole("status")).toHaveText("Saved");
  await page.getByRole("tab", { name: "BBCode" }).click();
  await expect(page.locator("pre")).toContainText("(1) This Act may be cited as the 'Sample Pier Fees Act' or the 'SPFA'.\n");
  await page.getByRole("tab", { name: "Write" }).click();
  await insert(page, "Short Titles");
  await expect(page.getByRole("textbox", { name: "Short Titles" })).toHaveValue("Sample Pier Fees Act\nSPFA");
  await page.keyboard.press("Escape");
  await deleteDraft(page, title);
});

test("amends an Act by editing its text, which the bill restates", async ({ page }) => {
  await page.goto("/drafts");
  await openNewDraft(page);
  await pick(page, /^Amendment Bill/);
  const title = `Sample amendment ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  // Only Acts in force: not the amendment bill, nor the repealed Lighthouse Act.
  await insert(page, "Amend an Act");
  await page.getByRole("combobox", { name: "Search Acts" }).fill("Sample");
  const acts = page.getByRole("group", { name: "Acts" });
  await expect(acts.getByRole("option", { name: /^Sample Harbour Act/ })).toBeVisible();
  await expect(acts.getByRole("option", { name: /Amendment Act|Lighthouse/ })).toHaveCount(0);
  await acts.getByRole("option", { name: /^Sample Harbour Act/ }).click();

  const dialog = page.getByRole("dialog", { name: "Amend the Sample Harbour Act" });
  const act = dialog.getByRole("textbox", { name: "Text of the Sample Harbour Act" });
  const endOf = async (text: string) => {
    const line = act.locator("p", { hasText: text });
    const box = (await line.boundingBox())!;
    await line.click({ position: { x: box.width - 2, y: box.height - 4 } });
  };
  await endOf("pays a fine of 50 coins.");
  await page.keyboard.type(" Twice for repeat offenders.");
  await endOf("anchor in the harbour overnight.");
  await page.keyboard.press("Backspace");
  await expect(dialog.getByText("1 Section changed.")).toBeVisible();
  await dialog.getByRole("button", { name: "Update bill" }).click();
  await expect(dialog).toBeHidden();

  // Opened again from the bill, the changes are there to add to.
  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.getByRole("button", { name: "Edit in the Act" }).click();
  await expect(act.locator("[data-change='added']")).toHaveText(" Twice for repeat offenders.");
  await dialog.getByRole("button", { name: "Add a section" }).click();
  await page.getByRole("menuitem", { name: "To Part I, after Section 2" }).click();
  await expect(act).toBeFocused();
  await page.keyboard.type("Lighthouses");
  await expect(act.locator("[data-change='added']", { hasText: "Lighthouses" })).toHaveText("3 - Lighthouses");
  await expect(dialog.getByText("2 Sections changed.")).toBeVisible();
  await dialog.getByRole("button", { name: "Update bill" }).click();

  await page.getByRole("tab", { name: "BBCode" }).click();
  const bbcode = page.locator("pre");
  await expect(bbcode).toContainText(/\(5\) This Act amends the following Acts:\n\n\(a\) \[URL=[^\]]+\]Sample Harbour Act\[\/URL\]/);
  await expect(bbcode).toContainText(/\(1\) Part I, Section 2 of the \[URL=[^\]]+\]Sample Harbour Act\[\/URL\] is amended as follows:\n\n2 - Harbour Rules/);
  await expect(bbcode).toContainText("overnight[COLOR=rgb(184, 49, 47)][B].[/B][/COLOR]");
  await expect(bbcode).toContainText("50 coins.[COLOR=rgb(97, 189, 109)][B] Twice for repeat offenders.[/B][/COLOR]");
  await expect(bbcode).toContainText(/\(2\) Part I of the \[URL=[^\]]+\]Sample Harbour Act\[\/URL\] is amended to add the following Section after Section 2:\n\n\[COLOR=rgb\(97, 189, 109\)\]\[B\]3 - Lighthouses/);
  await expect(page.getByRole("status")).toHaveText("Saved");
  await deleteDraft(page, title);
});

test("types over a numbered line's empty field without a popover", async ({ page }) => {
  await page.goto("/drafts");
  await openNewDraft(page);
  await pick(page, /^Civil Action/);
  const title = `Placeholder ${test.info().project.name}`;
  await page.getByRole("textbox", { name: "Title" }).fill(title);

  const editor = page.getByRole("textbox", { name: "Draft text" });
  await editor.locator('[data-label="Explain what happened."]').click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.type("Theta blocked the pier.");

  await page.getByRole("tab", { name: "BBCode" }).click();
  const bbcode = page.locator("pre");
  await expect(bbcode).toContainText("II. FACTS\n1. Theta blocked the pier.\n");
  await expect(bbcode).toContainText("1. (Why these facts give rise to a claim.");
  await expect(page.getByRole("status")).toHaveText("Saved");
  await deleteDraft(page, title);
});
