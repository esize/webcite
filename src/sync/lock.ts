import type { Db } from "@/db/client";

const LOCK_ID = 7_310_118;

/** Runs the task only if no other sync is running. */
export async function withSyncLock<T>(
  db: Db,
  task: () => Promise<T>,
): Promise<T | null> {
  const connection = await db.$client.reserve();
  try {
    const [lock] = await connection<{ acquired: boolean }[]>`
      SELECT pg_try_advisory_lock(${LOCK_ID}) AS acquired
    `;
    if (!lock.acquired) return null;

    try {
      return await task();
    } finally {
      await connection`SELECT pg_advisory_unlock(${LOCK_ID})`;
    }
  } finally {
    connection.release();
  }
}
