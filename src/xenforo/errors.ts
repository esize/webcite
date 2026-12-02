export type StopReason =
  | "forum_unavailable"
  | "internal_error"
  | "paused"
  | "request_limit"
  | "unexpected_response"
  | "wrong_key";

/** Stops the whole sync. It never means that an item was removed. */
export class SyncStoppedError extends Error {
  constructor(
    readonly reason: StopReason,
    detail?: string,
  ) {
    super(detail ? `${reason}: ${detail}` : reason);
    this.name = "SyncStoppedError";
  }
}

/** The forum refused or could not find one item. */
export class ItemUnavailableError extends Error {
  constructor(readonly status: number) {
    super(`Item unavailable (${status})`);
    this.name = "ItemUnavailableError";
  }
}
