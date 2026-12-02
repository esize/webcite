import type { SyncKind, SyncResult } from "@/sync/sync";

const MINUTE_MS = 60_000;
export const RECENT_EVERY_MS = 30 * MINUTE_MS;
export const FULL_EVERY_MS = 18 * 60 * MINUTE_MS;
export const FULL_SLICE_MS = 20 * MINUTE_MS;
export const RETRY_AFTER_MS = 30 * MINUTE_MS;

export type ScheduleState = {
  nextRecentAt: number;
  nextFullAt: number;
  retryAt: number;
};

export const initialSchedule = (): ScheduleState => ({
  nextRecentAt: 0,
  nextFullAt: 0,
  retryAt: 0,
});

/** Runs recent changes first, so a long full check cannot delay them. */
export function nextKind(
  state: ScheduleState,
  now: number,
): Exclude<SyncKind, "selected"> | null {
  if (now < state.retryAt) return null;
  if (now >= state.nextRecentAt) return "recent";
  if (now >= state.nextFullAt) return "full";
  return null;
}

export function afterRun(
  state: ScheduleState,
  kind: Exclude<SyncKind, "selected">,
  result: SyncResult,
  startedAt: number,
  finishedAt: number,
): ScheduleState {
  // A paused full check continues where it left off.
  if (result.status === "stopped" && result.reason === "paused") return state;
  if (result.status !== "completed") {
    return { ...state, retryAt: finishedAt + RETRY_AFTER_MS };
  }
  if (kind === "recent") {
    return { ...state, nextRecentAt: startedAt + RECENT_EVERY_MS };
  }
  return { ...state, nextFullAt: finishedAt + FULL_EVERY_MS };
}
