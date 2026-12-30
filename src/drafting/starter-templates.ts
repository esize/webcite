import type { JSONContent } from "@tiptap/core";
import type { TownKey } from "@/content/towns";
import type { TemplateKind } from "./kinds";
import { buildTemplate } from "./template-builder";

export type StarterTemplate = {
  name: string;
  description: string;
  kind: TemplateKind;
  cardTag: string | null;
  /** Forums the template is offered in when drafting for a Case; empty for all. */
  forumIds?: number[];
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
      "^ # {text^|WHAT THIS ACT DOES}",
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
      "[PART] {text^|PART TITLE}",
      "[SECTION] {text|Section title}",
      "(1) {text|Provision}",
      "  (a) {text|Part of the provision}",
    ]),
  },
  {
    name: "Amendment Bill",
    description: "A bill amending Acts, restating each part it changes with the changes in colour.",
    kind: "amendment",
    cardTag: null,
    content: buildTemplate(null, [
      ...CONGRESS,
      "^ A BILL TO",
      "^ # AMEND {text^|THE ACT}",
      "---",
      `^ [I] ${PEOPLE} enact the following provisions into law:`,
      "[PART] PRELIMINARIES",
      "[SECTION] Short Title and Enactment",
      "(1) This Act may be cited as the '{text|Short Title Amendment Act}'.",
      "(2) This Act shall be enacted immediately upon its signage.",
      `(3) This Act has been authored by ${AUTHORED}.`,
      "(4) This Act has been co-sponsored by {text|co-sponsors}.",
      "(5) This Act amends the following Acts:",
      "  (a) ",
      "[SECTION] Reasons and Intent",
      "(1) {text|Why these amendments are needed}",
      "[PART] AMENDMENTS",
      "",
      "[PART] IMPLEMENTATION",
      "[SECTION] Implementation",
      "(1) The Office of Congressional Affairs is authorized to make any changes involving renumbering of sections as a result of edits made in this Act.",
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
      "^ # {text^|WHAT THIS RESOLUTION DOES}",
      "---",
      `^ [I] ${PEOPLE} resolve the following:`,
      "[PART] PRELIMINARIES",
      "[SECTION] Short Title",
      "(1) This Resolution may be cited as the '{text|Short Title Resolution}'.",
      `(2) This Resolution has been authored by ${AUTHORED}.`,
      "(3) This Resolution has been co-sponsored by {text|co-sponsors}.",
      "[SECTION] Reasons and Intent",
      "(1) {text|Why this Resolution is needed}",
      "[PART] {text^|PART TITLE}",
      "[SECTION] {text|Section title}",
      "(1) {text|What Congress resolves}",
    ]),
  },
];

/** A centred line in bold, then italic, as Towns write their enacting words. */
const enacting = (bold: string, italic: string): JSONContent => ({
  type: "paragraph",
  content: [
    { type: "text", text: bold, marks: [{ type: "bold" }] },
    { type: "text", text: italic, marks: [{ type: "italic" }] },
  ],
});

/** A Town's bill format: how it opens a bill or resolution, and who must be named on it. */
type TownFormat = {
  name: string;
  /** The forum thread holding the format. */
  formatThread: number;
  /** Willow's Legislative Standards Act sets out bills in Parts; the others number Sections only. */
  hasParts: boolean;
  enacts: JSONContent;
  resolves: JSONContent | null;
  /** How the Act names its author and co-sponsors: "by Name." or "by: Name". */
  authored: (who: string) => string;
  /** Willow and Oakridge name co-sponsors; Aventura doesn't. */
  coSponsored: boolean;
};

const TOWN_FORMATS: Record<TownKey, TownFormat> = {
  willow: {
    name: "Willow",
    formatThread: 21117,
    hasParts: true,
    enacts: {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "The residents of Willow, through their elected representatives in the Commission and the force of law ordained to that Commission by the people through the Willow Charter, do hereby enact the following provisions into law:",
          marks: [{ type: "italic" }],
        },
      ],
    },
    resolves: null,
    authored: (who) => `by ${who}.`,
    coSponsored: true,
  },
  oakridge: {
    name: "Oakridge",
    formatThread: 18530,
    hasParts: false,
    enacts: enacting(
      "The citizens of Oakridge",
      ", through their elected Representatives in the Town-Council and the force of law ordained to that Town-Council by the people through the constitution of Oakridge, do hereby enact the following provisions into the by-laws:",
    ),
    resolves: {
      type: "paragraph",
      content: [
        { type: "text", text: "The citizens of Oakridge", marks: [{ type: "bold" }] },
        { type: "text", text: ", through their elected Representatives in the Town-Council, do hereby formally enact this non-binding resolution, as a request to our Town Government:" },
      ],
    },
    authored: (who) => `by: ${who}`,
    coSponsored: true,
  },
  aventura: {
    name: "Aventura",
    formatThread: 19939,
    hasParts: false,
    enacts: enacting("BE IT ENACTED", " by the Mayor and Council of Aventura:"),
    resolves: enacting("RESOLVED", " by the Council of Aventura:"),
    authored: (who) => `by: ${who}`,
    coSponsored: false,
  },
};

