import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const PLACEHOLDER_FINGERPRINT =
  "00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00:00";
const SHA256_FINGERPRINT_PATTERN =
  /^[A-F0-9]{2}(?::[A-F0-9]{2}){31}$/i;
const REQUIRED_BUILD_TOOLS_VERSION = "34.0.0";
const GENERATED_ANDROID_BUILD_GRADLE = join(repoRoot, "app/build.gradle");
// Bubblewrap signs Gradle's release bundle into a separate file at the repo root. The
// generated app/build.gradle has no release signingConfig, so everything Gradle leaves under
// app/build/outputs is unsigned by definition.
const SIGNED_BUNDLE = join(repoRoot, "app-release-bundle.aab");
const GRADLE_BUNDLE_OUTPUTS = join(repoRoot, "app/build/outputs");

const results = [];

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(repoRoot, relativePath), "utf8"));
}

function record(status, label, detail = "") {
  results.push({ detail, label, status });
}

function ok(label, detail) {
  record("ok", label, detail);
}

function warn(label, detail) {
  record("warn", label, detail);
}

function fail(label, detail) {
  record("fail", label, detail);
}

function run(command, args) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
  });

  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim(),
    spawned: !result.error,
  };
}

function javaMajorVersion(output) {
  const match = output.match(/version "(\d+)(?:\.(\d+))?/i);

  if (!match) {
    return null;
  }

  const first = Number(match[1]);

  if (first === 1) {
    return Number(match[2]);
  }

  return first;
}

function firstEnvValue(names) {
  for (const name of names) {
    const value = process.env[name];

    if (value) {
      return `${name}=${value}`;
    }
  }

  return null;
}

function localAppDataPath(...parts) {
  const base = process.env.LOCALAPPDATA;

  return base ? join(base, ...parts) : null;
}

function firstExistingPath(paths) {
  return paths.filter(Boolean).find((path) => existsSync(path)) ?? null;
}

function javaCandidates() {
  const executable = process.platform === "win32" ? "java.exe" : "java";

  return [
    process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", executable) : null,
    process.platform === "win32"
      ? "C:\\Program Files\\Android\\Android Studio\\jbr\\bin\\java.exe"
      : null,
    process.platform === "win32"
      ? "C:\\Program Files\\Android\\Android Studio1\\jbr\\bin\\java.exe"
      : null,
    "java",
  ].filter(Boolean);
}

function findJava() {
  const attempts = [];

  for (const candidate of javaCandidates()) {
    if (candidate !== "java" && !existsSync(candidate)) {
      continue;
    }

    const result = run(candidate, ["-version"]);
    const major = result.ok ? javaMajorVersion(result.output) : null;

    attempts.push({ candidate, major, result });

    if (major && major >= 17) {
      return { candidate, major, result };
    }
  }

  return attempts.find((attempt) => attempt.result.ok) ?? null;
}

function sdkCandidates() {
  return [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    localAppDataPath("Android", "Sdk"),
    process.platform === "win32" ? "C:\\Android\\Sdk" : null,
  ].filter(Boolean);
}

function findAndroidSdk() {
  const sdkRoot = firstExistingPath(sdkCandidates());

  if (!sdkRoot) {
    return null;
  }

  const sdkManager = firstExistingPath([
    join(sdkRoot, "cmdline-tools", "latest", "bin", "sdkmanager.bat"),
    join(sdkRoot, "cmdline-tools", "latest", "bin", "sdkmanager"),
    join(sdkRoot, "tools", "bin", "sdkmanager.bat"),
    join(sdkRoot, "tools", "bin", "sdkmanager"),
  ]);

  return { sdkManager, sdkRoot };
}

function findAabFiles(root) {
  if (!existsSync(root)) {
    return [];
  }

  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".aab"))
    .map((entry) => join(entry.parentPath, entry.name));
}

function jarsignerCandidates() {
  const executable = process.platform === "win32" ? "jarsigner.exe" : "jarsigner";

  return [
    process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", executable) : null,
    process.platform === "win32"
      ? `C:\\Program Files\\Android\\Android Studio1\\jbr\\bin\\${executable}`
      : null,
    process.platform === "win32"
      ? `C:\\Program Files\\Android\\Android Studio\\jbr\\bin\\${executable}`
      : null,
  ];
}

// JAVA_HOME can point at a JRE, which ships no jarsigner, so probe it like every other
// candidate instead of trusting it and reporting a signed bundle as unsigned.
function findJarsigner() {
  const executable = process.platform === "win32" ? "jarsigner.exe" : "jarsigner";

  return firstExistingPath(jarsignerCandidates()) ?? executable;
}

