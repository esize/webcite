import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { detectShortTitles, detectShortTitlesIn, otherShortTitles, shortTitlesOf } from "./short-titles";

describe("detectShortTitles", () => {
  it.each([
    ["(1) This Act may be cited as the 'Legislative Standards Act.'", ["Legislative Standards Act"]],
    ["(1). This Act may be cited as the “Drugs Act”.", ["Drugs Act"]],
    ["(1) This Act may be cited as the “Sign Abuse Act”", ["Sign Abuse Act"]],
    ["(1) This Act may be cited as the 'Plot Regulations Act,' or the ‘PRA’", ["Plot Regulations Act", "PRA"]],
    ["(1) This Act may be cited as the “Meat and Agriculture Exclusivity Reform Act” or the “MAERA” for short.", ["Meat and Agriculture Exclusivity Reform Act", "MAERA"]],
    ["This Act may be cited as the “Mass Animal Murder Act” or as “MAMA”", ["Mass Animal Murder Act", "MAMA"]],
    ["(1) This Act may be cited as the \"National Tax Reform Act\" or NTRA.", ["National Tax Reform Act", "NTRA"]],
    ["(1) This Act may be cited as the 'BSASA Sunset Act' or ‘BSASASA.’", ["BSASA Sunset Act", "BSASASA"]],
    ["(1) This Act may be cited as “Mich’s Law” or the \"Election Law Amendment Act.\"", ["Mich’s Law", "Election Law Amendment Act"]],
    ["(1) This Act may be cited as the 'Appropriations Act — DEC 2025.'", ["Appropriations Act — DEC 2025"]],
    ["(1) This Resolution may be cited as the ‘New Congressional Members Guide Resolution’ or the 'NCMGR'.", ["New Congressional Members Guide Resolution", "NCMGR"]],
    ["This Act may be cited as the Redmont Corporate Entities Act, or the RCEA.", ["Redmont Corporate Entities Act", "RCEA"]],
    ["This Act may be cited as the “Life or Death Act” or the “LDA”.", ["Life or Death Act", "LDA"]],
    ["(1) This Act may be cited as the 'Legal Damages Act.', ‘Damages Law’ or ‘The Law of Damages’", ["Legal Damages Act", "Damages Law", "The Law of Damages"]],
    ["This Act may be cited as the ‘Heritage, Observance, and National Occasion of Remembrance Act’ or the ‘HONOR Act’.", ["Heritage, Observance, and National Occasion of Remembrance Act", "HONOR Act"]],
    ["This Act may be cited as the “Severely Limit Interactions of Murder and Execution  Act”.", ["Severely Limit Interactions of Murder and Execution Act"]],
    ["(1) This Act may be cited as the 'Drugs Act'. (2) This Act shall be enacted or repealed.", ["Drugs Act"]],
  ])("reads %s", (line, expected) => {
    expect(detectShortTitles([line])).toEqual(expected);
  });

  it("uses only the first clause, so quoted Acts later in the text are ignored", () => {
    expect(
      detectShortTitles([
        "1 - Short Title",
        "(1) This Act may be cited as the 'Sample Amendment Act'.",
        "(2) Replace \"This Act may be cited as the 'Sample Act'\".",
      ]),
    ).toEqual(["Sample Amendment Act"]);
  });

  it("ignores defined terms that aren't the document's own name", () => {
    expect(detectShortTitles(["The Redmont Sporting Commission (hereinafter referred to as the \"RSC\") is hereby established."])).toEqual([]);
  });
});

it("reads the lines of BBCode posts", () => {
  const post = parseBbCode("[B]1 - Short Title[/B]\n(1) This Act may be cited as the [I]Sample Harbour Act[/I] or the [I]SHA[/I].");
  expect(detectShortTitlesIn([post])).toEqual(["Sample Harbour Act", "SHA"]);
});

it("leaves out Short Titles that match the title", () => {
  expect(otherShortTitles(["Sample Harbour Act", "SHA"], "Sample Harbour Act.")).toEqual(["SHA"]);
});

describe("shortTitlesOf", () => {
  const posts = [
    { postId: 2, message: "This Act may be cited as the 'Comment Act'." },
    { postId: 3, message: "(1) This Act may be cited as the 'Sample Act' or the 'SA'." },
  ];

  it("reads the first post, then posts marked as the Act's text, and ignores comments", () => {
    expect(shortTitlesOf(posts, 3, { postRoles: new Map() })).toEqual({ detected: ["Sample Act", "SA"], current: ["Sample Act", "SA"] });
    expect(shortTitlesOf([{ postId: 1, message: "Preamble" }, ...posts], 1, { postRoles: new Map([[3, "act_text"]]) }).detected).toEqual([
      "Sample Act",
      "SA",
    ]);
  });

  it("uses an admin's list instead of the detected one", () => {
    expect(shortTitlesOf(posts, 3, { postRoles: new Map(), shortTitles: [] })).toEqual({ detected: ["Sample Act", "SA"], current: [] });
  });
});
