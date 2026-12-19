# CsHighlite — CS2 highlights from FACEIT matches

**Website: [cshighlite.uz](https://cshighlite.uz)** — make CS2 highlight clips and Highlite Reels from your FACEIT matches.

Phase 1 code: **Next.js website** + **Spring Boot backend** + **Go demo parser** + local infrastructure.
Players sign in with FACEIT, their matches are imported automatically, demos are
parsed, and highlights (aces, 4Ks, clutches, special kills) are scored and stored.
Render jobs (single clips and fragmovies) are queued for the Windows render workers.

```
Website (Next.js, web/)     ──► Spring Boot API ──► FACEIT Data + Downloads API
                                   │   │
                       PostgreSQL ◄┘   └► RabbitMQ ──► Go parser      (parse.jobs → parse.results)
                                            │
                                            └────────► Render workers (render.jobs → render.events)
                       MinIO / S3: demos, videos, thumbnails
```

## What you need

- Docker Desktop
- Java 21 + Maven (only to run the backend outside Docker)
- Go 1.25+ (only to run the parser outside Docker)
- A FACEIT developer app: https://developers.faceit.com
  - a **server-side API key** (Data API)
  - an **OAuth2 client** for "Sign in with FACEIT"
  - **Downloads API access** — apply at https://fce.gg/downloads-api-application (can take ~30 days).
    Until it is approved, use `POST /api/matches/upload` with a `.dem` file to test.

## Run it locally (how it's set up on this machine)

FACEIT only redirects back to `https://` addresses, so the backend and the website both run
over HTTPS with one self-signed certificate in `certs/` (see the end of `.env.example`).

```bash
cp .env.example .env                         # fill in FACEIT keys and the certificate paths
docker compose up -d rabbitmq minio parser   # Postgres runs locally on 5432
cd backend && mvn package -DskipTests && cd ..
java -jar backend/target/backend-0.1.0.jar   # https://localhost:8080 (reads .env)
cd web && npm install && npm run dev         # https://localhost:3000
```

Open **https://localhost:3000** and sign in. The browser warns about the self-signed
certificate once per port (Advanced → Proceed).

- Website: https://localhost:3000 — passes `/api/*` on to the backend, so cookies just work
- API: https://localhost:8080 (health: `/actuator/health`)
- RabbitMQ admin: http://localhost:15672 (guest / guest)
- MinIO admin: http://localhost:9001 (minioadmin / minioadmin)

Register `https://localhost:8080/login/oauth2/code/faceit` as the redirect URL of your FACEIT app.

### Everything in Docker

`docker compose up --build` also works, but then the backend runs on plain http and FACEIT
login won't come back to it. Use the local setup above for sign-in.

### Test the parser alone with a demo file

```bash
cd parser
go mod download                     # downloads the pinned libraries
go run . -file ~/Downloads/match.dem > result.json
```

## API (all under /api, session cookie from FACEIT login)

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/csrf` | Sets the `XSRF-TOKEN` cookie. Send it back as `X-XSRF-TOKEN` on POST/PATCH |
| GET | `/me` | Signed-in player |
| PATCH | `/me` | `{ "autoImport": true }` |
| GET | `/matches` | My matches, newest first, with my highlight count and tags |
| POST | `/matches/sync` | "Sync now" |
| POST | `/matches/upload` | Multipart `file` (.dem / .dem.gz / .dem.zst) — testing fallback |
| GET | `/matches/{id}` | One match |
| GET | `/matches/{id}/highlights?mine=true` | Highlights of a match (`mine=false` for all players) |
| GET | `/highlights` | My best highlights across all matches (fragmovie library) |
| POST | `/renders/clips` | `{ "highlightIds": [1,2], "options": {...} }` → one video per highlight |
| POST | `/renders/fragmovie` | `{ "highlightIds": [3,1,7], "title": "December frags", "options": {...} }` |
| GET | `/renders/{id}` | Status, progress and video URL when done |
| GET | `/renders/{id}/events` | Live progress (Server-Sent Events) |
| GET | `/clips` | My finished videos |
| POST | `/logout` | Sign out |

Example `options`:

```json
{ "format": "16:9", "camera": "pov", "music": "track-1", "killfeed": true,
  "style": "hype", "transition": "flash", "slowMotionLastKill": true, "hideHud": false }
```

## Message contracts (RabbitMQ, JSON)

**parse.jobs** (backend → parser): `{ "matchId": 12, "demoUrl": "<presigned GET>" }`

**parse.results** (parser → backend): `{ "matchId": 12, "ok": true, "result": { mapName, tickRate, players[], rounds[], kills[], clutches[] } }`

**render.jobs** (backend → render worker):
```json
{ "jobId": "uuid", "kind": "CLIP | FRAGMOVIE", "title": "...", "options": {...},
  "segments": [ { "highlightId": 1, "matchId": 12, "demoUrl": "...", "mapName": "de_mirage",
                  "steamId": "7656...", "round": 14, "startTick": 81234, "endTick": 82100, "label": "ACE" } ],
  "videoUploadUrl": "<presigned PUT>", "thumbnailUploadUrl": "<presigned PUT>" }
```

**render.events** (render worker → backend), send several times per job:
`{ "jobId": "uuid", "status": "RECORDING | ENCODING | DONE | FAILED", "progress": 40, "error": null }`

The render worker (CS2 + HLAE + FFmpeg on Windows) is the next phase.

## Highlight rules

See `backend/src/main/java/gg/cshighlite/highlight/HighlightDetector.java`.
ACE 100 · 4K 70 · quick 3K 45 · won clutch 60 + 15 per enemy · entry 2K 30 · special kill 30.
Bonuses: all headshots +10, pistols only +10, overtime +15. Tune after watching real results.

## Check these before going live

I could not run against the real FACEIT services while writing this, so verify:

1. **OAuth endpoints, scopes and the user id attribute** in `application.yml`
   (`FACEIT_AUTH_URI`, `FACEIT_TOKEN_URI`, `FACEIT_USERINFO_URI`, `FACEIT_SCOPES`,
   `FACEIT_USER_ID_ATTRIBUTE`) against your app page on developers.faceit.com.
2. **Downloads API response shape**: `FaceitClient.getSignedDemoUrl` reads
   `payload.download_url` or `download_url`. Adjust if FACEIT returns something else.
3. **Website and API on one origin**: the Next.js site should proxy `/api`, `/oauth2`
   and `/login` to the backend (Next.js `rewrites`), so the session cookie works and
   no CORS setup is needed.
4. Set strong passwords and real S3 keys in production; never commit `.env`.

## Next steps

1. Windows render agent (CS2 + HLAE + FFmpeg)
2. Payments for the Pro plan
3. Serve videos over https (MinIO on http://localhost:9000 is blocked as mixed content on the https site)
