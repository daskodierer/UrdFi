import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.URDFI_E2E_BASE_URL ?? "http://127.0.0.1:3000";
const useExternalServer = process.env.URDFI_E2E_EXTERNAL_SERVER === "1";

export default defineConfig({
  expect: {
    timeout: 5000,
  },
  fullyParallel: false,
  reporter: [["list"]],
  testDir: "./e2e",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  ...(useExternalServer
    ? {}
    : {
        webServer: {
          command: "next dev --hostname 127.0.0.1",
          reuseExistingServer: !process.env.CI,
          timeout: 120000,
          url: baseURL,
        },
      }),
  projects: [
    {
      name: "chrome",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
});
