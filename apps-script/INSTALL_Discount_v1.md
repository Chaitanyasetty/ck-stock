# EOSS discount on Stock Check: install (about 4 minutes)
**CK Sarath City · Stock Check · 18 Dec 2026**

Every scan shows the discount under the product name: **30% OFF · ~~₹7,999~~ ₹5,599**, or **FULL PRICE**.
The discount list is kept on the phone like the stock list, so scans are exactly as fast as today.
Search tab also gets **EOSS sticker list**: every style in stock that is on the list, by discount → category, with pieces.

The phone side is already live on GitHub (disc.js). Until step 1 is done, nothing changes on the phones.

## 1. Apps Script (CK STOCK CHECK project)
1. **+ → Script**, name it **Disc**. Paste `Disc.gs` and save.
2. Drag it to the **bottom** of the file list.
3. Choose **testDisc** → **Run**. The log should show `registered ✓` and `found ✓`.
4. **Deploy → Manage deployments → ✎ (live-scan) → New version → Deploy.**

## 2. The DISCOUNT tab (same Google Sheet)
- Make a new tab named exactly **DISCOUNT**. Paste the head office file as it is, header row included. Title rows above the header are fine.
- Columns are found by name: barcode / EAN, style code / article, and discount % (or MRP + offer price, then the % is worked out).
- Run **testDisc** again: it shows which columns it used and how many styles per discount. Send the log to Claude to check.
- Discount changes mid-sale: clear the tab, paste the new file. Phones update within about 2 minutes.
- To try it before the real file: run **makeSampleDiscountTab**, type 2–3 of your style codes with 30 / 40, scan them. Delete the tab after.

## 3. On the phone
Close Stock Check fully and open it again. Scan any piece.

| You see | Means |
|---|---|
| Black line **30% OFF · ₹7,999 → ₹5,599** | On sale. Sticker colour for that % |
| Grey **FULL PRICE** | Not on the list (new season) — no sticker |
| Amber **DISCOUNT VARIES** | Style searched by code, sizes have different % — scan the tag |
| No line | No DISCOUNT tab yet (normal before the sale) |

## If something goes wrong
- **Phone:** delete the 2 EOSS loader lines at the end of `ist.js` and raise `ist.js?v=` in index.html.
- **Server:** delete the **Disc** file and deploy a new version. Nothing in the sheet is written either way.
