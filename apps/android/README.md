# UrdFi Android TWA

This folder holds the Bubblewrap/TWA handoff for the deployed PWA.

## Inputs to replace before final AAB

- Hosted origin: `https://urdfi.pages.dev` unless production moves elsewhere.
- Android package id: `app.urdfi.twa`.
- Signing certificate SHA-256 fingerprint in `apps/web/public/.well-known/assetlinks.json`.
- JDK 17 available on PATH or configured when Bubblewrap prompts.
- Android SDK/build tools installed or allowed to be installed by Bubblewrap.
- Release keystore at `apps/android/signing/urdfi-release.keystore`.

Known local tooling on this workstation:

- JDK: `C:\Program Files\Android\Android Studio1\jbr`
- Android SDK: `C:\Users\willi\AppData\Local\Android\Sdk`

## Commands

```bash
bun run twa:preflight
bun run twa:sync-assetlinks
bunx @bubblewrap/cli doctor
bun run twa:init
bun run twa:validate
bun run twa:build
```

Bubblewrap writes generated Android project files from `twa-manifest.json`.
Run these commands in an interactive shell because Bubblewrap may prompt for
JDK/SDK paths, keystore passwords, and Android build-tool setup.
For noninteractive signing during `twa:build`, provide
`BUBBLEWRAP_KEYSTORE_PASSWORD` and `BUBBLEWRAP_KEY_PASSWORD`.

The current Digital Asset Links file carries a placeholder fingerprint. Replace
it with the release certificate fingerprint before validating the hosted site;
`bun run twa:sync-assetlinks` does this automatically once the keystore exists.
Keep keystores and `.aab` outputs out of git.
