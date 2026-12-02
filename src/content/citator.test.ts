import { expect, it, vi } from "vitest";

vi.mock("@/auth/access", () => ({ requireReader: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: vi.fn() }));

const { citatorOptions, filterCiting } = await import("./citator");
type CitingDocument = Parameters<typeof filterCiting>[0][number];

const filing = (postId: number, date: string, isDecision = false) => ({
  postId,
  label: "Motion",
  postedAt: new Date(date),
  byCaseNumber: false,
  isDecision,
});

const sampleCase: CitingDocument = {
  threadId: 1,
  nodeId: 141,
  title: "Sample v. Example",
  kindLabel: "Case",
  kind: "court",
  isCase: true,
  court: "Federal Court",
  caseType: "civil",
  outcome: "plaintiff",
  filings: [filing(10, "2031-03-01T00:00:00Z", true), filing(11, "2030-05-01T00:00:00Z")],
};
const sampleAct: CitingDocument = {
  threadId: 2,
  nodeId: 36,
  title: "Sample Act",
  kindLabel: "Legislation",
  kind: "legislation",
  isCase: false,
  court: null,
  caseType: null,
  outcome: null,
  filings: [filing(20, "2030-01-01T00:00:00Z")],
};
const documents = [sampleCase, sampleAct];

it("keeps every document without filters", () => {
  expect(filterCiting(documents, {})).toEqual(documents);
});

it("filters by type, court and outcome", () => {
  expect(filterCiting(documents, { kind: "cases" }).map((item) => item.threadId)).toEqual([1]);
  expect(filterCiting(documents, { kind: "legislation" }).map((item) => item.threadId)).toEqual([2]);
  expect(filterCiting(documents, { court: "Supreme Court" })).toEqual([]);
  expect(filterCiting(documents, { outcome: "plaintiff" }).map((item) => item.threadId)).toEqual([1]);
});

it("keeps only the citing filings from that year or that are Decisions", () => {
  const in2030 = filterCiting(documents, { year: 2030 });
  expect(in2030.map((item) => item.filings.map((found) => found.postId))).toEqual([[11], [20]]);
  const decisions = filterCiting(documents, { decisionsOnly: true });
  expect(decisions.map((item) => item.filings.map((found) => found.postId))).toEqual([[10]]);
});

it("offers only the choices some document has", () => {
  expect(citatorOptions(documents)).toEqual({
    hasCases: true,
    hasLegislation: true,
    courts: ["Federal Court"],
    outcomes: ["plaintiff"],
    years: [2031, 2030],
    hasDecisions: true,
  });
});
