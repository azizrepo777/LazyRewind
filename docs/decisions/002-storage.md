# 002 · Profile-managed encryption

Protect draft values and field records against isolated disclosure of page records. Store an automatically generated non-extractable AES-256-GCM key per origin in IndexedDB. The same Chrome profile can use the key, so this provides no protection against a profile compromise, privileged extensions with equivalent access, OS access or malicious updates. No passphrase, escrow, unlock UX or key backup.

Generate a fresh random 96-bit IV for every write. Bind format, origin and exact page digest as associated data. Keep page digest, origin, last-write time and enablement visible for indexing. Retain keys on pause. Deleting site data removes its key in the same transaction. Re-enabling generates a new key. This destructive rotation is currently the only rotation mechanism. Losing a key prevents recovery. Browser-managed remnants and backups may survive deletion.

Upgrade version 1 rows in a Dexie transaction. Abort on invalid data or failed encryption. Keep crypto promises inside Dexie.waitFor so a worker interruption cannot commit a partial change. Rewrite one bounded encrypted page per edit group. Measure the cost before expanding the retention cap.
