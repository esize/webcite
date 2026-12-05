import { describe, expect, it } from "vitest";
import { looksLikeOrganization, organizationKey } from "./organizations";

describe("organizations in Case captions", () => {
  it("tells organizations from usernames and caption leftovers", () => {
    for (const name of ["Sampleton Law Firm", "Department of Samples", "Volt Sample Bank, Inc", "Town of Sampleford", "The Commonwealth"]) {
      expect(looksLikeOrganization(name), name).toBe(true);
    }
    for (const name of [
      "SampleUser_99",
      "Law Firm",
      "The State",
      "Sample Bank, SampleUser",
      "SampleUser (Sampleton Law Firm)",
      "Represented by Sampleton Law",
      "Sampleton Law - SampleUser",
      "Sample Bank Defendant",
      "Were you originally the plaintiff:",
    ]) {
      expect(looksLikeOrganization(name), name).toBe(false);
    }
  });

  it("joins spellings that differ by case, punctuation, a leading The or a suffix", () => {
    const key = organizationKey("Sample Bank");
    expect(["The Sample Bank", "sample bank.", "Sample Bank, Inc", "SAMPLE  BANK LLC"].map(organizationKey)).toEqual([key, key, key, key]);
    expect(organizationKey("Sample Bank Firm")).not.toBe(key);
    expect(organizationKey("The Commonwealth")).toBe(organizationKey("Commonwealth of Redmont"));
  });
});
