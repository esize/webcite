import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { labelPassages } from "@/bbcode/labels";
import { parseBbCode } from "@/bbcode/parse";
import { passages, segment } from "@/bbcode/segment";
import { actSections } from "./amendments";
import { toBbCode } from "./bbcode";
import { splitListItem } from "@tiptap/pm/schema-list";
import { TextSelection } from "@tiptap/pm/state";
import { addClaim, CLAIM_REASON, claimLine, hasClaimList, readWrongs, takesWrong, writeClaim } from "./codes";
import { draftExtensions } from "./extensions";
import { fieldEditingPlugin, fieldRuns } from "./field-editing";
import { buildTemplate } from "./template-builder";

const SAMPLE_CODE = `[B]PART I: INTERPRETATION[/B]
[B]1. Additions to the Code[/B]
(1) Additions follow this format.
(#) Offence Name
Offence Type: Indictable/Summary
Penalty: Various options.
A person commits an offence if the person:
(a) establish the legal test for your offence
[B][SIZE=7]PART II: HARBOUR OFFENCES[/SIZE][/B]
[I]This Part is about harbours.[/I]
[HR][/HR]
[B][COLOR=rgb(44, 130, 201)]1 - Pier Blocking[/COLOR][/B]
Offence Type: Indictable
Penalty: Up to 5 Penalty Units; Up to 10 minutes imprisonment
A person commits an offence if the person:
(a) blocks a pier; or
(b) moors across one.
This offence shall not occur where:
(c) the harbour master allowed it.
Relevant Law: [URL='https://www.democracycraft.net/threads/sample-harbour-act.1/']Sample Harbour Act[/URL]
[HR][/HR]
[COLOR=rgb(44, 130, 201)][B]2 - Lamp Dimming[/B][/COLOR]
Offense Type: Summary
Penalty:
(a) First offence - 1 Penalty Unit
(b) Subsequent offences - 2 Penalty Units
A person commits an offence if the person dims a lighthouse lamp.
Relevant Law:
(a) Sample Lighthouse Act
[SPOILER="Note from Clerk"]A later bill amended this section.[/SPOILER]
[HEADING=1]PART III — MARKET TORTS[/HEADING]
[B][COLOR=rgb(44, 130, 201)]1. Stall Crowding[/COLOR][/B]
Violation Type: Intentional/Negligent
Remedy: Up to 3 Civil Penalty Units; Restitution
A person commits a violation if the person:
(a) sets up a stall across another's.
This violation shall not occur where:
(b) the market warden allowed it.`;

function sampleWrongs() {
  const items = passages(segment(parseBbCode(SAMPLE_CODE)));
  const labels = labelPassages(items.map((item) => item.text));
  return readWrongs(actSections(items, new Map(items.map((item, index) => [item.ordinal, labels[index]]))));
}

const CODE = { title: "Sample Code", url: "https://www.democracycraft.net/posts/10/" };
const schema = getSchema(draftExtensions());
const state = (lines: string[]) =>
  EditorState.create({ doc: schema.nodeFromJSON(buildTemplate(null, lines)), plugins: [fieldEditingPlugin("draft")] });
const charges = (current: EditorState) => fieldRuns(current.doc).filter((run) => run.mark.attrs.key === "charge");

describe("readWrongs", () => {
  it("reads each crime's or violation's Section, type, penalty or remedy and legal test, and nothing else in the Act", () => {
    expect(sampleWrongs()).toEqual([
      {
        label: "Part II § 1",
        name: "Pier Blocking",
        type: "Indictable",
        penalty: "Up to 5 Penalty Units; Up to 10 minutes imprisonment",
        test: [
          "A person commits an offence if the person:",
          "(a) blocks a pier; or",
          "(b) moors across one.",
          "This offence shall not occur where:",
          "(c) the harbour master allowed it.",
        ],
      },
      {
        label: "Part II § 2",
        name: "Lamp Dimming",
        type: "Summary",
        penalty: "(a) First offence - 1 Penalty Unit (b) Subsequent offences - 2 Penalty Units",
        test: ["A person commits an offence if the person dims a lighthouse lamp."],
      },
      {
        label: "Part III § 1",
        name: "Stall Crowding",
        type: "Intentional/Negligent",
        penalty: "Up to 3 Civil Penalty Units; Restitution",
        test: [
          "A person commits a violation if the person:",
          "(a) sets up a stall across another's.",
          "This violation shall not occur where:",
          "(b) the market warden allowed it.",
        ],
      },
    ]);
  });
});

