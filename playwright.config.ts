import { defineConfig } from "@playwright/test";
export default defineConfig({
  workers: 2,
  use: { actionTimeout: 12000 },
  testMatch: "**/*.spec.ts",
  webServer: { command: "pnpm playground", port: 4173 },
  timeout: 90000,
});
