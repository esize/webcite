import { expect, it } from "vitest";
import { listingLabel, listingValue, parseListing, parseThreadId } from "./added-listings";

it.each([
  ["https://www.democracycraft.net/threads/oakridge-building-regulations.10689/", 10689],
  ["https://www.democracycraft.net/threads/oakridge-building-regulations.10689/page-2#post-5", 10689],
  ["www.democracycraft.net/threads/10689", 10689],
  [" 10689 ", 10689],
  ["https://www.democracycraft.net/forums/town-of-oakridge.116/", null],
  ["https://www.democracycraft.net/posts/123/", null],
  ["oakridge", null],
  ["0", null],
])("reads the thread ID in %s", (link, threadId) => {
  expect(parseThreadId(link)).toBe(threadId);
});

it("reads listings and gives them back", () => {
  expect(parseListing("town:oakridge")).toEqual({ town: "oakridge", forum: null });
  expect(parseListing("forum:2006")).toEqual({ town: null, forum: 2006 });
  expect(parseListing("forum:79")).toEqual({ town: null, forum: 79 });
  expect(parseListing("guide")).toEqual({ town: null, forum: null });
  expect(parseListing("forum:140")).toBeNull();
  expect(parseListing("town:springfield")).toBeNull();
  expect(listingValue({ town: null, forum: 2006 })).toBe("forum:2006");
  expect(listingLabel({ town: "oakridge", forum: null })).toBe("Town: Oakridge");
  expect(listingLabel({ town: null, forum: 2006 })).toBe("Legislation: Administrative");
});
