import { describe, expect, it } from "vitest";
import { fitsForum, menuGroup, needsCase } from "./menu";

describe("menuGroup", () => {
  it("puts complaints under starting a case", () => {
    expect(menuGroup("complaint")).toBe("case");
    expect(needsCase("case")).toBe(false);
  });

  it("asks for a Case for party and court filings", () => {
    expect(menuGroup("motion")).toBe("filing");
    expect(menuGroup("answer")).toBe("filing");
    expect(menuGroup("order")).toBe("court");
    expect(needsCase("filing")).toBe(true);
    expect(needsCase("court")).toBe(true);
  });

  it("keeps legislation apart", () => {
    expect(menuGroup("bill")).toBe("legislation");
    expect(menuGroup("amendment")).toBe("legislation");
    expect(needsCase("legislation")).toBe(false);
  });

  it("groups a Town's bills apart from Congress's", () => {
    expect(menuGroup("bill", "willow")).toBe("town");
    expect(menuGroup("resolution", "aventura")).toBe("town");
    expect(menuGroup("motion", "oakridge")).toBe("filing");
    expect(needsCase("town")).toBe(false);
  });
});

describe("fitsForum", () => {
  it("fits every forum when a template names none", () => {
    expect(fitsForum([], 141)).toBe(true);
  });

  it("fits only the forums a template names", () => {
    expect(fitsForum([2207], 2207)).toBe(true);
    expect(fitsForum([2207], 141)).toBe(false);
  });
});
