# Keep one registry of people, and give them Roles per Case

A Case's people used to be two lists saved on that Case alone, Judicial Officers and Participants, each entry a name and an optional forum user ID that admins typed. The same person showed up under different names across Cases and platforms, and nothing tied those names together. WebCite now keeps one registry of Persons, each with Aliases on the forum, Discord, in-game, under their legal name and elsewhere. A Case saves Roles that point to Persons. Judicial Officers are Persons holding a court Role, not a separate list.

## Consequences

- People and Aliases are ordinary tables that admins change directly. Each change is logged with who made it, but it has no Undo; a Case's Roles are still a Correction, with History and Undo.
- Forum user IDs come only from posts. Admins never type one. Every name a forum account has used belongs to one Person, and moving one of them moves the whole account.
- Merging leaves the merged Person as a redirect instead of deleting it, so old and reverted Corrections, and links to their page, still resolve. Persons are never deleted.
- A saved list of Roles can keep names not yet linked to a Person. They are matched by Alias each time the Case is read, so linking a name fixes it in every Case that uses it, without saving each Case again.
- Who holds which Role is rebuilt with each Case's search entries (case_roles), for Person pages and search. Any change to a Person rebuilds the Cases it can affect, so a change made in a Person's page takes longer for prolific forum accounts.
- The old officers and participants Corrections were not converted, because nothing was in production yet. They are ignored if found.
- Readers and Persons stay separate: a Reader's Discord account and Name for filings are private to them (ADR 0005) and never link to a Person.
