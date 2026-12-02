import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { decidingText, detectAwards, detectOutcome } from "./outcomes";

const parties = { plaintiffs: ["SampleOwner"], defendants: ["SampleNeighbour"] };
const outcome = (text: string, prefix: string | null = "Lawsuit: Adjourned", isAppeal = false) =>
  detectOutcome(decidingText(parseBbCode(text)), prefix, parties, isAppeal);

describe("decidingText", () => {
  it("reads the last Decision section, else the end of the post", () => {
    const verdict = "VERDICT\nI. PLAINTIFF'S POSITION\nThe defendant must pay.\nIV. DECISION\nThe Court rules in favour of the Defendant.";
    expect(decidingText(parseBbCode(verdict))).toBe("IV. DECISION The Court rules in favour of the Defendant.");
  });
});

describe("detectOutcome", () => {
  it("reads who won", () => {
    expect(outcome("IV. DECISION\nThe Court hereby rules in favor of the Plaintiff.")).toBe("plaintiff");
    expect(outcome("IV. DECISION\nThe court finds for SampleNeighbour.")).toBe("defendant");
    expect(outcome("IV. DECISION\nThe Defendant is required to pay $300.")).toBe("plaintiff");
  });

  it("reads criminal verdicts, including split ones", () => {
    expect(outcome("VERDICT\nThe court finds the defendant GUILTY of sample theft.")).toBe("guilty");
    expect(outcome("VERDICT\nNOT GUILTY of sample theft; GUILTY of contempt.")).toBe("mixed");
    expect(outcome("VERDICT\nThe defendant is found not guilty.")).toBe("not_guilty");
  });

  it("only reads affirmed, reversed and remanded in appeals", () => {
    expect(outcome("DECISION\nThe verdict of the lower court is AFFIRMED.", null, true)).toBe("affirmed");
    expect(outcome("DECISION\nThe sample contract cannot be upheld.", "Lawsuit: Adjourned", false)).toBe("decided");
  });

  it("falls back to the thread prefix", () => {
    expect(detectOutcome(null, "Lawsuit: Dismissed", parties, false)).toBe("dismissed");
    expect(detectOutcome(null, "Petition: Granted", parties, false)).toBe("granted");
    expect(detectOutcome(null, "Lawsuit: Pending", parties, false)).toBe("pending");
  });
});

it("lists money and jail time ordered", () => {
  const deciding = decidingText(
    parseBbCode(
      "IV. DECISION\nThe Court rules in favour of the Plaintiff in the following amount: $5,000 in compensatory damages; $2,000 in legal fees. The defendant will serve 40 minutes in jail. The court thanks all involved.",
    ),
  );
  expect(detectAwards(deciding)).toEqual([
    "$5,000 in compensatory damages;",
    "$2,000 in legal fees.",
    "The defendant will serve 40 minutes in jail.",
  ]);
});
