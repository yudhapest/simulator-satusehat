import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "../../e2e",
  outputDir: ".output",
  // Test yang kadang gagal dianggap bug, jadi tidak diulang.
  retries: 0,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:3199",
    viewport: { width: 1440, height: 800 },
    screenshot: "only-on-failure",
  },
  webServer: {
    command:
      "node --import tsx --import ./tests/support/env/testEnv.ts tests/support/e2e/server.ts",
    cwd: "../../..",
    url: "http://127.0.0.1:3199/health",
    reuseExistingServer: false,
  },
});
