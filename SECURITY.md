# Security Policy

UrdFi stores finance data locally, so security reports need a private path.
Please report vulnerabilities before opening a public issue.

## Reporting A Vulnerability

Contact the maintainer via
[LinkedIn](https://linkedin.com/in/william-darmawan) or open a private
security advisory on GitHub if that option is available.

Include:

- A short description of the issue and its impact.
- Reproduction steps or a minimal proof of concept.
- Affected browser, platform, and commit or deployed URL.
- Whether any personal data, backups, receipt images, or API keys may be
  exposed.

Please avoid posting exploit details, screenshots containing financial data,
receipt images, or backup files in public issues.

## Supported Versions

During early development, support covers the `main` branch and the production
PWA at <https://urdfi.pages.dev/>.

## Security Scope

Security-sensitive areas:

- App lock, passphrase handling, and key derivation.
- Encrypted local records and encrypted backups.
- JSON/CSV import and export.
- Receipt image handling and OCR configuration.
- Wipe-all behavior and folder auto-backup.
- Service worker, manifest, and static deployment headers.

UrdFi should not add hidden telemetry, accounts, remote persistence, bundled API
keys, or cloud sync without explicit maintainer review.

## Deployment Headers

The static export cannot emit `headers()` or per-request CSP nonces, so the
Content-Security-Policy and framing/clickjacking headers are served at the edge
via `apps/web/public/_headers` (Cloudflare Pages). The policy limits `connect-src`
to the FX and Gemini hosts, blocks framing (`frame-ancestors 'none'`), and locks
`object-src`/`base-uri`. `script-src`/`style-src` keep `'unsafe-inline'` because
the inline hydration bootstrap is un-nonced in a static export. Validate the
policy on a preview deploy after any change, and add hosts to `connect-src` if a
custom OCR app at `/ocr` needs to reach an external service.
