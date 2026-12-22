# Let Readers invite editors to a Draft

A Draft's owner can turn on an edit link. Any signed-in Reader who opens it can join the Draft as an editor and edit it with the owner, live ([ADR 0009](0009-live-co-editing-of-drafts.md)). This is an exception to Reader content being private ([ADR 0005](0005-private-reader-content-on-the-server.md)): the owner chooses to show the Draft to the Readers they send the link to.

## Consequences

- The edit link is separate from the read link ([ADR 0007](0007-drafts-shared-by-link.md)) and has its own random token of 24 bytes. Turning it off, or making a new one, stops new joins. Readers who already joined keep editing until the owner removes them.
- Joining needs a Reader's login and is confirmed on its own page. People who aren't signed in are sent to sign in and back to the link. A Draft can have up to 20 editors.
- Editors can edit, copy the BBCode, download it, duplicate it into their own Drafts and leave. Only the owner can share it, change the edit link, remove editors, mark it filed, delete it or hand it over.
- Removing an editor, an editor leaving, and deleting the Draft are announced to the collab server, which closes those connections at once. Losing Reader access closes them within five minutes, as for owners.
- Images belong to the Draft: whoever pastes one, it is stored as the owner's, and everyone on the Draft can see it. Handing the Draft over moves its images to the new owner, and the old owner stays on as an editor.
- When the owner loses access, editors see when the Draft will be deleted, 30 days later, so they can keep a copy. Deleting the owner's account deletes the Draft for everyone.
- Cursor names and avatars come from each editor's login, set by the collab server, so nobody can appear as someone else.
- Admins still have no view of Drafts, unless someone invites them like any other Reader.
