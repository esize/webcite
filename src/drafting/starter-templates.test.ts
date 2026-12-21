import { describe, expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { labelPassages } from "@/bbcode/labels";
import { passages, segment } from "@/bbcode/segment";
import { detectFiling } from "@/content/filings";
import { toBbCode } from "./bbcode";
import { emptyFields, fillFields, upgradeFields } from "./fields";
import { isLegislation } from "./kinds";
import { draftTown } from "./legislation";
import { STARTER_TEMPLATES, TOWN_TEMPLATES } from "./starter-templates";
import { withCard } from "./template-builder";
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
  const legislation = STARTER_TEMPLATES.filter((template) => isLegislation(template.kind) && !draftTown(template.content));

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
      expect(bbcode).toContain("[B]PART I — PRELIMINARIES[/B]");
      expect(bbcode).toContain("authored by Senator Filer_Name.");
    },
  );

  it("copies a Bill's sections in bold, numbered through the whole Act, with clauses a blank line apart", () => {
    const bill = legislation.find((template) => template.kind === "bill")!;
    const bbcode = toBbCode(bill.content, TODAY);
    expect(bbcode).toContain("[B]2. Reasons and Intent[/B]\n(1) (Why this Act is needed)");
    expect(bbcode).toContain("[B]PART II — (PART TITLE)[/B]\n[B]3. (Section title)[/B]");
    expect(bbcode).toContain("(1) (Provision)\n\n(a) (Part of the provision)");
    expect(bbcode).toContain("(1) This Act may be cited as the '(Short Title Act)'.\n\n(2) This Act shall be enacted");
  });

  it.each(TOWN_TEMPLATES.map((template) => [template.name, template] as const))(
    "%s is valid and copies with the Town's numbered Sections",
    (_name, template) => {
      expect(isValidContent(template.content)).toBe(true);
      expect(draftTown(template.content)).not.toBeNull();
      const bbcode = toBbCode(fillFields(template.content, { filer: "Filer_Name" }), TODAY);
      const labels = labelPassages(passages(segment(parseBbCode(bbcode))).map((passage) => passage.text)).filter(Boolean);
      expect(labels).toContain(template.name.startsWith("Willow") ? "Part I § 1(1)" : "§ 1(1)");
      expect(bbcode).toMatch(/\[B\]1 - Short Title( and Enactment)?\[\/B\]/);
      expect(bbcode).toMatch(/authored by:? Filer_Name/);
      expect(bbcode).not.toMatch(/—|\[B\]\d+\. /);
    },
  );

  it("opens each Town's bills with its own enacting words", () => {
    const bbcode = (name: string) => toBbCode(TOWN_TEMPLATES.find((template) => template.name === name)!.content, TODAY);
    expect(bbcode("Willow Bill")).toContain("[SIZE=6][B]PART I - PRELIMINARIES[/B][/SIZE]\n[B]1 - Short Title and Enactment[/B]");
    expect(bbcode("Willow Bill")).toContain("[I]The residents of Willow, through their elected representatives in the Commission");
    expect(bbcode("Willow Bill")).toContain("(4) This Act has been co-sponsored by (co-sponsors).");
    expect(bbcode("Oakridge Bill")).toContain("[B]The citizens of Oakridge[/B][I], through their elected Representatives in the Town-Council");
    expect(bbcode("Oakridge Resolution")).toContain("do hereby formally enact this non-binding resolution");
    expect(bbcode("Aventura Bill")).toContain("[B]BE IT ENACTED[/B][I] by the Mayor and Council of Aventura:[/I]");
    expect(bbcode("Aventura Bill")).not.toContain("co-sponsored");
    expect(bbcode("Aventura Resolution")).toContain("[B]RESOLVED[/B][I] by the Council of Aventura:[/I]");
    expect(TOWN_TEMPLATES.map((template) => template.name)).not.toContain("Willow Resolution");
  });

  it("keeps a Town template's Town when an admin saves it", () => {
    expect(draftTown(withCard(TOWN_TEMPLATES[0].content, null))).toBe("willow");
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

  it("brings Drafts saved with field nodes and line placeholders up to date, copying the same", () => {
    const saved = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "IN THE " },
            { type: "field", attrs: { key: "court", label: "court", value: "FEDERAL" } },
            { type: "text", text: " COURT, " },
            { type: "field", attrs: { key: "day", label: "day", value: "" } },
          ],
        },
        { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", attrs: { placeholder: "Explain what happened." } }] }] },
      ],
    };
    const upgraded = upgradeFields(saved);
    expect(isValidContent(upgraded)).toBe(true);
    expect(JSON.stringify(upgraded)).not.toMatch(/"value"|placeholder/);
    expect(toBbCode(upgraded, TODAY)).toBe("IN THE FEDERAL COURT, 2nd\n1. (Explain what happened.)");
    expect(emptyFields(upgraded)).toEqual(["Explain what happened."]);
  });
});
