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
VOYAGE_API_KEY=…
```

The web app never reads the XenForo key.

### Voyage AI (searching by meaning)

Search finds plain-English questions using Voyage AI embeddings ([ADR 0004](adr/0004-search-by-meaning-with-voyage-ai.md)). Without a key, search uses keywords only. Set up the account before the key is used anywhere:

1. Add a payment method. It's needed for the opt-out and for normal rate limits. Normal use stays within Voyage's free tokens.
2. Opt out of data use. In Organization, open Terms of Service and switch **Opted In** to **Opted Out**. This gives zero-day retention, and applies only to data sent afterwards.
3. Set a monthly budget limit of about $5, and leave automatic recharge off.
4. Put the same key in both `.env.production.local` (the web app embeds searches) and `.env.worker.local` (the worker embeds new and changed sections).

## 2. Discord

In the Discord Developer Portal, add this OAuth2 redirect to the app:

```
https://webcite.dev/api/auth/callback/discord
```

## 3. Cloudflare Tunnel

In the Cloudflare dashboard, open **Zero Trust**, then **Networks**, then **Tunnels**, and create a tunnel. Choose Docker as the connector, then copy only its token into `TUNNEL_TOKEN` in `.env.production.local`. Don't run the command Cloudflare shows. Then add a public hostname:

- **Hostname:** `webcite.dev`
- **Service:** `http://web:3000`

## 4. Start

Pass the settings file to every Compose command, so it can fill in the database password:

```sh
docker compose --env-file .env.production.local --profile prod up -d --build
docker compose --env-file .env.production.local --profile prod ps
```

The first start builds the images, runs database migrations, then starts the app, sync worker, tunnel and backups. Then:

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
- **Logs:** `docker compose --env-file .env.production.local --profile prod logs -f worker`. Without `--profile prod`, Compose doesn't see the worker. On start the worker logs `worker_started`, showing whether alerts and embeddings are on. Each run logs `sync_started`, then `sync_progress` every 5 minutes, then `sync_finished`. Logs contain no search terms, post text or secrets.

## Error Tracking (PostHog)

Browser errors go to PostHog when `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` and `NEXT_PUBLIC_POSTHOG_HOST` are set in `.env.production.local`. They're built into the web image, so rebuild after changing them.

To make production stack traces readable, the build uploads source maps to PostHog and then deletes them, so they're never served. In PostHog:

1. Copy the project ID from **Project settings** into `POSTHOG_PROJECT_ID`.
2. Create a personal API key with the `error_tracking:write` scope only, and put it in `POSTHOG_PERSONAL_API_KEY`.

The key is passed to the build as a Docker secret, so it isn't saved in the image. Without it, the build skips the upload. Build with the commit as the release, so errors can be matched to a version:

```sh
GIT_COMMIT_SHA=$(git rev-parse HEAD) docker compose --env-file .env.production.local --profile prod up -d --build
```

The maps must come from the same build that's served. That's why the upload runs here on the server and not in GitHub Actions, which only checks that the images build.

## Updating

```sh
git pull
GIT_COMMIT_SHA=$(git rev-parse HEAD) docker compose --env-file .env.production.local --profile prod up -d --build
```

Migrations run automatically before the app starts.

If an update changes how WebCite reads posts, such as how filing types, Case types or passages are detected, rebuild search once. The release notes or commit message will say so. Sync only re-reads threads that change on the forum.

```sh
docker compose --env-file .env.production.local --profile prod run --rm worker \
  ./node_modules/.bin/tsx src/worker/rebuild-search.ts
```

## License note

ParadeDB Community is AGPL-3.0. WebCite uses the official, unmodified image. Check the license terms yourself before relying on this. This note isn't legal advice.
