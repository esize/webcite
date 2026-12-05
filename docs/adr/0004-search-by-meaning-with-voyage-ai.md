# Search by meaning with Voyage AI embeddings

**Withdrawn (2026-12-05).** Search by meaning was removed before launch and won't be built. Search uses keywords only. The rest of this record is kept for history.

Keyword search needs every word of a search to appear in the text, so plain-English questions found nothing. In a test of 33 such questions, keyword search put the right document in the top five for none of them. Searching by meaning with Voyage AI's `voyage-4-large` embeddings did so for 25, and found the right section for 22 of 29. Voyage's legal model, `voyage-law-2`, did worse. WebCite therefore merges keyword and meaning results with reciprocal rank fusion. Keyword matches keep their highlights, and case numbers still come first. The test code is kept on the `prototype-hybrid-search` branch.

Embeddings cover the default search text: legislation, Executive Orders, Decisions and guides. That text is grouped into sections, each starting with the document's title and section label. Other filings are found by keyword only.

## Consequences

- Each search's text goes to Voyage AI to be embedded, and the worker sends new and changed sections. Staff allow outside AI providers. Voyage's opt-out from data use, which gives zero-day retention, must be on before the key is used. WebCite still doesn't log searches, and the search page says searches go to an outside service.
- Without a key, or when Voyage is slow or unreachable, search falls back to keywords only and keeps working.
- Embeddings live in Postgres with pgvector, which is already in the ParadeDB image, so there's no new service to run.
- A section keeps its embedding while its text is unchanged, so syncs and rebuilds only pay for new or changed text. Changing the embedding model re-embeds everything.
