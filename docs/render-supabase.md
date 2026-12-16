# LegalMetrics on Render Free and Supabase Free

> **Manual standby.** The current application uses [Vercel and Supabase](vercel-supabase.md). Both retained Render web services have automatic deployment disabled. Keep that setting off and check the Free plan before a manual change.

## Existing fallback

For an incident, follow the [rollback checklist](operations.md#rollback). The combined image runs Next.js, FastAPI and its embedded worker. The older standalone backend provides vision only. The checked-in [blueprint](../render.yaml) targets `main` for a new service. The existing combined service was retained on its original redesign branch and tested release. Editing this file does not migrate that service.

The setup below is for a **new isolated installation**. Do not create another project, new administrator or additional Render service to verify the current fallback.

This deployment profile is for personal testing with sample packages. It starts one web service in Singapore, with no separate paid worker, disk or Render database. A public HTTPS address serves the dashboard and Android app. FastAPI listens on the container's loopback interface. PostgreSQL holds inspections, receipts and jobs. Evidence lives in private Supabase Storage. Gemini receives photos for analysis.

```text
Android + dashboard → Render HTTPS → Next.js → Supabase PostgreSQL (rounds)
                                       ↕           ↕
                                private FastAPI  private Storage
                                       ↓
                                   Gemini API
```

## 1. Start empty

1. In a [Free organization](https://supabase.com/dashboard/new), create a **new** Supabase project called `legalmetrics-rounds`. Choose Singapore if available. Save its database password privately. Keep other projects and any old workspace intact.
2. In the new project's SQL Editor run `CREATE SCHEMA rounds;` once. Keep the schema out of the Data API's exposed schemas. If the schema already exists, check the target before proceeding.
3. In Storage create the **private** bucket `rounds-evidence`. In [S3 settings](https://supabase.com/docs/guides/storage/s3/authentication) enable S3 access if needed. Copy the region and generate the server-only S3 access key pair. These keys cover the whole project's storage. Never put them in Expo or a client bundle.
4. In Connect, choose the [Session pooler](https://supabase.com/docs/guides/database/prisma) on port 5432. Copy the exact hostname and username from the project. Use the project reference from project settings. URL-encode any special characters in the password locally.

## 2. Initialize the new workspace once

Use Node 22.12+ and the web checkout on `main`. Run `npm ci` when installing dependencies. Create a private file named `.env.render-setup` in the checkout root, outside cloud-synced folders. It is ignored by Git and the Docker build. Replace every placeholder locally. Use a separate first administrator password of at least 16 characters and at most 72 bytes.

```dotenv
SUPABASE_PROJECT_REF=<project-reference>
DATABASE_URL=postgresql://postgres.<project-reference>:<encoded-database-password>@<session-pooler-host>:5432/postgres?schema=rounds&sslmode=require&connection_limit=3
ROUNDS_SETUP_EMAIL=<first-admin-email>
ROUNDS_SETUP_PASSWORD="<unique-admin-password>"
```

Run each command separately and stop on any error. The first command checks only the URL format and matching project reference. Independently verify the reference in the new project. The second command checks for existing tables in the public and rounds schemas before applying the committed migrations. The last command creates one administrator only if the workspace has no users or inspection data.

```sh
node deploy/render/setup.mjs check
node deploy/render/setup.mjs init-empty
node deploy/render/setup.mjs first-admin
```

If the connection fails, confirm the actual session pooler host, TLS, credentials and region. After a partial migration, check migration status before retrying. Never reset a database or run the sample seed. Remove the setup file after securely saving the connection details. Never add the first administrator password to Render.

## 3. Prepare the Render service

In [Render](https://dashboard.render.com/) choose **New → Blueprint**. Select the web repository, branch `main`, and `render.yaml`. Check for one **Free** Docker web service in Singapore. Stop if the screen requires a payment method, upgrade or recurring charge. Enter only the following values in the provider's private environment fields.

| Name | Source |
| --- | --- |
| `SUPABASE_PROJECT_REF` | Project reference from step 1 |
| `DATABASE_URL` | Same session pooler URL used for initialization |
| `S3_REGION` | Region code from Storage S3 settings |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Server S3 key pair from the new project |
| `GEMINI_API_KEY` | Separate [Gemini Free Tier](https://ai.google.dev/gemini-api/docs/pricing) key with billing disabled |

The Blueprint supplies the bucket name and generates two independent secrets. The service uses Render's own HTTPS URL and derives the Supabase storage endpoint. Auto-deploy is off. Applying the Blueprint starts a live deployment, so wait until ready to publish. No migration or seed runs at boot. For map tiles, configure an approved `NEXT_PUBLIC_ROUNDS_MAP_STYLE` HTTPS style before building. The visits list also works without it.

The Dockerfile fetches the public backend at a pinned commit. Review and update that pin for backend changes. When changing the web branch manually deploy the reviewed version. Keep the service URL stable across updates.

## 4. Verify on the phone

- Wait for a healthy service. `/api/render-ready` checks Next.js and local FastAPI only. Sign in to the dashboard to test the database. Create an inspector in Team and use that account in the Android preview.
- Install the [separate Android preview](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/releases.md). Enter the isolated dashboard HTTPS origin without a path. Keep earlier unsynced drafts on their original workspace. Never clear app data to switch servers.
- Save a sample photo offline, restart the app, reconnect over mobile data and sync. Verify one server receipt, a completed analysis, the correct original photo on the dashboard and matching export. Retry after a cold start if needed.
- Applications receive short-lived upload grants tied to a panel and its SHA-256 digest. Next.js checks bytes before writing them. It reads the stored bytes on resume and commit to verify the checksum. Each verification consumes bandwidth. Do not share signed URLs.
- If analysis stops, reopen the dashboard to wake the service, check the queue and retry failed panels. Render can interrupt work. The worker checks for jobs at startup, on notification and periodically while awake. PostgreSQL leases allow unfinished jobs to be reclaimed.

## Limits and rollback

[Render Free](https://render.com/docs/free) sleeps after 15 idle minutes. Waking can take around a minute. Both processes sleep together. One panel runs at a time with a 16 megapixel cap. Use smaller photos if memory is tight. [Supabase Free](https://supabase.com/pricing) includes 500 MB of database space and 1 GB of files. Inactive projects can pause after a week. Check bandwidth and model limits. Use non-sensitive test photos only.

To roll back, suspend incoming work, preserve the database and bucket, and restore the last compatible image and settings on the same origin. Keep signing secrets stable. Never point this workspace at old data or rerun initialization. A rollback before the first working release can leave the service suspended while retaining the new project.

## Automated verification

`node --test tests/production-config.test.mjs` checks configuration. `npx vitest run` includes mocked evidence transfers. [Web CI on main](../.github/workflows/ci.yml) runs the queue tests on a disposable PostgreSQL database and starts the combined image with a 512 MB limit in an isolated network. It tests sign-in before and after restart. It never connects to real Supabase, Gemini or Render services.

## Previous Vercel proxy configuration

This section describes the historical rollback target. The current queue deployment serves its own API and ignores the proxy origin.

Deploy the same Next.js checkout on a personal Hobby project with `ROUNDS_API_ORIGIN` set to the Render HTTPS origin at build time. Give that project the matching `NEXTAUTH_SECRET` for the dashboard session guard, and its own Vercel origin as `NEXTAUTH_URL`. Only the Render service needs database, storage, Gemini and worker credentials. Do not set `ROUNDS_API_ORIGIN` on Render. Set `ROUNDS_BROWSER_ORIGIN` there to the exact public Vercel origin so browser uploads can reach the signed upload endpoint directly. Keep API rewrites uncached. An idle Render instance can delay sign-in and sync even when the UI loads quickly.