describe("charges", () => {
  const [pierBlocking, lampDimming, stallCrowding] = sampleWrongs();
  const blank = () => state(["III. CHARGES", "1. {charge|The law broken}", "IV. SENTENCING"]);
  const charged = () => {
    const before = blank();
    return before.applyTransaction(writeClaim(before, charges(before)[0], pierBlocking, CODE)).state;
  };

  it("writes a chosen crime as a charge citing the Act, with its test quoted and the reason next to write", () => {
    const before = blank();
    expect(takesWrong(before, charges(before)[0])).toBe(true);
    const after = charged();
    expect(toBbCode(after.doc.toJSON())).toBe(
      [
        "III. CHARGES",
        "1. Pier Blocking, [URL=https://www.democracycraft.net/posts/10/]Sample Code[/URL], Part II § 1:",
        "[QUOTE]A person commits an offence if the person:",
        "(a) blocks a pier; or",
        "(b) moors across one.",
        "This offence shall not occur where:",
        "(c) the harbour master allowed it.[/QUOTE]",
        `(${CLAIM_REASON})`,
        "IV. SENTENCING",
      ].join("\n"),
    );
    const { from, to } = after.selection;
    expect(after.doc.textBetween(from, to)).toBe(CLAIM_REASON);
    expect(takesWrong(after, charges(after)[0])).toBe(false);
  });

  it("adds another charge after the last one, to choose separately", () => {
    const first = charged();
    const second = first.applyTransaction(addClaim(first, "charge")!).state;
    expect(charges(second).map((run) => [run.text, run.mark.attrs.empty])).toEqual([
      ["Pier Blocking", false],
      ["The law broken", true],
    ]);
    expect(second.doc.textBetween(second.selection.from, second.selection.to)).toBe("The law broken");

    const both = second.applyTransaction(writeClaim(second, charges(second)[1], lampDimming, CODE)).state;
    const bbcode = toBbCode(both.doc.toJSON());
    expect(bbcode).toContain("2. Lamp Dimming, [URL=https://www.democracycraft.net/posts/10/]Sample Code[/URL], Part II § 2:\n[QUOTE]A person commits");
    expect(bbcode).toContain("1. Pier Blocking, ");
  });

  it("takes another charge on the line Enter starts after one, but not on other lines", () => {
    const first = charged();
    expect(claimLine(first)).toBeNull();
    const reason = first.applyTransaction(first.tr.insertText("He blocked the pier.")).state;
    let split = reason;
    splitListItem(schema.nodes.listItem)(reason, (tr) => (split = reason.applyTransaction(tr).state));
    const line = claimLine(split)!;
    expect([line.text, line.mark.attrs.key, line.mark.attrs.empty, takesWrong(split, line)]).toEqual(["", "charge", true, true]);

    const typed = split.applyTransaction(split.tr.insertText("lamp")).state;
    expect(claimLine(typed)).toMatchObject({ text: "lamp", mark: { attrs: { empty: false } } });
    const both = typed.applyTransaction(writeClaim(typed, claimLine(typed)!, lampDimming, CODE)).state;
    expect(toBbCode(both.doc.toJSON())).toContain(
      "He blocked the pier.\n2. Lamp Dimming, [URL=https://www.democracycraft.net/posts/10/]Sample Code[/URL], Part II § 2:\n[QUOTE]",
    );
    expect(charges(both).map((run) => run.text)).toEqual(["Pier Blocking", "Lamp Dimming"]);

    const facts = state(["1. A fact", "III. CHARGES", "1. {charge|The law broken}"]);
    const inFacts = facts.apply(facts.tr.setSelection(TextSelection.create(facts.doc, 4)));
    expect(claimLine(inFacts)).toBeNull();
  });

  it("goes to a charge still to choose instead of adding one", () => {
    const before = blank();
    const tr = addClaim(before, "charge")!;
    expect(tr.docChanged).toBe(false);
    expect(before.doc.textBetween(tr.selection.from, tr.selection.to)).toBe("The law broken");
  });

  it("offers to add a charge or a claim only to a Draft with a list of them", () => {
    expect(hasClaimList(blank(), "charge")).toBe(true);
    expect(hasClaimList(blank(), "claim")).toBe(false);
    const plain = state(["III. CLAIMS FOR RELIEF", "1. {text|Why}"]);
    expect(hasClaimList(plain, "claim")).toBe(false);
    expect(addClaim(plain, "claim")).toBeNull();
  });

  it("writes a civil action's claim from a violation, and adds another claim after it", () => {
    const before = state(["III. CLAIMS FOR RELIEF", "1. {claim|Why these facts give rise to a claim}"]);
    const [claim] = fieldRuns(before.doc);
    const claimed = before.applyTransaction(writeClaim(before, claim, stallCrowding, CODE)).state;
    const after = claimed.applyTransaction(addClaim(claimed, "claim")!).state;
    expect(toBbCode(after.doc.toJSON())).toBe(
      [
        "III. CLAIMS FOR RELIEF",
        "1. Stall Crowding, [URL=https://www.democracycraft.net/posts/10/]Sample Code[/URL], Part III § 1:",
        "[QUOTE]A person commits a violation if the person:",
        "(a) sets up a stall across another's.",
        "This violation shall not occur where:",
        "(b) the market warden allowed it.[/QUOTE]",
        `(${CLAIM_REASON})`,
        "2. (Why these facts give rise to a claim)",
      ].join("\n"),
    );
  });

  it("fills in one charge typed over without changing the others", () => {
    const before = state(["1. {charge|The law broken}", "2. {charge|The law broken}"]);
    const [first] = charges(before);
    const after = before.applyTransaction(before.tr.insertText("Theft", first.from, first.to)).state;
    expect(charges(after).map((run) => run.text)).toEqual(["Theft", "The law broken"]);
  });
});

