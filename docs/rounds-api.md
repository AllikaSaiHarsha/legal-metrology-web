# Rounds API v2

Clients authenticate with a web session or mobile bearer token. Internal worker calls use the service credential. The API sends a JSON error and HTTP status for rejected operations.

| Operation | Endpoint and data |
| --- | --- |
| Mobile identity | POST `/api/v2/auth/mobile/login` with email/password. Refresh and logout accept refreshToken. Store rotating tokens in device secure storage. |
| Start | POST `/api/v2/inspections` with operationId UUID, optional capturedAt ISO timestamp, visitId and location. Identical retries get the same inspection and receipt. |
| Manifest | POST `/api/v2/inspections/{id}/panels` with panels array of id UUID, label, mime, byteLength, sha256 lowercase hex. Upload using the exact returned headers. Already verified photos are skipped. |
| Receipt | POST `/api/v2/inspections/{id}/commit`. All objects must match the manifest. GET `/api/v2/sync/{operationId}` recovers a lost receipt. |
| Result | GET `/api/v2/inspections/{id}`. Receipt, analysis state and assessment are independent. Evidence links require team authorization. |
| Review | POST `/api/v2/inspections/{id}/reviews` with revision and optional field, outcome, value, observationId and reason. Set finalize to save a completed review. An outdated revision returns 409. |
| Retry | POST `/api/v2/inspections/{id}/retry` with failed panelIds. Other panels and assessment history are retained. |
| Reports | GET `/api/v2/inspections/{id}/reports` lists stored report revisions. PDF, CSV and JSON use the selected inspection's assessment. |
| Routes | GET/POST `/api/v2/routes`. Admin updates include revision and ordered stops. A stop may include latitude and longitude. |
| Visits | POST `/api/v2/visits` with stopId. POST `/api/v2/visits/{id}/commit` completes a visit after submitted photos are received. |
| Queue | POST `/api/v2/jobs/claim` and `/api/v2/jobs/{id}/finish` are worker-only. |

Evidence boxes use an explicit 0–1000 scale. A field remains unresolved if the model could not read it or supplied conflicting text. Only a visible reading or an authorized review can support a declaration finding. Missing evidence carries no box.
