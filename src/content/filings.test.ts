import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { detectFiling, detectFilings, filingLabel } from "./filings";

const HEADER = "IN THE FEDERAL COURT OF THE COMMONWEALTH OF REDMONT";
const detect = (message: string, isFirstPost = false, forumKind: "appeal" | "petition" | "case" = "case") =>
  detectFiling(parseBbCode(message), { isFirstPost, forumKind });
const label = (message: string) => filingLabel(detect(message));

describe("detectFiling", () => {
  it("reads headings under the court header", () => {
    expect(label(`[motion]${HEADER}\nMOTION TO DISMISS\nThe defence moves that the complaint be dismissed.[/motion]`)).toBe(
      "Motion to Dismiss",
    );
    expect(label(`${HEADER}\nMOTION FOR SUMMARY JUDGMENT\nReasons.`)).toBe("Motion for Summary Judgement");
    expect(label(`${HEADER}\nOBJECTION - BREACH OF PROCEDURE\nThe answer was late.`)).toBe("Objection: Breach of Procedure");
    expect(label(`${HEADER}\nRESPONSE TO OBJECTION\nIt was not late.`)).toBe("Response to Objection");
    expect(label(`${HEADER}\nSEARCH WARRANT\n1. Search the sample plot.`)).toBe("Search Warrant");
    expect(label(`${HEADER}\nWRIT OF MANDAMUS\nThe sample department must act.`)).toBe("Writ of Mandamus");
  });

  it("finds an objection's type on the line after the heading", () => {
    expect(label(`${HEADER}\nOBJECTION\nPERJURY\nThe witness lied.`)).toBe("Objection: Perjury");
  });

  it("falls back to the card tag, then to Other", () => {
    expect(detect("[opening]The sample defence will show the boat was moored.[/opening]")).toEqual({ type: "opening", detail: null });
    expect(detect("Thank you.")).toEqual({ type: "other", detail: null });
  });

  it("ignores headings inside quotes", () => {
    expect(detect(`[quote]${HEADER}\nMOTION TO STRIKE[/quote]\nYour Honor, we oppose this.`).type).toBe("address");
  });

  it("treats short replies such as \"Granted\" as Orders, and attendance as attendance", () => {
    expect(label("Objection sustained.")).toBe("Order: Sustained");
    expect(label("Extension granted.")).toBe("Order: Granted");
    expect(detect("Present, your honor.").type).toBe("attendance");
  });

  it("uses the forum for a Case's first post", () => {
    expect(label(`${HEADER}\nCIVIL ACTION\nSample One\nPlaintiff`)).toBe("Complaint (Civil Action)");
    expect(detect("Username: sample_user\nWhat Case are you Appealing?: [2031] DCR 1", true, "appeal").type).toBe("appeal");
    expect(detect("Please clear my record.", true, "petition")).toEqual({ type: "complaint", detail: "Petition" });
  });
});

describe("detectFilings", () => {
  it("treats people who post court orders as the court", () => {
    const posts = [
      { postId: 1, authorId: 10, authorName: "Sample Filer", nodes: parseBbCode(`${HEADER}\nCIVIL ACTION`) },
      { postId: 2, authorId: 20, authorName: "Sample Judge", nodes: parseBbCode("[summons]@Sample is summoned.[/summons]") },
      { postId: 3, authorId: 20, authorName: "Sample Judge", nodes: parseBbCode("We will now be entering discovery.") },
      { postId: 4, authorId: 20, authorName: "Sample Judge", nodes: parseBbCode("Your Honor is not needed here, the motion is denied.") },
      { postId: 5, authorId: 10, authorName: "Sample Filer", nodes: parseBbCode("We will comply.") },
    ];
    const filings = detectFilings(posts, "case", new Set());
    expect([...filings.values()].map((filing) => filing.type)).toEqual(["complaint", "summons", "notice", "order", "other"]);
  });
});
