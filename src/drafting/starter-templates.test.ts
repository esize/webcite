import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { detectFiling } from "@/content/filings";
import { toBbCode } from "./bbcode";
import { emptyFields, fillFields } from "./fields";
import { STARTER_TEMPLATES } from "./starter-templates";
import { isValidContent } from "./store";

const TODAY = new Date(2030, 0, 2);
const CASE = {
  court: "FEDERAL",
  court_name: "Federal Court",
  case_name: "Sample Person v. Example Corp",
  case_number: "[2030] FCR 12",
  plaintiff: "Sample Person",
  defendant: "Example Corp",
  filer: "Filer_Name",
};

describe("starting templates", () => {
  it.each(STARTER_TEMPLATES.map((template) => [template.name, template] as const))(
    "%s is valid and copies as a %s Webcite recognises",
    (_name, template) => {
      expect(isValidContent(template.content)).toBe(true);
      const bbcode = toBbCode(fillFields(template.content, CASE), TODAY);
      const filing = detectFiling(parseBbCode(bbcode), { isFirstPost: template.kind === "complaint", forumKind: "case" });
      expect(filing.type).toBe(template.kind);
      expect(bbcode).not.toMatch(/\[\/?CENTER\]\s*\[\/objection\]/);
    },
  );

  it("fills the court, parties and date, leaving the rest to the Reader", () => {
    const civil = STARTER_TEMPLATES.find((template) => template.name === "Civil Action")!;
    const filled = fillFields(civil.content, { court: "DISTRICT", filer: "Filer_Name" });
    const bbcode = toBbCode(filled, TODAY);
    expect(bbcode).toMatch(/^\[case\]\nIN THE DISTRICT COURT OF THE COMMONWEALTH OF REDMONT\nCIVIL ACTION\n\nFiler_Name\nPlaintiff/);
    expect(bbcode).toContain("(who you are suing)");
    expect(bbcode).toContain("DATED: This 2nd day of January 2030");
    expect(emptyFields(filled)).toEqual([
      "who you are suing",
      "Name everyone who is a party in this case.",
      "Explain what happened.",
      "Why these facts give rise to a claim. Explain which laws were broken if any.",
      "What you're asking from the court",
    ]);
  });

  it("copies Admit and Deny as bold green and red", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { answer: "admit" }, content: [{ type: "text", text: "1. Admitted." }] },
        { type: "paragraph", attrs: { answer: "deny" }, content: [{ type: "text", text: "2. Denied." }] },
      ],
    };
    expect(toBbCode(doc)).toBe(
      "[COLOR=rgb(97, 189, 109)][B]1. Admitted.[/B][/COLOR]\n[COLOR=rgb(184, 49, 47)][B]2. Denied.[/B][/COLOR]",
    );
  });
});
