# Operating LegalMetrics Rounds

[Architecture](../ARCHITECTURE.md) · [Vercel configuration](vercel-supabase.md) · [Manual Render fallback](render-supabase.md) · [Release checks](rounds-parity.md)

## Service ownership

| Component | Responsibility | First check |
| --- | --- | --- |
| [Web project](https://legalmetrics-rounds-harsha.vercel.app/) | Next.js dashboard, mobile sessions, team permissions, records, private file access and queue consumer | Sign in, open the dashboard and check a submitted record. |
| [Vision health](https://legalmetrics-rounds-vision-harsha.vercel.app/api/v1/health) | Stateless image processing and versioned assessment | Check service status and key count, then test with an approved sample. |
| Supabase | PostgreSQL records, leases, receipts, revisions and private S3 objects | Check project availability, pooler settings, storage use and bucket privacy. |
| Vercel Queues | Delivery of analysis job IDs | Compare the commit, queue callback and panel function times. |
| Gemini | Remote label extraction | Review provider availability and free quota before manually retrying. |
| Expo | Compatible JS and asset updates | Confirm project owner, Android package, runtime, channel and workspace origin. |
| Render | Retained combined service and an older vision-only deployment | Check the dashboard without waking either service. Both should have Auto-Deploy set to Off. |

## Diagnose a stalled inspection

1. Record the operation UUID, inspection ID when available, panel count, UTC time, client version and status. Never paste bearer tokens, signed URLs, account passwords or real evidence into GitHub.
2. **Only on device** — Check the workspace and officer, then reconnect and open the app. Leave the original data intact. The web dashboard cannot report a draft it has never received.
3. **Waiting for upload** — Check the manifest and current receipt. Re-register the same manifest to renew upload instructions. For a large photo check the staging PUT and the verified copy. For a small photo check the upload ticket. A changed digest usually means different bytes were sent.
4. **Receipt exists but no analysis** — Inspect the durable job and the web project's `/api/queues/analysis` log. Reopen the inspection to request recovery for overdue work. Check the queue trigger and service configuration before resubmitting anything.
5. **Running or retrying** — Check the lease and retry schedule. Correlate the vision project's `/api/v1/jobs/panel` and `/api/v1/assessment` calls. A successful HTTP response can still contain a failed panel. Let a valid lease finish or expire.
6. **Analysis failed** — Retry a temporary provider error using the affected panel IDs. Replace an unreadable image. Do not turn a processing error into a declaration failure.
7. **Review or report mismatch** — Fetch the latest inspection and the specific report revision. Compare the revision, selected source and stored outcome. A 409 requires a fresh comparison before saving.

## Costs and limits

This workspace targets personal testing within free allowances. Provider plans and quotas can change. Check the actual account before enabling a service, add-on, paid storage or a higher quota. Low usage does not establish the subscription tier.

| Provider | What to monitor |
| --- | --- |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Function time, active CPU, transfer, requests and [queue operations](https://vercel.com/docs/queues/pricing). Retries use extra operations. |
| [Supabase](https://supabase.com/pricing) | Organization plan, database size, object storage and egress. Archived records can retain objects. |
| [Google AI Studio](https://ai.google.dev/gemini-api/docs/billing) | Confirm billing is disabled for the selected free project, and review per-model quotas. |
| [Expo](https://docs.expo.dev/billing/plans/) | Check the project owner's plan, update users, bandwidth and build usage with `eas account:usage <owner>`. |
| [GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) | Workflows use standard Linux runners on public repositories. Recheck billing before changing visibility or runner classes. |
| [Render](https://render.com/docs/free) | Retain Free instances without extra workers or disks. Free compute can sleep. Do not schedule artificial keep-alive traffic. |

## Routine release

1. Review changes against `main` in each affected repository. Run the [acceptance checklist](rounds-parity.md). Resolve any database compatibility changes in an isolated environment first.
2. Check the exact commit on each branch. Coordinate API compatibility before updating either client. A merge is separate from a deployment.
3. When no deployment or binary is intended, use `[skip render] [skip apk]` on the final merge commit. Confirm the checks ran and the active deployment IDs did not change. The two markers are independent.
4. For an authorized hosted rollout, record the prior releases and stage the compatible vision build before the web build. Verify the application origin, sign-in, small and large uploads, receipt replay, review and report before switching traffic.
5. Use the [Android release guide](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/releases.md) for a compatible OTA or native build. A server change at the same origin usually needs neither.

## Rollback

The existing Render service is a manual standby. Use the **combined** service for an application rollback. The legacy vision-only backend cannot serve officer login, a dashboard or upload receipts.

1. Pause new submissions and note in-flight jobs. Preserve unsent phone drafts. Let valid leases finish and avoid running overlapping consumers unnecessarily.
2. For a small regression, restore the last compatible Vercel release. For the Render fallback, identify the archived web deployment that forwarded API traffic to the combined service. Confirm the intended Supabase workspace, cookie secret and private evidence bucket.
3. When authorized, restore the chosen web deployment using the project's rollback control. Allow the free Render instance to wake. Keep the original web origin so installed clients retain their workspace.
4. Verify login, receipt recovery, existing evidence and a new synthetic inspection. Check outstanding jobs before allowing more submissions.
5. Record the active revisions and test results. Do not reset the database, rerun initial setup, rotate signing keys or delete evidence as part of a traffic rollback.

## Evidence from the migration

Two complete Vercel checks used generated labels and live Gemini. Both recovered from a retry, returned nine readings and matched the downloaded evidence digest. The large sample used private staging. The tests compared stored report data after a correction and rejected a stale edit. The test inspections were archived through the application. The CI Render test starts a disposable container and database. It does not exercise a live fallback cutover.
