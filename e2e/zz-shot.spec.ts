import { test } from "@playwright/test";
import { signInAs } from "./auth";
test("shot", async ({ page, context }) => {
  await signInAs(context, "admin");
  for (const id of [3, 1]) {
    await page.goto("/threads/" + id);
    await page.waitForTimeout(800);
    await page.screenshot({ path: "/private/tmp/claude-501/-Users-evan--t3-worktrees-webcite-t3-9005e8b6-d1f5b72aa4937730/54bd2b03-73ea-4038-93eb-a4584fd7f796/scratchpad/shots/" + test.info().project.name + "-" + id + ".png", fullPage: true });
    const aside = page.locator("aside > div");
    await aside.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.waitForTimeout(300);
    await page.screenshot({ path: "/private/tmp/claude-501/-Users-evan--t3-worktrees-webcite-t3-9005e8b6-d1f5b72aa4937730/54bd2b03-73ea-4038-93eb-a4584fd7f796/scratchpad/shots/" + test.info().project.name + "-" + id + "-aside.png" });
  }
});
