import { defineConfig, devices } from "@playwright/test";

const useExternalServer = process.env.URDFI_E2E_EXTERNAL_SERVER === "1";

export default defineConfig({
  expect: {
    timeout: 5000,
  },
  fullyParallel: false,
  reporter: [["list"]],
  testDir: "./e2e",
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
  },
  ...(useExternalServer
    ? {}
    : {
        webServer: {
          command: "next dev --hostname 127.0.0.1",
          reuseExistingServer: !process.env.CI,
          timeout: 120000,
          url: "http://127.0.0.1:3000",
        },
      }),
  projects: [
    {
      name: "chrome",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
});
