type Fields = Record<string, boolean | number | string>;

export function log(event: string, fields: Fields = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }));
}

/** Leaves out error messages, because database errors can include post text. */
export function describeError(error: unknown): Fields {
  if (!(error instanceof Error)) return { error: "unknown" };

  const cause: unknown = error.cause ?? error;
  const code =
    typeof cause === "object" && cause !== null && "code" in cause
      ? String(cause.code)
      : "none";
  return {
    error: error.name,
    code: /^[A-Z0-9_]{1,40}$/.test(code) ? code : "none",
  };
}
