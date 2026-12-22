"use client";

import type { HocuspocusProvider } from "@hocuspocus/provider";
import { useEffect, useState } from "react";
import { Avatar, AvatarFallback, AvatarGroup, AvatarImage } from "@/components/ui/avatar";
import { type PresenceUser, safeImage } from "@/drafting/presence";

type Person = { name: string; image: string | null };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");

export function PersonAvatar({ person }: { person: Person }) {
  const image = safeImage(person.image);
  return (
    <Avatar size="sm">
      {image && <AvatarImage src={image} alt="" />}
      <AvatarFallback>{initials(person.name)}</AvatarFallback>
    </Avatar>
  );
}

function isPresenceUser(value: unknown): value is PresenceUser {
  if (typeof value !== "object" || value === null) return false;
  const user = value as Record<string, unknown>;
  return typeof user.id === "string" && typeof user.name === "string";
}

/** Everyone else with the Draft open, once each however many tabs they have. */
function useOthers(provider: HocuspocusProvider, selfId: string): PresenceUser[] {
  const [others, setOthers] = useState<PresenceUser[]>([]);
  useEffect(() => {
    const awareness = provider.awareness;
    if (!awareness) return;
    const update = () => {
      const people = new Map<string, PresenceUser>();
      for (const state of awareness.getStates().values()) {
        if (isPresenceUser(state.user) && state.user.id !== selfId) people.set(state.user.id, state.user);
      }
      setOthers([...people.values()]);
    };
    update();
    awareness.on("change", update);
    return () => awareness.off("change", update);
  }, [provider, selfId]);
  return others;
}

/** Who else is editing right now. */
export function Presence({ provider, selfId }: { provider: HocuspocusProvider; selfId: string }) {
  const others = useOthers(provider, selfId);
  if (others.length === 0) return null;
  const names = others.map((person) => person.name).join(", ");
  return (
    <AvatarGroup role="group" aria-label={`Also editing: ${names}`} title={`Also editing: ${names}`}>
      {others.map((person) => (
        <PersonAvatar key={person.id} person={person} />
      ))}
    </AvatarGroup>
  );
}
