import { expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { detectClaims, detectFacts, readCitation } from "./claims";

const COMPLAINT = `IN THE FEDERAL COURT OF THE COMMONWEALTH OF REDMONT
CIVIL ACTION
SampleOwner
Plaintiff
v.
SampleNeighbour
Defendant
II. FACTS
1. The sample fence was moved.
III. CLAIMS FOR RELIEF
1. The Defendant broke the [URL='https://www.democracycraft.net/threads/sample-fence-act.123/']Sample Fence Act[/URL] § 2.
2. The Defendant caused loss,
which continued for a week.
IV. PRAYER FOR RELIEF
The Plaintiff seeks the following from the Defendant: $500 in damages
2. $100 in legal fees
Evidence
[img]https://example.test/sample.png[/img]
By making this submission, I agree I understand the penalties of lying in court.`;

it("reads claims with their citations, and the relief sought", () => {
  expect(detectClaims(parseBbCode(COMPLAINT))).toEqual({
    kind: "claims",
    claims: [
      {
        text: "The Defendant broke the Sample Fence Act § 2.",
        citations: [
          { text: "Sample Fence Act", url: "https://www.democracycraft.net/threads/sample-fence-act.123/", threadId: 123, postId: null },
        ],
      },
      { text: "The Defendant caused loss, which continued for a week.", citations: [] },
    ],
    relief: ["$500 in damages", "$100 in legal fees"],
    reliefKind: "relief",
  });
});

it("reads charges and a requested sentence", () => {
  const summary = detectClaims(parseBbCode("III. CHARGES\n1. Sample trespass\nIV. SENTENCING\n1. 20 minutes in jail"));
  expect(summary).toMatchObject({ kind: "charges", claims: [{ text: "Sample trespass" }], relief: ["20 minutes in jail"], reliefKind: "sentence" });
  expect(detectClaims(parseBbCode("Your Honor, a short note."))).toBeNull();
});

it("reads forum post links", () => {
  expect(readCitation("https://www.democracycraft.net/posts/456/", "")).toMatchObject({ threadId: null, postId: 456 });
  expect(readCitation("https://example.test/page", "Elsewhere")).toMatchObject({ threadId: null, postId: null, text: "Elsewhere" });
});

it("reads a complaint's numbered facts in full", () => {
  const complaint = parseBbCode(
    "I. PARTIES\n1. Eta (Plaintiff)\nII. FACTS\n1. On May 1st Theta blocked the pier.\nThe pier stayed blocked for a week.\n2. Eta lost 50 coins of trade.\nIII. CLAIMS FOR RELIEF\n1. Breach of the Sample Act.",
  );
  expect(detectFacts(complaint)).toEqual([
    "On May 1st Theta blocked the pier. The pier stayed blocked for a week.",
    "Eta lost 50 coins of trade.",
  ]);
});
