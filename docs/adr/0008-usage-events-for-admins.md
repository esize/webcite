# Count what Readers do, without what they write

Admins want to know who uses WebCite and what for: searching, drafting bills, drafting court filings and so on. WebCite records a Usage Event when a Reader runs a search, starts a Draft, marks one filed, shares one by link, saves or copies a citation, or adds a bookmark. The admin page shows totals over a period, and each Reader's counts beside their name.

Admins still have no view of Reader content ([ADR 0005](0005-private-reader-content-on-the-server.md)). A Usage Event keeps only the Reader, the time, the action and its kind: the search type, the Draft's kind, such as a bill or a motion, or the format a citation was copied in. It never keeps search words, titles, text, or which document a Draft or bookmark is about, and the admin page never reads Drafts, bookmarks or saved citations themselves.

## Consequences

- Only admins with two-factor login, the same as for Templates, can open the admin page.
- Usage Events are deleted with the Reader's login records, 30 days after they lose access, and are included in the Reader's download from Settings.
- Searches are counted on the search page, once per search and not per page of results, and in the search palette when the Reader opens a suggestion. Suggestions are not counted as they load, since they load as the Reader types.
- Recording never blocks or fails the action it describes.
- Nothing was recorded before this change, so earlier use shows only as each Reader's last session.
