import type { JSONContent } from "@tiptap/core";
import type { TemplateKind } from "./kinds";
import { buildTemplate } from "./template-builder";

export type StarterTemplate = {
  name: string;
  description: string;
  kind: TemplateKind;
  cardTag: string | null;
  content: JSONContent;
};

const COURT_LINE = "IN THE {court} COURT OF THE COMMONWEALTH OF REDMONT";
const PERJURY =
  "By making this submission, I agree I understand the penalties of lying in court and the fact that I am subject to perjury should I knowingly make a false statement in court.";
const DATED = "DATED: This {day} day of {month} {year}";
const EVIDENCE = "(Attach evidence and a list of witnesses at the bottom if applicable)";

const statement = (name: string, description: string, kind: TemplateKind, title: string, body: string): StarterTemplate => ({
  name,
  description,
  kind,
  cardTag: kind,
  content: buildTemplate(kind, [COURT_LINE, title, "", `{text|${body}}`]),
});

const CONGRESS = ["^ [B] CONGRESS OF THE COMMONWEALTH OF REDMONT", "---"];
const PEOPLE =
  "The people of the Commonwealth of Redmont, through their elected Representatives in the Congress and the force of law ordained to that Congress by the people through the constitution, do hereby";
const AUTHORED = "{office} {filer}";

/** The Bill and Resolution formats annexed to the Legislative Standards Act, with Parts, Sections and clauses numbered for the Reader. */
const LEGISLATION: StarterTemplate[] = [
  {
    name: "Bill",
    description: "A bill for an Act of Congress, in the Legislative Standards Act's format.",
    kind: "bill",
    cardTag: null,
    content: buildTemplate(null, [
      ...CONGRESS,
      "^ A BILL TO",
      "^ # {text|WHAT THIS ACT DOES}",
      "---",
      `^ [I] ${PEOPLE} enact the following provisions into law:`,
      "[PART] PRELIMINARIES",
      "[SECTION] Short Title and Enactment",
      "(1) This Act may be cited as the '{text|Short Title Act}'.",
      "(2) This Act shall be enacted immediately upon its signage.",
      `(3) This Act has been authored by ${AUTHORED}.`,
      "(4) This Act has been co-sponsored by {text|co-sponsors}.",
      "[SECTION] Reasons and Intent",
      "(1) {text|Why this Act is needed}",
      "[PART] {text|PART TITLE}",
      "[SECTION] {text|Section title}",
      "(1) {text|Provision}",
      "  (a) {text|Part of the provision}",
    ]),
  },
  {
    name: "Resolution",
    description: "A resolution of Congress, in the Legislative Standards Act's format.",
    kind: "resolution",
    cardTag: null,
    content: buildTemplate(null, [
      ...CONGRESS,
      "^ A RESOLUTION TO",
      "^ # {text|WHAT THIS RESOLUTION DOES}",
      "---",
      `^ [I] ${PEOPLE} resolve the following:`,
      "[PART] PRELIMINARIES",
      "[SECTION] Short Title",
      "(1) This Resolution may be cited as the '{text|Short Title Resolution}'.",
      `(2) This Resolution has been authored by ${AUTHORED}.`,
      "(3) This Resolution has been co-sponsored by {text|co-sponsors}.",
      "[SECTION] Reasons and Intent",
      "(1) {text|Why this Resolution is needed}",
      "[PART] {text|PART TITLE}",
      "[SECTION] {text|Section title}",
      "(1) {text|What Congress resolves}",
    ]),
  },
];

/**
 * The court templates from the forum's Templates guide (thread 21773), with
 * the court as a Fill-in field and the guide's markup mistakes fixed, then
 * the Bill and Resolution. Loaded once into an empty database; admins own
 * them after that.
 */
