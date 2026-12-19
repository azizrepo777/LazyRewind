# Local data

Capture starts off. The action uses activeTab to identify the current site. Scripting and a requested host grant allow capture after refresh. Chrome grants host patterns across ports. The separate IndexedDB allowlist requires an exact origin. Incognito is disabled. The storage permission carries a random policy-change signal. Alarms schedule hourly cleanup.

The profile holds origins, SHA-256 page digests, and last-write times in plaintext. Field IDs, metadata fingerprints, edit text, order and individual timestamps are encrypted using per-origin AES-GCM keys in the same profile. Profile access can expose all drafts. Digests can be guessed. No telemetry, external AI, account, export, sync or application server. A website can observe text placed in its fields.

Use only non-sensitive test drafts. Filters are fallible. Avoid shared accounts, private sites, passwords, health, financial or login information. Pause stops saving. **Privacy & storage** can delete one origin or all history and disable saving. Separately revoke site access in browser extension settings. Deletion does not guarantee forensic erasure or removal from profile backups.

Versions expire after one, three or seven days (selected in Tools) on read and during hourly cleanup while the browser runs. Up to 100 revisions per exact URL, 20 page records per profile, 16,000 UTF-16 units per draft. A full page budget blocks new pages. Passphrase locking remains planned. See [key management](docs/decisions/002-storage.md). See the [threat model](docs/security/threat-model.md).
