# Try V1 in a fresh desktop profile

This is a developer beta. Use a separate profile from earlier prototypes. No upgrade path from experimental builds has been tested.

1. Extract the browser-specific ZIP. If building from source, use the chrome-mv3 or firefox-mv3 directory inside apps/extension/.output.
2. **Chrome for Testing** — open chrome://extensions, enable Developer mode, click Load unpacked and choose the folder containing manifest.json. Pin LazyRewind.
3. **Firefox** — open about:debugging#/runtime/this-firefox, select Load Temporary Add-on and choose manifest.json. This unsigned temporary add-on is removed when Firefox exits. Permanent distribution requires signing.
4. For the local demo, extract the source ZIP and run `python3 -m http.server 4173 --bind 127.0.0.1 --directory apps/playground` from its root. Open http://127.0.0.1:4173/ in the same profile.
5. Open LazyRewind, choose Enable capture and approve access to the test site. Type fictional text in the cover letter, move focus away and confirm the version appears in History. Reload, open LazyRewind, pick the version and review the proposed change. Choose Restore field and check both the verified status and the page.
6. Try a second edit and preview Undo. Checkpoints saves recorded values only. Use Tools to change retention. Pause capture stops future recording. Expand Privacy & storage to erase saved drafts. Revoke site permission in the browser separately.

Suggested shortcuts are Alt+Shift+L for the popup, Alt+Shift+Z for undo preview and Alt+Shift+Y for redo preview. Check chrome://extensions/shortcuts or Firefox's Manage Extension Shortcuts for conflicts. If access is missing, reopen the popup on the original URL and check site permissions. A changed field may be refused for safety.
