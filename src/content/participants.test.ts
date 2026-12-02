import { expect, it } from "vitest";
import { groupByRole, isSamePerson } from "./participants";

const person = (name: string, role: string, forumUserId: number | null = null) => ({ name, role, forumUserId });

it("groups by role, suggested roles first, then others A to Z", () => {
  const groups = groupByRole([
    person("Ann", "Witness"),
    person("Bo", "Defendant"),
    person("Cy", "Bailiff"),
    person("Di", "Plaintiff"),
    person("Ed", "Defendant"),
  ]);
  expect(groups.map((group) => [group.role, group.people.map((item) => item.name)])).toEqual([
    ["Plaintiff", ["Di"]],
    ["Defendant", ["Bo", "Ed"]],
    ["Witness", ["Ann"]],
    ["Bailiff", ["Cy"]],
  ]);
});

it("matches people by forum user ID, or by name when an ID is missing", () => {
  expect(isSamePerson({ name: "A", forumUserId: 1 }, { name: "B", forumUserId: 1 })).toBe(true);
  expect(isSamePerson({ name: "Ann", forumUserId: 1 }, { name: "Ann", forumUserId: 2 })).toBe(false);
  expect(isSamePerson({ name: "Ann ", forumUserId: null }, { name: "ann", forumUserId: 2 })).toBe(true);
});
