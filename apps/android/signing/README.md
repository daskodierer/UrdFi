# Signing

Place the release keystore here as `urdfi-release.keystore`.

Example keystore generation:

```bash
keytool -genkeypair -v -keystore urdfi-release.keystore -alias urdfi -keyalg RSA -keysize 2048 -validity 10000
```

After generating the keystore, export the SHA-256 certificate fingerprint and
write it into:

`apps/web/public/.well-known/assetlinks.json`

That file already carries a real fingerprint for the current keystore — there is
no placeholder left to replace. Only regenerate it if you have created a new
keystore.

Example fingerprint command:

```bash
keytool -list -v -keystore urdfi-release.keystore -alias urdfi
```

From the repo root, `bun run twa:sync-assetlinks` can extract the SHA-256
fingerprint from this keystore and update the web app's `assetlinks.json`.

Do not commit the keystore.
