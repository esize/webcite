import { describe, expect, it } from "vitest";
import { applyCorrections } from "@/admin/corrections";
import { parseBbCode } from "@/bbcode/parse";
import { describeCase, detectCaseType, detectParties } from "./cases";
import { buildDirectory, EMPTY_DIRECTORY } from "./people";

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

  const directory = buildDirectory(
    [
      { personId: 1, kind: "individual", displayName: "SampleLawyer" },
      { personId: 2, kind: "individual", displayName: "SampleJudge" },
      { personId: 3, kind: "individual", displayName: "Neighbour" },
      { personId: 4, kind: "individual", displayName: "Owner" },
    ],
    [
      { personId: 1, platform: "forum", name: "SampleLawyer", forumUserId: 10 },
      { personId: 2, platform: "forum", name: "SampleJudge", forumUserId: 20 },
      { personId: 3, platform: "forum", name: "SampleNeighbour", forumUserId: 30 },
      { personId: 4, platform: "in_game", name: "SampleOwner", forumUserId: null },
      { personId: 4, platform: "legal", name: "Sample Owner Esq", forumUserId: null },
    ],
  );
  const summary = (roles: { person: { personId: number } | null; name: string; role: string }[]) =>
    roles.map((item) => [item.person?.personId ?? null, item.name, item.role]);

  it("gives each filing a side from its author's role", () => {
    const info = describeCase(thread, posts, applyCorrections([]), new Set(), EMPTY_DIRECTORY);
    expect(info.caseType).toBe("civil");
    expect(summary(info.roles)).toEqual([
      [null, "SampleOwner", "plaintiff"],
      [null, "SampleNeighbour", "defendant"],
      [null, "SampleLawyer", "plaintiff_counsel"],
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
      row("roles", { roles: [{ name: "SampleLawyer", role: "defendant" }] }),
      row("filing_type", { type: "motion", detail: "Motion to Strike" }, 4),
    ] as Parameters<typeof applyCorrections>[0]);
    const info = describeCase(thread, posts, corrections, new Set(), EMPTY_DIRECTORY);
    expect(info.caseType).toBe("criminal");
    expect(info.detectedCaseType).toBe("civil");
    expect(info.filings.get(4)).toMatchObject({ type: "motion", detail: "Motion to Strike", isCorrected: true, side: "defendant" });
    expect(info.filings.get(4)?.detected.type).toBe("objection");
  });

  it("links people through their Aliases and names the judge after the court", () => {
    const decided = [...posts, post(5, 20, "SampleJudge", "[verdict]For the plaintiff.[/verdict]")];
    const info = describeCase(thread, decided, applyCorrections([]), new Set([5]), directory);
    expect(summary(info.roles)).toEqual([
      [2, "SampleJudge", "judge"],
      [4, "Owner", "plaintiff"],
      [3, "Neighbour", "defendant"],
      [1, "SampleLawyer", "plaintiff_counsel"],
    ]);
    expect(info.filings.get(3)?.side).toBe("defendant");
    expect(info.filings.get(5)?.side).toBe("court");
  });

  it("follows merges and matches saved names to Persons", () => {
    const merged = { ...directory, redirects: new Map([[9, 3]]) };
    const row = {
      correctionId: 1, threadId: 1, postId: null, field: "roles" as const, createdByDiscordId: "1", createdByName: "Admin",
      createdAt: new Date(0), revertedAt: null, revertedByDiscordId: null,
      value: { roles: [{ personId: 9, role: "defendant" }, { name: "sampleowner", role: "plaintiff" }, { name: "Stranger", role: "witness" }] },
    };
    const info = describeCase(thread, posts, applyCorrections([row]), new Set(), merged);
    expect(info.isRolesCorrected).toBe(true);
    expect(summary(info.roles)).toEqual([
      [3, "Neighbour", "defendant"],
      [4, "Owner", "plaintiff"],
      [null, "Stranger", "witness"],
    ]);
  });

  it("gives a split name's Role to each Person it stands for", () => {
    const joint = { ...thread, title: "SampleOwner v. Town of Sample and Sample Bank [2031] FCR 2" };
    const jointPosts = [post(1, 10, "SampleLawyer", "CIVIL ACTION\nSampleOwner\nPlaintiff\nv.\nTown of Sample and Sample Bank\nDefendant")];
    const split = buildDirectory(
      [
        { personId: 1, kind: "individual", displayName: "SampleLawyer" },
        { personId: 5, kind: "organization", displayName: "Town of Sample and Sample Bank" },
        { personId: 6, kind: "organization", displayName: "Town of Sample" },
        { personId: 7, kind: "organization", displayName: "Sample Bank" },
      ],
      [
        { personId: 1, platform: "forum", name: "SampleLawyer", forumUserId: 10 },
        { personId: 5, platform: "legal", name: "Town of Sample and Sample Bank", forumUserId: null },
      ],
      new Map(),
      new Map([[5, [6, 7]]]),
    );
    const detected = describeCase(joint, jointPosts, applyCorrections([]), new Set(), split);
    expect(summary(detected.roles)).toEqual([
      [null, "SampleOwner", "plaintiff"],
      [6, "Town of Sample", "defendant"],
      [7, "Sample Bank", "defendant"],
      [1, "SampleLawyer", "plaintiff_counsel"],
    ]);

    const row = {
      correctionId: 1, threadId: 1, postId: null, field: "roles" as const, createdByDiscordId: "1", createdByName: "Admin",
      createdAt: new Date(0), revertedAt: null, revertedByDiscordId: null,
      value: { roles: [{ personId: 5, role: "defendant" }] },
    };
    expect(summary(describeCase(joint, jointPosts, applyCorrections([row]), new Set(), split).roles)).toEqual([
      [6, "Town of Sample", "defendant"],
      [7, "Sample Bank", "defendant"],
    ]);
  });
});
