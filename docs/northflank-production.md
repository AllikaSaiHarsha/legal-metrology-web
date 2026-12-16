# Northflank production configuration and historical estimate

> **Planning reference only.** This configuration is separate from the [current free testing profile](operations.md#costs-and-limits). The numbers below are historical planning assumptions. Obtain current pricing and approval before provisioning anything. Use isolated data if rehearsing these steps.

**Preparation only.** No account, add-on, production user or paid resource is created by checking out this branch. Start with an empty Northflank PostgreSQL database and a separate private evidence bucket. Leave the former services and their data untouched. The public entry point is the new web HTTPS origin. The phone and browser never contact PostgreSQL or FastAPI directly.

## Spending decision

Spend authorized so far is **$0**. Northflank's [free Sandbox](https://northflank.com/docs/v1/application/billing/pricing-on-northflank) is intended for testing. The following is a small, single-instance example for estimating a paid launch using [public rates](https://northflank.com/pricing). It is not a quote or a high-availability configuration. Confirm plan availability, region, actual prices and load requirements before creating resources.

| Example component | Capacity | USD per 30 days |
|---|---|---:|
| web | 0.5 vCPU and 1 GB | $12.00 |
| vision and embedded worker | 1 vCPU and 2 GB | $24.00 |
| PostgreSQL | 0.5 vCPU and 1 GB, one instance | $12.00 |
| PostgreSQL disk | 10 GiB at $0.11657 per GiB per month | $1.17 |
| **Illustrative base** | **720 hours** | **$49.17** |

Network egress is listed at $0.06 per GB. Confirm backup and log retention, build and job usage, taxes, private object storage and Gemini costs separately. Extra replicas increase the base cost. The smallest web and database sizes above are for estimating only. Test CPU, memory and database connections before real field use. Billing alerts do not cap usage.

## Files to prepare

| Workload | Runtime settings | Access |
|---|---|---|
| `web` | [Web template](../northflank-web.env.example) | HTTPS terminating at port 3000, health path `/login` |
| `vision` | [Vision configuration](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/rounds-worker.md#private-worker-service) | Only internal HTTP 7860, health path `/api/v1/health` |
| `setup` | [One-time job template](../northflank-setup.env.example) | Web image, no ports, no automatic triggers or retries |
| Mobile | [Production profile](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/eas.json) | Public web HTTPS origin only |

Keep these files blank in Git. Supply actual values in scoped [runtime secret groups](https://northflank.com/docs/v1/application/secure/manage-secret-groups). Use different high-entropy values for `NEXTAUTH_SECRET` and `ROUNDS_SERVICE_TOKEN` (at least 32 random bytes encoded as hex each). Only the service token is shared between web and vision. The Gemini key belongs only on vision. Never put service tokens or database credentials in Expo or build arguments.

## After separate spending and deployment approval

1. Create a new project and private [PostgreSQL add-on](https://northflank.com/docs/v1/application/databases-and-persistence/deploy-databases-on-northflank/deploy-postgresql-on-northflank) in an approved region. Keep external access off. Enable scheduled backups and verify [restore](https://northflank.com/docs/v1/application/databases-and-persistence/backup-restore-and-import-data) on an isolated copy before admitting real records. Link the internal `POSTGRES_URI` as `DATABASE_URL` only for web and setup. Independently enter the new add-on's internal hostname and database name in `ROUNDS_SETUP_DB_HOST` and `ROUNDS_SETUP_DB_NAME`. No scheme, port, leading slash or old connection string belongs in those two fields.
2. Build both Dockerfiles from reviewed commits of `main`. Keep auto-deploy off. Use the exact service names `web` and `vision` for [private networking](https://northflank.com/docs/v1/application/network/configure-ports). Configure web with the new HTTPS origin as `NEXTAUTH_URL`. Leave `NEXT_PUBLIC_ROUNDS_DEMO` off. The optional build argument `NEXT_PUBLIC_ROUNDS_MAP_STYLE` must be a licensed public map style.
3. Connect a new private S3-compatible bucket to web. Set the HTTPS API endpoint without a bucket path, region, bucket and scoped keys. Allow browser PUT from the web origin with `Content-Type`, `x-amz-checksum-sha256` and `If-None-Match`. Check conditional writes, checksum-enabled HEAD and signed GET. Do not reuse the previous evidence bucket. Configure retention and recovery for photos separately.
4. Run the temporary setup job from the web image with command `node scripts/rounds-production.mjs init-empty`. Set `ROUNDS_ENV=production` and the linked database variables first. This checks the configured host and name, rejects the former providers and stops if the public schema has tables. The existing migrations are applied only on an empty target. Check `node_modules/.bin/prisma migrate status`. If a migration fails, investigate its status before proceeding. Never reset or automatically baseline an existing database.
5. Set `ROUNDS_SETUP_EMAIL` and `ROUNDS_SETUP_PASSWORD` only on that job. Use a new, unique password of 16–72 ASCII characters. Run `node scripts/rounds-first-admin.mjs` once. It hashes the password and refuses a second administrator bootstrap. Remove the two secrets and disable the job. No existing users, sessions, inspections or photos are imported.
6. Start web and private vision using the provided templates. The web image validates the production settings on startup. Vision starts one consumer in one process. Events wake it immediately. The 3600-second sweep recovers missed notifications. On always-on PostgreSQL a shorter recovery delay is optional. No separate worker plan, Redis or public vision URL is needed.
7. Verify the new administrator can sign in, the dashboard starts at zero, and an inspector created via Team can scan a non-sensitive package, review all nine fields, reopen the evidence and generate a report. Test a disconnected capture and reconnect using the new account. Confirm the provider permits processing the intended data and obtain policy-owner sign-off before official use.
8. Supply `EXPO_PUBLIC_WEB_API_URL` as the web HTTPS origin in the EAS production environment. Use a separate installation for testing and keep previous unsent drafts with their original workspace. A preview APK pointed at loopback cannot reach this production origin automatically. A release or OTA requires a separate decision.

## Rollback

Keep old resources unchanged. If verification fails, keep new traffic closed. If the new service has received inspections, stop writes, preserve the new bucket and database together, reconcile outstanding receipts and restore the last verified web and vision images for that same workspace. Never silently redirect an existing officer's queue to a different database.

## Verification without cloud resources

Run `node --test tests/production-config.test.mjs` for synthetic settings. GitHub Actions builds the images without publishing them. The web job starts an isolated Docker PostgreSQL instance and checks that initialization and first administrator setup both reject a second run. See the [development guide](rounds-setup.md) for local integration checks.
