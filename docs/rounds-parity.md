# Release acceptance checklist

[Setup and test commands](rounds-setup.md#checks) · [Operations](operations.md) · [Mobile checks](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/rounds.md)

Use a disposable workspace and synthetic photos. Record the three commits, platform, runtime, test account role and whether inference was live or mocked. These are acceptance scenarios. A passing build alone does not verify hardware or provider behavior.

## Officer workflow

| Check | Expected result |
| --- | --- |
| [Sign-in](../src/app/login/page.tsx) | Wrong passwords fail. Correct credentials open the assigned workspace. Sign-out removes access. |
| [Dashboard](rounds-screens/dashboard.png) | Empty data yields meaningful empty states. Counts and reviewed compliance reflect server records. |
| [Scanner](rounds-screens/scanner.png) | Launch directly. Add, reorder, navigate, zoom, replace and remove photos. Confirm keyboard focus and panel-specific highlights. |
| [Scorecard](rounds-screens/scorecard.png) | Nine fields remain visible. Duplicate prices retain sources, conflicts need review, and missing evidence has no invented rectangle. |
| [History](rounds-screens/history.png) | Search by product and officer, filter, paginate, reopen an older revision and view retained evidence. |
| Products and violations | Match product values and rule details to the source inspection. Check status changes and remediation. |
| [Reports](rounds-screens/reports.png) | Compare ID, revision, product, score and declaration values across exports. Check the provisional flag in JSON and the draft or provisional label in PDF. |
| [Visits](rounds-screens/visits.png) | Compare list order and numbered pins with coordinates. With tiles unavailable, the ordered list and standalone scanner still work. |
| Team and settings | Create, edit and reassign a test officer. Verify preferences, profile, password change and role enforcement. |
| [Small screen](rounds-screens/scanner-mobile.png) | Check widths 320, 390, 768, 1024, 1280 and 1440. Test the command palette, keyboard navigation, dialogs and long labels. |

## Failure and recovery

- Interrupt a transfer before commit. Resume the original operation. Drop the commit reply and confirm only one receipt exists.
- Test a small JPEG and a PNG over 4 MiB. Download both through the application API and compare SHA-256 digests.
- Fail a second panel, retry it and check the first panel and earlier report remain available.
- Test a stale correction from another window. The server should reject the stale revision with 409.
- As a second inspector, open another officer's submitted report. Verify edit and delete are denied. Confirm only owners or administrators can change records.
- Test offline capture, process restart, session expiry and reconnect on a device. Confirm the same account resumes the draft. Check the server for duplicate receipts.
- If using an isolated demo, verify its account cannot open real records.

## Verification record

The December 2026 Vercel migration checks used generated package labels through the mobile API. A JPEG and a 5,289,702-byte PNG each returned nine readings after retry. The saved correction matched report revision 3 and stale edits returned 409. The two final runs took about 70 seconds each from commit to completion. Latency varies with provider availability and retries. The [Android device test](https://github.com/AllikaSaiHarsha/legal-metrology-app/blob/main/docs/rounds.md#android-offline-verification) used a separate environment.

Historical comparison points are web `ec75715` on `features`, Android `beabc7c` and FastAPI `1a1c716`. Current development starts from `main`.
