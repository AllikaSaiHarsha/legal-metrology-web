# LegalMetrics Rounds on Northflank

> **Alternative evaluation only.** The current workspace uses [Vercel and Supabase](vercel-supabase.md) with [Render retained manually](render-supabase.md). No Northflank resource is required. Verify current eligibility and stop before any upgrade or paid resource. Do not connect an experimental worker to the active job queue.

For a **new production workspace with no data import**, use the [production configuration and cost sheet](northflank-production.md). The following is a separate test-only setup.

Use a new **Sandbox** project named `legalmetrics-test` for testing. Leave the existing database, evidence bucket and app URLs intact. This setup starts with empty PostgreSQL and imports no existing records. Creating a combined service starts a build and can deploy it, so follow the cloud steps only when ready to run a separate test environment.

[Sandbox pricing](https://northflank.com/pricing) includes two services, two jobs and one database subject to the resource allowance. Check the account and the cost summary before creating resources. Stay in Sandbox and stop if payment for usage, extra storage or an upgrade is required. Northflank [requires a valid payment method for verification](https://northflank.com/docs/v1/application/billing/pricing-on-northflank), including on Sandbox. Gemini and evidence storage have separate quotas.

| Component | Source | Network |
|---|---|---|
| `web` | [Web Dockerfile](../Dockerfile) on `main` | Public HTTPS to HTTP 3000, internal `http://web:3000` |
| `vision` | [Backend Dockerfile](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/Dockerfile) on `main` | Project-only HTTP 7860, one process with embedded worker |
| `rounds-db` | PostgreSQL add-on | Private, internal port 5432 |
| `setup` | Manual job from the exact web image | No ports, no schedule, no automatic runs |

## 1. Prepare an empty project

1. Sign in at [Northflank](https://app.northflank.com/). Choose Sandbox and the nearest available region. Link only the two source repositories. Select branch `main` on both. The mobile repository stays outside this project.
2. Add [PostgreSQL](https://northflank.com/docs/v1/application/databases-and-persistence/deploy-databases-on-northflank/deploy-postgresql-on-northflank) as `rounds-db`. Keep external access off. Use one instance and the smallest included configuration. Wait for it to become ready.
3. In a runtime secret group, link the add-on's internal `POSTGRES_URI` under the alias `DATABASE_URL`. Restrict this group to `web` and the temporary setup job. Keep connection options supplied by Northflank. Check that the host and database name match this new add-on. Do not copy the former Neon URL, run `db push`, reset a database or run the legacy seed.
4. Generate two different high-entropy secrets in a password manager. Store `NEXTAUTH_SECRET` only on web. Share `ROUNDS_SERVICE_TOKEN` only between web and vision. Never put private values in a build argument, Dockerfile, client variable, log or pull request.

## 2. Configure web

Create a [combined service](https://northflank.com/docs/v1/application/getting-started/build-and-deploy-your-code) called `web`. Select the web branch and root Dockerfile, one instance and public HTTP port 3000. Use `GET /login` as the health check. Keep automatic deployments disabled for manual review. Use the generated public HTTPS origin as `NEXTAUTH_URL` once assigned, without a trailing slash. Keep the workspace closed to users until setup and verification finish.

```dotenv
DATABASE_URL=<linked internal POSTGRES_URI>
NEXTAUTH_URL=https://<web-public-host>
NEXTAUTH_SECRET=<independent secret>
ROUNDS_VISION_ORIGIN=http://vision:7860
ROUNDS_SERVICE_TOKEN=<shared secret>
ROUNDS_WORKER_WAKE=1
ROUNDS_DEMO_MODE=0
S3_ENDPOINT=https://<s3-api-endpoint>
S3_BUCKET=<private-test-bucket>
S3_REGION=<provider-region>
S3_ACCESS_KEY_ID=<bucket-scoped-key>
S3_SECRET_ACCESS_KEY=<bucket-scoped-secret>
```

Use a separate private S3-compatible test bucket. The phone must be able to reach the HTTPS endpoint. Leave `S3_INTERNAL_ENDPOINT` unset unless both server processes can reach the alternate endpoint. Keep public reads disabled. Allow browser PUT from the exact public web origin with `Content-Type`, `x-amz-checksum-sha256` and `If-None-Match`. Test signed conditional PUT and checksum-enabled HEAD before field use. PostgreSQL stores references and receipts. It does not store photo bytes.

The optional public build argument `NEXT_PUBLIC_ROUNDS_MAP_STYLE` accepts a licensed style URL. The ordered visit list works independently of map tiles.

## 3. Initialize only the new PostgreSQL add-on

Create a [manual job](https://northflank.com/docs/v1/application/release/run-migrations) using the same built web image and the scoped database secret. Set retries to zero. Keep its schedule and automatic triggers off. Confirm the linked host and database in the dashboard before running any migration.

1. Override the job command with `node_modules/.bin/prisma migrate deploy`. Run once. Confirm both migrations succeeded. Use `node_modules/.bin/prisma migrate status` to verify. Never mark the baseline applied on an empty database.
2. For the first account, set four **job-only** runtime variables. Enter `ROUNDS_SETUP_DB_HOST` and `ROUNDS_SETUP_DB_NAME` from the new database's connection details, without a scheme, port or leading slash. Enter `ROUNDS_SETUP_EMAIL` and a new `ROUNDS_SETUP_PASSWORD` of at least 16 characters and at most 72 bytes. Override the command with `node scripts/rounds-first-admin.mjs` and run once. This checks the target, rejects Neon hosts and existing accounts or inspections, and creates one admin with a hashed password.
3. Remove the job-only secrets and disable the job. Leave `DATABASE_URL` available to web. Sign in at `/login`. Add inspectors from Team.

## 4. Configure vision and the worker

Create `vision` from the backend branch. Use the default Dockerfile command with one replica. Set [port 7860 to private](https://northflank.com/docs/v1/application/network/configure-ports) and use the internal health check `GET /api/v1/health`. Avoid extra worker processes. Configure only these runtime variables.

```dotenv
ROUNDS_EMBEDDED_WORKER=1
ROUNDS_WEB_ORIGIN=http://web:3000
ROUNDS_SERVICE_TOKEN=<same shared secret as web>
ROUNDS_WORKER_SWEEP_SECONDS=3600
ROUNDS_LEGACY_ANALYZE=0
GEMINI_API_KEY=<private key>
```

The service can reach web on its internal port. It gets signed reads for evidence and never receives database credentials. The worker checks on startup, after authenticated wake signals and when a retry or lease is due. An empty queue waits up to one hour for a missed notification. On the always-on PostgreSQL add-on you can choose 300 seconds to recover missed notifications sooner. Keep 3600 on Neon to allow it to sleep. Stop old continuously polling processes for the target environment when switching. See [worker details](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/rounds-worker.md).

## 5. Verify and roll back

- Verify a new administrator can sign in and dashboard totals are zero. Confirm Settings reports the vision API is available and configured. Test a standalone scan with a non-sensitive package photo. Expect one receipt, a queued job, all nine categories, private evidence and a readable report after reopening. Retry a failed photo and check that the others remain.
- The worker should wake within seconds when both services are healthy. A wake 401 suggests mismatched secrets, and a 503 suggests the embedded worker is disabled. Check internal hostnames and ports if the worker cannot claim. In an idle test the web logs should show no 2-second cycle of `/api/v2/jobs/claim`. Avoid database-backed uptime checks.
- A mobile build must use the public HTTPS web origin in `EXPO_PUBLIC_WEB_API_URL`. Do not redirect a device holding unsent work to a different database. Use a separate test profile. No OTA release is needed for server changes when a client already targets the same origin.
- To roll back, stop test writes, let active jobs finish, and pause the test services. Retain database, bucket and receipts. If reverting to a standalone worker, set `ROUNDS_WORKER_WAKE=0` on web and choose an explicit polling ceiling. Do not run reverse migrations or erase queued work.
- Moving real records from Neon requires a separate approved cutover. Back up and restore an isolated copy, preserve object references and revision history, compare row counts, verify evidence, revoke or rotate sessions, and reconcile outstanding uploads before switching clients. Do not point two different databases at one active queue.

## Local checks

Run `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npx vitest run` and `npm run build`. For the lease integration test use an empty disposable database named `rounds_worker_test` at `127.0.0.1`. Set its `DATABASE_URL`, apply `npx prisma migrate deploy`, then set `ROUNDS_QUEUE_TEST=1` for Vitest. CI creates this database independently. See [local development](rounds-setup.md) for the full stack.
