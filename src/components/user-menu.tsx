"use client";

import { LogOut, Settings } from "lucide-react";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import { authClient } from "@/auth/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Hint } from "@/components/hint";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const initials = (name: string) =>
  name
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("") || "?";

export function UserMenu({ userId, name, image, isAdmin }: { userId: string; name: string; image: string | null; isAdmin: boolean }) {
  const router = useRouter();
  const identifiedUserId = useRef<string | null>(null);

  useEffect(() => {
    if (identifiedUserId.current === userId) return;
    if (identifiedUserId.current) posthog.reset();

    posthog.identify(userId, {
      name,
      role: isAdmin ? "admin" : "reader",
    });
    identifiedUserId.current = userId;
  }, [userId, name, isAdmin]);
  return (
    <DropdownMenu>
      <Hint label="Account" side="bottom">
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-lg" className="shrink-0 rounded-full" aria-label={`Account: ${name}`} />}
        >
          <Avatar>
            {image && <AvatarImage src={image} alt="" />}
            <AvatarFallback>{initials(name)}</AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 text-sm text-foreground">
            <span className="truncate">{name}</span>
            <span className="text-xs font-normal text-muted-foreground">{isAdmin ? "Admin" : "Reader"} · signed in with Discord</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => router.push("/settings")}>
            <Settings />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={async () => {
              await authClient.signOut();
              posthog.reset();
              router.replace("/login");
              router.refresh();
            }}
          >
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
