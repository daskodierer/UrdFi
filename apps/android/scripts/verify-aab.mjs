import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
// twa:build signs Gradle's release bundle into this file at the repo root. The bundle under
// app/build/outputs is Gradle's own output and is never signed.
const aabPath = process.argv[2] ?? join(repoRoot, "app-release-bundle.aab");

function fail(message) {
  console.error(`[fail] ${message}`);
  process.exit(1);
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
  ].filter(Boolean);
}

// JAVA_HOME can point at a JRE, which ships no jarsigner, so probe it like every other
// candidate and fall back to PATH.
function findJarsigner() {
  const executable = process.platform === "win32" ? "jarsigner.exe" : "jarsigner";

  return jarsignerCandidates().find((candidate) => existsSync(candidate)) ?? executable;
}

if (!existsSync(aabPath)) {
  fail(`Missing AAB: ${aabPath}`);
}

const jarsigner = findJarsigner();
const result = spawnSync(jarsigner, ["-verify", "-verbose", "-certs", aabPath], {
  encoding: "utf8",
});

if (result.error) {
  fail(`Missing jarsigner: ${jarsigner}`);
}

const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();

if (result.status !== 0 || /jar is unsigned/i.test(output)) {
  fail(`AAB is not signed: ${aabPath}`);
}

console.log(`[ok] Signed AAB - ${aabPath}`);
