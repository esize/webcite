<img src="assets/icon.svg" width="64" height="64" alt="">

# Webcite

An unofficial, private site for finding and citing DemocracyCraft law. [It must stay private](docs/adr/0003-private-site-only.md). See [GLOSSARY.md](GLOSSARY.md) for terms and [docs/adr](docs/adr) for design decisions.

## Local setup

You need Node.js 24, pnpm and Docker.

```sh
pnpm install
pnpm db:up
DATABASE_URL=postgres://webcite:webcite_local@127.0.0.1:54329/webcite pnpm db:migrate
```

The database and app accept connections only from this computer. `pnpm db:down` stops the database and keeps its data.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm lint
```

`pnpm test` needs the local database to be running. Each run creates a temporary database and deletes it afterwards. `pnpm test:e2e` starts the development server and needs Playwright's Chromium browser.

## Reading pages

Pages are at `/browse`, `/threads/<thread ID>` and `/posts/<post ID>/versions/<version ID>`. Each citable passage has a permanent ID, saved with its version so a later parser change can't attach it to different text. Sync creates passages for new versions. For versions saved before passages existed, run:

```sh
DATABASE_URL=postgres://webcite:webcite_local@127.0.0.1:54329/webcite pnpm passages:backfill
```

**There is no login yet, so only run the app on this computer.** The Discord login comes before anyone else gets access.

## Search

Search uses a ParadeDB index of each document's latest visible text, merged with search by meaning: sections of the default text are embedded with Voyage AI and stored with pgvector ([ADR 0004](docs/adr/0004-search-by-meaning-with-voyage-ai.md)). Set `VOYAGE_API_KEY` in `.env.local` to use it; without it, search uses keywords only. Browser tests never use the key.

Sync keeps search up to date, and the worker embeds new and changed sections. To rebuild from saved data, for example after changing how passages are split (unchanged sections keep their embeddings):

```sh
DATABASE_URL=postgres://webcite:webcite_local@127.0.0.1:54329/webcite pnpm search:rebuild
```

The development server logs each request's address, including search terms. `pnpm start` doesn't.

## Browser tests

`pnpm test:e2e` creates a separate `webcite_e2e` database of made-up threads, then starts its own dev server on port 3100 using the `.next-e2e` folder, so it can run alongside `pnpm dev`. The first time, install the browser with `pnpm exec playwright install chromium`.

## Login and admin tools

Readers sign in with Discord. Webcite asks only for `identify` and `guilds.members.read`, and allows members of `DISCORD_GUILD_ID` with the reader or admin role. Roles are rechecked at most every five minutes. Losing a role ends every session and deletes the saved Discord tokens, and login records are deleted 30 days later, together with the Reader's Bookmarks, Saved Citations and settings ([ADR 0005](docs/adr/0005-private-reader-content-on-the-server.md)). Set the Discord app's redirect to `<BETTER_AUTH_URL>/api/auth/callback/discord`.

Admins with two-factor login turned on in Discord can correct titles, statuses, Judicial Officers, Decisions and how legislation posts are labelled, directly on document pages. Changes are kept with their history and can be undone. Forum text is never edited. Admins also get a "Needs review" filter on the search page.

To back up or restore admin changes:

```sh
DATABASE_URL=… pnpm corrections export corrections.json
DATABASE_URL=… pnpm corrections import corrections.json
```

Exports can include details about removed items, so keep them out of Git and delete them on the same schedule as other removed content.

## Drafts and templates

Readers write filings and bills at `/drafts` and copy them as BBCode into a new forum post. Webcite never posts to the forum. Drafts start from Templates, which admins with two-factor login edit at `/templates`. The court Templates from the forum's Templates guide are loaded the first time either page opens. When the guide gets a new version, `/templates` asks admins to check the Templates against it.

## Test data

**Never use real forum posts in tests.** Write fake posts that closely match the formatting, tags, nesting, mistakes, length and thread structure of real ones. Don't copy their wording, names, case numbers or links. Before adding fake posts, compare them with the imported posts to catch copied passages.

## Forum sync

The sync worker keeps its XenForo settings in `.env.worker.local`, which Git ignores. **Don't put the key in `.env` or `.env.local`**, because Next.js loads those files.

| Setting | Purpose |
| --- | --- |
| `XENFORO_API_KEY` | User key with only `attachment:read`, `node:read` and `thread:read` |
| `XENFORO_USER_ID` | The account the key must belong to |
| `SYNC_ENABLED` | Must be `true`, or the worker won't start |
| `SYNC_MAX_REQUESTS` | Optional limit on requests each time the worker starts, including retries |
| `STORE_ATTACHMENTS` | Off by default, and best left off: attachments load from the forum when a page shows them. Staff allow storing them, but agree on an import plan before turning it on |
| `ATTACHMENT_MAX_BYTES` | Largest file to download. The default is 10 MB |
| `VOYAGE_API_KEY` | Optional. Embeds new and changed sections after each sync, for searching by meaning |

The worker also needs `DATABASE_URL`. **These commands contact the live forum:**

```sh
pnpm sync thread 123 456  # check only these threads
pnpm sync recent          # check for new activity
pnpm sync full            # check everything
pnpm sync watch           # keep checking on a schedule
```

Only content marked `visible` in an approved forum is saved. The approved forums are listed in [src/sync/scope.ts](src/sync/scope.ts).

- Removed items are hidden as soon as a check finds them. A check at least an hour later confirms the removal, and the content is deleted 30 days after that. Only its ID is kept, so old links can show a removal notice.
- A forum outage, rate limit or key problem stops the sync. It never counts as a removal.
- Logs never include the key, post text or database error messages.

## Deploying

See [docs/deploy.md](docs/deploy.md) for running Webcite on a home server with a Cloudflare Tunnel.

## Pinned versions

These versions are tested together, so upgrade them as a group and run `pnpm test`:

| Package | Version |
| --- | --- |
| ParadeDB | 0.27.1 on Postgres 18 |
| `drizzle-orm` and `drizzle-kit` | 1.0.0-rc.6 |
| `@paradedb/drizzle-paradedb` | 0.9.0 |
