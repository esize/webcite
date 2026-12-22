/** Loads the Added Documents once when the server starts; admin changes reload them. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  const [{ loadAddedDocuments }, { getDb }] = await Promise.all([import("@/content/added-documents"), import("@/db/client")]);
  try {
    await loadAddedDocuments(getDb());
  } catch (error) {
    console.error("Could not load Added Documents", error);
  }
}
