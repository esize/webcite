# Edit Drafts live through a self-hosted collab server

Readers will edit a Draft together, as in Google Docs, seeing each other's changes and cursors as they type. Every Draft is edited this way, even with one editor, so there is only one way of saving. Templates are still edited by one admin at a time and saved as before.

Each Draft is a shared Yjs document. Browsers connect to a Hocuspocus server, the `collab` service, which runs next to the app from the worker's image and is reached at `webcite.dev/collab` through the same Cloudflare Tunnel. No hosted service is used, so Draft text, including forum text quoted in it, stays on WebCite's server like the rest of the site ([ADR 0003](0003-private-site-only.md)).

## Consequences

- The collab server checks each connection with the same login cookie and Discord role check as the app, so only the owner and the editors they invited ([ADR 0010](0010-readers-invite-editors-to-a-draft.md)) can open a Draft. A page on another site can't connect, because the server accepts only WebCite's own origin. Everyone connected is checked again every five minutes, and loses the connection when access ends.
- `drafts.ydoc` holds the shared document. The collab server stores it about two seconds after editing stops, and at least every ten seconds while it goes on. It writes the title and the editor's JSON from it, after the same checks a save had before: content the editor can't open, or that is too large, isn't stored. Everything else, such as the shared page, BBCode export, copying and Reader data export, reads the JSON as before, so it can be a few seconds behind the editor.
- The revision check and the "changed in another tab" warning are gone. Two tabs, or two editors, merge their edits.
- If the collab server is down, Drafts can't be edited. Edits made while the connection is lost are kept in the page and sent when it comes back, but nothing is kept in the browser after the page closes.
- The editor's automatic changes, such as Fill-in fields kept in step, the Parties list following the caption and marked changes in amendments, are made only by the browser of the editor who caused them. Each change then reaches the others as an ordinary edit.
- Undo only undoes your own edits.
- Drafts saved before this change were converted on deploy by a one-off script. Once production had run it, the script was removed and `drafts.ydoc` became required, so a database backup from before live editing can't be restored into this version.
