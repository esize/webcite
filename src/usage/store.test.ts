import { describe, expect, it } from "vitest";
import { categoryOf } from "./store";

describe("categoryOf", () => {
  it("sorts started Drafts by their kind", () => {
    expect(categoryOf("draft_started", "bill")).toBe("legislation");
    expect(categoryOf("draft_started", "executive_order")).toBe("legislation");
    expect(categoryOf("draft_started", "motion")).toBe("filing");
    expect(categoryOf("draft_started", null)).toBe("blank");
    expect(categoryOf("draft_started", "not a kind")).toBe("blank");
  });

  it("gives other actions their own category", () => {
    expect(categoryOf("search", "court")).toBe("search");
    expect(categoryOf("bookmark_added", null)).toBe("bookmark");
  });
});