describe("sentencing", () => {
  const [pierBlocking, lampDimming, stallCrowding] = sampleWrongs();
  const PIER = "Pier Blocking: Up to 5 Penalty Units; Up to 10 minutes imprisonment";
  const LAMP = "Lamp Dimming: (a) First offence - 1 Penalty Unit (b) Subsequent offences - 2 Penalty Units";
  const chargeBoth = (before: EditorState) => {
    const first = before.applyTransaction(writeClaim(before, charges(before)[0], pierBlocking, CODE)).state;
    const second = first.applyTransaction(addClaim(first, "charge")!).state;
    return [first, second.applyTransaction(writeClaim(second, charges(second)[1], lampDimming, CODE)).state];
  };
  const selected = (current: EditorState) => current.doc.textBetween(current.selection.from, current.selection.to);

  it("recommends each charged crime's penalty as the sentence, a line for each charge", () => {
    const [first, both] = chargeBoth(
      state(["III. CHARGES", "1. {charge|The law broken}", "IV. SENTENCING", "1. {sentence|The sentence advised}", "V. EVIDENCE"]),
    );
    expect(toBbCode(first.doc.toJSON())).toContain(`(${CLAIM_REASON})\nIV. SENTENCING\n1. ${PIER}\nV. EVIDENCE`);
    expect(selected(first)).toBe(CLAIM_REASON);
    expect(toBbCode(both.doc.toJSON())).toContain(`IV. SENTENCING\n1. ${PIER}\n2. ${LAMP}\nV. EVIDENCE`);
    expect(selected(both)).toBe(CLAIM_REASON);
  });

  it("keeps the reason selected when the sentence comes before the charges, in a list or not", () => {
    const [first, both] = chargeBoth(state(["{sentence|The sentence advised}", "III. CHARGES", "1. {charge|The law broken}"]));
    expect(selected(first)).toBe(CLAIM_REASON);
    expect(toBbCode(both.doc.toJSON())).toMatch(new RegExp(`^${PIER}\n${LAMP.replace(/[()]/g, "\\$&")}\nIII. CHARGES\n1. Pier Blocking, `));
    expect(selected(both)).toBe(CLAIM_REASON);
  });

  it("adds to a sentence the Reader wrote, and leaves a civil claim's Draft as it is", () => {
    const before = state(["1. {charge|The law broken}", "IV. SENTENCING", "1. {sentence|The sentence advised}"]);
    const [, sentence] = fieldRuns(before.doc);
    const written = before.applyTransaction(before.tr.insertText("A stern warning", sentence.from, sentence.to)).state;
    const charged = written.applyTransaction(writeClaim(written, charges(written)[0], pierBlocking, CODE)).state;
    expect(toBbCode(charged.doc.toJSON())).toContain(`1. A stern warning\n2. ${PIER}`);

    const civil = state(["1. {claim|Why}", "IV. SENTENCING", "1. {sentence|The sentence advised}"]);
    const claimed = civil.applyTransaction(writeClaim(civil, fieldRuns(civil.doc)[0], stallCrowding, CODE)).state;
    expect(toBbCode(claimed.doc.toJSON())).toContain("1. (The sentence advised)");
  });
});
