# How a Rounds inspection moves through the system

[Web overview](README.md) · [Application API](docs/rounds-api.md) · [Worker modes](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/rounds-worker.md) · [Phone sync](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/rounds.md)

## Hosted architecture

```mermaid
flowchart TD
    A[Officer in browser] --> W[Next.js on Vercel]
    B[Expo app and encrypted outbox] --> W
    W -->|Identity, manifests and receipts| D[(Supabase PostgreSQL)]
    W -->|Private evidence| S[(Supabase Storage)]
    A -->|Large signed PUT| S
    B -->|Large signed PUT| S
    W -->|Job ID| Q[Vercel Queues]
    Q --> C[Next.js queue consumer]
    C -->|Lease job, save revisions| D
    C -->|Panel ID and temporary read URL| V[FastAPI on Vercel]
    V -->|Read authorized panel| S
    V --> G[Gemini Vision]
    C -->|Combine observations| V
    W -->|Reassess officer corrections| V
```

The web origin serves the dashboard, login and mobile API. FastAPI validates each photo and computes the assessment. The phone uses the web origin and the upload URL issued for each photo. It has no database connection or long-lived storage credentials.

## Inspection lifecycle

| Step | Durable state | Recovery |
| --- | --- | --- |
| Capture | Native devices retain an encrypted draft scoped to the workspace and officer. A visit is optional. | Reopen the same account and resume a saved transfer. |
| Register | The team and operation UUID identify one upload session. The ordered manifest binds each panel ID to its metadata and digest. | Reuse the same operation and manifest. A changed manifest conflicts. |
| Upload | Small Supabase transfers use a signed application ticket. Larger photos use a signed PUT to a private staging object. Other S3 providers use direct signed requests. | Request new slots for missing objects. Never persist a signed URL as the evidence identity. |
| Commit | Verification precedes a transaction that marks the parts verified, queues the panels, creates a receipt and job, and sets the inspection in progress. | Read the receipt by operation ID after a lost response. |
| Analyze | The queue carries an opaque job ID. PostgreSQL leases that job. The worker retains earlier successful panels while retrying failures. | Reopening overdue work can request redelivery. A stale lease cannot finish a newer attempt. |
| Review | The API calls the assessment service with observations and officer decisions, without repeating image inference. | A revision mismatch returns HTTP 409. Reload and compare before resubmitting. |
| Report | The assessment, product snapshot, findings and report data are persisted with a revision. Replaced panels retain historical references. | Reopen the requested revision and obtain evidence through the authenticated API. |

## Three separate statuses

- **Transfer** answers whether the server has accepted the evidence. Only a durable receipt confirms it.
- **Analysis** describes processing, including waiting for uploads, queued, running, complete and failed. A failure here is a technical state.
- **Review** records the officer's decisions. An assessment can be provisional even when one declaration has a confirmed failure. A saved score of 100 can still be provisional if applicability is unknown.

## Code map

| Responsibility | Implementation |
| --- | --- |
| Identity and scope | [Authorization](src/lib/rounds/auth.ts) and [v2 routing](src/app/api/v2/%5B...rounds%5D/route.ts) |
| Relational model | [Prisma schema](prisma/schema.prisma) and [migrations](prisma/migrations) |
| Idempotency, reviews and reports | [Inspection service](src/lib/rounds/inspections.ts) |
| Private transfer and verification | [Storage adapter](src/lib/rounds/storage.ts) |
| Queue dispatch, leases and results | [Publisher](src/lib/rounds/enqueue.ts), [consumer](src/app/api/queues/analysis/route.ts), [worker](src/lib/rounds/cloud-worker.ts) and [operations](src/lib/rounds/operations.ts) |
| Vision and assessment | [Panel pipeline](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/app/services/panel.py) and [assessment](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/app/services/assessment.py) |

## Alternative worker modes

Local Docker development and the combined Render image can use an embedded Python worker. It wakes after a commit and periodically checks the schedule. A separately managed Python worker can also claim work through the internal application API. The Vercel profile instead registers a queue callback and disables Python polling. Configure a single delivery mode per active deployment.

Render is a manual fallback. Its earlier combined image and the prior web deployment are retained. There is no automatic traffic switch. See the [rollback checklist](docs/operations.md#rollback).
