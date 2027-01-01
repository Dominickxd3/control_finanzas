import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: process.env.E2E_URL ?? "http://localhost:3000",
    serviceWorkers: "block",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: { command: "pnpm dev", url: "http://localhost:3000", reuseExistingServer: true },
});
