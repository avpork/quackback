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
| Secrets | `~/quackback-deploy/.env` on the server | Never committed. |
| Data | Docker volumes `quackback_postgres_data`, `quackback_minio_data`, `quackback_app-uploads`, `quackback_dragonfly_data` | **Pre-existing and data-bearing.** The compose file pins their names and marks them `external` so a mistaken run cannot present empty ones. |

The compose file pins `name: quackback`, which is the running project's name. If
you run it from a different directory, Compose still uses `quackback` and the
same volumes. Do not remove that line.

## One-time setup on the server

The stack lives in `~/quackback-deploy/` on the host.

```bash
mkdir -p ~/quackback-deploy
cd ~/quackback-deploy
# Place the committed compose file here, and the .env holding the secrets.
# List what the .env must define:
grep -oE '\$\{[A-Z0-9_]+' docker-compose.yml | sed 's/${//' | sort -u
```

Three variables are **not** in the app's original `.env`, because the previous
stack hardcoded them in its compose file (that file held a plaintext Postgres
password). Carry them over from the running containers — never re-type them, as
MinIO's volume was initialised with exactly these credentials:

```bash
docker inspect quackback-minio --format '{{range .Config.Env}}{{println .}}{{end}}' \
  | grep -E '^MINIO_ROOT_(USER|PASSWORD)='
docker inspect quackback-db --format '{{range .Config.Env}}{{println .}}{{end}}' \
  | grep -E '^POSTGRES_PASSWORD='
# Append those three names to ~/quackback-deploy/.env, then:
chmod 600 ~/quackback-deploy/.env
```

`QUACKBACK_TAG` is passed per deploy rather than stored, so the image being run
is always named in the command itself.

## Deploy a specific commit

Always deploy a **commit-addressed tag** (`sha-<12>`), never a branch tag: the
tag is how "what is running" is answered later.

```bash
cd ~/quackback-deploy
export QUACKBACK_TAG=sha-<12 characters>      # from the Actions run summary

# 1. BACK UP FIRST. The app image runs database migrations on startup, so the
#    upgrade touches live data. This backup is the rollback point.
ts=$(date +%Y%m%d-%H%M%S)
mkdir -p ~/quackback-backups
docker exec quackback-db pg_dump -U postgres quackback | gzip > ~/quackback-backups/quackback_$ts.sql.gz
ls -la ~/quackback-backups/quackback_$ts.sql.gz   # confirm it is non-trivial

# 2. Pull the image, then recreate ONLY the app.
#    --no-deps matters. Without it Compose also considers the datastores, and
#    any service whose definition differs from its running container is
#    recreated; with it, the databases keep running on their volumes untouched.
docker compose pull app
docker compose up -d --no-deps app

# 3. Watch it come up (migrations run in the entrypoint).
docker compose logs -f --tail=100 app

# 4. Verify.
curl -fsS http://127.0.0.1:3000/api/health/ready && echo OK
curl -fsS https://help-cs.lite-invest.com/ -o /dev/null -w '%{http_code}\n'
```

### Before the first deploy from this file, check what it would recreate

```bash
docker compose --dry-run up -d 2>&1 | grep 'Container '
```

Every datastore must read `Running`. A `Recreate` means its definition here has
drifted from the container actually running — fix the file, do not accept the
restart. The commit that introduced this file found and fixed three such drifts:
an image string written `:latest` where the container records the bare
repository, a healthcheck restated here that actually came from the image, and a
parameterised `pg_isready` where the container runs the literal `-U postgres`.

## Roll back

The image tag is the unit of rollback; the database is the separate question.

```bash
cd ~/quackback-deploy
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

## Uploaded objects live under a workspace prefix

A file's `files.storage_key` is the LOGICAL path (`files/2026/12/<name>`), but the
object in the bucket is namespaced:

```
w/<workspace_id>/files/2026/12/<name>
```

The startup log says so once — "copying files stored before the workspace layout
into it" — and then never again. This matters for any script that deletes stored
objects: `mc rm quackback/files/2026/12/<name>` removes NOTHING and reports no
error, leaving an orphan that still counts against storage (and that is readable,
because this bucket's policy allows anonymous read). Always delete by the full
path taken from the bucket listing:

```bash
docker exec quackback-minio sh -c \
  "mc alias set p http://localhost:9000 \"\$MINIO_ROOT_USER\" \"\$MINIO_ROOT_PASSWORD\" >/dev/null 2>&1
   mc find p/quackback" | grep '<name>'      # gives the w/... path to remove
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
