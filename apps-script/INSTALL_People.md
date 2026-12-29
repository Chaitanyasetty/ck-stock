# Manage, one-on-ones and certificates: set up the private Sheet (once, about 10 minutes, on the Mac)

Use your own Google account. Do not share this Sheet with anyone, the store's account included.

1. Open **sheets.new**. Name the Sheet **CK People**.
2. **Extensions, Apps Script.** Delete what is there, paste all of `People.gs`, and Save.
3. Choose **setupPeople** at the top, then **Run**. Allow access. Google may say the app isn't verified, because it is your own script: Advanced, then Go to the project.
4. Go back to the Sheet. It asks for a code: choose **6 to 8 digits**, not the store PIN and not your Stock Check code. Don't write the code in a chat.
5. In Apps Script: **Deploy, New deployment, Web app.** Execute as: **Me**. Who has access: **Anyone**. Deploy, and copy the **Web app link** (it ends with /exec). "Anyone" only means the page can reach it; nothing opens without your code.
6. Open https://chaitanyasetty.github.io/ck-stock/os.html, then **More, Manage**. Paste the link, then type the code. Do this once on the phone and once on the Mac.
7. Open **Sales** once, so the staff numbers of the last closing are saved.

**Every month:** open One-on-ones once after the closing of the last day, before the first closing of the new month. That keeps the full month's numbers.

**To change the code:** run setupPeople again.
**To undo:** Deploy, Manage deployments, Archive. The Sheet and its notes stay.
**If a phone is lost:** change the code. It closes every open page.
