import { describe, expect, it } from "vitest";
import { caseNumber, documentCitation, formatCitation, passageCitation } from "./citations";

const FORUM = "https://www.democracycraft.net";

describe("citations", () => {
  it("formats BBCode, plain text and Markdown with only a forum link", () => {
    const citation = formatCitation({ title: "Alpha v. Beta [2031] FCR 7", url: `${FORUM}/posts/9/`, pinpoint: "Post #3" });
    expect(citation).toEqual({
      bbcode: `[URL=${FORUM}/posts/9/]Alpha v. Beta [2031] FCR 7[/URL], Post #3`,
      plain: `Alpha v. Beta [2031] FCR 7, Post #3 (${FORUM}/posts/9/)`,
      markdown: `[Alpha v. Beta \\[2031\\] FCR 7](${FORUM}/posts/9/), Post #3`,
    });
    for (const text of Object.values(citation)) expect(text).not.toMatch(/127\.0\.0\.1|localhost|webcite/i);
  });

  it("links a document to its first post", () => {
    expect(documentCitation({ threadId: 5, title: "Sample Act", firstPostId: 50 }).plain).toBe(
      `Sample Act (${FORUM}/posts/50/)`,
    );
  });

  it("cites legislation by section and everything else by post number", () => {
    const first = { postId: 50, postNumber: 1, label: "Part II § 3(1)(a)", isFirstPost: true };
    expect(passageCitation("Sample Act", false, first)).toEqual({
      title: "Sample Act",
      url: `${FORUM}/posts/50/`,
      pinpoint: "Part II § 3(1)(a)",
    });
    expect(passageCitation("Sample Act", false, { ...first, label: null }).pinpoint).toBeNull();
    expect(passageCitation("Sample Act", false, { ...first, postId: 51, postNumber: 4, isFirstPost: false })).toEqual({
      title: "Sample Act",
      url: `${FORUM}/posts/51/`,
      pinpoint: "Post #4",
    });
    expect(passageCitation("Alpha v. Beta", true, { ...first, postNumber: 1 }).pinpoint).toBe("Post #1");
  });

  it("reads case numbers from titles", () => {
    expect(caseNumber("Alpha v. Beta [2031] fcr 007")).toBe("[2031] FCR 7");
    expect(caseNumber("In re: Sample, Operator [2031] FCR E001")).toBeNull();
  });
});
