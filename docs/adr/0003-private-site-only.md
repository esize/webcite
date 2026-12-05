# Keep all forum content behind a login

DemocracyCraft staff allow WebCite to import and store full forum text, including old versions, but allow that text to be published only on a private site. Every page, search and attachment therefore requires a login, limited to members of a chosen Discord server who have an approved role. Public access needs new permission from staff, so WebCite has no setting to turn it on.

## Consequences

- Access is checked on the server for every request that returns forum content. Asking search engines not to index the site is not enough.
- Attachments follow the same rule as a precaution. Staff allow them to be stored and published, but it is unclear whether the private-site condition applies to them.
- Citations still link only to the forum ([ADR 0002](0002-forum-only-citation-links.md)), so they do not depend on access to WebCite.
- Readers can share their own Drafts by a public link ([ADR 0007](0007-drafts-shared-by-link.md)). That page is the only one open without a login.
