import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const twaManifest = JSON.parse(
  readFileSync(join(repoRoot, "apps/android/twa-manifest.json"), "utf8"),
);
const localAssetLinks = JSON.parse(
  readFileSync(
    join(repoRoot, "apps/web/public/.well-known/assetlinks.json"),
    "utf8",
  ),
);
const assetLinksUrl = `https://${twaManifest.host}/.well-known/assetlinks.json`;

function fail(message) {
  console.error(`[fail] ${message}`);
  process.exit(1);
}

function getAppLink(assetLinks) {
  if (!Array.isArray(assetLinks)) {
    return null;
  }

  return (
    assetLinks.find(
      (entry) =>
        entry?.target?.namespace === "android_app" &&
        entry.target.package_name === twaManifest.packageId,
    ) ?? null
  );
}

function fingerprintsFor(assetLinks) {
  const entry = getAppLink(assetLinks);

  return entry?.target?.sha256_cert_fingerprints ?? [];
}

const expectedFingerprints = fingerprintsFor(localAssetLinks);

if (expectedFingerprints.length === 0) {
  fail(
    `Local assetlinks.json has no fingerprint for ${twaManifest.packageId}.`,
  );
}

const response = await fetch(assetLinksUrl, {
  headers: { accept: "application/json" },
});

if (!response.ok) {
  fail(`${assetLinksUrl} returned HTTP ${response.status}.`);
}

const hostedAssetLinks = await response.json();
const hostedEntry = getAppLink(hostedAssetLinks);

if (!hostedEntry) {
  fail(`${assetLinksUrl} does not target ${twaManifest.packageId}.`);
}

const hostedFingerprints = fingerprintsFor(hostedAssetLinks);
const missingFingerprints = expectedFingerprints.filter(
  (fingerprint) => !hostedFingerprints.includes(fingerprint),
);

if (missingFingerprints.length > 0) {
  fail(
    `${assetLinksUrl} is missing fingerprint(s): ${missingFingerprints.join(
      ", ",
    )}`,
  );
}

console.log(`[ok] Hosted Digital Asset Links package - ${twaManifest.packageId}`);
console.log(`[ok] Hosted Digital Asset Links URL - ${assetLinksUrl}`);
console.log(
  `[ok] Hosted Digital Asset Links fingerprint - ${expectedFingerprints.join(
    ", ",
  )}`,
);
