import { expect, it } from "vitest";
import { forumTargets, internalHref } from "./internal-links";

const links = {
  threads: new Map([[12, "/threads/12"]]),
  posts: new Map([[34, "/threads/12#post-34"]]),
};

it("finds linked and quoted threads and posts", () => {
  expect(
    forumTargets([
      "See [URL='https://www.democracycraft.net/threads/sample-act.12/']the Act[/URL]",
      '[QUOTE="Sample, post: 34, member: 1"]text[/QUOTE] and https://www.democracycraft.net/threads/sample.99/post-56',
    ]),
  ).toEqual({ threadIds: [12, 99], postIds: [56, 34] });
});

it("points forum links at Webcite's pages, preferring the post", () => {
  expect(internalHref(links, "https://www.democracycraft.net/threads/sample-act.12/")).toBe("/threads/12");
  expect(internalHref(links, "https://www.democracycraft.net/posts/34/")).toBe("/threads/12#post-34");
  expect(internalHref(links, "https://www.democracycraft.net/threads/sample-act.12/#post-34")).toBe("/threads/12#post-34");
  // A post Webcite doesn't have falls back to its thread, and unknown documents stay on the forum.
  expect(internalHref(links, "https://www.democracycraft.net/threads/sample-act.12/post-77")).toBe("/threads/12");
  expect(internalHref(links, "https://www.democracycraft.net/threads/other.5/")).toBeNull();
  expect(internalHref(links, "https://example.test/threads/x.12/")).toBeNull();
});
