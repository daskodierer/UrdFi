import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../../..");
const trackedManifest = join(repoRoot, "apps/android/twa-manifest.json");
const generatedManifest = join(repoRoot, "twa-manifest.json");

const args = process.argv.slice(2);
// Bubblewrap has to run from the repo root: that is where it generates the Gradle project
// (gradlew.bat, app/) and where every later command looks for it. Paths inside
// twa-manifest.json are therefore repo-root relative too.
const result = spawnSync("bunx", ["@bubblewrap/cli", ...args], {
  cwd: repoRoot,
  stdio: "inherit",
});

// init writes twa-manifest.json next to the project it generates (the repo root) and has no
// flag to redirect it, while twa:update and twa:build read the tracked copy under
// apps/android. Move the wizard's answers there instead of discarding them.
if (args[0] === "init" && result.status === 0 && existsSync(generatedManifest)) {
  copyFileSync(generatedManifest, trackedManifest);
  rmSync(generatedManifest);
  console.log(`[twa] Moved twa-manifest.json to ${trackedManifest}`);
}

process.exit(result.status ?? 1);
