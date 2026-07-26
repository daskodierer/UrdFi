import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const androidRoot = join(repoRoot, "apps/android");
const twaManifestPath = join(androidRoot, "twa-manifest.json");
const assetLinksPath = join(
  repoRoot,
  "apps/web/public/.well-known/assetlinks.json",
);
const twaManifest = JSON.parse(readFileSync(twaManifestPath, "utf8"));
// twa-manifest.json stores signingKey.path repo-root relative, because
// Bubblewrap runs with cwd = repoRoot and hands the value straight to
// jarsigner. Resolve it the same way here.
const keystorePath = resolve(repoRoot, twaManifest.signingKey.path);
const alias = twaManifest.signingKey.alias;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function keytoolCandidates() {
  const executable = process.platform === "win32" ? "keytool.exe" : "keytool";

  return [
    process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", executable) : null,
    process.platform === "win32"
      ? "C:\\Program Files\\Android\\Android Studio1\\jbr\\bin\\keytool.exe"
      : null,
    process.platform === "win32"
      ? "C:\\Program Files\\Android\\Android Studio\\jbr\\bin\\keytool.exe"
      : null,
    "keytool",
  ].filter(Boolean);
}

function runKeytool(candidate, password) {
  return spawnSync(
    candidate,
    ["-list", "-v", "-keystore", keystorePath, "-alias", alias, "-storepass", password],
    {
      encoding: "utf8",
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
}

if (!existsSync(keystorePath)) {
  fail(`Missing release keystore: ${keystorePath}`);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });

function askPassword() {
  return new Promise((resolve) => {
    rl.question("Keystore password: ", (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

const keystorePassword = await askPassword();

if (!keystorePassword) {
  fail("Keystore password is required.");
}

let keytoolResult = null;

for (const candidate of keytoolCandidates()) {
  if (candidate !== "keytool" && !existsSync(candidate)) {
    continue;
  }

  const result = runKeytool(candidate, keystorePassword);

  if (result.status === 0) {
    keytoolResult = result;
    break;
  }
}

if (!keytoolResult) {
  fail("Could not read the release keystore with keytool.");
}

const output = `${keytoolResult.stdout ?? ""}${keytoolResult.stderr ?? ""}`;
const fingerprint = output.match(/SHA256:\s*([A-F0-9:]{95})/i)?.[1];

if (!fingerprint) {
  fail("Could not find SHA256 fingerprint in keytool output.");
}

const assetLinks = [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: twaManifest.packageId,
      sha256_cert_fingerprints: [fingerprint.toUpperCase()],
    },
  },
];

writeFileSync(assetLinksPath, `${JSON.stringify(assetLinks, null, 2)}\n`);
console.log(`Updated ${assetLinksPath}`);
console.log(`SHA256 ${fingerprint.toUpperCase()}`);