export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    name: "Civil Action",
    description: "A complaint starting a civil lawsuit.",
    kind: "complaint",
    cardTag: "case",
    content: buildTemplate("case", [
      COURT_LINE,
      "CIVIL ACTION",
      "",
      "{plaintiff>filer|your name}",
      "Plaintiff",
      "",
      "v.",
      "",
      "{defendant|who you are suing}",
      "Defendant",
      "",
      "COMPLAINT",
      "The Plaintiff complains against the Defendant as follows:",
      "",
      "WRITTEN STATEMENT FROM THE PLAINTIFF",
      "[QUOTE]",
      "",
      "I. PARTIES",
      "[PARTIES]",
      "",
      "II. FACTS",
      "1. {text|Explain what happened.}",
      "",
      "III. CLAIMS FOR RELIEF",
      "1. {text|Why these facts give rise to a claim. Explain which laws were broken if any.}",
      "",
      "IV. PRAYER FOR RELIEF",
      "The Plaintiff seeks the following from the Defendant:",
      "1. {text|What you're asking from the court}",
      "",
      EVIDENCE,
      "",
      PERJURY,
      "",
      DATED,
    ]),
  },
  {
    name: "Criminal Action",
    description: "A complaint starting a criminal prosecution.",
    kind: "complaint",
    cardTag: "case",
    content: buildTemplate("case", [
      COURT_LINE,
      "CRIMINAL ACTION",
      "",
      "{plaintiff>filer|your name}",
      "Prosecution",
      "",
      "v.",
      "",
      "{defendant|who is being accused}",
      "Defendant",
      "",
      "COMPLAINT",
      "The Prosecution alleges criminal actions committed by the Defendant as follows:",
      "",
      "PROSECUTING AUTHORITY REPORT",
      "{text|List any claims from the respective authority}",
      "",
      "I. PARTIES",
      "[PARTIES]",
      "",
      "II. FACTS",
      "1. {text|Explain what happened.}",
      "",
      "III. CHARGES",
      "The Prosecution hereby alleges the following charges against the Defendant:",
      "1. {text|The law(s) the defendant is accused of violating and why}",
      "",
      "IV. SENTENCING",
      "The Prosecution hereby recommends the following sentence for the Defendant:",
      "1. {text|The sentencing that you advise the court issues}",
      "",
      EVIDENCE,
      "",
      PERJURY,
      "",
      DATED,
    ]),
  },
  {
    name: "Answer to Civil Action",
    description: "The defendant's answer to a civil complaint. Mark each fact as admitted or denied.",
    kind: "answer",
    cardTag: "answer",
    content: buildTemplate("answer", [
      COURT_LINE,
      "ANSWER TO COMPLAINT",
      "",
      "{plaintiff|who is suing}",
      "Plaintiff",
      "",
      "v.",
      "",
      "{defendant>filer|your name}",
      "Defendant",
      "",
      "I. ANSWER TO COMPLAINT",
      "[FACTS] 1. {text|Do you dispute or affirm the complaint by the plaintiff}",
      "",
      "II. DEFENCES",
      "1. {text|Present any defences}",
      "",
      EVIDENCE,
      "",
      PERJURY,
      "",
      DATED,
    ]),
  },
  {
    name: "Answer to Criminal Action",
    description: "The defendant's plea in a criminal case.",
    kind: "plea",
    cardTag: "plea",
    content: buildTemplate("plea", [
      COURT_LINE,
      "PLEA",
      "",
      "{plaintiff|who is prosecuting}",
      "Prosecution",
      "",
      "v.",
      "",
      "{defendant>filer|your name}",
      "Defendant",
      "",
      "I. ENTRY OF PLEA",
      "[CHARGES] 1. {text|Guilty, Not Guilty or No Contest}",
      "",
      PERJURY,
      "",
      DATED,
    ]),
  },
  statement("Opening Statement", "A party's opening statement at trial.", "opening", "OPENING STATEMENT", "Insert statement."),
  statement("Closing Statement", "A party's closing statement at trial.", "closing", "CLOSING STATEMENT", "Insert statement."),
  statement("Testimony", "A witness's testimony.", "testimony", "TESTIMONY", "Insert statement."),
  statement("Brief", "An amicus or other brief.", "brief", "AMICUS BRIEF", "Insert brief."),
  {
    name: "Motion",
    description: "Asks the court to rule on something, such as a motion to dismiss.",
    kind: "motion",
    cardTag: "motion",
    content: buildTemplate("motion", [
      COURT_LINE,
      "MOTION TO {text|DISMISS}",
      "",
      "{text|The defence moves that the complaint in this case be dismissed, and in support thereof, respectfully alleges:}",
      "",
      "1. {text|Reason 1}",
      "2. {text|Reason 2}",
    ]),
  },
  statement("Response", "Responds to a motion or other filing, which it quotes when started from that filing.", "response", "RESPONSE TO {filing|the filing}", "Insert response."),
  {
    name: "Objection",
    description: "Objects to evidence, a question or a filing.",
    kind: "objection",
    cardTag: "objection",
    content: buildTemplate("objection", [
      COURT_LINE,
      "OBJECTION - {text|RELEVANCE}",
      "",
      "{text|Why the objection should be sustained}",
    ]),
  },
  {
    name: "Court Order",
    description: "An order or writ from the court.",
    kind: "order",
    cardTag: "order",
    content: buildTemplate("order", [COURT_LINE, "{text|WRIT OF MANDAMUS}", "", "{text|What the order requires}"]),
  },
  {
    name: "Warrant",
    description: "A warrant authorised by the court.",
    kind: "warrant",
    cardTag: "warrant",
    content: buildTemplate("warrant", [
      COURT_LINE,
      "{text|SEARCH WARRANT}",
      "",
      "The requested warrant has been authorised, based on the following provided terms:",
      "",
      "1. {text|What is authorised, and why}",
      "2. {text|When the authorisation ends}",
    ]),
  },
  {
    name: "Summons",
    description: "Summons a party or witness to appear.",
    kind: "summons",
    cardTag: "summons",
    content: buildTemplate("summons", [
      "^ @{text|defendant or witness} is required to appear before the {court_name} in the case of {case_name}.",
    ]),
  },
  ...LEGISLATION,
];
