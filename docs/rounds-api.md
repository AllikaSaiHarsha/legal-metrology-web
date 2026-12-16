# Application API v2

[Architecture](../ARCHITECTURE.md) · [Route handler](../src/app/api/v2/%5B...rounds%5D/route.ts) · [Mobile client](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/services/rounds-api.ts)

The base path is `/api/v2` on the **web origin**. Except for the explicit upload URL, paths in this guide are relative to that base. Send JSON for structured bodies. Use the URL returned by the server for binary uploads and evidence downloads. The FastAPI host has a separate [service contract](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/api.md).

## Authentication and scope

Web requests use a NextAuth session and same-origin requests. Native clients send `Authorization: Bearer <accessToken>`. The server looks up the officer and team. Client-supplied role names never authorize an operation.

| Method and path | Request and result |
| --- | --- |
| POST `/auth/mobile/login` | Send `email` and `password`. Expect `user`, `accessToken`, `refreshToken` and `accessExpiresAt`. |
| POST `/auth/mobile/refresh` | Send `refreshToken`. Replace both local tokens together. The previous refresh token is consumed. |
| POST `/auth/mobile/logout` | Send the current `refreshToken` to revoke its session. |
| POST `/auth/mobile/demo` | Available only on a configured demo workspace. |
| GET `/me` | Current officer identity, role and team. |
| GET or PATCH `/me/preferences` | Read or merge boolean `autoSave`, `strictReview`, `emailAlerts`, `haptics`, `sounds` and `saveToGallery` values. |
| GET `/team` | Administrator view of officers, activity, assignments and server-known transfers. |
| GET `/dashboard` | Team metrics, pending uploads, delayed work and recent inspections. |
| GET `/vision-health` | Returns `available` and `configured`. This does not submit a photo. |

Access tokens last 15 minutes. Each new refresh token lasts 30 days unless revoked earlier. Serialize refresh attempts. If refresh fails, preserve pending drafts and require sign-in to the original workspace.

## From capture to receipt

### 1. Start or resume an inspection

Generate one operation UUID before the first network request. A standalone inspection requires only that UUID. Optional fields include `capturedAt`, `location`, `visitId` and a declaration applicability map.

```http
POST /api/v2/inspections
Content-Type: application/json

{
  "operationId": "3e7da78a-c4c4-4ed3-b81f-a11d1690a565",
  "capturedAt": "2026-12-16T09:00:00Z"
}
```

The initial result contains `id` and `receipt: null`. Keep the returned inspection ID separate from the operation UUID. Replaying a team operation returns its original ID and receipt. A different visit for the same operation conflicts. Supply `applicable` or `not_applicable` only when known.

### 2. Register all panels in order

POST `/inspections/{id}/panels` with a `panels` array. Each item requires a unique UUID `id`, a nonempty `label` up to 80 characters, `mime`, `byteLength` and lowercase hex `sha256`. Compute both byte length and SHA-256 **after** resizing or converting. The API accepts 1–24 JPEG, PNG or WebP photos, up to 16 MiB per photo.

This JavaScript example builds one manifest item from the exact browser file. Reuse the resulting manifest on retries.

```js
async function registerPhoto(file, label) {
  const bytes = await file.arrayBuffer()
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const sha256 = Array.from(hash, b => b.toString(16).padStart(2, '0')).join('')
  return { id: crypto.randomUUID(), label, mime: file.type, byteLength: bytes.byteLength, sha256 }
}
```

Match each response entry in `uploads` by panel ID. Skip `uploaded: true`. Otherwise issue a PUT with the original binary bytes and exactly the returned `headers`. Do not send the officer's bearer token to object storage. Follow no redirects. A changed order, label, ID or digest after registration requires resolving the conflict. A lost connection requires the same manifest.

### 3. Commit once and recover lost replies

POST `/inspections/{id}/commit` with `{}` after the uploads. The server verifies the objects before recording the receipt and job. The response includes `id`, `receipt` and `analysisState`. Do not discard the only local copy until receipt confirmation.

