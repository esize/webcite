import { describe, expect, it } from "vitest";
import { applyCorrections } from "@/admin/corrections";
import { parseBbCode } from "@/bbcode/parse";
import { describeCase, detectCaseType, detectParties, sideOfRole } from "./cases";

describe("detectParties", () => {
  it("reads block headers with counsel in brackets", () => {
    const lines = ["CIVIL ACTION", "SampleOwner (Represented by SampleLawyer, of Sample Firm)", "Plaintiff", "v.", "SampleNeighbour", "Defendant"];
    expect(detectParties("SampleOwner v. SampleNeighbour [2031] FCR 1", lines)).toEqual({
      plaintiffs: ["SampleOwner"],
      defendants: ["SampleNeighbour"],
      counsel: [{ side: "plaintiff", name: "SampleLawyer" }],
    });
  });

  it("reads several plaintiffs, inline roles and labelled roles", () => {
    expect(detectParties("x", ["SampleA (Plaintiff 1) & SampleB (Plaintiff 2)", "Plaintiffs", "v.", "SampleC", "Defendant"]).plaintiffs).toEqual([
      "SampleA",
      "SampleB",
    ]);
    expect(detectParties("x", ["SampleA, Plaintiff", "v.", "SampleB, Defendant"])).toMatchObject({
      plaintiffs: ["SampleA"],
      defendants: ["SampleB"],
    });
    expect(detectParties("x", ["Plaintiff: SampleA", "Defendant: SampleB"])).toMatchObject({ plaintiffs: ["SampleA"], defendants: ["SampleB"] });
  });

  it("falls back to the title, and reads the appeal form", () => {
    expect(detectParties("Commonwealth of Redmont v. SampleDriver [2031] FCR 2", ["CRIMINAL ACTION", "Prosecution", "v.", "SampleDriver", "Defendant"])).toMatchObject({
      plaintiffs: ["Commonwealth of Redmont"],
      defendants: ["SampleDriver"],
    });
    expect(detectParties("In re [2031] DCR 3", ["Username: SampleLawyer", "I am representing a client", "Who is your Client?: Sample Corp"])).toEqual({
      plaintiffs: ["Sample Corp"],
      defendants: [],
      counsel: [{ side: "plaintiff", name: "SampleLawyer" }],
    });
    expect(detectParties("SampleRecord [2031] FCR 4", []).plaintiffs).toEqual(["SampleRecord"]);
  });
});

it("detects the case type from the forum and the header", () => {
  expect(detectCaseType({ nodeId: 141, prefix: "Lawsuit: Pending" }, ["CRIMINAL ACTION"])).toBe("criminal");
  expect(detectCaseType({ nodeId: 141, prefix: null }, ["CIVIL ACTION"])).toBe("civil");
  expect(detectCaseType({ nodeId: 2060, prefix: null }, [])).toBe("appeal");
  expect(detectCaseType({ nodeId: 2061, prefix: null }, ["EXPUNGEMENT REQUEST"])).toBe("expungement");
});

it("maps roles to sides", () => {
  expect(["Plaintiff", "Counsel for the Prosecution", "Appellee", "Witness", "Judge"].map(sideOfRole)).toEqual([
    "plaintiff",
    "plaintiff",
    "defendant",
    "other",
    "court",
  ]);
});

describe("describeCase", () => {
  const thread = { title: "SampleOwner v. SampleNeighbour [2031] FCR 1", nodeId: 141, prefix: "Lawsuit: Pending" };
  const post = (postId: number, authorId: number, authorName: string, message: string) => ({
    postId,
    authorId,
    authorName,
    position: postId - 1,
    postedAt: new Date(Date.UTC(2031, 0, postId)),
    nodes: parseBbCode(message),
  });
  const posts = [
    post(1, 10, "SampleLawyer", "CIVIL ACTION\nSampleOwner\nPlaintiff\nv.\nSampleNeighbour\nDefendant"),
    post(2, 20, "SampleJudge", "[summons]@SampleNeighbour is summoned.[/summons]"),
    post(3, 30, "SampleNeighbour", "ANSWER TO COMPLAINT\nWe deny it."),
    post(4, 10, "SampleLawyer", "OBJECTION - RELEVANCE\nNot relevant."),
  ];

  it("gives each filing a side from its author's role", () => {
    const info = describeCase(thread, posts, applyCorrections([]), new Set(), new Set());
    expect(info.caseType).toBe("civil");
    expect(info.participants).toEqual([
      { name: "SampleOwner", forumUserId: null, role: "Plaintiff" },
      { name: "SampleNeighbour", forumUserId: 30, role: "Defendant" },
      { name: "SampleLawyer", forumUserId: 10, role: "Counsel for the Plaintiff" },
    ]);
    expect([...info.filings.values()].map((filing) => [filing.type, filing.side])).toEqual([
      ["complaint", "plaintiff"],
      ["summons", "court"],
      ["answer", "defendant"],
      ["objection", "plaintiff"],
    ]);
  });

  it("lets Corrections override the type, people and filings", () => {
    const row = (field: string, value: unknown, postId: number | null = null) => ({
      correctionId: 1,
      threadId: 1,
      postId,
      field,
      value,
      createdByDiscordId: "1",
      createdByName: "Admin",
      createdAt: new Date(0),
      revertedAt: null,
      revertedByDiscordId: null,
    });
    const corrections = applyCorrections([
      row("case_type", { caseType: "criminal" }),
      row("participants", { participants: [{ name: "SampleLawyer", forumUserId: 10, role: "Defendant" }] }),
      row("filing_type", { type: "motion", detail: "Motion to Strike" }, 4),
    ] as Parameters<typeof applyCorrections>[0]);
    const info = describeCase(thread, posts, corrections, new Set(), new Set());
    expect(info.caseType).toBe("criminal");
    expect(info.detectedCaseType).toBe("civil");
    expect(info.filings.get(4)).toMatchObject({ type: "motion", detail: "Motion to Strike", isCorrected: true, side: "defendant" });
    expect(info.filings.get(4)?.detected.type).toBe("objection");
  });
});
