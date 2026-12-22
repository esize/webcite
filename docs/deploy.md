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

Migrations run before the app starts. Any one-off jobs a release needs, such as rebuilding search, run in the worker when it starts, while the site stays up. Follow them in the worker logs: `deploy_task_started`, then `deploy_task_finished` or `deploy_task_failed`. A failed task also sends a sync alert and runs again when the worker next starts:

```sh
docker compose --env-file .env.production.local --profile prod restart worker
```

## Releases

Some updates need extra steps. Do them in order.

### Live editing of Drafts (December 2026)

Live editing adds the `collab` service, which browsers reach at `webcite.dev/collab` through the tunnel route in [step 3](#3-cloudflare-tunnel) ([ADR 0009](adr/0009-live-co-editing-of-drafts.md)). Its first release converted every saved Draft on deploy. The follow-up release removes that conversion and makes `drafts.ydoc` required. Deploy it as usual, and check that `migrate` exited with code 0 in `docker compose --env-file .env.production.local --profile prod ps -a`.

**A database backup from before live editing can no longer be restored into the current version.** Its Drafts have no shared document, so the migration that makes it required fails.

**Troubleshooting**

| What you see | Likely cause |
| --- | --- |
| The Draft stays on "Connecting…" | The tunnel route is missing, below the `web` hostname, or points at the wrong service. In the browser's developer tools, the `collab` request should show status 101. |
| "You can't edit this draft" on your own Draft | `BETTER_AUTH_URL` doesn't exactly match the site's address, so the collab log shows `Wrong origin`. |
| It stays on "Saving…" | The collab server couldn't store the Draft. Look for `draft_not_stored` in its log. |
| `web` and `collab` don't start | `migrate` failed. Read `logs migrate`. |

Edits reach the collab server at once and are written to the database about 2 seconds after typing stops. Restarting or updating `collab` stores every open Draft first.

## License note

ParadeDB Community is AGPL-3.0. WebCite uses the official, unmodified image. Check the license terms yourself before relying on this. This note isn't legal advice.