If the reply is lost, GET `/sync/{operationId}` as the owner or administrator. When the receipt exists, reuse its inspection ID. If there is no receipt, resume the same operation, register the same panels, send missing objects and retry commit. Poll GET `/inspections/{id}` with backoff. A queued analysis does not require another upload.

## Inspection history, corrections and exports

| Method and path | Behavior |
| --- | --- |
| GET `/inspections` | Team registry, 20 per page. Filters include `q`, `page`, `status`, `officer`, `ownerId`, `location`, `from` and `to`. Use `YYYY-MM-DD` for dates. |
| GET `/inspections/{id}` | Returns the current revision, ordered panels, saved assessment, review events, findings and receipt. An unsubmitted draft is owner or admin only. |
| GET `/inspections/{id}/evidence/{panelId}` | Authenticated photo stream. The panel URL already contains `/api/v2`. Handle a missing historic photo explicitly. |
| POST `/inspections/{id}/reviews` | Submit the revision read by the client. The server recomputes the assessment and stores the correction with its actor. |
| POST `/inspections/{id}/retry` | Send `panelIds` containing failed source IDs. Successful observations are preserved. |
| POST `/inspections/{id}/replace/{panelId}` | First send `panel` containing a new manifest item. Upload if required. Then send `commitId` equal to the new panel UUID to queue it. |
| GET `/inspections/{id}/reports` | List saved revisions. |
| GET `/inspections/{id}/reports/{revision}` | Read the saved report data for that revision. The client renders the export. |
| DELETE `/inspections/{id}` | Owner or admin. The server records the actor and deletion time, retaining evidence for history. |

An officer who checked the printed price on the back panel could submit this correction.

```json
{
  "revision": 1,
  "field": "mrp",
  "outcome": "passed",
  "value": "INR 100.00",
  "reason": "Confirmed the printed price on the back panel."
}
```

Use the actual revision from the response. An `observationId` can select a source reading for the same field. A passed decision needs a value or a selected source. A field decision requires a reason. Other editable keys include `name`, `manufacturer`, `batchNo` and `location`. Send `finalize: true` to request completion. An unresolved assessment remains in progress. On 409, preserve the proposed correction, fetch the latest detail and ask the inspector to reconcile it.

## Routes and visits

- GET `/routes` lists visible assignments. Administrators can filter by `assignee`. GET `/routes/{id}` retrieves one.
- Administrators POST `/routes` with `name`, `date` in `YYYY-MM-DD`, `assigneeId` and 1–60 ordered `stops`. Each stop needs `name`, `address` and integer `expected` from 0 to 999. Supply both `latitude` and `longitude` or omit both.
- PATCH `/routes/{id}` with the full route, current revision and retained stop IDs. Refresh on reassignment conflicts.
- POST `/visits` with `stopId` opens or resumes the visit. Pass the returned ID as `visitId` when starting the inspection.
- GET `/visits/{id}` shows progress. POST `/visits/{id}/commit` or PATCH `/visits/{id}` with `status: completed` completes it. A pending server-known receipt blocks completion. Check phone-only drafts separately.

## Failure handling

| HTTP | Client response |
| --- | --- |
| 400, 413, 415 | Correct the data or image. Preserve the unmodified original when diagnosing a mismatch. |
| 401 | Refresh once or sign in again. |
| 403, 404 | Verify ownership, current assignment, object and workspace. Re-register an expired upload slot. |
| 409 | Reload the receipt, manifest or revision before deciding what to retry. |
| 426 | Upgrade an older mobile client. |
| 5xx | Preserve the operation UUID and pending changes. Back off and check [operations](operations.md). |

The authenticated `/api/db/*` routes support legacy lists, users, products, findings and removal. New scans use v2. Internal POST `/jobs/claim` and `/jobs/{id}/finish` require the service credential. The hosted Vercel Queue callback is separate from the officer API.
