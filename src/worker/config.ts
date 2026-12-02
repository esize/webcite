import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  XENFORO_API_KEY: z.string().min(1),
  XENFORO_USER_ID: z.coerce.number().int().positive(),
  SYNC_ENABLED: z.literal("true"),
  SYNC_MAX_REQUESTS: z.coerce.number().int().positive().optional(),
  STORE_ATTACHMENTS: z.enum(["true", "false"]).default("false"),
  ATTACHMENTS_DIR: z.string().min(1).default(".local-data/attachments"),
  /** Optional Discord webhook for alerts when sync stops. */
  ALERT_WEBHOOK_URL: z.url({ protocol: /^https$/ }).optional(),
  /** Optional. With it, the worker embeds new and changed sections so search can find text by meaning. */
  VOYAGE_API_KEY: z.string().min(1).optional(),
  ATTACHMENT_MAX_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 1024 * 1024),
});

export type WorkerConfig = z.output<typeof schema>;

export function readConfig(env: Record<string, string | undefined>): WorkerConfig {
  const result = schema.safeParse(env);
  if (result.success) return result.data;

  // Only setting names are shown, because values may be secret.
  const names = new Set(result.error.issues.map((issue) => issue.path.join(".")));
  throw new Error(`Missing or invalid settings: ${[...names].join(", ")}`);
}
