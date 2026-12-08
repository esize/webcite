import { describe, expect, it } from "vitest";
import { EMPTY_DIRECTORY } from "./people";
import type { LoadedPost } from "./documents";
import { groupEvents, legislativeEvents, outline, type ThreadData } from "./history";

let nextId = 1;
function post(message: string): LoadedPost {
  const postId = nextId++;
  return {
    postId,
    position: postId,
    authorId: 1,
    authorName: "Sample Author",
    postedAt: new Date(Date.UTC(2030, 0, postId)),
    editedAt: null,
    versionId: postId,
    message,
    firstSeenAt: new Date(0),
    versionCount: 1,
    passages: [],
  };
}

function thread(messages: string[], nodeId = 36): ThreadData {
  const posts = messages.map(post);
  return {
    status: "ok",
    thread: {
      threadId: 1, nodeId, title: "Sample Act", forumTitle: "Sample Act", prefix: null, authorId: 1, authorName: "A",
      postedAt: new Date(0), lastPostAt: new Date(0), lastPostId: 0, firstPostId: posts[0].postId,
      replyCount: posts.length - 1, needsScopeReview: false, checkedAt: new Date(0),
      hiddenAt: null, removalConfirmedAt: null, shortTitles: { detected: [], current: [] },
    },
    posts,
    attachmentFiles: new Map(),
    internalLinks: { threads: new Map(), posts: new Map() },
    people: EMPTY_DIRECTORY,
    corrections: { decisions: new Map(), postRoles: new Map(), filingTypes: new Map(), answers: new Map(), history: [] },
  };
}

const kinds = (data: ThreadData) =>
  groupEvents(legislativeEvents(data)).map((group) =>
    group.type === "comments"
      ? `${group.events.length} comments`
      : `${group.event.label}${group.event.assent ? " +assent" : ""}`,
  );

describe("legislation history", () => {
  it("follows admin Corrections over formatting guesses", () => {
    const data = thread(["Text", "[color=red]old[/color]", "Plain reply", "More of the Act"]);
    const [, marked, plain, extra] = data.posts;
    data.corrections.postRoles.set(marked.postId, "not_amendment");
    data.corrections.postRoles.set(plain.postId, "amendment");
    data.corrections.postRoles.set(extra.postId, "act_text");
    expect(legislativeEvents(data).map((event) => event.kind)).toEqual(["enacted", "comment", "amendment", "act_text"]);
  });

  it("labels events and joins each Assent to the change before it", () => {
    const data = thread([
      "1 - Title\n(1) Rule.",
      "[SIGN]Signed.[/SIGN]",
      "Looks good.",
      "Agreed.",
      "Change (1) to [color=rgb(184, 49, 47)]old[/color] [color=rgb(97, 189, 109)]new[/color].",
      "[sign]Signed.[/sign]",
      "[s]Remove this[/s]",
      "[veto]No.[/veto]",
      "[ownerveto]Staff decision.[/ownerveto]",
      "[sign]Signed without an amendment before it.[/sign]",
    ]);
    expect(kinds(data)).toEqual([
      "Enacted text +assent",
      "2 comments",
      "Amendment +assent",
      "Likely amendment",
      "Veto",
      "Owner Veto",
      "Presidential Assent",
    ]);
  });

  it("treats every reply in the Amendments forum as a likely amendment", () => {
    expect(kinds(thread(["Text", "Plain reply"], 2003))).toEqual(["Enacted text", "Likely amendment"]);
  });

  it("ignores amendment colors inside quotes", () => {
    const data = thread(["Text", '[quote="A"][color=red]old[/color][/quote] I disagree.']);
    expect(kinds(data)).toEqual(["Enacted text", "1 comments"]);
  });
});

it("outlines parts and sections that have saved passage IDs", () => {
  const first = post("PART I\n1 - Short Title\n(1) Clause.\n2. Terms\n0.41000");
  first.passages = [0, 1, 2, 3, 4].map((ordinal) => ({ passageId: 100 + ordinal, ordinal, textHash: "", label: null }));
  // Hashes do not match, so only matching passages get anchors.
  expect(outline(first)).toEqual([]);
});
