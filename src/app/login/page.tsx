import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getViewer } from "@/auth/access";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SignInButton } from "./sign-in-button";

export const metadata: Metadata = { title: "Sign in · Webcite" };

const REASONS: Record<string, { title: string; body: string }> = {
  denied: {
    title: "You don't have access",
    body: "Webcite is limited to members of the approved Discord server with the reader or admin role.",
  },
  unavailable: {
    title: "Couldn't check your access",
    body: "Discord couldn't be reached, or Webcite's permission was removed. Try signing in again in a few minutes.",
  },
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { reason, next } = await searchParams;
  // Only a path on this site, so the link can't send people elsewhere after signing in.
  const returnTo = typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/";
  const viewer = await getViewer();
  if (viewer.status === "reader") redirect(returnTo);
  const notice = typeof reason === "string" ? REASONS[reason] : undefined;

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-16 sm:px-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold">Sign in to Webcite</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Webcite is an unofficial, private reference for DemocracyCraft law. Sign in with Discord. Webcite only checks
          who you are and your roles in the DemocracyCraft server, and never asks for your email.
        </p>
      </div>
      {notice && (
        <Alert>
          <AlertTitle>{notice.title}</AlertTitle>
          <AlertDescription>{notice.body}</AlertDescription>
        </Alert>
      )}
      <SignInButton returnTo={returnTo} />
    </main>
  );
}
