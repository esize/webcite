import { describe, expect, it } from "vitest";
import { judicialRole, partyRoles, roleLabel, rolesFor } from "./roles";

describe("roles", () => {
  it("names a judge by the court the Case is heard in", () => {
    expect(judicialRole(139)).toBe("magistrate");
    expect(judicialRole(141)).toBe("judge");
    expect(judicialRole(2059)).toBe("justice");
  });

  it("names counsel after the side they represent", () => {
    expect(roleLabel("plaintiff_counsel", "criminal")).toBe("Counsel for the Prosecution");
    expect(roleLabel("defendant_counsel", "appeal")).toBe("Counsel for the Appellee");
    expect(partyRoles("petition")).toEqual({ plaintiff: "petitioner", defendant: "respondent" });
  });

  it("keeps organizations off the bench and out of counsel", () => {
    const roles = rolesFor("organization");
    expect(roles).toContain("defendant");
    expect(roles).not.toContain("judge");
    expect(roles).not.toContain("plaintiff_counsel");
  });
});
