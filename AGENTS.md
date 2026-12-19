# Working in LazyRewind

Read IMPLEMENTATION_STATUS.md, PRIVACY.md, docs/architecture and docs/security first. Keep packages/core independent of browsers and UI. Author adapters and messaging under apps/extension. Keep simulated data in tests or apps/playground. Use strict TypeScript, small pure functions and Zod schemas at boundaries. Format with pnpm format.

Run pnpm install --frozen-lockfile, pnpm lint, pnpm typecheck, pnpm test, pnpm build, pnpm exec playwright install chromium and pnpm test:e2e. Test the built extension. Add regression tests and update the feature matrix with observed results. Document new trust or storage decisions before implementation.

Never capture credentials or log drafts. Refuse ambiguity. Require explicit origin approval and revalidated user confirmation. No page execution, synthetic submit, remote AI, remote plugins or telemetry. No publishing or deployment without authorization. Preserve the minimal permission model. Next verify real toolbar permission denial and reactivation, then extend the event model with tested causal undo boundaries.
