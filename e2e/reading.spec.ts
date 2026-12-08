import { expect, test } from "@playwright/test";
import { signInAs } from "./auth";

test.beforeEach(async ({ context }) => {
  await signInAs(context, "reader");
});

test("search finds a passage and opens it", async ({ page, isMobile }) => {
  await page.goto("/search?q=anchor+overnight");
  const result = page.getByRole("link", { name: "Sample Harbour Act" });
  await expect(result).toBeVisible();
  await expect(page.locator("mark").first()).toBeVisible();
  await result.click();
  await expect(page).toHaveURL(/\/threads\/1#p\d+/);
  await expect(page.getByRole("heading", { name: "Sample Harbour Act", level: 1 })).toBeVisible();
  if (!isMobile) await expect(page.getByRole("link", { name: /§ 2/ })).toBeVisible();
});

test("cites a passage with a forum link and saves it", async ({ page }) => {
  await page.goto("/threads/1");
  await page.getByText("(a) A boat that anchors overnight pays a fine of 50 coins.").click();
  await expect(page).toHaveURL(/#p\d+$/);

  const panel = page.locator("aside");
  await expect(panel.getByRole("heading", { name: "Cite this passage" })).toBeVisible();
  const citation = await panel.locator("pre").first().textContent();
  expect(citation).toBe("[URL=https://www.democracycraft.net/posts/10/]Sample Harbour Act[/URL], Part I § 2(1)(a)");
  expect(citation).not.toContain("127.0.0.1");

  await panel.getByRole("button", { name: "Save citation" }).click();
  await expect(page.getByText("Citation saved")).toBeVisible();
  await panel.getByRole("button", { name: "Bookmark", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Bookmarked" })).toBeVisible();
  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: "Saved citations (1)" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bookmarks (1)" })).toBeVisible();
  await page.getByRole("link", { name: "Sample Harbour Act" }).first().click();
  await expect(page).toHaveURL(/\/threads\/1#p\d+$/);

  // Saved items are kept on the server, so remove them for the next run.
  await page.goto("/saved");
  const bookmarks = page.locator("section", { has: page.getByRole("heading", { name: /^Bookmarks/ }) });
  await bookmarks.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("heading", { name: "Bookmarks (0)" })).toBeVisible();
  await bookmarks.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("heading", { name: "Bookmarks (1)" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bookmarks (1)" })).toBeVisible();

  await page.getByRole("button", { name: "Remove" }).first().click();
  await expect(page.getByRole("heading", { name: "Saved citations (0)" })).toBeVisible();
  await bookmarks.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("heading", { name: "Bookmarks (0)" })).toBeVisible();
  // Removing shows at once; wait for the server, so the next run starts with nothing saved.
  await expect(bookmarks.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Saved citations (0)" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bookmarks (0)" })).toBeVisible();
});

test("shows amendment history with its Assent", async ({ page }) => {
  await page.goto("/threads/1");
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.getByText(/Assented/).first()).toBeVisible();
  await expect(page.locator("article").getByText("Amendment", { exact: true }).first()).toBeVisible();
});

test("shows the contents as a menu on small screens", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Phones only");
  await page.goto("/threads/1");
  await page.getByRole("button", { name: "Contents" }).click();
  await page.getByRole("link", { name: /§ 2 · Harbour Rules/ }).click();
  await expect(page).toHaveURL(/#p\d+$/);
});

test("shows a Case's outcome and warns about a shared case number", async ({ page }) => {
  await page.goto("/threads/2");
  const details = page.locator("#case-details");
  await expect(details.getByText("Outcome", { exact: true })).toBeVisible();
  await expect(details.getByText(/Read the verdict/)).toBeVisible();
  await expect(page.getByText(/2 Cases use \[2031\] FCR 7/)).toBeVisible();
});

test("shows only a notice for removed documents", async ({ page }) => {
  await page.goto("/threads/4");
  await expect(page.getByText("No longer available")).toBeVisible();
  await expect(page.getByText("Secret Removed Act")).toHaveCount(0);
  await page.goto("/search?q=removed&all=1");
  await expect(page.getByText("Secret Removed Act")).toHaveCount(0);
});

test("fits the screen without sideways scrolling", async ({ page }) => {
  for (const path of ["/", "/search?q=harbour", "/threads/1", "/threads/2", "/saved"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("search works from the keyboard", async ({ page }) => {
  await page.goto("/search");
  const input = page.getByRole("searchbox", { name: "Search" }).last();
  await input.fill("lighthouse");
  await input.press("Enter");
  await expect(page).toHaveURL(/q=lighthouse/);
  await expect(page.getByText(/0 documents|1 document/)).toBeVisible();
});

test("the header's search palette suggests documents and remembers searches", async ({ page, isMobile }) => {
  await page.goto("/browse");
  await page.getByRole("button", { name: "Search the law" }).click();
  const palette = page.getByRole("dialog");
  const input = palette.getByRole("combobox", { name: "Search the law" });
  await input.fill("Harbour");
  await expect(palette.getByRole("option", { name: /^Sample Harbour Act/ }).first()).toBeVisible();
  // Enter runs the full search, which is the first choice.
  await input.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=Harbour$/);

  if (!isMobile) await page.keyboard.press("Control+k");
  else await page.getByRole("button", { name: "Search the law" }).click();
  await expect(palette.getByRole("option", { name: /^Harbour Forget/ })).toBeVisible();
  await palette.getByRole("combobox").fill("legislation");
  await expect(palette.getByRole("option", { name: "Legislation", exact: true })).toBeVisible();
  await palette.getByRole("combobox").fill("Sample Harbour");
  await palette.getByRole("option", { name: /Sample Harbour Act/ }).first().click();
  await expect(page).toHaveURL(/\/threads\/\d+/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("links a motion to its response and the Order that decided it", async ({ page, isMobile }) => {
  await page.goto("/threads/5");
  const motion = page.locator("#post-51");
  await expect(motion.locator("[data-slot=collapsible-trigger]").getByText("Motion to Dismiss", { exact: true })).toBeVisible();
  await expect(motion.locator("[data-slot=collapsible-trigger]").getByText("Denied", { exact: true })).toBeVisible();
  await expect(page.locator("#post-53 [data-slot=collapsible-trigger]").getByText("on Motion to Dismiss")).toBeVisible();

  await motion.locator("[data-slot=collapsible-trigger]").click();
  await expect(motion.getByRole("link", { name: /Response to Motion to Dismiss/ })).toBeVisible();
  await expect(motion.getByRole("link", { name: /Order: Denied/ })).toBeVisible();
  if (!isMobile) {
    await page.goto("/search?q=pier&type=court&filing=motion&result=Denied");
    await expect(page.getByRole("link", { name: /Eta v. Theta/ })).toBeVisible();
  }
});

test("shows a Case's claims, outcome and dates", async ({ page }) => {
  await page.goto("/threads/5");
  const claims = page.locator("section", { has: page.getByRole("heading", { name: "Claims" }) });
  await expect(claims.getByText("Theta broke the Sample Harbour Act § 2(1)(a).")).toBeVisible();
  // Cited laws WebCite has link to WebCite's copy, at the cited section.
  await expect(claims.getByRole("link", { name: "Sample Harbour Act" })).toHaveAttribute("href", /^\/threads\/1#p\d+$/);
  await expect(claims.getByText("$50 in damages")).toBeVisible();

  await page.goto("/threads/2");
  const details = page.locator("section", { has: page.getByRole("heading", { name: "Case details", level: 2 }) });
  await expect(details.getByText("For the Plaintiff", { exact: true })).toBeVisible();
  await expect(details.getByText("Filed", { exact: true })).toBeVisible();
  await expect(details.getByText("Decided", { exact: true })).toBeVisible();
});

test("links an appeal to its original Case, and shows exhibits and citations", async ({ page }) => {
  await page.goto("/threads/6");
  const details = page.locator("section", { has: page.getByRole("heading", { name: "Case details", level: 2 }) });
  await expect(details.getByText("Appeal", { exact: true })).toBeVisible();
  await details.getByRole("link", { name: "Eta v. Theta [2031] FCR 11" }).click();
  await expect(page).toHaveURL(/\/threads\/5$/);

  const original = page.locator("section", { has: page.getByRole("heading", { name: "Case details", level: 2 }) });
  await expect(original.getByRole("link", { name: "In re [2031] FCR 11 | [2031] SCR 1" })).toBeVisible();

  const evidence = page.locator("#post-54");
  await evidence.locator("[data-slot=collapsible-trigger]").click();
  await expect(evidence.getByRole("link", { name: "P-001" })).toHaveAttribute("href", "https://example.test/pier.png");
  // Two Cases share [2031] FCR 7, so both are listed.
  await expect(evidence.getByRole("link", { name: "Alpha v. Beta [2031] FCR 7" })).toBeVisible();
  await expect(evidence.getByRole("link", { name: "Gamma v. Delta [2031] FCR 7" })).toBeVisible();
  await expect(page.getByText("Exhibits (1)")).toBeVisible();
});

test("doesn't count an appeal as another Case with the same number", async ({ page }) => {
  await page.goto("/threads/5");
  await expect(page.getByText(/Cases use \[2031\] FCR 11/)).toHaveCount(0);
});

test("the Citator lists the Cases that cite a document", async ({ page }) => {
  await page.goto("/threads/1");
  const panel = page.locator("section", { has: page.getByRole("heading", { name: "Cited by", level: 2 }) });
  await expect(panel.getByRole("link", { name: "Eta v. Theta [2031] FCR 11" })).toBeVisible();
  await expect(panel.getByText("still good law")).toBeVisible();

  // Other legislation's own text counts too; comments on it don't.
  await expect(panel.getByRole("link", { name: "Sample Pier Act" })).toBeVisible();
  await expect(
    panel.locator("li", { has: page.getByRole("link", { name: "Sample Pier Act" }) }).getByText("Legislation · 1 post cites it"),
  ).toBeVisible();

  await panel.getByRole("link", { name: "Show where it's cited" }).click();
  await expect(page.getByRole("heading", { name: "Cited by 3 documents", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Complaint (Civil Action)" }).click();
  await expect(page).toHaveURL(/\/threads\/5#post-50$/);

  // [2031] FCR 7 is shared by two Cases, so citations by that number are flagged.
  await page.goto("/threads/2");
  const shared = page.locator("section", { has: page.getByRole("heading", { name: "Cited by", level: 2 }) });
  await expect(shared.getByRole("link", { name: "Eta v. Theta [2031] FCR 11" })).toBeVisible();
  await expect(shared.getByText(/Another Case shares this case number/)).toBeVisible();
});

test("links in posts open WebCite's copy of cited documents", async ({ page }) => {
  await page.goto("/threads/5");
  const complaint = page.locator("#post-50");
  await complaint.locator("[data-slot=collapsible-trigger]").click();
  const act = complaint.locator(".bb-content").getByRole("link", { name: "Sample Harbour Act" });
  await expect(act).toHaveAttribute("href", /^\/threads\/1#p\d+$/);
  // It opens the Act at § 2(1)(a), the cited section.
  await act.click();
  await expect(page).toHaveURL(/\/threads\/1#p\d+$/);
  const anchor = new URL(page.url()).hash.slice(1);
  await expect(page.locator(`[id="${anchor}"]`)).toContainText("A boat that anchors overnight pays a fine of 50 coins.");
  await page.goBack();

  const response = page.locator("#post-52");
  await response.locator("[data-slot=collapsible-trigger]").click();
  await expect(response.getByRole("link", { name: "Author said:" })).toHaveAttribute("href", "/threads/5#post-51");
});

test("the side panel scrolls on its own on wide screens", async ({ page, isMobile }) => {
  test.skip(isMobile, "The panel sits below the document on phones");
  await page.goto("/threads/5");
  const panel = page.locator("aside").last().locator("> div");
  await expect(panel).toHaveCSS("overflow-y", "auto");
  await expect(panel).toHaveCSS("position", "sticky");
});

test("finds an Act by its Short Title", async ({ page }) => {
  await page.goto("/search?q=SHA");
  await page.getByRole("link", { name: "Sample Harbour Act" }).first().click();
  await expect(page.getByText("Also cited as SHA")).toBeVisible();

  await page.getByRole("button", { name: "SHA", exact: true }).click();
  await page.getByRole("tab", { name: "Text" }).click();
  await expect(page.getByText("SHA (https://www.democracycraft.net/posts/10/)")).toBeVisible();
});

test("one passage is selected at a time, and clicking it again deselects it", async ({ page }) => {
  await page.goto("/threads/1");
  const first = page.getByText("(1) This Act may be cited as the Sample Harbour Act, or the SHA.");
  const second = page.getByText("(a) A boat that anchors overnight pays a fine of 50 coins.");
  const selected = page.locator("[data-selected-passage]");
  const panel = page.locator("aside");

  // Arriving from a link selects that passage; choosing another replaces it.
  await second.click();
  const anchor = new URL(page.url()).hash;
  await page.goto(`/threads/1${anchor}`);
  await expect(selected).toHaveCount(1);
  await first.click();
  await expect(selected).toHaveCount(1);
  await expect(selected).toContainText("This Act may be cited");
  // The passage arrived at is no longer highlighted.
  await expect(page.locator(`[id="${anchor.slice(1)}"]`)).toHaveCSS("outline-style", "none");

  await first.click();
  await expect(selected).toHaveCount(0);
  await expect(page).toHaveURL(/\/threads\/1$/);
  await expect(panel.getByRole("heading", { name: "Cite this document" })).toBeVisible();
});

test("cites a whole filing with a link to its post", async ({ page }) => {
  await page.goto("/threads/5");
  const panel = page.locator("aside").last();
  const motion = page.locator("#post-51");
  await motion.locator("[data-slot=collapsible-trigger]").click();
  await motion.getByRole("link", { name: "Cite this filing" }).click();

  await expect(panel.getByRole("heading", { name: "Cite this filing" })).toBeVisible();
  await expect(panel.getByText("[URL=https://www.democracycraft.net/posts/51/]Eta v. Theta [2031] FCR 11[/URL], Post #2")).toBeVisible();

  // Arriving at a filing's link, such as from the Citator, cites that filing.
  await page.goto("/threads/5#post-53");
  await expect(panel.getByText("[URL=https://www.democracycraft.net/posts/53/]Eta v. Theta [2031] FCR 11[/URL], Post #4")).toBeVisible();
  await panel.getByRole("button", { name: "Cite the whole document instead" }).click();
  await expect(panel.getByRole("heading", { name: "Cite this document" })).toBeVisible();
});

test("links amendment bills and the Acts they amend", async ({ page }) => {
  await page.goto("/threads/1");
  const amendedBy = page.locator("section", { has: page.getByRole("heading", { name: "Amended by", level: 2 }) });
  await amendedBy.getByRole("link", { name: "Sample Harbour Fees Amendment Act" }).click();
  await expect(page).toHaveURL(/\/threads\/8$/);

  const amends = page.locator("section", { has: page.getByRole("heading", { name: "Amends", level: 2 }) });
  await expect(amends.getByRole("link", { name: "Sample Harbour Act" })).toHaveAttribute("href", "/threads/1");
});

/** A one-page PDF with a line of text, with correct byte offsets. */
function samplePdf(text: string): Buffer {
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

test("draws a PDF attachment on the page instead of downloading it", async ({ page }) => {
  // The viewer route fetches from the forum; tests answer for it instead.
  let requested = "";
  await page.route("**/attachments/900/view", (route) => {
    requested = route.request().url();
    return route.fulfill({ status: 200, contentType: "application/pdf", body: samplePdf("Sample pier lease terms") });
  });
  await page.goto("/threads/5");
  const evidence = page.locator("#post-54");
  await evidence.locator("[data-slot=collapsible-trigger]").click();
  await evidence.getByRole("button", { name: "Sample pier lease.pdf" }).click();

  const viewer = page.getByRole("dialog", { name: "Sample pier lease.pdf" });
  await expect(viewer).toBeVisible();
  await expect.poll(() => requested).toContain("/attachments/900/view");
  await expect(viewer.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  await expect(viewer.getByRole("group", { name: "Page 1 of 1" }).locator("canvas")).toBeVisible();
  // The text is drawn as selectable text over the page.
  await expect(viewer.locator(".textLayer")).toContainText("Sample pier lease terms");
  await expect(viewer.locator("iframe")).toHaveCount(0);
  await expect(viewer.getByRole("link", { name: "Download from the forum" })).toHaveAttribute(
    "href",
    "https://www.democracycraft.net/attachments/900/",
  );

  await expect(viewer.getByRole("link", { name: "Open original" })).toHaveAttribute("href", "/attachments/900/view");

  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  // Opening the viewer doesn't select the passage around it for citing.
  await expect(page.locator("[data-selected-passage]")).toHaveCount(0);
});

test("opens images over the page, fitted, and at full size on a click", async ({ page }) => {
  // A large image, larger than any screen, stands in for the outside image.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="2000"><rect width="3000" height="2000" fill="teal"/></svg>';
  await page.route("https://example.test/pier.png", (route) => route.fulfill({ status: 200, contentType: "image/svg+xml", body: svg }));
  await page.goto("/threads/5");
  const evidence = page.locator("#post-54");
  await evidence.locator("[data-slot=collapsible-trigger]").click();
  await evidence.getByRole("button", { name: "Load image from example.test" }).click();
  await evidence.getByRole("button", { name: "Enlarge: Image from example.test" }).click();

  const lightbox = page.getByRole("dialog", { name: "Image from example.test" });
  await expect(lightbox).toBeVisible();
  const image = lightbox.getByRole("img", { name: "Image from example.test" });
  const viewport = page.viewportSize()!;
  await expect.poll(async () => (await image.boundingBox())?.width ?? 0).toBeLessThanOrEqual(viewport.width);

  await lightbox.getByRole("button", { name: "Show at full size" }).click();
  await expect.poll(async () => (await image.boundingBox())?.width).toBe(3000);
  await lightbox.getByRole("button", { name: "Fit to the screen" }).click();
  await expect.poll(async () => (await image.boundingBox())?.width ?? 0).toBeLessThanOrEqual(viewport.width);
  await expect(lightbox.getByRole("link", { name: "Open original" })).toHaveAttribute("href", "https://example.test/pier.png");

  // A click on the dimmed page closes it, as do Esc and ×.
  await page.mouse.click(4, viewport.height - 4);
  await expect(lightbox).toBeHidden();
  await evidence.getByRole("button", { name: "Enlarge: Image from example.test" }).click();
  await page.keyboard.press("Escape");
  await expect(lightbox).toBeHidden();
  await evidence.getByRole("button", { name: "Enlarge: Image from example.test" }).click();
  await lightbox.getByRole("button", { name: "Close" }).click();
  await expect(lightbox).toBeHidden();
  // Enlarging an image doesn't select the passage around it for citing.
  await expect(page.locator("[data-selected-passage]")).toHaveCount(0);
});

test("filters browse lists, keeping the filters in the URL", async ({ page }) => {
  const isMobile = test.info().project.name === "mobile";
  await page.goto("/browse");
  await expect(page.getByRole("heading", { name: "Browse", level: 1 })).toBeVisible();
  await page.getByRole("navigation", { name: "Collections" }).getByRole("link", { name: /Cases/ }).click();
  await expect(page).toHaveURL(/kind=court/);
  await expect(page.getByRole("status")).toHaveText(/^\d+ documents?/);

  // Phones keep the filters in a side panel.
  if (isMobile) await page.getByRole("button", { name: /^Filters/ }).click();
  const filters = isMobile ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Filters" });
  await filters.getByRole("link", { name: /^Appealed\s*\d/ }).click();
  await expect(page).toHaveURL(/appealed=yes/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Eta v. Theta [2031] FCR 11" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Gamma v. Delta [2031] FCR 7" })).toHaveCount(0);
  await page.getByRole("link", { name: "Remove filter: Appealed" }).click();
  await expect(page).not.toHaveURL(/appealed/);

  await page.goto("/browse?kind=legislation");
  await page.getByLabel("Title contains").fill("pier");
  await page.getByLabel("Title contains").press("Enter");
  await expect(page).toHaveURL(/q=pier/);
  await expect(page.getByRole("status")).toHaveText("1 document");
  await page.getByRole("group", { name: "Sort" }).getByRole("button", { name: "Most cited" }).click();
  await expect(page).toHaveURL(/q=pier.*sort=cited|sort=cited.*q=pier/);
  await expect(page.getByRole("link", { name: "Sample Pier Act" })).toBeVisible();
});

test("hovering an exhibit's number in a Case shows the exhibit", async ({ page }) => {
  test.skip(test.info().project.name !== "desktop", "Hover cards need a mouse");
  await page.goto("/threads/2");
  const mention = page.locator("[data-exhibit-ref='P-001']").first();
  if (!(await mention.isVisible())) await page.locator("#post-20 [data-slot=collapsible-trigger]").first().click();
  await mention.hover();
  const card = page.locator("[data-slot='hover-card-content']");
  await expect(card.getByText("Moored at the pier at 2am.")).toBeVisible();
  await expect(card.getByText("Post #1")).toBeVisible();
  await expect(card.getByText("P-001: Harbour log")).toBeVisible();
});
