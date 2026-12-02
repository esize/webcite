import { describe, expect, it } from "vitest";
import { draftProblems, linkedUrls } from "./checks";

const link = (href: string) => ({ type: "text", text: "Act", marks: [{ type: "link", attrs: { href } }] });
const doc = {
  type: "doc",
  content: [
    { type: "paragraph", content: [link("https://www.democracycraft.net/posts/90/"), link("https://www.democracycraft.net/posts/90/")] },
    { type: "paragraph", content: [{ type: "field", attrs: { key: "text", label: "Reason 1", value: "" } }, { type: "field", attrs: { key: "day", label: "day", value: "" } }] },
  ],
};

describe("draft checks", () => {
  it("finds each linked address once", () => {
    expect(linkedUrls(doc)).toEqual(["https://www.democracycraft.net/posts/90/"]);
  });

  it("reports empty fields, and repealed citations still in the Draft", () => {
    const repealed = [
      { url: "https://www.democracycraft.net/posts/90/", title: "Old Act", status: "Repealed" },
      { url: "https://www.democracycraft.net/posts/91/", title: "Removed since", status: "Rescinded" },
    ];
    expect(draftProblems(doc, repealed)).toEqual({ emptyFields: ["Reason 1"], repealed: [repealed[0]] });
  });
});
