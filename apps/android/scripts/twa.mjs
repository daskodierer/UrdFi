import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const androidRoot = dirname(__dirname);

const args = process.argv.slice(2);
const result = spawnSync("bunx", ["@bubblewrap/cli", ...args], {
  cwd: androidRoot,
  stdio: "inherit",
});

process.exit(result.status ?? 1);
