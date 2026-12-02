"use client";

import { LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { authClient } from "@/auth/client";
import { Button } from "@/components/ui/button";

export function UserMenu({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="hidden max-w-32 truncate lg:inline" title={name}>
        {name}
        {isAdmin && <span className="text-muted-foreground"> · Admin</span>}
      </span>
      <Button variant="ghost" size="icon-sm" aria-label="Settings" nativeButton={false} render={<Link href="/settings" />}>
        <Settings />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Sign out"
        onClick={async () => {
          await authClient.signOut();
          window.location.href = "/login";
        }}
      >
        <LogOut />
      </Button>
    </div>
  );
}
