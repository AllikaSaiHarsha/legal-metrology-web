# LegalMetrics on Vercel Hobby with Supabase

This profile is for personal, non-commercial tests. Both repositories have their own Vercel project in Singapore (`sin1`). The existing web domain is the only application URL clients need. The vision service is an HTTPS origin for server calls. Only the web project has database and storage credentials.

```text
Browser or Android → Next.js /api/v2 → Supabase PostgreSQL and private Storage
                            ↓ after commit
                         Vercel Queues (job ID)
                            ↓
                     Next.js queue consumer → FastAPI → Gemini
                            ↓                    ↑
                assessment and report        signed photo
```

## Releases from main

CI tests pushes to `main` and pull requests targeting it. Pushes to `main` also test the containers on disposable runners. Git deployments are disabled for `main` and the retained redesign branch in this repository. Build and promote the two Vercel projects manually from reviewed commits. No CI job publishes an image, migrates the live database or deploys Render.

The Render blueprint selects `main` for new installations with automatic deploys off. Leave the existing fallback at its tested revision until an intentional refresh. Retain its branch and the prior web deployment for rollback. Both retained Render services have Auto-Deploy off. Use `[skip render] [skip apk]` on a documentation-only push as an extra precaution.

## Start here

Use [operations](operations.md) for incident response, cost controls and rollback. This guide assumes the Rounds schema and private evidence bucket already exist. For local development use [Compose](rounds-setup.md). A fresh Supabase installation requires a separate, reviewed initialization. Follow only [database setup steps 1 and 2](render-supabase.md#1-start-empty) on a new project, then return here. The Vercel profile requires no Render service. Do not initialize the current workspace again.

The queue logic is in the web repository. FastAPI is deployed from the [vision repository](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/rounds-worker.md). Both clients keep the same web origin across a compatible server upgrade.

## Existing workspace cutover

1. Keep the previous deployment ID and Render service available. Use the existing Supabase database, schema, credentials, private bucket and NextAuth secret. No migration, reset, or seed is needed for an existing Rounds schema.
2. Deploy the backend repository as FastAPI using its Vercel guide. Keep the service token on the servers. Check its health and confirm that panel processing rejects an unauthenticated request.
3. In the web project, configure the following production variables. Avoid enabling live data on untrusted previews.
   - `ROUNDS_WORKER_MODE=vercel`, `ROUNDS_ENV=production`, `ROUNDS_DEMO_MODE=0`.
   - `NEXTAUTH_URL` and `ROUNDS_BROWSER_ORIGIN` are the stable HTTPS web origin. Reuse `NEXTAUTH_SECRET` across the cutover.
   - `ROUNDS_VISION_ORIGIN` is the HTTPS FastAPI production origin. Set `ROUNDS_SERVICE_TOKEN` to the same private value as FastAPI.
   - `DATABASE_URL` uses the pooled PostgreSQL connection for the existing Rounds schema. Keep per-instance connections low.
   - Set `SUPABASE_PROJECT_REF`, `S3_ENDPOINT` (the project's S3 URL ending in `/storage/v1/s3`), `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`. Leave `S3_INTERNAL_ENDPOINT` unset.
4. Deploy the web repository with its checked-in `vercel.json` and the default Node runtime. Use a staged production build before promotion. Confirm that the deployment registers the `rounds-analysis` trigger and has no rewrite to Render. The build ignores `ROUNDS_API_ORIGIN` in Vercel mode.
5. Verify web and mobile login, a photo upload, checksum, receipt replay, completed analysis, evidence download, review, report and stale revision rejection on the stable web URL. Check both projects' request logs. Expect the queue callback, panel processing and assessment to succeed. Use synthetic samples only.

## How uploads and retries work

Small photos use a signed upload ticket through the existing API. Photos over 4 MiB use a temporary presigned PUT to a separate private staging key to avoid the default request-size limit. The API verifies bytes against the registered length and SHA-256 before writing the permanent object and attempts to remove the staging copy. A failed transfer may leave staging objects. Review storage usage and expire only abandoned staging copies.

PostgreSQL retains the manifest, receipt and job in the normal Rounds workflow. On commit, replacement or retry the API publishes only the job identifier. The private queue consumer locks that job, processes at most two panels at once and commits the assessment through the existing revision logic. Leases expire after six minutes. Recoverable errors requeue failed panels with up to four job attempts. Successful panels remain available. The consumer reserves time to save within the 300-second function limit.

If dispatch fails after the receipt commits, reopening the inspection triggers recovery for overdue jobs. An undelivered job can wait until that inspection is reopened. The Vercel profile has no always-running polling process. Check the dashboard for delayed or failed jobs. Free plans have usage limits and idle functions can start slowly. Check [Hobby limits](https://vercel.com/docs/plans/hobby), [queue usage](https://vercel.com/docs/queues/pricing), Supabase storage and Gemini quotas before load testing.

## Tests and rollback

Run `npm ci`, `npm run lint`, `npx tsc --noEmit`, `npx vitest run` and `npm run build`. The PostgreSQL integration suite requires a disposable local test database. The optional cloud check uses real inference and storage. With the above settings in a trusted shell, set `RUN_ROUNDS_CLOUD_PROBE=1` and run `npx vitest run tests/rounds-cloud.integration.test.ts`. It checks a generated large label and deletes test objects. It mocks the database claim and completion and does not test queue delivery.

For rollback, pause new submissions, allow running jobs to settle, and restore the saved web deployment with the Render API rewrite using Vercel Instant Rollback. Confirm the same database, bucket and sign-in still work. Check pending jobs before reissuing any failed uploads. Keep both projects and committed evidence intact. The Render profile uses its own embedded worker and separate service token. Rollback is manual. Rebuilding the old source with the new environment is not equivalent to restoring the previous deployment.
