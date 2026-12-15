# Rounds development and integration

Start PostgreSQL and private MinIO with `docker compose -f compose.rounds.yml up -d`. Copy the environment example to `.env` and set independent random NextAuth and service secrets. Share the service token with FastAPI and its worker. Use the same hostname in `NEXTAUTH_URL`, the browser URL and the bucket's browser CORS configuration. On a physical device use a development hostname reachable from the device and configure both the application and bucket endpoints accordingly.

Run `npm ci`, `npx prisma migrate deploy` and `npm run dev`. The local account helper accepts `ROUNDS_SETUP_EMAIL` and `ROUNDS_SETUP_PASSWORD` via environment variables. Run `node --env-file=.env scripts/rounds-user.mjs` against the Compose database. No default officer credentials are shipped.

For immediate analysis with minimal idle database traffic, set `ROUNDS_EMBEDDED_WORKER=1` on FastAPI and `ROUNDS_WORKER_WAKE=1` on web. Run only FastAPI in the backend checkout. See [Northflank setup](northflank.md) for private networking, an empty PostgreSQL database and the recovery interval. The app and web use the same Next.js origin. Configure `NEXT_PUBLIC_ROUNDS_MAP_STYLE` with a licensed MapLibre style. Stops remain usable as an ordered list independently of its tiles.

For an isolated demo instance, use its own database and bucket, set `ROUNDS_DEMO_MODE=1`, configure `ROUNDS_DEMO_EMAIL` and `NEXT_PUBLIC_ROUNDS_DEMO=1`, and create the demo inspector in that instance. The application rejects a demo identity outside the demo team. Configure the mobile demo flag only for that instance.

## Migrations and rollback

For a fresh database, deploy both migrations. For an existing database created with `prisma db push`, compare the schema with the baseline on an isolated copy. Resolve the baseline as applied only after they match, then deploy the additive Rounds migration. Use a verified backup and record the existing row counts by table. Legacy rows retain their IDs and stored readings. Do not infer a source image if a saved reference is missing or an old browser cache is unavailable.

For rollback, stop new writes and leave additive tables and the evidence bucket in place. Roll back presentation against the authenticated compatibility routes. Do not restore an old public-write API or point an old application at the new database without testing its schema assumptions. Export received records and reconcile pending work before changing servers.

## Data flow

The web API verifies identity, captures the operation ID and signs a checksum-bound direct PUT for each package panel. The commit transaction records one receipt and schedules one analysis job. The worker claims jobs using a lease and calls Gemini for each unfinished photo. It sends observations and the versioned assessment back through the internal service API. Postgres retains the assessment and the report snapshot in one revision. App and web reports use that revision.

See [API contract](rounds-api.md) and [feature parity](rounds-parity.md).

## Screens and verification

[Dashboard](rounds-screens/dashboard.png), [scanner](rounds-screens/scanner.png), [narrow scanner](rounds-screens/scanner-mobile.png), [scorecard](rounds-screens/scorecard.png), [visits](rounds-screens/visits.png), [history](rounds-screens/history.png) and [reports](rounds-screens/reports.png). The screenshots use local test records. The Visits screenshot shows the list available without a tile-provider configuration.

The local PostgreSQL run applied both migrations, checked permissions and visit assignment, replayed the upload receipt and photo replacement, and preserved the original photo in the historical report. The runner used a deterministic model response and a loopback storage fixture. The browser run covered verified sign-in, desktop and narrow layouts, several package photos, and PDF, CSV and JSON downloads.
For local synthetic records, run node --env-file=.env scripts/rounds-demo.mjs after creating the demo inspector. The seed runs only against the loopback demo database.