/** Marks a template as a Town's, so it is numbered in the Town's format and amends the Town's documents. */
const forTown = (town: TownKey, content: JSONContent): JSONContent => ({ ...content, attrs: { town } });

function townTemplates(town: TownKey): StarterTemplate[] {
  const format = TOWN_FORMATS[town];
  const { name } = format;
  const preliminaries = format.hasParts ? ["[PART] PRELIMINARIES"] : [];
  // Clauses are numbered where they fall, so the numbers written here are only for reading.
  const sponsors = (document: string) =>
    format.coSponsored ? [`(1) This ${document} has been co-sponsored ${format.authored("{text|co-sponsors}")}`] : [];
  const enactment = (title: string) => [
    ...preliminaries,
    "[SECTION] Short Title and Enactment",
    `(1) This Act may be cited as the '{text|${title}}'.`,
    "(2) This Act shall be enacted immediately upon its signage.",
    `(3) This Act has been authored ${format.authored("{filer}")}`,
    ...sponsors("Act"),
  ];
  const source = `following ${name}'s bill format (thread ${format.formatThread}).`;
  const bill: StarterTemplate = {
    name: `${name} Bill`,
    description: `A bill for an Act of Council of ${name}, ${source}`,
    kind: "bill",
    cardTag: null,
    content: forTown(town, buildTemplate(null, [
      "^ [B] A BILL TO",
      "^ {text|what this Act does}",
      format.enacts,
      ...enactment("Short Title Act"),
      "[SECTION] Reasons",
      "(1) {text|Why this Act is needed}",
      ...(format.hasParts ? ["[PART] {text^|PART TITLE}"] : []),
      "[SECTION] {text|Section title}",
      "(1) {text|Provision}",
      "  (a) {text|Part of the provision}",
    ])),
  };
  const amendment: StarterTemplate = {
    name: `${name} Amendment Bill`,
    description: `A bill amending ${name}'s Acts of Council, charter or bylaws, restating each part it changes with the changes in colour.`,
    kind: "amendment",
    cardTag: null,
    content: forTown(town, buildTemplate(null, [
      "^ [B] A BILL TO",
      "^ Amend {text|the Act}",
      format.enacts,
      ...enactment("Short Title Amendment Act"),
      "(5) This Act amends the following Acts:",
      "  (a) ",
      "[SECTION] Reasons",
      "(1) {text|Why these amendments are needed}",
      ...(format.hasParts ? ["[PART] AMENDMENTS"] : []),
      "",
    ])),
  };
  if (!format.resolves) return [bill, amendment];
  const resolution: StarterTemplate = {
    name: `${name} Resolution`,
    description: `A non-binding resolution of ${name}'s Council, ${source}`,
    kind: "resolution",
    cardTag: null,
    content: forTown(town, buildTemplate(null, [
      "^ [B] A RESOLUTION TO",
      "^ {text|what this Resolution does}",
      format.resolves,
      "[SECTION] Short Title",
      "(1) This Resolution may be cited as the '{text|Short Title Resolution}'.",
      `(2) This Resolution has been authored ${format.authored("{filer}")}`,
      ...sponsors("Resolution"),
      "[SECTION] Reasons",
      "(1) {text|Why this Resolution is needed}",
      "[SECTION] {text|Section title}",
      "(1) {text|What the Council resolves}",
    ])),
  };
  return [bill, resolution, amendment];
}

/** Each Town's Bill, Resolution and Amendment Bill, in its own format. */
export const TOWN_TEMPLATES: StarterTemplate[] = (Object.keys(TOWN_FORMATS) as TownKey[]).flatMap(townTemplates);

const COMMERCE_PETITIONS_FORUM = 2207;
const RCFA = "the Redmont Commerce and Finance Act";

