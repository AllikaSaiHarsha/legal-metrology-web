# Local workspace, accounts and migrations

[Dashboard](../README.md) · [Backend installation](https://github.com/AllikaSaiHarsha/legal-metrology-backend#run-locally) · [Mobile setup](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/rounds.md) · [Hosted installation](vercel-supabase.md)

These steps create an isolated development workspace. Keep real officer accounts, cloud credentials and inspection photos out of local test data.

## 1. Check out the services

Install Node.js 22.12 or newer in the 22 series, npm, Python 3.12, Git and Docker Compose v2. Open a terminal in a development folder.

```sh
git clone https://github.com/AllikaSaiHarsha/legal-metrology-web.git
git clone https://github.com/AllikaSaiHarsha/legal-metrology-backend.git
cd legal-metrology-web
docker compose -f compose.rounds.yml up -d
docker compose -f compose.rounds.yml ps -a
```

The [Compose file](../compose.rounds.yml) binds PostgreSQL to loopback port 55432, MinIO's S3 API to 9000 and its console to 9001. Wait for PostgreSQL to report healthy. The bucket initializer should exit successfully after creating `evidence`. If it keeps running, inspect `docker compose -f compose.rounds.yml logs bucket storage`.

## 2. Configure the two processes

In each fresh checkout copy `.env.example` to `.env`. In PowerShell use `Copy-Item .env.example .env`. In a POSIX shell use `cp .env.example .env`. Preserve any existing settings. Use a password manager to generate two independent random 32-byte secrets.

| Setting | Development value or action |
| --- | --- |
| `DATABASE_URL` | Use the web example's Compose connection. Verify the host is localhost, port 55432 and database `rounds` before migrating. |
| `NEXTAUTH_URL` | `http://localhost:3000`. Open exactly this origin so cookies and MinIO CORS agree. |
| `NEXTAUTH_SECRET` | First generated value, web only. |
| `ROUNDS_SERVICE_TOKEN` | Second generated value, identical in web and backend. |
| `ROUNDS_VISION_ORIGIN` | Web calls `http://127.0.0.1:8000`. |
| `ROUNDS_WEB_ORIGIN` | Backend calls `http://localhost:3000`. |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION` | Use `http://localhost:9000`, `evidence` and `us-east-1`. Match the local access keys to Compose. Leave Supabase overrides unset. |
| `ROUNDS_EMBEDDED_WORKER`, `ROUNDS_WORKER_WAKE` | Set the backend and web switches respectively to `1` for a single embedded worker. Leave `ROUNDS_WORKER_MODE` unset on both. |
| `GEMINI_API_KEY` | Backend only, required for live model calls. Mocked tests can run without a live key. |
| `NEXT_PUBLIC_ROUNDS_MAP_STYLE` | Optional licensed MapLibre style URL. Without it use the ordered list. Public variables are visible in the browser. |

## 3. Create a local account

In the web checkout set `ROUNDS_SETUP_EMAIL` and `ROUNDS_SETUP_PASSWORD` in the local .env file for one test administrator. Use unique disposable credentials. Run the following commands only against the local database.

```sh
npm ci
npx prisma migrate deploy
node --env-file=.env scripts/rounds-user.mjs
npm run dev
```

The [account helper](../scripts/rounds-user.mjs) accepts the local Compose database only and creates a new account. Run it once per email, then remove the two setup values. Create field officers through **Account → Team**. Do not load the legacy seed or use schema push on an existing workspace.

## 4. Start analysis and verify a scan

In a second terminal run the [backend installation](https://github.com/AllikaSaiHarsha/legal-metrology-backend#run-locally). Keep one Uvicorn process active. Open [local web](http://localhost:3000), sign in, and check [local vision health](http://127.0.0.1:8000/api/v1/health). A configured key count alone cannot verify inference.

1. Open **Scanner** without an assignment and upload two non-sensitive package panels.
2. Confirm the inspection ID survives a refresh. Check each visible reading on the correct panel.
3. Save a correction, reopen the inspection and compare the report revision.
4. Create a second officer and assign a stop. Confirm submitted packages and receipt counts in the team view. A session does not prove a phone is online.
5. To stop development, interrupt both processes and run `docker compose -f compose.rounds.yml stop`. This preserves named volumes.

For a local Android device, both web and storage addresses must resolve from the device. See [USB and remote access](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/rounds.md#connect-a-device).

## Migrations and rollback

The [migration directory](../prisma/migrations) contains `20261015000000_baseline` and `20261213000000_rounds`. A fresh database applies both. A populated database may already contain the original tables.

1. Back up the database and preserve private objects. Rehearse against an isolated restored copy. Record row counts and representative IDs across users, inspections, products, detections and violations.
2. Run `npx prisma migrate status`. Compare a pre-migration schema with the baseline SQL. Resolve the baseline as applied **only** on an exact match without an existing baseline record. Never mark the Rounds migration applied just to silence drift.
3. On the rehearsal copy, apply pending migrations with `npx prisma migrate deploy`. Recheck counts, identifiers, authorization and a historical inspection with missing evidence. Retain uncertain observations for review.
4. Review differences before any hosted migration. Do not merge products by similar names or invent photo associations. An application rollback retains additive tables and evidence. Follow [rollback](operations.md#rollback) for traffic changes.

## Separate demonstration workspace

Use a separate database and bucket. Set `ROUNDS_DEMO_MODE=1`, `ROUNDS_DEMO_EMAIL` and `NEXT_PUBLIC_ROUNDS_DEMO=1` only there. Configure the setup email to match the demo inspector, create it with the local helper and run `node --env-file=.env scripts/rounds-demo.mjs` against the isolated loopback database. Keep production demo flags off. Never mix demo and real accounts.

## Checks

```sh
npm run lint
npx tsc --noEmit
node --test tests/production-config.test.mjs
npx vitest run
npm run build
```

- **Browser** — Start a separate test workspace, set `ROUNDS_TEST_ORIGIN`, `ROUNDS_TEST_EMAIL` and `ROUNDS_TEST_PASSWORD`. Use `npx playwright install chromium` if necessary, then `npx playwright test tests/e2e/rounds.spec.ts`. The browser may also be supplied through `ROUNDS_TEST_CHROMIUM`.
- **Team handoff** — Use a disposable `rounds_team_preview` database on `127.0.0.1:56193`, storage on `127.0.0.1:59000` and web at `http://127.0.0.1:3000`. Set `DATABASE_URL`, `ROUNDS_TEST_ORIGIN` and `ROUNDS_TEAM_TEST=1` for that fixture. Run `npx playwright test tests/e2e/team-handoff.spec.ts`.
- **Queue** — [CI](../.github/workflows/ci.yml) runs `ROUNDS_QUEUE_TEST=1` against a disposable PostgreSQL database named `rounds_worker_test`. The test requires loopback. Do not substitute a shared database.
- **Cloud** — The [optional cloud test](vercel-supabase.md#tests-and-rollback) uses a generated image and real provider quota. Run it separately from routine tests.
