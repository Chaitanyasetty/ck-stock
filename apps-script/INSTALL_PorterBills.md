# Porter v2: Apps Script step (about 3 minutes, one time)
**CK Sarath City · Stock Check · 15 Dec 2026**

The phone side (Porter tab v2) is already live on GitHub. This step switches on **bill copy storage** in Google Drive. Until it's done, everything works except attaching a bill, which shows "Bill storage is not switched on yet".

1. Open the **CK STOCK CHECK** Apps Script project.
2. **+ → Script**, name it **PorterBills**. Paste the whole of `PorterBills.gs` and save.
3. Check the file order: **Api → Ist → IstContacts → IstExtra → PorterBills**. PorterBills must be last.
4. Choose **testPorterBills** and click **Run**. Google asks for permission: **Review permissions → your account → Allow** (this is the Google Drive access). The log should show `registered ✓` and the link to the **CK Porter Bills** folder.
5. **Deploy → Manage deployments → ✎ (live-scan) → New version → Deploy.** It keeps the same link, so phones need nothing.

## Test (2 minutes)
| On the phone | You should see |
|---|---|
| Porter → Done today → tap a trip → **Attach Porter bill** → choose a screenshot | "✓ Bill attached", and the row shows **Bill ✓** |
| Google Drive → CK Porter Bills → 2026-12 | `2026-12-15 2105 · GVK One · Chaitu · Rs 186.jpg` |
| Every trip has Bill ✓ and a fare → **Make claim PDF** | "Claim PDF ready", then **Send to manager** opens the share sheet → WhatsApp |

## Undo
Delete the **PorterBills** file and deploy a new version. The bills already saved stay in Drive.
