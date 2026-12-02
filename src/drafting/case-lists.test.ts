import { describe, expect, it } from "vitest";
import { toBbCode } from "./bbcode";
import { fillCaseLists } from "./fields";
import { STARTER_TEMPLATES } from "./starter-templates";

const template = (name: string) => STARTER_TEMPLATES.find((item) => item.name === name)!.content;

describe("fillCaseLists", () => {
  it("gives an Answer one paragraph per fact in the complaint", () => {
    const answer = fillCaseLists(template("Answer to Civil Action"), { facts: ["The pier was blocked.", "Eta lost trade."], charges: [] });
    expect(toBbCode(answer)).toContain("I. ANSWER TO COMPLAINT\n1. The pier was blocked.\n2. Eta lost trade.\n");
  });

  it("gives a Plea one line per charge, with the plea to choose", () => {
    const plea = fillCaseLists(template("Answer to Criminal Action"), { facts: [], charges: ["Theft under the Sample Act"] });
    expect(toBbCode(plea)).toContain("I. ENTRY OF PLEA\n1. Theft under the Sample Act - (plea)\n");
  });

  it("keeps the template's own line when the Case has nothing to fill in", () => {
    const answer = fillCaseLists(template("Answer to Civil Action"), { facts: [], charges: [] });
    expect(toBbCode(answer)).toContain("1. (Do you dispute or affirm the complaint by the plaintiff)");
  });
});
