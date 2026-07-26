import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

const appRoot = new URL("..", import.meta.url);
const appRootPath = fileURLToPath(appRoot);
const nextEnvPath = fileURLToPath(new URL("next-env.d.ts", appRoot));

// Bun writes `<name>.exe` shims on Windows and extensionless ones elsewhere.
function binPath(name) {
  const suffix = process.platform === "win32" ? ".exe" : "";

  return fileURLToPath(new URL(`node_modules/.bin/${name}${suffix}`, appRoot));
}

const next = binPath("next");
const playwright = binPath("playwright");
const nextEnvBefore = await Bun.file(nextEnvPath).text().catch(() => null);

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();

    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port =
        typeof address === "object" && address ? address.port : undefined;

      server.close(() => {
        if (port) {
          resolve(port);
        } else {
          reject(new Error("Could not choose a local E2E port."));
        }
      });
    });
  });
}

const serverPort = String(Bun.env.URDFI_E2E_PORT || (await findFreePort()));
const serverUrl = `http://127.0.0.1:${serverPort}`;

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

async function stopServer(server) {
  if (process.platform === "win32") {
    const stop = Bun.spawn(
      ["taskkill", "/PID", String(server.pid), "/T", "/F"],
      {
        stderr: "inherit",
        stdout: "inherit",
      },
    );

    await stop.exited;

    return;
  }

  server.kill();

  try {
    await server.exited;
  } catch {
    // Process may already be gone.
  }
}

const server = Bun.spawn(
  [next, "dev", "--hostname", "127.0.0.1", "--port", serverPort],
  {
  cwd: appRootPath,
  stderr: "inherit",
  stdout: "inherit",
  },
);

let exitCode = 1;

try {
  await waitForServer();

  const tests = Bun.spawn([playwright, "test"], {
    cwd: appRootPath,
    env: {
      ...Bun.env,
      URDFI_E2E_BASE_URL: serverUrl,
      URDFI_E2E_EXTERNAL_SERVER: "1",
    },
    stderr: "inherit",
    stdout: "inherit",
  });

  exitCode = await tests.exited;
} finally {
  await stopServer(server);

  if (nextEnvBefore !== null) {
    await Bun.write(nextEnvPath, nextEnvBefore);
  }
}

process.exit(exitCode);
