"use server";

import { z } from "zod";
import { requireEditor } from "@/auth/access";
import { getDb } from "@/db/client";
import { type PersonOption, TYPED_PLATFORMS } from "@/content/people";
import { addAlias, createPerson as create, searchPeople } from "./people";

const name = z.string().trim().min(1).max(80);
const platform = z.enum(TYPED_PLATFORMS);
const kind = z.enum(["individual", "organization"]);
const id = z.number().int().positive();

const actorOf = (viewer: Awaited<ReturnType<typeof requireEditor>>) => ({ discordId: viewer.discordId, name: viewer.name });

export async function findPeople(text: string): Promise<PersonOption[]> {
  await requireEditor();
  return searchPeople(getDb(), z.string().max(80).parse(text));
}

export async function createPerson(input: { name: string; platform: string; kind: string }): Promise<PersonOption | { error: string }> {
  const viewer = await requireEditor();
  const parsed = z.object({ name, platform, kind }).safeParse(input);
  if (!parsed.success) return { error: "Give the Person a name." };
  return getDb().transaction((tx) => create(tx, parsed.data, actorOf(viewer)));
}

/** Links a name seen in a Case to a Person, so it matches them everywhere. */
export async function linkName(personId: number, seenAs: string): Promise<{ ok: true } | { error: string }> {
  const viewer = await requireEditor();
  const parsed = z.object({ personId: id, seenAs: name }).safeParse({ personId, seenAs });
  if (!parsed.success) return { error: "That name can't be linked." };
  await getDb().transaction((tx) => addAlias(tx, parsed.data.personId, "other", parsed.data.seenAs, actorOf(viewer), true));
  return { ok: true };
}