/** A Department of Commerce application to the Federal Court, as filed in the Commerce Petitions forum. */
function commercePetition(name: string, description: string, title: string, urgency: string, application: string, orders: string, prayer: string[]): StarterTemplate {
  return {
    name,
    description,
    kind: "complaint",
    cardTag: null,
    forumIds: [COMMERCE_PETITIONS_FORUM],
    content: buildTemplate(null, [
      "^ [B] IN THE FEDERAL COURT OF THE COMMONWEALTH OF REDMONT",
      `^ [B] ${title}`,
      `^ [I] ${urgency}`,
      "---",
      "^ [B] THE COMMONWEALTH OF REDMONT",
      "^ Department of Commerce",
      "^ [I] Applicant",
      "",
      "^ [B] v.",
      "^ [B] {defendant|the institution and its Operators}",
      "^ [I] Respondents",
      "---",
      "[B] APPLICATION",
      `The Applicant applies to this Honourable Court for ${application} of ${RCFA} ("the Act"), as follows:`,
      "",
      "[B] I. PARTIES",
      `1. The Applicant is the Commonwealth of Redmont, acting through the Department of Commerce, the regulator charged with the supervision and enforcement of regulated financial activity under ${RCFA}.`,
      "2. {text|The First Respondent, what kind of entity it is and any licence it holds under the Act}",
      "3. {text|The Second Respondent, and why they are an Operator within the meaning of Section 3(1)(m) of the Act}",
      "",
      "[B] II. FACTS",
      "1. {text|What happened, citing the exhibits that show it}",
      "",
      "[B] The orders already made",
      `1. ${orders}`,
      "",
      "[B] III. GROUNDS FOR THE APPLICATION",
      "1. {text|Why the Court should grant the application, citing the Act}",
      "",
      "[B] IV. PRAYER FOR RELIEF",
      "The Applicant respectfully requests that this Honourable Court:",
      ...prayer.map((item, index) => `${index + 1}. ${item}`),
      "",
      "[B] V. EVIDENCE",
      "(Attach each piece of evidence as an exhibit)",
      "Further evidence in support of this petition can be provided upon request.",
      "",
      "[B] VI. WITNESSES",
      "1. {text|Name, and their role at the Department of Commerce}",
      "",
      PERJURY,
      "",
      DATED,
    ]),
  };
}

const PRESERVE = "Make such further or other orders as are necessary to preserve depositor funds.";

const COMMERCE_PETITIONS: StarterTemplate[] = [
  commercePetition(
    "Commerce Petition: Receivership",
    "The Department of Commerce applies for a receiver over a financial institution under Section 50(1).",
    "APPLICATION FOR THE APPOINTMENT OF A RECEIVER",
    "(URGENT)",
    "the appointment of a receiver under Section 50(1)",
    "{text|Notices, demands or orders already served under the Act, and when}",
    [
      "Appoint {text|the receiver}, or such other person as the Court sees fit, as receiver under Section 50(1) of the Act over {text|the institution} and the relevant assets of its Operators, with the powers set out in Section 50(2);",
      "Direct the receiver to take control of all checking and savings balances, to establish and publish a depositor claims process, to determine the number of depositors and the sums owed, and to honour or restore all valid redemptions to the extent required by law;",
      "Order that recovered assets be applied first to the restitution of depositors, and thereafter to creditors, penalties, and the costs of the receivership, in accordance with Section 50(3);",
      "Order the Respondents to produce all records, transaction logs, communications, and account data required under Section 43(2), to account for the location and disposition of all customer funds, and to preserve the same under Section 43(3);",
      "Grant leave to the Applicant to trace and recover customer funds from third parties who received them otherwise than in good faith and for fair value, under Section 49; and",
      PRESERVE,
    ],
  ),
  commercePetition(
    "Commerce Petition: Freeze Order",
    "The Department of Commerce asks the Court to confirm a Freeze Order within 72 hours of serving it, under Section 48(3).",
    "APPLICATION FOR THE CONFIRMATION OF A FREEZE ORDER",
    "(URGENT - STATUTORY 72 HOUR PERIOD APPLIES)",
    "the confirmation of a Freeze Order under Section 48(3)",
    "The Applicant served a Freeze Order on {text|date served} under Section 48(1), taking effect immediately on service. This Petition is brought within 72 hours of that service, as required by Section 48(3).",
    [
      "Confirm and extend the Freeze Order served on {text|date served} under Section 48(3), in such amount as the Court considers reasonably necessary to protect depositor funds and satisfy potential restitution; and",
      PRESERVE,
    ],
  ),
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
      "1. {claim|Why these facts give rise to a claim. Explain which laws were broken if any.}",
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
      "1. {charge|The law(s) the defendant is accused of violating and why}",
      "",
      "IV. SENTENCING",
      "The Prosecution hereby recommends the following sentence for the Defendant:",
      "1. {sentence|The sentencing that you advise the court issues}",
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
      "MOTION TO {text^|DISMISS}",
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
      "OBJECTION - {text^|RELEVANCE}",
      "",
      "{text|Why the objection should be sustained}",
    ]),
  },
  {
    name: "Court Order",
    description: "An order or writ from the court.",
    kind: "order",
    cardTag: "order",
    content: buildTemplate("order", [COURT_LINE, "{text^|WRIT OF MANDAMUS}", "", "{text|What the order requires}"]),
  },
  {
    name: "Warrant",
    description: "A warrant authorised by the court.",
    kind: "warrant",
    cardTag: "warrant",
    content: buildTemplate("warrant", [
      COURT_LINE,
      "{text^|SEARCH WARRANT}",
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
  ...COMMERCE_PETITIONS,
  ...LEGISLATION,
  ...TOWN_TEMPLATES,
];
