import { getDb } from "@/db/client";
import { log } from "@/worker/log";
import { createCollabServer } from "./server";

const siteUrl = process.env.BETTER_AUTH_URL;
if (!siteUrl) throw new Error("BETTER_AUTH_URL is not set");

const port = Number(process.env.COLLAB_PORT ?? 1234);
const address = process.env.COLLAB_HOST ?? "127.0.0.1";

// Stores every open Draft and closes connections on SIGTERM before exiting.
await createCollabServer(getDb(), { port, address, allowedOrigin: new URL(siteUrl).origin }).listen();
log("collab_listening", { address, port });
