import { expect, it } from "vitest";
import { parseBbCode } from "@/bbcode/parse";
import { caseNumbersIn, detectAppealOf, exhibitsIn, citedIn, splitCaseNumbers } from "./cited";

it("writes case numbers the same way", () => {
  expect(caseNumbersIn("See [2031] fcr 007 and [2031]FCR 7, and [2030] SCR 12.")).toEqual(["[2031] FCR 7", "[2030] SCR 12"]);
});

it("splits case numbers out of text", () => {
  expect(splitCaseNumbers("See [2031] fcr 007, then [2030] SCR 12")).toEqual([
    "See ",
    { text: "[2031] fcr 007", number: "[2031] FCR 7" },
    ", then ",
    { text: "[2030] SCR 12", number: "[2030] SCR 12" },
  ]);
  expect(splitCaseNumbers("No numbers")).toEqual(["No numbers"]);
});

it("reads forum links and case numbers outside quotes", () => {
  const post = parseBbCode(
    `[QUOTE="Sample, post: 9, member: 1"]See [2029] DCR 1[/QUOTE]
Under the [URL='https://www.democracycraft.net/threads/sample-act.12/']Sample Act[/URL] and [2031] FCR 7,
see [URL='https://www.democracycraft.net/posts/34/']this post[/URL] and [URL='https://example.test']elsewhere[/URL].`,
  );
  const found = citedIn(post);
  expect(found.links.map((link) => [link.threadId, link.postId])).toEqual([
    [12, null],
    [null, 34],
  ]);
  expect(found.caseNumbers).toEqual(["[2031] FCR 7"]);
});

it("lists exhibits submitted, not exhibits mentioned", () => {
  const post = parseBbCode(
    `As shown in P-003, the sample gate was shut.
P-001: [URL='https://example.test/gate.png']Photo of the sample gate[/URL]
- P-2 - Chat log
Exhibit A: Sample receipt`,
  );
  expect(exhibitsIn(post)).toEqual([
    { label: "P-001", description: "Photo of the sample gate", url: "https://example.test/gate.png" },
    { label: "P-2", description: "Chat log", url: null },
    { label: "EXHIBIT A", description: "Sample receipt", url: null },
  ]);
});

it("finds the Case an appeal challenges", () => {
  const form = parseBbCode(
    `Username: SampleLawyer
What Case are you Appealing?: [2031] DCR 5
Link to the Original Case: [URL='https://www.democracycraft.net/threads/sample-v-other.77/']Sample v. Other[/URL]`,
  );
  expect(detectAppealOf(form, "In re [2031] DCR 5 | [2031] FCR 9")).toEqual({ threadId: 77, postId: null, caseNumber: "[2031] DCR 5" });
  expect(detectAppealOf(parseBbCode("Please review this."), "[2031] DCR 6 - Appeal")).toEqual({
    threadId: null,
    postId: null,
    caseNumber: "[2031] DCR 6",
  });
  expect(detectAppealOf(parseBbCode("Please review this."), "An appeal")).toBeNull();
});

it("finds exhibits filed as numbered spoilers", () => {
  const post = parseBbCode('[SPOILER="P-001: Chat log"]x[/SPOILER]\n[spoiler=\'Exhibit D-2\'][/spoiler][SPOILER="Proof of Representation"]y[/SPOILER]');
  expect(exhibitsIn(post)).toEqual([
    { label: "P-001", description: "Chat log", url: null },
    { label: "D-002", description: "", url: null },
  ]);
});
