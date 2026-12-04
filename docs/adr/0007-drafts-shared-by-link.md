# Let Readers share a Draft by a public link

A Reader can share one of their Drafts by link. Anyone with the link can read it, shown as the forum would show it, without logging in. This is the one exception to keeping Webcite behind a login ([ADR 0003](0003-private-site-only.md)) and to Reader content being private ([ADR 0005](0005-private-reader-content-on-the-server.md)).

A Draft is the Reader's own writing, not forum content Webcite copied. Sharing it is the Reader's choice to publish their work, as posting it to the forum would be. Forum text the Reader put in the Draft, such as a quoted filing or an Act's restated Sections, is published with it, the same as when they post it.

## Consequences

- Each link has a random token of 24 bytes. Turning sharing off clears it, and sharing again makes a new one, so an old link never works again.
- The shared page shows the latest saved version, read-only, with the Draft's images. Images are served with no caching, so they stop loading when sharing stops.
- A shared Draft stops being visible as soon as its Reader loses access, before it is deleted 30 days later.
- A signed-in Reader can copy a shared Draft into their own Drafts to edit. The copy gets its own copies of the images the shared page shows, and is theirs alone; the original never changes. People who aren't signed in are offered a sign-in that returns them to the link.
- Admins still have no view of Drafts. They can read a shared one only through its link, like anyone else.
- Search engines are asked not to index shared pages, as with the rest of the site.
