# Cellar — Wine, Sake & Liquor Journal (PWA)

A local-first iPhone-friendly Progressive Web App for tracking your wine, sake, and liquor collection. All data lives on the device. No accounts, no servers.

The bottle editor keeps manual name, style, rating, Notes, price and photo controls.
Microphone dictation, online tasting-note lookup, the bottle-text/teaching helper,
and Bought/Tasted inputs have been removed. Existing notes, purchase/tasting years
and saved corrections remain stored and included in backups.
See [VOICE.md](VOICE.md) for compatibility details.

## Features

### Wine styles

Wine has a second optional style field below the top-level type. Red, White, Rosé, Sparkling, Dessert, Fortified, Orange, and Other can be broken down into styles such as Pinot Noir, Cabernet Sauvignon, Nebbiolo / Barolo, Chardonnay, Chablis, Sauvignon Blanc, Champagne, Cava, and Prosecco. Rankings in Wine use the more specific style when present. Liquor includes Port as a type.

### Bottle pictures

Each bottle entry can include one local picture from the iPhone camera roll, camera, or screenshot. The app resizes the image in-browser to a small JPEG thumbnail and stores it in IndexedDB. Pictures move between phones via their own **Export Pictures** package (kept separate so the core JSON backup stays small). Excel export marks whether a picture exists, but does not embed the image file.


- Three sections: **Wine**, **Sake**, **Liquor**, each with its own type categories.
- Add bottles with name, type, tasting notes, price + price year, and a photo.
- Rating from 0–5 with up to two decimals (e.g. `4.75`).
- Mark a bottle as **In cellar** (untasted) — it's tracked but doesn't get a rating.
- Auto-ranking within each category by type, sorted by rating.
- Filter by type / status, search by name or note.
- A small "Notes" link in the top bar opens a free-form scratchpad (places to buy from, recommendations, gift ideas). Saved automatically; included in JSON backup and Excel export.
- **Backup**: export/import the collection as JSON, plus a separate pictures package so photos sync across when moving phones without bloating the core backup file.
- **Excel export**: `.xlsx` workbook, one sheet per category.
- Works offline once installed.

## Use it on iPhone

1. Open the GitHub Pages URL in **Safari** (must be Safari, not Chrome).
2. Tap the **Share** icon → **Add to Home Screen**.
3. Launch from the home-screen icon. It now runs full-screen and offline.

Data is stored in the browser's `localStorage` (pictures in IndexedDB) for that origin. To move to a new phone:
- On old phone → Settings (gear icon) → **Export JSON**, then **Export Pictures**, AirDrop / email both files to the new phone.
- On new phone → install the PWA → Settings → **Import JSON / Pictures**, once for each file (either order works).

## Deploy to GitHub Pages

1. Create a new GitHub repo (e.g. `cellar`).
2. Copy the contents of this folder (`cellar-pwa/`) into the repo root and push:
   ```sh
   git init
   git add .
   git commit -m "Initial cellar PWA"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
3. In the repo on GitHub: **Settings → Pages**.
   - Source: **Deploy from a branch**
   - Branch: `main` / `/ (root)` → Save.
4. After ~1 minute the site is live at `https://<your-username>.github.io/<your-repo>/`.
5. Open that URL in Safari on iPhone and **Add to Home Screen**.

## Files

| file | purpose |
| --- | --- |
| `index.html` | App shell |
| `app.js` | All app logic |
| `style.css` | Styling |
| `manifest.webmanifest` | PWA manifest |
| `sw.js` | Service worker (offline cache) |
| `icons/` | App icons (SVG + PNG sizes) |
| `.nojekyll` | Tells GitHub Pages to serve files as-is |

## Updating

After you push new code to GitHub, the easiest way to refresh the installed app on your phone is the built-in updater:

1. Open the app.
2. Tap the gear icon → **Updates** → **Update from GitHub**.
3. Confirm. The app checks its own service worker for an update, waits for any new worker to activate, and reloads with a cache-buster. The current offline shell stays available if the update check or installation fails. Other apps on the same origin are unaffected.

