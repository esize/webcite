import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { labelPassages } from "@/bbcode/labels";
import { passages, segment } from "@/bbcode/segment";
import { detectFiling } from "@/content/filings";
import { toBbCode } from "./bbcode";
import { emptyFields, fillFields, listPlaceholders } from "./fields";
import { isLegislation } from "./kinds";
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
  const court = STARTER_TEMPLATES.filter((template) => !isLegislation(template.kind));
  const legislation = STARTER_TEMPLATES.filter((template) => isLegislation(template.kind));

  it.each(court.map((template) => [template.name, template] as const))(
    "%s is valid and copies as a %s WebCite recognises",
    (_name, template) => {
      expect(isValidContent(template.content)).toBe(true);
      const bbcode = toBbCode(fillFields(template.content, CASE), TODAY);
      const filing = detectFiling(parseBbCode(bbcode), { isFirstPost: template.kind === "complaint", forumKind: "case" });
      expect(filing.type).toBe(template.kind);
      expect(bbcode).not.toMatch(/\[\/?CENTER\]\s*\[\/objection\]/);
    },
  );

  it.each(legislation.map((template) => [template.name, template] as const))(
    "%s is valid and copies with Parts, Sections and clauses WebCite numbers",
    (_name, template) => {
      expect(isValidContent(template.content)).toBe(true);
      const bbcode = toBbCode(fillFields(template.content, { filer: "Filer_Name", office: "Senator" }), TODAY);
      const labels = labelPassages(passages(segment(parseBbCode(bbcode))).map((passage) => passage.text)).filter(Boolean);
      expect(labels.slice(0, 3)).toEqual(["Part I", "Part I § 1", "Part I § 1(1)"]);
      expect(labels).toContain("Part II");
      expect(bbcode).toContain("[HEADING=1][B]PART I — PRELIMINARIES[/B][/HEADING]");
      expect(bbcode).toContain("authored by Senator Filer_Name.");
    },
  );

  it("copies a Bill's sections in bold, numbered through the whole Act, with clauses a blank line apart", () => {
    const bill = legislation.find((template) => template.kind === "bill")!;
    const bbcode = toBbCode(bill.content, TODAY);
    expect(bbcode).toContain("[B]2. Reasons and Intent[/B]\n(1) (Why this Act is needed)");
    expect(bbcode).toContain("[HEADING=1][B]PART II — (PART TITLE)[/B][/HEADING]\n[B]3. (Section title)[/B]");
    expect(bbcode).toContain("(1) (Provision)\n\n(a) (Part of the provision)");
    expect(bbcode).toContain("(1) This Act may be cited as the '(Short Title Act)'.\n\n(2) This Act shall be enacted");
  });

  it("fills the court, parties and date, leaving the rest to the Reader", () => {
    const civil = STARTER_TEMPLATES.find((template) => template.name === "Civil Action")!;
    const filled = fillFields(civil.content, { court: "DISTRICT", filer: "Filer_Name" });
    const bbcode = toBbCode(filled, TODAY);
    expect(bbcode).toMatch(/^\[case\]\nIN THE DISTRICT COURT OF THE COMMONWEALTH OF REDMONT\nCIVIL ACTION\n\nFiler_Name\nPlaintiff/);
    expect(bbcode).toContain("(who you are suing)");
    expect(bbcode).toContain("DATED: This 2nd day of January 2030");
    expect(emptyFields(filled)).toEqual([
      "who you are suing",
      "Explain what happened.",
      "Why these facts give rise to a claim. Explain which laws were broken if any.",
      "What you're asking from the court",
    ]);
  });

  it("copies Affirm and Deny as AFFIRMS and DENIES in bold green and red", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { answer: "admit" }, content: [{ type: "text", text: "Theta blocked the pier." }] },
        { type: "paragraph", attrs: { answer: "deny" }, content: [{ type: "text", text: "The pier stayed closed." }] },
      ],
    };
    expect(toBbCode(doc)).toBe(
      "[COLOR=rgb(97, 189, 109)][B]AFFIRMS[/B][/COLOR] that Theta blocked the pier.\n[COLOR=rgb(184, 49, 47)][B]DENIES[/B][/COLOR] that the pier stayed closed.",
    );
  });

  it("turns numbered lines that are only a text field into placeholders, still flagged and copied the same", () => {
    const civil = STARTER_TEMPLATES.find((template) => template.name === "Civil Action")!;
    const filled = fillFields(civil.content, { court: "DISTRICT", filer: "Filer_Name" });
    const draft = listPlaceholders(filled);
    expect(isValidContent(draft)).toBe(true);
    expect(JSON.stringify(draft)).toContain('"placeholder":"Explain what happened."');
    // The defendant's caption field isn't in a list, so it stays a field.
    expect(JSON.stringify(draft)).toContain('"label":"who you are suing"');
    expect(emptyFields(draft)).toEqual(emptyFields(filled));
    expect(toBbCode(draft, TODAY)).toBe(toBbCode(filled, TODAY));
  });
});
