# LegalMetrics · Rounds

**Inspect a packaged commodity, check its declarations against the photographs and save a report your team can reopen.** This repository contains the Next.js dashboard and the authenticated API used by the field app.

[Officer and admin guide](docs/officer-guide.md) · [Open the dashboard](https://legalmetrics-rounds-harsha.vercel.app/) · [Start a scan](https://legalmetrics-rounds-harsha.vercel.app/scan) · [Field app](https://github.com/AllikaSaiHarsha/legal-metrology-app) · [Vision service](https://github.com/AllikaSaiHarsha/legal-metrology-backend)

![Rounds scanner with the declaration scorecard beside package evidence](docs/rounds-screens/scanner.png)

## Your first inspection

1. Sign in with an officer account. Open **Scanner** directly, or choose a stop in **Visits** if the inspection belongs to an assignment.
2. Add the front and back of the package. Include a close-up when the price or date is hard to read. Check the order and remove accidental duplicates before submitting.
3. Wait for the upload receipt, then the analysis. A receipt confirms the transfer. Gemini may still be processing the photos.
4. Select a declaration to see its source panel. Compare conflicting values with the package. Record a reason for a correction or replace a blurry photo.
5. Reopen the saved record in **Inspections**. Check its review status and revision before exporting. A provisional score still requires attention.

The nine categories cover product identity, net quantity, MRP, unit sale price, manufacture or packing date, expiry, consumer care, manufacturer and country of origin. The [assessment guide](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/assessment.md) explains applicability, conflicts and scores. The software assists an officer's review. Policy owners must validate statutory wording before official use.

## Where to work

| Task | Page | What to check |
| --- | --- | --- |
| Review team activity | [Dashboard](https://legalmetrics-rounds-harsha.vercel.app/) | Reviewed results, pending transfers, delayed analysis and recent records |
| Collect evidence | [Scanner](https://legalmetrics-rounds-harsha.vercel.app/scan) | Panel order, zoom, bounding boxes, values and review actions |
| Reopen evidence | [Inspections](https://legalmetrics-rounds-harsha.vercel.app/inspections) | Search, filter, inspect a saved revision and follow findings to a photo |
| Plan optional fieldwork | [Visits](https://legalmetrics-rounds-harsha.vercel.app/visits) | Assigned order, expected packages and completed stops |
| Investigate a finding | [Products](https://legalmetrics-rounds-harsha.vercel.app/products) and [Violations](https://legalmetrics-rounds-harsha.vercel.app/violations) | Observed product details, status and remediation |
| Export results | [Reports](https://legalmetrics-rounds-harsha.vercel.app/reports) | Match the inspection number and revision across PDF, CSV and JSON |
| Manage access | [Team](https://legalmetrics-rounds-harsha.vercel.app/team) and [Settings](https://legalmetrics-rounds-harsha.vercel.app/settings) | Administrators manage officers and assignments. Officers manage their own preferences. |

Team members can read submitted inspections. Changes require the owner or a team administrator. Drafts saved only on a phone become visible to the server when synchronization starts.

## Run it locally

Use Node.js 22, npm, Docker Compose and a separate checkout of the Python 3.12 backend. Follow [local setup](docs/rounds-setup.md) to create the database, private bucket, first account and matching service credentials. Never point local setup scripts at the hosted project.

## Developer and operator guides

| Guide | When to use it |
| --- | --- |
| [System architecture](ARCHITECTURE.md) | Trace an inspection across the three repositories |
| [API v2](docs/rounds-api.md) | Connect clients, recover a receipt or resolve a stale edit |
| [Database, setup and tests](docs/rounds-setup.md) | Create a disposable workspace or rehearse a migration |
| [Vercel and Supabase](docs/vercel-supabase.md) | Configure the hosted queue, roll out a reviewed build or roll back |
| [Operations](docs/operations.md) | Diagnose stuck work, monitor free allowances and confirm release status |
| [Acceptance checklist](docs/rounds-parity.md) | Check the release against the field workflow |
| [Render fallback](docs/render-supabase.md) | Maintain the existing manually deployed service |

### Related guides

- **Officers** can use the [Android field guide](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/rounds.md) to capture offline and check receipts. [Android builds and updates](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/releases.md) explains the release channels.
- **Backend developers** can run the [no-inference API example](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/api.md#test-scoring-without-gemini) and compare [worker modes](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/rounds-worker.md).
- **Alternative hosting** is documented separately for [Oracle](deploy/oracle/README.md), [Northflank testing](docs/northflank.md) and [Northflank cost planning](docs/northflank-production.md). The active deployment needs none of these.

<details>
<summary>More screens from the test workspace</summary>

![Dashboard showing the team overview](docs/rounds-screens/dashboard.png)
![Saved inspection scorecard](docs/rounds-screens/scorecard.png)
![Visits list with assigned stops](docs/rounds-screens/visits.png)
![Inspection registry](docs/rounds-screens/history.png)
![Reports list](docs/rounds-screens/reports.png)

</details>

## Working on changes

Base work on `main`. Run `npm run lint`, `npx tsc --noEmit`, `npx vitest run` and `npm run build`. [Web CI](.github/workflows/ci.yml) uses disposable infrastructure. Merging changes does not promote a Rounds deployment. Keep secrets, real inspection images, signed links and personal account details out of source control and issues.
