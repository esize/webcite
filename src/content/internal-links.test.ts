import { describe, expect, it } from "vitest";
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

describe("section links", () => {
  const act = {
    threads: new Map([[12, "/threads/12"], [118, "/threads/118"]]),
    posts: new Map<number, string>(),
    sections: new Map([
      [
        12,
        [
          { anchor: "p1", label: "Part I", lead: "PART I" },
          { anchor: "p2", label: "Part I § 2", lead: "2 - Harbour Rules" },
          { anchor: "p3", label: "Part I § 2(1)", lead: "(1) A boat must not" },
          { anchor: "p4", label: "Part I § 2(1)(a)", lead: "(a) A boat that anchors" },
          { anchor: "p5", label: "Part V", lead: "PART V" },
          { anchor: "p6", label: "Part V § 3(c)", lead: "(c) Slander is" },
        ],
      ],
      [118, [{ anchor: "p9", label: null, lead: "Rule 4.8 (Interrogatories)" }, { anchor: "p8", label: null, lead: "Rule 4 (Discovery)" }]],
    ]),
  };
  const link = (url: string, text = "", after = "") => internalHref(act, url, text, after);
  const ACT = "https://www.democracycraft.net/threads/sample-act.12/";

  it("reads the section from the words after the link", () => {
    expect(link(ACT, "Sample Act", " § 2(1)(a), which says")).toBe("/threads/12#p4");
    expect(link(ACT, "RCCA", " Part V, Section §3(c) for slander")).toBe("/threads/12#p6");
    // Subsections Webcite can't find fall back to the nearest one it can.
    expect(link(ACT, "Sample Act", " s. 2(1)(z)")).toBe("/threads/12#p3");
  });

  it("reads the section from the link text or the forum's heading anchor", () => {
    expect(link(ACT, "Sample Act -- Section 2 - Harbour Rules")).toBe("/threads/12#p2");
    expect(link(`${ACT}#-part-v-disrupting-the-peace`, "Sample Act")).toBe("/threads/12#p5");
    expect(link("https://www.democracycraft.net/threads/court-rules.118/#-rule-4-8-interrogatories", "Rule 4.8")).toBe("/threads/118#p9");
    expect(link("https://www.democracycraft.net/threads/court-rules.118/", "Court Rule 4")).toBe("/threads/118#p8");
  });

  it("links to the document when no section is named or found", () => {
    expect(link(ACT, "Sample Act", " applies here")).toBe("/threads/12");
    expect(link(ACT, "Sample Act", " and later, in § 2")).toBe("/threads/12");
    expect(link(ACT, "Sample Act", " § 99")).toBe("/threads/12");
  });
});

it("reads dotted section numbers, and a part in the link with the section after it", () => {
  const act = {
    threads: new Map([[12, "/threads/12"]]),
    posts: new Map<number, string>(),
    sections: new Map([
      [
        12,
        [
          { anchor: "p1", label: "Part XI", lead: "PART XI" },
          { anchor: "p2", label: "Part XI § 7", lead: "7 - Duties" },
          { anchor: "p3", label: "Part XI § 9(1)(a)", lead: "(a) Fees" },
        ],
      ],
    ]),
  };
  const ACT = "https://www.democracycraft.net/threads/sample-act.12/";
  expect(internalHref(act, ACT, "Sample Act", " § 9.1.a (formerly)")).toBe("/threads/12#p3");
  expect(internalHref(act, ACT, "RCCA, Part XI", ", Section 7, by failing")).toBe("/threads/12#p2");
});
