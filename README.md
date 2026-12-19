# LazyRewind • V1 beta

**We’re all too lazy to do the same work twice.**

![LazyRewind showing a verified one-field restore on the local playground](docs/cover.png)

LazyRewind by lazy.dev saves versions of supported form fields on sites you enable. Accidentally refreshed a page? Search Time Machine, check the difference and restore one field without replacing the rest of the form. Use a checkpoint when several fields belong together.

**[Install and try it](INSTALLATION.md)** · [Test results](TEST_RESULTS.md) · [Feature status](IMPLEMENTATION_STATUS.md) · [Privacy](PRIVACY.md)

### What works here

- Undo and redo captured edits after preview. The first recorded value is the baseline. A new edit clears redo.
- Search by field, text or local date. Save named checkpoints of captured values. Automatic checkpoints protect against large deletions.
- Open Command Center with Ctrl/Cmd+K in the popup. Manage capture, retention and deletion per site. Draft records use profile-managed AES-GCM. No account, analytics or cloud AI.

### Where to be careful

Use non-sensitive drafts on trusted HTTPS pages. Local HTTP is available for localhost and 127.0.0.1. The top-level document needs visible controls with stable, unique IDs and matching metadata. Supported cases include ordinary text fields, textareas, checkboxes, named radios, single selects and explicitly marked plain-text editing regions. Sensitive-data detection can miss secrets. The same URL can share history between tabs and accounts.

No guarantee for framework-managed forms, rich editors, frames, browser pages, private windows or the last keystrokes before a crash. Sites can read or overwrite restored values. LazyRewind verifies the immediate field value, never submits a form and cannot undo a server action. Keep separate copies of important work.

### Build and test

Use Node 24, pnpm 11.25.0 and Python 3. Run from the extracted repository root.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm exec prettier --check .
pnpm test
pnpm build
pnpm build:firefox
pnpm exec playwright install chromium
pnpm test:e2e
pnpm package
pnpm package:firefox
```

Use `pnpm dev` for WXT development, `pnpm format` to format, and `pnpm playground` in a separate terminal for manual testing. Stop the playground before running Playwright. Packages appear in apps/extension/.output.

### Inside the project

[Architecture](docs/architecture/) · [Security model](docs/security/threat-model.md) · [Contribute](CONTRIBUTING.md)

TypeScript core schemas and filters live in packages/core. The WXT extension contains the DOM adapters, background process, encrypted Dexie store and React popup. The standalone playground uses fictional data. See tests for host, storage and browser checks.

MIT © lazy.dev. See [license](LICENSE) and [bundled notices](apps/extension/public/THIRD_PARTY.txt).
