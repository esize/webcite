# Deploying WebCite on a home server

WebCite runs in Docker. The only connection to the internet is a Cloudflare Tunnel, which reaches out from the server, so **no router ports are opened and your home IP address stays hidden**. The database and app are only reachable inside Docker.

Cloudflare handles HTTPS, so it can see pages as they pass through. That includes forum text and search terms. All pages require a Discord login and are never cached.

## What you need

- A server with Docker and Docker Compose, and Git.
- The `webcite.dev` domain on Cloudflare DNS.
- The XenForo key and Discord app from development.

## 1. Get the code and settings

```sh
git clone <repository> webcite && cd webcite
cp .env.production.example .env.production.local
chmod 600 .env.production.local
```

Fill in `.env.production.local`. Generate `POSTGRES_PASSWORD` and `BETTER_AUTH_SECRET` with `openssl rand -base64 32`. Use a new `BETTER_AUTH_SECRET`, not the development one.

Create `.env.worker.local` for the sync worker, and run `chmod 600` on it too:

```sh
XENFORO_API_KEY=…
XENFORO_USER_ID=…
SYNC_ENABLED=true
STORE_ATTACHMENTS=false
```

The web app never reads the XenForo key.

## 2. Discord

In the Discord Developer Portal, add this OAuth2 redirect to the app:

```
https://webcite.dev/api/auth/callback/discord
```

## 3. Cloudflare Tunnel

In the Cloudflare dashboard, open **Zero Trust**, then **Networks**, then **Tunnels**, and create a tunnel. Choose Docker as the connector, then copy only its token into `TUNNEL_TOKEN` in `.env.production.local`. Don't run the command Cloudflare shows. Then add a public hostname:

- **Hostname:** `webcite.dev`
- **Service:** `http://web:3000`

Add a second public hostname for live editing of Drafts, and move it **above** the first, so Cloudflare checks it first:

- **Hostname:** `webcite.dev`
- **Path:** `collab`
- **Service:** `http://collab:1234`

Tunnels pass WebSockets through without any extra setting.

## 4. Start

Pass the settings file to every Compose command, so it can fill in the database password:

```sh
docker compose --env-file .env.production.local --profile prod up -d --build
docker compose --env-file .env.production.local --profile prod ps
```

The first start builds the images, runs database migrations, then starts the app, the collab server for live editing, the sync worker, the tunnel and backups. Then:

1. **Check the server:** `curl http://127.0.0.1:3200/api/health` on the server should return `{"ok":true}`.
2. **Import the data:** the sync worker starts with a full import, which takes about two hours. Follow it in the worker logs (see Monitoring).
3. **Sign in:** open https://webcite.dev and sign in with Discord.

Port 3200 only accepts connections from the server itself.

## Backups

The `backup` service saves the database and any stored attachments to `./backups` every day, and deletes backups older than 14 days. Set `BACKUP_DIR` to save them somewhere else. Copy them to another drive if you can. **Backups contain private forum content**, so keep them away from shared folders and cloud sync.

Test a restore after the first backup, and again every few months:

```sh
docker compose --env-file .env.production.local --profile prod run --rm --entrypoint sh backup /restore-test.sh
```

It restores the newest backup into a temporary database, compares row counts, then deletes the temporary database.

## Monitoring

- **Health:** `/api/health` reports only whether the app can reach its database. Point an uptime monitor at `https://webcite.dev/api/health`.
- **Sync alerts:** set `ALERT_WEBHOOK_URL` in `.env.worker.local` to a Discord webhook. The worker posts a short message, with no forum content, only when sync fails, meaning it stops for any reason except a planned pause. A working sync posts nothing. To test the webhook, run `curl -H 'content-type: application/json' -d '{"content":"webcite test"}' "<webhook URL>"`.
- **Live editing:** `docker compose --env-file .env.production.local --profile prod logs -f collab`. It logs `collab_listening` on start, `draft_not_stored` when a Draft couldn't be stored, and a line for each refused connection. Its logs contain no Draft text.
- **Logs:** `docker compose --env-file .env.production.local --profile prod logs -f worker`. Without `--profile prod`, Compose doesn't see the worker. On start the worker logs `worker_started`, showing whether alerts are on. Each run logs `sync_started`, then `sync_progress` every 5 minutes, then `sync_finished`. Logs contain no search terms, post text or secrets.

## Updating

```sh
git pull
docker compose --env-file .env.production.local --profile prod up -d --build
```

Migrations run automatically before the app starts.

If an update changes how WebCite reads posts, such as how filing types, Case types or passages are detected, rebuild search once. The release notes or commit message will say so. Sync only re-reads threads that change on the forum.

```sh
docker compose --env-file .env.production.local --profile prod run --rm worker \
  ./node_modules/.bin/tsx src/worker/rebuild-search.ts
```

## Releases

Some updates need extra steps. Do them in order.

### Live editing of Drafts (December 2026)

This release lets Drafts be edited live, and adds a `collab` service that browsers connect to at `webcite.dev/collab` ([ADR 0009](adr/0009-live-co-editing-of-drafts.md)). Its database change can't be undone by deploying the old version again, so take a backup first. Allow about 15 minutes. Drafts can't be opened while the services restart.

