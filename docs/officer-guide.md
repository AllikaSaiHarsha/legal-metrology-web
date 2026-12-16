# Using the LegalMetrics dashboard

[Home](../README.md) · [Field app](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/rounds.md) · [Scoring rules](https://github.com/AllikaSaiHarsha/legal-metrology-backend/blob/main/docs/assessment.md) · [Troubleshooting](operations.md#diagnose-a-stalled-inspection)

Start at **Scanner** for an unplanned inspection. Open **Visits** first only when a package belongs to a scheduled stop. Both paths open the same inspection workspace.

## Capture and submit

1. Select **Choose photos** or drop the front, back and close-ups into the viewer. Use JPEG, PNG or WebP. Each inspection accepts up to 24 images, each up to 16 MiB. The vision service also checks decoded dimensions.
2. Check the order and panel labels. Keep small text in focus. Use a detail shot when glare hides a price. Review thumbnails and move between photos with the left and right arrow keys.
3. Enter the inspection location when known. **Package origin** controls country-of-origin applicability in this implementation. Choose **Unknown** if you cannot establish it. Domestic marks the category inapplicable and Imported marks it applicable. Check the evidence and applicable policy before making this choice.
4. Select **Analyze package**. With **Auto-Persist Scans** off, the app asks before uploading. Accepting the prompt still saves evidence and starts analysis. Use the native app for durable offline capture.
5. Keep the inspection ID. If processing is slow, check the existing record under **Inspections** before starting another submission.

![Scanner and evidence workspace](rounds-screens/scanner.png)

## Read the scorecard

Click a declaration to locate its source photo. Inspect the marked text at a readable zoom. If two panels disagree, inspect both observations. A missing rectangle can mean there was no usable location. Do not treat an unreadable photo as a confirmed violation.

| Result | Officer action |
| --- | --- |
| Passed | Check that the value and source agree. |
| Failed | Inspect the finding and evidence. Correct a mistaken reading with a reason. |
| Needs review | Decide whether another photograph, confirmation or a correction is needed. |
| Not applicable | Confirm that the exclusion fits the package. Excluded categories do not contribute to the score. |
| Provisional score | Resolve incomplete processing and unknown applicability. Even a displayed 100% may require review. |

For example, if a front image reads INR 100 and a detail image reads INR 110, compare the printed lines against the original package. Check that both refer to MRP. If the detail is clearer, use the supported value and record why. If neither reading is reliable, replace the photo and review again.

Use **Save declaration review** for a decision about one field. Use **Edit product** for product name, manufacturer, batch or location. **Review history** shows earlier decisions. **Save inspection** requests completion. Review remains open while the assessment is unresolved. A stale edit means a newer version exists. Keep your proposed wording, refresh and reconcile it against the new version.

## Find an inspection or a finding

- **Dashboard** summarizes server activity. Pending reviews and failed jobs deserve different follow-up. Only the phone can show work that has never reached the server.
- **Inspections** supports search, status, officer, location and date filters. Clear filters before concluding a record is missing. Confirm the officer, date and ID when the same product has appeared more than once.
- **Products** helps locate prior inspections. Read the specific inspection to see what was observed at that time.
- **Violations** filters by severity and status. Open the linked inspection and compare the finding with the photograph. When authorized, use **Update status**, select Open, Under review or Resolved, give the reason and save. A remediation status and a correction to the declaration are separate decisions.

## Export the intended revision

Open **Reports** for the current record. To export an earlier snapshot, open the inspection, choose **Report revisions**, then select the desired number under **Export revision**. Verify the ID and revision in the downloaded filename, which follows `inspection-<id>-r<revision>`.

| File | Best use | Check before sharing |
| --- | --- | --- |
| PDF | Human-readable inspection document with evidence where available | Draft or completed heading, score, legibility of the source panels and review text |
| CSV | One row per declaration or historical reading | Same revision on every row. Count distinct inspection IDs when totaling inspections. |
| JSON | Structured copy for comparison and integration | Assessment version, provisional flag and original observations. Treat the file as sensitive. |

All three formats use the chosen inspection data. The [export implementation](../src/lib/rounds/report.ts) does not score declarations again. Older records may have historical detections without a complete assessment or a recoverable image. Preserve that uncertainty. Confirm the organization's policy and statutory wording before official use.

## Manage a team on the web

1. As an administrator, open the account menu and choose **Team → Add officer**. Enter the officer's name, work email, intended role and an initial password. Use Inspector for fieldwork unless administration is needed. Share access details privately.
2. Have the officer sign in on the phone with that same account. Use the correct workspace. A connected preview can reach the real server. Use an isolated environment for training.
3. Use the officer's **Inspections** and **Visits** links to see their work. **Received scans** records server submissions. **Pending uploads** cannot include drafts still held entirely on a phone.
4. For an account change, edit the officer. Leave the optional password blank to keep the current password. A password change revokes mobile sessions. The officer needs to sign back in to resume queued work.
5. Before removing access, check for offline drafts on the device, synchronize pending inspections and reassign unfinished routes. Submitted inspections remain in team history.

## Assign and complete a route

Choose **Assign route** on an officer's card or **Visits → Create route**. Enter a name, date and inspector, then add shops in the desired order. Each stop needs its name, address and expected scan count. Supply coordinates as a pair when available. **Move earlier** changes the assigned order. Save the route and check the numbered list.

![Assigned visits with an ordered stop list](rounds-screens/visits.png)

The optional map uses saved locations. The list remains available if the style or tiles cannot load. On mobile, refresh the list while online before departure. At each shop, start the visit, choose **Scan at this stop**, and confirm receipts before choosing **Complete visit**. An expected count is a planning aid. Compare the accepted packages with actual fieldwork.

Use **Edit or reassign route** for a change. Coordinate with the previous officer before reassignment to avoid stranding unsent work. Refresh both devices and verify the remaining visits appear for the intended officer. Completed work retains its history.
