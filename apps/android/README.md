# UrdFi Android TWA

This folder contains the Bubblewrap/TWA setup for the deployed PWA.
See `RELEASE_CHECKLIST.md` for the final signed-AAB release steps.

## Release Inputs

- Hosted origin: `https://urdfi.pages.dev` unless production moves elsewhere.
- Android package id: `app.urdfi.twa`.
- Signing certificate SHA-256 fingerprint in `apps/web/public/.well-known/assetlinks.json`.
- JDK 17 on PATH or configured when Bubblewrap prompts.
- Android SDK/build tools installed, or installed through Bubblewrap.
- Android SDK Platform `android-36` and Build Tools `34.0.0` installed with
  SDK licenses accepted.
- Release keystore at `apps/android/signing/urdfi-release.keystore`.

Known local tooling on this workstation:

- JDK: `C:\Program Files\Android\Android Studio1\jbr`
- Android SDK: `C:\Users\willi\AppData\Local\Android\Sdk`

## Commands

```bash
bun run twa:preflight
bun run twa:sync-assetlinks
bun run twa:validate-assetlinks
bunx @bubblewrap/cli doctor
bun run twa:init
bun run twa:update
bun run twa:validate
bun run twa:build-unsigned
bun run twa:build
bun run twa:verify-aab
```

Bubblewrap generates Android project files at the repo root (`app/`,
`build.gradle`, `gradlew`, and related ignored files) from
`apps/android/twa-manifest.json`. The tracked Android folder keeps the manifest,
scripts, and signing notes only. Run these commands in an interactive shell
because Bubblewrap may prompt for JDK/SDK paths, keystore passwords, and Android
build-tool setup.
For noninteractive signing during `twa:build`, provide
`BUBBLEWRAP_KEYSTORE_PASSWORD` and `BUBBLEWRAP_KEY_PASSWORD`.

Because Bubblewrap runs from the repo root, paths inside `twa-manifest.json` are
relative to the repo root: `signingKey.path` is
`./apps/android/signing/urdfi-release.keystore`. `twa:init` writes its manifest
beside the generated project and has no flag to redirect it, so the wrapper
script moves that file into `apps/android/`, where `twa:update` and `twa:build`
read it.

`twa:build` writes the signed bundle to `app-release-bundle.aab` at the repo
root. The Gradle output at `app/build/outputs/bundle/release/app-release.aab`,
which is all `twa:build-unsigned` produces, is never signed.

If `twa:build` asks to install Android Build Tools, accept the SDK license in an
interactive shell first, then install the required platform and build tools:

```bash
sdkmanager --licenses
sdkmanager "platforms;android-36"
sdkmanager "build-tools;34.0.0"
```

The Digital Asset Links file carries the release certificate fingerprint;
`bun run twa:sync-assetlinks` regenerates it from the keystore and
`bun run twa:validate-assetlinks` checks it against the hosted site. Google Play
re-signs uploaded bundles, so the Play App Signing certificate has to be added
to the same file after the first upload; see `RELEASE_CHECKLIST.md` step 6.
Keep keystores and `.aab` outputs out of git.