**1. Back up the database now**, rather than relying on last night's backup:

```sh
docker compose --env-file .env.production.local --profile prod run --rm -e BACKUP_ONCE=1 backup
ls -lt backups | head -3
```

Note the name of the new `webcite-….dump` file. Rollback (below) needs it.

**2. Add the tunnel route.** In the Cloudflare dashboard, open the tunnel and add a second public hostname, as in [step 3](#3-cloudflare-tunnel):

- **Hostname:** `webcite.dev`
- **Path:** `collab`
- **Service:** `http://collab:1234`

Move it **above** the `web` hostname. Cloudflare uses the first match, and the `web` hostname matches every path. Until the new service starts, the route returns an error page; nothing else changes.

**3. Check the settings.** `BETTER_AUTH_URL` in `.env.production.local` must be exactly `https://webcite.dev`. The collab server accepts connections only from that address. Nothing else needs adding.

**4. Deploy:**

```sh
git pull
docker compose --env-file .env.production.local --profile prod up -d --build
```

This builds both images, then runs `migrate`, which:

1. adds `drafts.ydoc` and removes `drafts.revision`
2. gives every saved Draft its shared document

Then it starts `web`, `collab` and the rest.

**5. Check it worked:**

```sh
docker compose --env-file .env.production.local --profile prod ps -a
docker compose --env-file .env.production.local --profile prod logs migrate | grep drafts_
docker compose --env-file .env.production.local --profile prod logs collab
docker compose --env-file .env.production.local exec db \
  psql -U webcite -d webcite -c "select count(*) as drafts, count(*) filter (where ydoc is null) as not_converted from drafts"
```

- **Services:** `ps -a` shows `collab` and `web` as `healthy`, and `migrate` as exited with code 0.
- **Conversion:** the migrate log shows `drafts_converted` with `"failed":0`, and `not_converted` is 0. A `draft_not_converted` line names a Draft that couldn't be converted. That Draft can't be opened, but its text is still in the database.
- **Collab server:** its log shows `collab_listening`.
- **In a browser:** open a Draft on https://webcite.dev. The status beside **Drafts** goes from "Connecting…" to "Saved". Type something: it shows "Saving…", then "Saved" within a few seconds. Open the same Draft in a second tab: what you type in one appears in the other.

**Troubleshooting**

| What you see | Likely cause |
| --- | --- |
| The Draft stays on "Connecting…" | The tunnel route is missing, below the `web` hostname, or points at the wrong service. In the browser's developer tools, the `collab` request should show status 101. |
| "You can't edit this draft" on your own Draft | `BETTER_AUTH_URL` doesn't match the site's address (the collab log shows `Wrong origin`), or the Draft wasn't converted (`draft_not_converted` in the migrate log). |
| It stays on "Saving…" | The collab server couldn't store the Draft. Look for `draft_not_stored` in its log. |
| `web` and `collab` don't start | `migrate` failed. Read `logs migrate`. |

Edits reach the collab server at once and are written to the database about 2 seconds after typing stops. Restarting or updating `collab` stores every open Draft first.

**Rollback**

Choose one:

- **Keep edits made since the deploy.** The app still writes each Draft's text where the old version reads it, so the old version can run once the removed column is back:

  ```sh
  docker compose --env-file .env.production.local exec db \
    psql -U webcite -d webcite -c "alter table drafts add column revision integer not null default 1"
  git checkout <the commit you deployed before>
  docker compose --env-file .env.production.local --profile prod up -d --build --remove-orphans
  ```

  `--remove-orphans` stops `collab`, which the old version doesn't have. Remove the tunnel route too.

  The old version doesn't update the shared documents, so before deploying live editing again, clear them and drop the column you added. Then deploy as in step 4: the conversion rebuilds each shared document from the Draft's latest text.

  ```sh
  docker compose --env-file .env.production.local exec db \
    psql -U webcite -d webcite -c "update drafts set ydoc = null" -c "alter table drafts drop column revision"
  ```

  Skipping this would open each Draft edited during the rollback at its old text, and overwrite the newer edits.

- **Return to the backup from step 1.** This loses everything saved after the backup, not just Drafts:

  ```sh
  docker compose --env-file .env.production.local --profile prod stop web collab worker backup
  docker compose --env-file .env.production.local --profile prod run --rm --entrypoint sh backup -c '
    psql -h db -U webcite -d postgres -c "drop database webcite with (force)" &&
    psql -h db -U webcite -d postgres -c "create database webcite template template0" &&
    pg_restore -h db -U webcite -d webcite --no-owner /backups/<backup file>'
  git checkout <the commit you deployed before>
  docker compose --env-file .env.production.local --profile prod up -d --build --remove-orphans
  ```

  This is how the [restore test](#backups) restores a backup, so run that test first if it hasn't run recently.

**Later:** a future release removes the conversion step and makes `drafts.ydoc` required. Its notes will say so.

## License note

ParadeDB Community is AGPL-3.0. WebCite uses the official, unmodified image. Check the license terms yourself before relying on this. This note isn't legal advice.
