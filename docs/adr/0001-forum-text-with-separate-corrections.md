# Keep forum text authoritative and store corrections separately

The DemocracyCraft forum is the authority on legal text, but its titles, case numbers and statuses are inconsistent. Webcite never edits imported text. Maintainers can correct only extracted metadata, and those corrections are stored separately, keyed by forum thread or post ID, so sync cannot overwrite them.

## Considered Options

- **Forum only:** rejected because every metadata error would have to be fixed on the forum, which Webcite's maintainer may not be able to do.
- **Freely editable imported records:** rejected because Webcite could drift from the forum, and sync could overwrite local changes.

## Consequences

Errors in legal text must be fixed on the forum. Citations are metadata and may be missing or duplicated, so they cannot be used as record keys.
