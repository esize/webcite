<img src="assets/icon.svg" width="64" height="64" alt="">

# Webcite

An unofficial site for finding and citing DemocracyCraft law. See [GLOSSARY.md](GLOSSARY.md) for terms and [docs/adr](docs/adr) for design decisions.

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

## Pinned versions

These versions are tested together, so upgrade them as a group and run `pnpm test`:

| Package | Version |
| --- | --- |
| ParadeDB | 0.27.1 on Postgres 18 |
| `drizzle-orm` and `drizzle-kit` | 1.0.0-rc.6 |
| `@paradedb/drizzle-paradedb` | 0.9.0 |
