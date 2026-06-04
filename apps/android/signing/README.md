# Signing

Place the release keystore here as `urdfi-release.keystore`.

After generating the keystore, export its SHA-256 certificate fingerprint and
replace the placeholder in:

`apps/web/public/.well-known/assetlinks.json`

Do not commit the keystore.
