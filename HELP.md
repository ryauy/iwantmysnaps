# Help with iwantmysnaps

[Download the app](README.md) · [Snapchat’s export instructions](https://help.snapchat.com/hc/en-us/articles/7012305371156-How-do-I-download-my-data-from-Snapchat)

## Which files do I need?

Select every ZIP from the **same request** at once. Keep them zipped, even if your computer offers to extract them. Parts can contain captions for photos in other parts. If the counts look low, click **change files** and select the full set again.

Each ZIP can be up to 5 GB. You can also open an older JSON or HTML history up to 128 MB if its download links still work. Only open exports you trust.

## Why are there more history entries than files?

Snapchat can list the same photo or video more than once. The app saves one copy per media ID, using the earliest date it can match. Extra history entries can also have a date but no matching file or download link. The number of those entries alone can’t tell you how many photos or videos are missing.

If Snapchat sent more ZIPs for that request, select them together. If you already selected every part, check those dates in Memories and, if you use it, My Eyes Only. A Snap can appear in your history even if its file isn't in the ZIPs.

When the app finds a file but can't tell which history entry goes with it, it still saves the file and leaves its date and location alone.

## Can I try a few first?

Turn on **test mode** to restore up to ten Memories. Choose an empty folder so you can check them. Start over with test mode off for the full export. If you reuse a folder, the app gives new copies different names.

## Where did my files go?

Click **show in Finder** on Mac or **show in Explorer** on Windows. To keep a separate archive, click **save ZIP**.

## Do I need to delete anything?

No. When you start over or quit the desktop app, it removes its working copies. Your original Snapchat export, saved photos, videos and ZIPs stay where you put them.

If you turned off **save to a folder** or some files couldn’t be saved there, choose **save ZIP** before you start over or quit.

## What does the app share?

Starting with v0.1.2, the Mac and Windows downloads automatically report the first time you open the app and whether a restore saved all, some or none of your files. There is no in-app switch.

Reports include Mac or Windows, the app version and a rough count of files saved (for example, 10–99). The app marks your first save once per local profile. Test mode skips restore reports. Each report has its own random receipt so retries count once.

Reports exclude photos, videos, filenames, folder paths, GPS data, Snapchat links and account details. The service receives your IP address to handle the connection and limit requests. The stats database stores the day and report, with no IP address or device ID.

If you're offline, the app can retry up to 32 unsent reports for seven days. Restoring files from your ZIPs works offline. The [local browser version](DEVELOPMENT.md) does not send usage reports.

## Why was something skipped?

- **Expired links**. Request a fresh export from Snapchat. The app cannot renew old links.
- **Missing dates or locations**. When a match is uncertain, the app keeps the photo or video without adding unverified details.
- **Missing captions**. A damaged caption can leave the original photo or video intact. Check the results before deleting any ZIPs.
- **Folder error**. Save a ZIP before quitting. Check the folder permissions and free space before trying again.

If Windows won’t open the app, check that you’re on 64-bit Windows 11 with WebView2 and .NET Framework. Allow about 410 MB for the app plus room for your export and working copies.

[Report a problem](https://github.com/ryauy/iwantmysnaps/issues). Issues are public. Keep your ZIPs, personal photos and Snapchat download links private.
