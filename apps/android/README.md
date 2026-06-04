# UrdFi Android TWA

This folder holds the Bubblewrap/TWA handoff for the deployed PWA.

## Inputs to replace before final AAB

- Hosted origin: `https://urdfi.pages.dev` unless production moves elsewhere.
- Android package id: `app.urdfi.twa`.
- Signing certificate SHA-256 fingerprint in `apps/web/public/.well-known/assetlinks.json`.

## Commands

```bash
bun run twa:init
bun run twa:validate
bun run twa:build
```

Bubblewrap writes generated Android project files from `twa-manifest.json`.
Keep keystores and `.aab` outputs out of git.
