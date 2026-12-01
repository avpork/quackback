# Deploying the Help Centre (Quackback fork) — runbook

Audience: whoever operates the Help Centre host. Every command is meant to be
copy-pasteable. Nothing here is secret; the credentials live in the server's
`.env`, which is never committed. The host's address is deliberately not written
here — this repository is public.

## What runs where

| Piece | Where | Why |
|---|---|---|
| Application image | Built by GitHub Actions, published to `ghcr.io/avpork/quackback` | The host has 2 vCPU / 3.8 GB RAM and no Bun or Node. Building there is not viable. |
| Compose file | `deploy/lite-invest/docker-compose.yml` in this repo | The deployment shape is reviewable; secrets are not in it. |
| Secrets | `/opt/quackback/.env` on the server | Never committed. |
| Data | Docker volumes `quackback_postgres_data`, `quackback_minio_data`, `quackback_app-uploads`, `quackback_dragonfly_data` | **Pre-existing and data-bearing.** The compose file pins their names and marks them `external` so a mistaken run cannot present empty ones. |

The compose file pins `name: quackback`, which is the running project's name. If
you run it from a different directory, Compose still uses `quackback` and the
same volumes. Do not remove that line.

## One-time setup on the server

```bash
sudo mkdir -p /opt/quackback
cd /opt/quackback
# Place the committed compose file and the .env holding the secrets.
# The .env needs every variable the compose file requires; to list them:
grep -oE '\$\{[A-Z0-9_]+' docker-compose.yml | sed 's/${//' | sort -u
```

A `GITHUB_TOKEN` with `read:packages` is needed once to pull the private image
name if the package is private; the fork's image is public, so usually nothing
to log in to.

## Deploy a specific commit

Always deploy a **commit-addressed tag** (`sha-<12>`), never a branch tag: the
tag is how "what is running" is answered later.

```bash
cd /opt/quackback
export QUACKBACK_TAG=sha-<12 characters>      # from the Actions run summary

# 1. BACK UP FIRST. The app image runs database migrations on startup, so the
#    upgrade touches live data. This backup is the rollback point.
ts=$(date +%Y%m%d-%H%M%S)
mkdir -p ~/quackback-backups
docker exec quackback-db pg_dump -U postgres quackback | gzip > ~/quackback-backups/quackback_$ts.sql.gz
ls -la ~/quackback-backups/quackback_$ts.sql.gz   # confirm it is non-trivial

# 2. Pull the new image.
docker compose pull app

# 3. Recreate ONLY the app. Datastores keep running, so their volumes are
#    untouched and there is no data-copy step.
docker compose up -d app

# 4. Watch it come up (migrations run in the entrypoint).
docker compose logs -f --tail=100 app
#    Healthy when: "Migrations complete" (or equivalent) then a listen line.

# 5. Verify.
curl -fsS http://127.0.0.1:3000/api/health/ready && echo OK
curl -fsS https://help-cs.lite-invest.com/ -o /dev/null -w '%{http_code}\n'
```

## Roll back

The image tag is the unit of rollback; the database is the separate question.

```bash
cd /opt/quackback
export QUACKBACK_TAG=sha-<previous-good>
docker compose up -d app
```

**If the release migrated the schema**, rolling the image back is not enough —
the old build may not understand the new schema. Restore the database instead:

```bash
docker compose stop app
gunzip -c ~/quackback-backups/quackback_<ts>.sql.gz \
  | docker exec -i quackback-db psql -U postgres -d quackback
docker compose up -d app
```

## Checking the state of the deployment

```bash
docker compose ps
docker inspect quackback-app --format '{{.Config.Image}}'   # which tag is live
docker compose logs --tail=50 app
```

## Verifying the upgrade on a COPY of the database first

Preferred before a production upgrade, because it exercises the migrations
against real data without risking it:

```bash
# Copy the live database into a scratch one on the same server.
docker exec quackback-db psql -U postgres -c "DROP DATABASE IF EXISTS quackback_rehearsal;"
docker exec quackback-db psql -U postgres -c "CREATE DATABASE quackback_rehearsal;"
docker exec quackback-db sh -c 'pg_dump -U postgres quackback' \
  | docker exec -i quackback-db psql -U postgres -d quackback_rehearsal

# Run the NEW image against the scratch database, on a spare port.
docker run --rm --network quackback_quackback-network \
  -e DATABASE_URL="postgresql://postgres:<pw>@db:5432/quackback_rehearsal" \
  -e SECRET_KEY="...same as live..." -e BASE_URL="http://localhost:3100" \
  -e REDIS_URL="redis://dragonfly:6379" -e PORT=3000 -e S3_ENDPOINT="http://minio:9000" \
  -e S3_BUCKET=quackback -e S3_ACCESS_KEY_ID=... -e S3_SECRET_ACCESS_KEY=... \
  -e S3_FORCE_PATH_STYLE=true -e S3_PROXY=true \
  -p 127.0.0.1:3100:3000 -v quackback_app-uploads:/app/uploads \
  ghcr.io/avpork/quackback:sha-<12>
# Then browse http://127.0.0.1:3100 (via an SSH tunnel) and confirm the UI.
# Drop quackback_rehearsal when finished.
```

## Why the previous deployment's approach was replaced

The stack used to run `ghcr.io/quackbackio/quackback:latest` (a moving upstream
tag) with a bind-mounted, hand-patched JavaScript bundle
(`overlay/assets/components-portal-*.js`) to translate a few strings. Two
problems: a moving tag cannot be pinned or rolled back to a known commit, and the
bundle patch was silently discarded by the next image pull, so the translation
would vanish on upgrade without any error. Both are gone: the copy now lives in
the source catalogs and is compiled into the image, and deployments name a
commit.
