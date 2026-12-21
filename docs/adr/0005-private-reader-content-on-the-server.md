# Keep what Readers create on the server, private to each Reader

Bookmarks, Saved Citations, favorite templates, the Name for filings and Drafts are kept in WebCite's database, not in the browser, so they follow a Reader to any device and Drafts aren't lost when browser data is cleared. This is the first content WebCite stores that Readers write themselves, rather than content copied from the forum.

## Consequences

- Only the Reader who created an item can see or change it, unless they share a Draft by link ([ADR 0007](0007-drafts-shared-by-link.md)). Admins have no view of it, and admin tools never read it.
- Items are deleted with the Reader's login records, 30 days after they lose access, through the database's cascading deletes.
- An item tied to a forum thread is hidden when the thread is hidden and deleted when the thread's removal is confirmed, the same as the thread's own content.
- Readers can download everything WebCite keeps for them from Settings. Images pasted into Drafts as Exhibits are left out of that download, because of their size; they are copied out with the Draft instead.
- Images pasted into a Draft are kept in the database with it, served only to the Reader who pasted them (and to anyone with the link while the Draft is shared), and deleted with the Draft or the Reader.
- Items saved in browsers before this change were not imported, because nothing was in production yet.
