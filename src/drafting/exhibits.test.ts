import { describe, expect, it } from "vitest";
import { exhibitNumber, highestExhibits, nextExhibit } from "./exhibits";

describe("exhibitNumber", () => {
  it("reads the number a spoiler title starts with, in the forms filings use", () => {
    expect(exhibitNumber('"P-001"')).toEqual({ prefix: "P", number: 1, label: "P-001" });
    expect(exhibitNumber("Exhibit D-12: Chat log")).toEqual({ prefix: "D", number: 12, label: "D-012" });
    expect(exhibitNumber("P-1")?.label).toBe("P-001");
    expect(exhibitNumber("Proof of Representation")).toBeNull();
  });
});

describe("highestExhibits", () => {
  it("finds the highest number filed for each prefix", () => {
    const messages = [
      '[SPOILER="P-001"]a[/SPOILER][SPOILER="P-003: Agreement"]b[/SPOILER]',
      "[spoiler=D-002]c[/spoiler] [spoiler=Proof]d[/spoiler]",
    ];
    expect(highestExhibits(messages)).toEqual({ P: 3, D: 2 });
  });
});

describe("nextExhibit", () => {
  it("continues after the Case's exhibits and the Draft's own", () => {
    expect(nextExhibit([], "complaint", {})).toBe("P-001");
    expect(nextExhibit([], "motion", { P: 3 })).toBe("P-004");
    expect(nextExhibit(["P-004", "P-005: Ledger"], "motion", { P: 3 })).toBe("P-006");
  });

  it("uses the defence's prefix for answers, and keeps a prefix the Reader chose", () => {
    expect(nextExhibit([], "answer", { P: 3, D: 1 })).toBe("D-002");
    expect(nextExhibit(["D-001"], "motion", {})).toBe("D-002");
  });

  it("uses A for an Applicant's petition", () => {
    expect(nextExhibit([], "complaint", {}, true)).toBe("A-001");
    expect(nextExhibit(["A-001"], "complaint", { P: 2 }, true)).toBe("A-002");
  });
});
