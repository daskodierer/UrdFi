# Android Release Checklist

Use this checklist from the repo root after the hosted PWA is deployed.

## 1. Confirm local prerequisites

```bash
bun run twa:preflight
```

Expected before the final build:

- TWA package id is `app.urdfi.twa`.
- Hosted Digital Asset Links package/fingerprint pass.
- Release keystore exists at `apps/android/signing/urdfi-release.keystore`.
- JDK 17+ and Android SDK are available.
- Android SDK Platform `android-36` and Build Tools `34.0.0` are installed.
- `BUBBLEWRAP_KEYSTORE_PASSWORD` and `BUBBLEWRAP_KEY_PASSWORD` are set.

`twa:preflight` verifies the signed bundle Bubblewrap writes to
`app-release-bundle.aab` at the repo root. The Gradle output under
`app/build/outputs` can prove the generated Android project compiles, but it is
never signed and is not submission-ready.

## 2. Install Android platform and Build Tools

Accept SDK licenses in an interactive shell, then install the required build
platform and tools:

```bash
sdkmanager --licenses
sdkmanager "platforms;android-36"
sdkmanager "build-tools;34.0.0"
```

On this workstation, `sdkmanager` is expected at:

```text
C:\Users\willi\AppData\Local\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat
```

## 3. Provide signing passwords

Set these only in the shell that will run the build. Do not commit them.

PowerShell:

```powershell
$env:BUBBLEWRAP_KEYSTORE_PASSWORD = "<keystore password>"
$env:BUBBLEWRAP_KEY_PASSWORD = "<key password>"
```

Bash:

```bash
export BUBBLEWRAP_KEYSTORE_PASSWORD="<keystore password>"
export BUBBLEWRAP_KEY_PASSWORD="<key password>"
```

## 4. Validate and build

```bash
bun run twa:sync-assetlinks
bun run twa:validate-assetlinks
bun run twa:update
bun run twa:preflight
bun run twa:build-unsigned
bun run twa:build
bun run twa:verify-aab
```

`bun run twa:validate` runs Bubblewrap's PageSpeed-backed PWA validation. It is
useful when available, but it can fail with Google API rate limit `429`; use
`twa:validate-assetlinks` for the deterministic Digital Asset Links check.
`twa:build-unsigned` is a compile smoke test only; use `twa:build` for the
release bundle once signing passwords are available in the shell.
Skip `twa:sync-assetlinks` on later releases: it overwrites `assetlinks.json`
with the upload certificate alone and drops the Play App Signing certificate
added in step 6.
Direct Gradle fallback for this generated project:

```bash
.\gradlew.bat bundleRelease --no-daemon
```

## 5. Expected output

`twa:build` leaves two bundles at different paths:

```text
app-release-bundle.aab                            <- signed, submit this one
app/build/outputs/bundle/release/app-release.aab  <- Gradle output, unsigned
```

The generated `app/build.gradle` has no release `signingConfig`, so Gradle never
signs its own output; Bubblewrap signs it separately with the release keystore
and writes the result to the repo root. `twa:build-unsigned` produces only the
Gradle bundle.

Verify the bundle before submission:

```bash
bun run twa:verify-aab
```

## 6. Add the Play App Signing certificate

Google Play re-signs the uploaded bundle with its own app signing key, so the
certificate on the installed app is not the release keystore's. Until Play's
certificate is in `assetlinks.json`, Digital Asset Links verification fails on
the installed app and it launches with the browser URL bar showing.

After the first upload, copy the SHA-256 from Play Console -> Test and release ->
Setup -> App signing -> "App signing key certificate", and add it to
`apps/web/public/.well-known/assetlinks.json` next to the upload fingerprint:

```json
"sha256_cert_fingerprints": [
  "<upload certificate SHA-256>",
  "<Play app signing certificate SHA-256>"
]
```

Deploy the web app, then confirm both fingerprints are live:

```bash
bun run twa:validate-assetlinks
```

`twa:sync-assetlinks` rewrites the file with the local keystore fingerprint
only, so re-running it after this step drops the Play certificate. Add the Play
fingerprint back before redeploying.

Keep generated Android files, keystores, and `.aab` files out of git.
