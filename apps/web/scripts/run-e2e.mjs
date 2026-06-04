import { fileURLToPath } from "node:url";

const appRoot = new URL("..", import.meta.url);
const appRootPath = fileURLToPath(appRoot);
const next = fileURLToPath(new URL("node_modules/.bin/next.exe", appRoot));
const playwright = fileURLToPath(
  new URL("node_modules/.bin/playwright.exe", appRoot),
);
const serverUrl = "http://127.0.0.1:3000";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(serverUrl);

      if (response.ok) {
        return;
      }
    } catch {
      // Server not ready yet.
    }

    await sleep(1000);
  }

  throw new Error(`Timed out waiting for ${serverUrl}.`);
}

const server = Bun.spawn([next, "dev", "--hostname", "127.0.0.1"], {
  cwd: appRootPath,
  stderr: "inherit",
  stdout: "inherit",
});

let exitCode = 1;

try {
  await waitForServer();

  const tests = Bun.spawn([playwright, "test"], {
    cwd: appRootPath,
    env: {
      ...Bun.env,
      URDFI_E2E_EXTERNAL_SERVER: "1",
    },
    stderr: "inherit",
    stdout: "inherit",
  });

  exitCode = await tests.exited;
} finally {
  server.kill();

  try {
    await server.exited;
  } catch {
    // Process may already be gone on Windows.
  }
}

process.exit(exitCode);
