# Removed entry helpers and data compatibility

The shared Add/Edit Bottle editor no longer includes microphone dictation,
online tasting-note lookup, Bottle text & teaching, or Bought/Tasted date inputs.
Type directly into Name and Notes, and use the remaining style, rating, price,
price year and photo controls as before.

Previously stored purchase/tasting years remain unchanged when a bottle is edited,
including when its cellar/want-to-try status changes. New manual entries leave
those years unset. Imported years remain supported in backups, lists and sorting.
Saved name corrections remain in local storage and JSON/automatic backups; the
parser and memory compatibility modules remain loaded to validate legacy backups.
Previously saved notes and their source links remain available.

Run `npm test` for editor, correction compatibility, backup and data integrity checks.