function verifyAabSignature(aabPath) {
  const jarsigner = findJarsigner();
  const result = run(jarsigner, ["-verify", "-certs", aabPath]);

  if (!result.spawned) {
    return { available: false, output: `could not run ${jarsigner}`, signed: false };
  }

  return {
    available: true,
    output: result.output,
    signed: result.ok && !/jar is unsigned/i.test(result.output),
  };
}

function inspectSignedBundle() {
  if (!existsSync(SIGNED_BUNDLE)) {
    return { available: true, exists: false, output: "", signed: false };
  }

  return { ...verifyAabSignature(SIGNED_BUNDLE), exists: true };
}

function readGeneratedCompileSdkVersion() {
  if (!existsSync(GENERATED_ANDROID_BUILD_GRADLE)) {
    return null;
  }

  const buildGradle = readFileSync(GENERATED_ANDROID_BUILD_GRADLE, "utf8");
  const match = buildGradle.match(/compileSdkVersion\s+(\d+)/);

  return match ? match[1] : null;
}

const twaManifest = readJson("apps/android/twa-manifest.json");
const webManifest = readJson("apps/web/public/manifest.webmanifest");
const assetLinks = readJson("apps/web/public/.well-known/assetlinks.json");
const gradleAabFiles = findAabFiles(GRADLE_BUNDLE_OUTPUTS);
const signedBundle = inspectSignedBundle();

if (twaManifest.packageId) {
  ok("TWA package id", twaManifest.packageId);
} else {
  fail("TWA package id", "apps/android/twa-manifest.json is missing packageId.");
}

const expectedHost = "urdfi.pages.dev";

if (twaManifest.host === expectedHost) {
  ok("TWA host", twaManifest.host);
} else {
  fail("TWA host", `Expected ${expectedHost}; found ${twaManifest.host ?? "none"}.`);
}

const iconPurposes = new Map(
  (webManifest.icons ?? []).map((icon) => [`${icon.sizes}:${icon.purpose}`, icon]),
);

if (iconPurposes.has("192x192:any")) {
  ok("PWA 192 icon", "manifest.webmanifest includes a 192x192 any icon.");
} else {
  fail("PWA 192 icon", "manifest.webmanifest must include a 192x192 any icon.");
}

if (iconPurposes.has("512x512:any")) {
  ok("PWA 512 icon", "manifest.webmanifest includes a 512x512 any icon.");
} else {
  fail("PWA 512 icon", "manifest.webmanifest must include a 512x512 any icon.");
}

if (iconPurposes.has("512x512:maskable")) {
  ok("PWA maskable icon", "manifest.webmanifest includes a 512x512 maskable icon.");
} else {
  fail("PWA maskable icon", "manifest.webmanifest must include a 512x512 maskable icon.");
}

const appLink = Array.isArray(assetLinks)
  ? assetLinks.find(
      (entry) =>
        entry?.target?.namespace === "android_app" &&
        entry.target.package_name === twaManifest.packageId,
    )
  : undefined;
const fingerprints = appLink?.target?.sha256_cert_fingerprints ?? [];
const validFingerprints = fingerprints.filter(
  (fingerprint) =>
    typeof fingerprint === "string" &&
    fingerprint !== PLACEHOLDER_FINGERPRINT &&
    SHA256_FINGERPRINT_PATTERN.test(fingerprint),
);

if (appLink) {
  ok("Digital Asset Links package", appLink.target.package_name);
} else {
  fail("Digital Asset Links package", "assetlinks.json must target the TWA package id.");
}

if (validFingerprints.length > 0) {
  ok("Digital Asset Links fingerprint", validFingerprints.join(", "));
} else {
  fail(
    "Digital Asset Links fingerprint",
    "Replace the placeholder fingerprint with the release signing certificate SHA-256.",
  );
}

// Bubblewrap runs from the repo root and hands signingKey.path to jarsigner verbatim, so
// resolve it the same way rather than against apps/android.
const signingKeyPath = twaManifest.signingKey?.path
  ? resolve(repoRoot, twaManifest.signingKey.path)
  : null;

if (!signingKeyPath) {
  fail("Release keystore", "apps/android/twa-manifest.json is missing signingKey.path.");
} else if (existsSync(signingKeyPath)) {
  ok("Release keystore", signingKeyPath);
} else {
  fail("Release keystore", `Missing ${signingKeyPath}.`);
}

const java = findJava();
const javaMajor = java?.major ?? null;

if (javaMajor && javaMajor >= 17) {
  ok("JDK 17+", `${java.candidate} (${java.result.output.split(/\r?\n/)[0]})`);
} else if (java?.result.ok) {
  fail(
    "JDK 17+",
    `Best available java is ${java.result.output.split(/\r?\n/)[0]}; Bubblewrap needs JDK 17.`,
  );
} else {
  fail("JDK 17+", "java was not found on PATH.");
}