Your bottles, ratings, notes, and tasting history live in `localStorage`, which the updater never touches. Only the app shell (HTML / JS / CSS / icons / xlsx library) is refreshed.

The app also auto-checks for updates each time you open it. If a new version is detected, a small "New version available" toast appears in the corner; tap **Update from GitHub** to apply it.

If you'd rather skip the in-app updater, you can also long-press the app on iPhone → **Remove App** → re-add from Safari. Your data will be lost that way unless you exported a backup first.

When deploying a new version, also bump the cache name in `sw.js` (e.g. `cellar-v2` → `cellar-v3`) so users who never tap the update button still pick up the change automatically on next launch.

## Notes

- The Excel export uses [SheetJS](https://github.com/SheetJS/sheetjs) loaded from a CDN. It is cached on first online launch so subsequent offline launches still let you export.
- All your data is in your browser; clearing site data on Safari erases your collection. Export a backup periodically.

## Version 2.0 recovery

Version 2.0 rewrites the app controller and preserves the existing `cellar.bottles.v1`, `cellar.notes.v1`, and related local-storage keys. After deploying all files, open the GitHub Pages URL once in Safari with `?fix=2.0.0` appended. This bypasses the broken older service-worker cache without deleting local data. Do not remove the Home Screen app or clear website data before exporting a JSON backup.


## Version 2.0.1 photo reliability fix

Bottle pictures are now converted to compact local JPEG thumbnails before saving. This is more reliable on iPhone Safari/PWA than saving large camera images or WebP data in local storage. Existing entries and existing photos are preserved.

After deploying, open your app once with `?fix=2.0.1` at the end of the GitHub Pages URL, then use **Update from GitHub** if needed.


## Version 2.0.2 URI-too-long photo fix

Bottle photo data is no longer stored in a hidden form field. This prevents iPhone Safari from accidentally trying to submit a large image through the page URL, which caused the `URI too long` error. Photos are still stored locally with each bottle after Save.

After deploying, open your app once with `?fix=2.0.2` at the end of the GitHub Pages URL.


## Version 2.1.0 photo storage rebuild

Bottle pictures now save in IndexedDB, the browser database designed for larger local data, instead of inside normal bottle records/localStorage. This should be much more reliable on iPhone Safari/PWA. JSON backup still includes pictures by reading them from the photo database during export.

After deploying, open with `?fix=2.1.0`.


## Version 2.1.1 Save button fix

Found the actual cause of "picture doesn't save": the **Save** button itself was silently broken for every bottle, with or without a picture. The form's Save submit was being routed through a check on `document` that compared `event.target.id` to `'entryForm'` — but the form also has a hidden field named `id`, and named form fields shadow same-named properties on the `<form>` element in the browser. So `event.target.id` was returning that hidden `<input>` element instead of the string `"entryForm"`, the comparison was always false, and `saveEntry()` never ran. Tapping Save did nothing: no error, no toast, nothing written to storage. The three previous photo fixes (2.0.1, 2.0.2, 2.1.0) all targeted how photos were stored and never hit this, because it affected saving in general, not photos specifically.

Fixed by attaching the submit listener directly to the form instead of relying on the shadowed `id` check.

After deploying, use **Update from GitHub** (gear icon → Updates), or open with `?fix=2.1.1` once if the updater itself seems unresponsive.


## Version 2.2.0 pictures you can actually see

- **Thumbnails in the list.** Bottles with a picture now show a small photo on their card instead of a text badge. Thumbnails load in the background after the list renders (with an in-memory cache), so the app opens just as fast.
- **Tap to view full screen.** Tap a thumbnail in the list, or the preview inside a bottle's edit sheet, to see the picture full screen. Tap anywhere to close.
- **Take photo / Choose from library.** Two separate buttons: one opens the camera directly, the other picks from the photo library.
- **No more orphaned pictures.** Deleting a bottle now also deletes its picture from the photo database.
- **Silent failures surface.** Unhandled async errors now show the standard error toast instead of failing invisibly.

After deploying, use **Update from GitHub** (gear icon → Updates).


## Version 2.3.0 photos sync in a separate package

Moving phones now transfers pictures reliably, in their own file:

- **Export JSON** now exports bottles and notes only — a small file that's quick to AirDrop or email, no matter how many pictures you have.
- **Export Pictures** creates a separate `cellar-photos-*.json` package containing every bottle picture, keyed to its bottle.
- **Import JSON / Pictures** is one button: it detects which file you gave it. Import both files (either order) on the new phone and photos reattach to their bottles automatically.
- Older combined backups (v3 and earlier, with pictures embedded) still import exactly as before.

After deploying, use **Update from GitHub** (gear icon → Updates).

## Version 2.4.0 — Want to try

Select **Want to try** when adding or editing a bottle. These bottles appear last within their type / wine-style group (for example, Champagne) in either rating order, without a rating or tasting rank. Other sort modes retain their flat list and put wanted bottles last. Use the status filter to view only wanted bottles.

**Want to try** and **In cellar** are mutually exclusive. Clear the option when tasting the bottle to enter a rating and year drank. The status persists across reloads and JSON backup/import, and is included in Excel exports.

After updating, use **Settings → Update from GitHub**.


## Wine lists from chat (2.7)

Upload a list in chat and ask the assistant to format it and send it to this wine app. The assistant workflow is in [ENTRY_HOOK.md](ENTRY_HOOK.md); `scripts/create-delivery.mjs` prepares encrypted batches. There is no plaintext list in GitHub.

On your receiving phone, open **Settings → Wine lists from chat → Connect this device** once. Create a fine-grained GitHub token for **asre1212/wine only**, with **Contents: Read and write**, and paste it into the app (not chat). The app keeps the token and private key locally and publishes only its public key. Then **Check deliveries → Review batch**, edit fields if needed, mark reviewed, and **Accept & save locally**. Source links and two-line tasting notes can accompany the draft. The existing paste-list batch feature remains available without connecting GitHub.

Acceptance saves bottles plus a durable receipt in one localStorage write before deleting the matching GitHub inbox file. If saving fails, nothing is deleted. If deletion fails, checking deliveries retries cleanup without importing again. Closing a review leaves both your collection and the queued delivery untouched. Duplicate names are flagged for review; matching existing IDs never overwrite bottles. Receipt history is included in bottle backups; the GitHub token and receiving private key are excluded.

Only one receiving browser/device is paired at a time. Moving phones requires reconnecting and resending pending batches to the new public key; restore a regular backup for bottles already accepted. Checking occurs when the app opens, returns to the foreground, comes online, or you press Check deliveries. It does not require or promise background activity while closed.

Deleting a GitHub file does **not** erase Git history. Historical encrypted envelopes may remain, but readable bottle data and the decrypting key stay on the receiving device. Keep regular local backups. The assistant cannot read your local collection.

Verification: `npm ci && npm test` (Node 20+). Delivery tests cover real encryption, draft-only review, atomic local-save failure, receipt retry, duplicate suppression, exact-SHA deletion, source preservation, and legacy collection/backup compatibility.

## Auto Backup

Open **Auto Backup** in settings or notebook tools and choose a writable external folder on a supported browser. It keeps up to two distinct saved versions of bottles, tasting and notebook notes, explicitly taught voice corrections, delivery receipts and attached photos still on this device; never recordings or transcripts. Restore only after reviewing the confirmation. Picked Auto Backup files are verified before restoration; a file that fails verification leaves local data unchanged. Existing manual backup options are unchanged.

Automatic backup files are written only to the selected folder; the web app stores the folder permission, not copies. iPhone Safari and Home Screen web apps cannot write automatically to a chosen Files folder. Use the regular manual export and **Save to Files** instead. Keep your exported files private.

## Manual updater regression checks

Run `npm ci --ignore-scripts && npm test` for the existing application suite and updater state regressions.

The additional browser check serves two isolated apps on localhost with synthetic data. It checks a 390×844 viewport, offline reloads, a failed worker update, successful shell replacement, sibling registration/cache isolation, and note persistence. Install the optional test runner with `npm install --no-save --package-lock=false --ignore-scripts playwright@1.58.2`, then `npx playwright install chromium` and run `node tests/pwa-update-isolation.cjs`. Set `CHROMIUM_PATH` to use an existing Chromium executable; `PLAYWRIGHT_MODULE` can point to an existing Playwright module. No production service or user collection is used.

With the same optional browser setup, `node tests/pwa-backup-compatibility.cjs` checks offline automatic-backup file restoration without folder setup, native and legacy imports, and separate picture export/import using synthetic data. The updater browser check also covers a failed core-asset installation retaining the prior offline shell.

`node tests/pwa-save-recovery.cjs` uses the same optional browser setup to check ordinary offline photo edits under simulated collection/photo-storage failures. Saved bottles and pictures remain intact, drafts can be retried, shared photo references survive, and blank manual names are rejected. Legacy unnamed imports keep their existing “Untitled” fallback.

`node tests/pwa-import-recovery.cjs` checks native/legacy imports and automatic recovery with synthetic primary storage failures. Inline photos are staged until the bottle write succeeds; separate picture replacements use one atomic photo transaction. The check covers picture-first imports, saved receipts, rollback and retry without changing backup formats.

`node tests/pwa-import-status.cjs` checks full legacy/current backup fixtures, notes/correction partial-failure messages, timestamp-only failures and manual recovery when automatic-folder metadata is unavailable. The import status identifies optional fields that could not be restored; keep that backup and retry after freeing storage.

`npm test` also covers synthetic external-writer interruptions and navigation fallback failures. `node tests/pwa-import-concurrency.cjs` checks overlapping imports and newer notes/corrections; `node tests/pwa-keyboard.cjs` checks modal keyboard boundaries and focus return. Native imports detect a changed collection before their final write and ask for retry; optional newer notes/corrections are kept. Native upserts merge the validated current stored collection, including rows saved by another tab before import; unreadable existing collections are refused without writes. This is optimistic conflict detection, not a multi-store transaction or cross-tab atomicity guarantee.

`WINE_PRIOR_COMMIT=f61182c67de0840b5bbf0e56117a15b096ca691f node tests/pwa-release-matrix.cjs` uses the same optional browser setup for a real prior-code-to-current worker transition at 320/390px. It reads only an explicit named shell-asset list with `git show` at that complete commit, never a key file or repository inventory. It requires different real app/cache versions and checks populated records, photos, receipts, notes, corrections, offline/error startup and current/legacy/automatic recovery. Both the current checkout and exact prior Git objects must be available; no source/version substitutions, archive or working-tree source swap is used. A local proxy refuses external forwarding.

`node tests/pwa-entry-concurrency.cjs` checks an ordinary photo save interrupted by another tab's native import, staged-photo cleanup, draft retention and retry. `node tests/pwa-notes-restore.cjs` checks that pending scratchpad saves cannot overwrite successful native/automatic recovery. `timeout 120s node tests/pwa-flow-matrix.cjs` checks primary controls at 280/320/390px with normal and controlled double CSS text sizes; this fixture does not simulate OS text settings or browser zoom. Use the same optional browser environment above.

`node tests/pwa-editor-pictures.cjs` checks changed same-ID editor cancellation and explicit replacement, deletion and legacy timestamp defaults; add `--pictures` for stale-tab and transaction-time legacy picture links plus explicit-ID recovery with an unreadable collection, or `--delete` for unrelated concurrent rows/shared photos and unreadable-data refusal. A form only asks about replacement when its displayed bottle details changed or were deleted while open. Pictures retain their own format and replacement behavior.

`node tests/pwa-export-preview.cjs` checks fresh native exports, receipts/notes/corrections and an independent native-plus-Pictures recovery roundtrip. Use `--pictures` for last-loaded photo recovery when storage is unreadable, `--photo` for delayed saved-image reads versus picked/removed drafts, `--missing` for partial photo-read failures, or `--excel`/`--excel-failure` for the local mocked spreadsheet writer interface. The spreadsheet fixture does not verify real XLSX binary encoding or CDN loading. Exports do not write collection storage; unreadable native/spreadsheet exports stop, while Pictures may recover known loaded images with an explicit warning.

`node tests/pwa-photo-ordering.cjs` checks actual local photo decoding with bounded held completion callbacks; modes `--latest`, `--gate`, `--remove`, `--switch` and `--error` cover pending picks versus later choices, saved removal, switched editors and current/stale decode failures. The surviving choice is verified through Save and Export Pictures, with the other bottle/photo unchanged. Use the same optional browser setup above.

### Responsive screens

Cellar adapts to available CSS width and height, with no device detection. Compact
phones keep a single collection column; expanded screens use two columns when
there is room, wider editor sheets and paired form fields. Wide screens put search
beside the filters. Short landscape windows keep sheets scrollable, and safe-area
padding protects controls at all four edges. The PWA allows either orientation.
Drafts and browsing filters stay in place across resizing. The visible-viewport
API, when available, sizes sheets around browser chrome and on-screen keyboards;
pinch zoom remains controlled by the browser.

Optional browser regression: run `node tests/pwa-responsive.cjs` with the same
Playwright/Chromium setup described above. `CELLAR_SCREENSHOTS=/path/to/output`
exports synthetic outer, inner portrait and inner landscape previews. Tests cover
320–1024px widths, short heights, simulated safe areas, 200% text, touch scrolling,
keyboard viewport changes, unsaved drafts, filters and offline reloads.
The 466×678 / 626×890 previews assume DPR 3 from published physical resolutions;
they are approximations, not verified iPhone Duo Safari CSS viewports. Real-device
fold transitions, iOS keyboard and Home Screen behavior still need device testing.

When the selected bottle has a photo and the editor has at least 32rem of usable
width, its uncropped photo appears in a larger left column with fields on the
right. Narrow screens, enlarged text and bottles without photos keep the regular
form. The layout uses a progressive container query; existing photo storage,
replacement/removal and full-screen viewing remain unchanged.

Expanded collection grids reserve empty column tracks: a single bottle or partially
filled subgroup keeps the same card width as a full subgroup at that screen size.
Wide-screen color/style headings are more compact; phone headings are unchanged.
Run `node tests/pwa-card-tracks.cjs` with the optional Playwright setup to compare
1-, 2- and 7-bottle groups across categories, safe areas and enlarged text.

### Read a bottle, then edit explicitly

Select a saved bottle to open its read-only detail card. The saved title, rating,
notes and available fields are readable text; the image stays uncropped and moves
to the left when there is room. Opening details focuses a heading, not a text
input. Use the pencil at the top to enter editing and focus Name in the same tap
handler. Creating a bottle still opens the editor directly. Save returns to the
updated detail card; Cancel/Close/Escape returns to saved details, asking before
discarding changed fields or a photo draft. Existing concurrent-save safeguards
remain in place. Real iPhone keyboard presentation still requires device testing.

`node tests/pwa-details.cjs` checks reading/editing focus, safe text and source
links, photo/no-photo layouts, save/cancel/add flows and offline reopening with
synthetic data. Existing browser editor checks now use the pencil explicitly.

### Private named-photo parts

Settings → Import JSON / Pictures also accepts `{app:"cellar", kind:"named-photos",
version:1, photos:[{category:"wine", name:"Synthetic producer 2020", image:"data:image/jpeg;base64,..."}]}`.
Each part is independent. Matches require the same category and complete name,
including vintage and producer; only case, accents and punctuation are normalized.
No fuzzy matching or bottle creation occurs. Ambiguous/duplicate names and bottles
with any existing photo reference are skipped. A result lists skipped identities.
Repeated imports keep existing photos. Staged images roll back on storage failure
or concurrent collection changes, and all non-photo fields/receipts are retained.
Photo matching and attachment stay on the device; no pack content is sent to GitHub.
