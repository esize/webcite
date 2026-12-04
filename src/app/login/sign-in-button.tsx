"use client";

import { LogIn } from "lucide-react";
import { useState } from "react";
import posthog from "posthog-js";
import { authClient } from "@/auth/client";
import { Button } from "@/components/ui/button";

export function SignInButton({ returnTo }: { returnTo: string }) {
  const [isPending, setIsPending] = useState(false);
  return (
    <Button
      size="lg"
      disabled={isPending}
      onClick={async () => {
        posthog.capture("sign_in_started", { provider: "discord" });
        setIsPending(true);
        await authClient.signIn.social({ provider: "discord", callbackURL: returnTo, errorCallbackURL: "/login?reason=denied" });
        setIsPending(false);
      }}
    >
      <LogIn data-icon="inline-start" />
      {isPending ? "Opening Discord…" : "Sign in with Discord"}
    </Button>
  );
}
