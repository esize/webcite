"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireEditor } from "@/auth/access";
import { getDb } from "@/db/client";
import { people } from "@/db/schema";
import { type PersonOption, TYPED_PLATFORMS } from "@/content/people";
import { indexThread } from "@/sync/search-index";
import type { ActionResult } from "./actions";
import {
  addAlias,
  casesFor,
  createPerson as create,
  mergePeople,
  moveAlias,
  removeAlias,
  renamePerson,
  searchPeople,
  setPersonKind,
  splitPerson as split,
  unsplitPerson as unsplit,
} from "./people";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

const name = z.string().trim().min(1).max(80);
const platform = z.enum(TYPED_PLATFORMS);
const kind = z.enum(["individual", "organization"]);
const id = z.number().int().positive();

const actorOf = (viewer: Awaited<ReturnType<typeof requireEditor>>) => ({ discordId: viewer.discordId, name: viewer.name });

/** Makes a change to people, then rebuilds every Case it may show in. */
function change(wanted: Parameters<typeof casesFor>[1], work: (tx: Tx) => Promise<ActionResult>): Promise<ActionResult> {
  return getDb().transaction(async (tx) => {
    const threadIds = await casesFor(tx, wanted);
    const result = await work(tx);
    if ("error" in result) return result;
    for (const threadId of threadIds) await indexThread(tx, threadId, true);
    return { ok: true };
  });
}

export async function findPeople(text: string): Promise<PersonOption[]> {
  await requireEditor();
  return searchPeople(getDb(), z.string().max(80).parse(text));
}

export async function createPerson(input: { name: string; platform: string; kind: string }): Promise<PersonOption | { error: string }> {
  const viewer = await requireEditor();
  const parsed = z.object({ name, platform, kind }).safeParse(input);
  if (!parsed.success) return { error: "Give the Person a name." };
  return getDb().transaction(async (tx) => {
    const person = await create(tx, parsed.data, actorOf(viewer));
    for (const threadId of await casesFor(tx, { names: [parsed.data.name] })) await indexThread(tx, threadId, true);
    return person;
  });
}

/** Links a name seen in a Case to a Person, so it matches them everywhere. */
export async function linkName(personId: number, seenAs: string): Promise<ActionResult> {
  const viewer = await requireEditor();
  const parsed = z.object({ personId: id, seenAs: name }).safeParse({ personId, seenAs });
  if (!parsed.success) return { error: "That name can't be linked." };
  const { personId: target, seenAs: text } = parsed.data;
  return change({ names: [text], personIds: [target] }, async (tx) => {
    await addAlias(tx, target, "other", text, actorOf(viewer), true);
    return { ok: true };
  });
}

export async function addPersonAlias(personId: number, input: { platform: string; name: string }): Promise<ActionResult> {
  const viewer = await requireEditor();
  const parsed = z.object({ personId: id, platform, name }).safeParse({ personId, ...input });
  if (!parsed.success) return { error: "Give the name and where it's used." };
  const data = parsed.data;
  return change({ names: [data.name], personIds: [data.personId] }, async (tx) => {
    const added = await addAlias(tx, data.personId, data.platform, data.name, actorOf(viewer));
    return added ? { ok: true } : { error: "They already go by that name there." };
  });
}

export async function removePersonAlias(personId: number, aliasId: number): Promise<ActionResult> {
  const viewer = await requireEditor();
  return change({ personIds: [id.parse(personId)] }, (tx) => removeAlias(tx, id.parse(aliasId), actorOf(viewer)));
}

/** Moves a name to another Person, or to a new Person when `targetId` is null. */
export async function movePersonAlias(personId: number, aliasId: number, targetId: number | null, forumUserId: number | null): Promise<ActionResult> {
  const viewer = await requireEditor();
  const target = targetId === null ? null : id.parse(targetId);
  return change(
    { personIds: [id.parse(personId), ...(target ? [target] : [])], forumUserIds: forumUserId ? [id.parse(forumUserId)] : [] },
    (tx) => moveAlias(tx, id.parse(aliasId), target, actorOf(viewer)),
  );
}

export async function setDisplayName(personId: number, displayName: string): Promise<ActionResult> {
  const viewer = await requireEditor();
  return change({ personIds: [id.parse(personId)] }, (tx) => renamePerson(tx, personId, name.parse(displayName), actorOf(viewer)));
}

export async function setKind(personId: number, next: string): Promise<ActionResult> {
  const viewer = await requireEditor();
  return getDb().transaction((tx) => setPersonKind(tx, id.parse(personId), kind.parse(next), actorOf(viewer)));
}

export async function mergePerson(fromId: number, intoId: number): Promise<ActionResult> {
  const viewer = await requireEditor();
  const from = id.parse(fromId);
  const into = id.parse(intoId);
  return change({ personIds: [from, into] }, (tx) => mergePeople(tx, from, into, actorOf(viewer)));
}

/** Makes this Person's name stand for several Persons in every Case. */
export async function splitIntoPeople(fromId: number, intoIds: number[]): Promise<ActionResult> {
  const viewer = await requireEditor();
  const from = id.parse(fromId);
  const into = z.array(id).max(10).parse(intoIds);
  return change({ personIds: [from, ...into] }, (tx) => split(tx, from, into, actorOf(viewer)));
}

export async function undoSplit(personId: number): Promise<ActionResult> {
  const viewer = await requireEditor();
  const target = id.parse(personId);
  return getDb().transaction(async (tx) => {
    const [person] = await tx.select({ into: people.splitIntoIds }).from(people).where(eq(people.personId, target));
    // The Cases now list the Persons it was split into, so rebuild the ones they all share.
    const shared = await Promise.all((person?.into ?? []).map((personId) => casesFor(tx, { personIds: [personId] })));
    const threadIds = shared.length ? shared.reduce((left, right) => left.filter((threadId) => right.includes(threadId))) : [];
    const result = await unsplit(tx, target, actorOf(viewer));
    if ("error" in result) return result;
    for (const threadId of threadIds) await indexThread(tx, threadId, true);
    return { ok: true };
  });
}
