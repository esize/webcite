import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { viewerFromHeaders } from "./viewer";

export type { Viewer } from "./viewer";

/** Who is viewing. Runs once per request. */
export const getViewer = cache(async () => viewerFromHeaders(await headers()));

/** Use before loading any forum content. Sends anyone without access to the login page. */
export async function requireReader() {
  const viewer = await getViewer();
  if (viewer.status !== "reader") redirect(`/login?reason=${viewer.status}`);
  return viewer;
}

/** Use before any admin change. */
export async function requireEditor() {
  const viewer = await requireReader();
  if (!viewer.canEdit) throw new Error("Admin access with two-factor login is required");
  return viewer;
}