const bubblewrap = run(process.platform === "win32" ? "where.exe" : "which", [
  "bubblewrap",
]);

if (bubblewrap.ok) {
  ok("Bubblewrap CLI", bubblewrap.output.split(/\r?\n/)[0]);
} else {
  warn("Bubblewrap CLI", "Not on PATH; root scripts use bunx @bubblewrap/cli.");
}

const androidSdkEnv = firstEnvValue(["ANDROID_HOME", "ANDROID_SDK_ROOT"]);
const androidSdk = findAndroidSdk();
const sdkManager = run(process.platform === "win32" ? "where.exe" : "which", [
  "sdkmanager",
]);

if (androidSdk?.sdkManager) {
  ok("Android SDK", `${androidSdk.sdkRoot} (${androidSdk.sdkManager})`);
} else if (androidSdk?.sdkRoot) {
  warn(
    "Android SDK",
    `${androidSdk.sdkRoot} exists, but sdkmanager was not found under it.`,
  );
} else if (androidSdkEnv || sdkManager.ok) {
  ok("Android SDK", androidSdkEnv ?? sdkManager.output.split(/\r?\n/)[0]);
} else {
  fail(
    "Android SDK",
    "ANDROID_HOME/ANDROID_SDK_ROOT is not set and sdkmanager was not found.",
  );
}

if (
  androidSdk?.sdkRoot &&
  existsSync(join(androidSdk.sdkRoot, "build-tools", REQUIRED_BUILD_TOOLS_VERSION))
) {
  ok("Android Build Tools", REQUIRED_BUILD_TOOLS_VERSION);
} else {
  fail(
    "Android Build Tools",
    `Install build-tools;${REQUIRED_BUILD_TOOLS_VERSION} and accept the Android SDK license before running twa:build.`,
  );
}

const compileSdkVersion = readGeneratedCompileSdkVersion();

if (!compileSdkVersion) {
  warn(
    "Android platform",
    "Generated app/build.gradle is missing; run twa:update before the final build.",
  );
} else if (
  androidSdk?.sdkRoot &&
  existsSync(join(androidSdk.sdkRoot, "platforms", `android-${compileSdkVersion}`))
) {
  ok("Android platform", `android-${compileSdkVersion}`);
} else {
  fail(
    "Android platform",
    `Install platforms;android-${compileSdkVersion} before running twa:build.`,
  );
}

const hasSigningEnv =
  process.env.BUBBLEWRAP_KEYSTORE_PASSWORD &&
  process.env.BUBBLEWRAP_KEY_PASSWORD;

if (hasSigningEnv) {
  ok("Bubblewrap signing env", "Key store and key passwords are set.");
} else if (signedBundle.signed) {
  warn(
    "Bubblewrap signing env",
    "Not set; a signed release bundle is already present, but rebuilds with twa:build will prompt or fail noninteractively.",
  );
} else {
  fail(
    "Bubblewrap signing env",
    "Set BUBBLEWRAP_KEYSTORE_PASSWORD and BUBBLEWRAP_KEY_PASSWORD before running twa:build noninteractively.",
  );
}

const generatedProjectFiles = ["build.gradle", "settings.gradle", "app"].map(
  (name) => join(repoRoot, name),
);

if (generatedProjectFiles.some((path) => existsSync(path))) {
  ok("Generated Bubblewrap project", "Android project files are present.");
} else {
  fail(
    "Generated Bubblewrap project",
    "Run bun run twa:init after the hosted PWA and signing inputs are ready.",
  );
}

if (signedBundle.signed) {
  ok("Signed AAB", SIGNED_BUNDLE);
} else if (signedBundle.exists && !signedBundle.available) {
  warn(
    "Signed AAB",
    `${SIGNED_BUNDLE} exists but its signature could not be checked (${signedBundle.output}); point JAVA_HOME at a full JDK and run twa:verify-aab.`,
  );
} else if (signedBundle.exists) {
  fail(
    "Signed AAB",
    `${SIGNED_BUNDLE} is not signed. Rebuild with twa:build before submission.`,
  );
} else if (gradleAabFiles.length > 0) {
  fail(
    "Signed AAB",
    `Found the unsigned Gradle bundle only: ${gradleAabFiles.join(", ")}. Run twa:build to produce ${SIGNED_BUNDLE}.`,
  );
} else {
  fail("Signed AAB", `No bundle at ${SIGNED_BUNDLE}; run twa:build.`);
}

for (const result of results) {
  const detail = result.detail ? ` - ${result.detail}` : "";
  console.log(`[${result.status}] ${result.label}${detail}`);
}

const failed = results.filter((result) => result.status === "fail");

if (failed.length > 0) {
  console.log(`\n${failed.length} Android TWA preflight check(s) failed.`);
  process.exit(1);
}

console.log("\nAndroid TWA preflight passed.");
