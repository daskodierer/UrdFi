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

## App Lock Backgrounding

Leaving the app locks it, but not instantly on every `visibilitychange`. Android
fires that event for the system file chooser, camera capture, and directory
picker, so locking immediately unmounted the picker and silently discarded
backup import, auto-backup folder selection, and receipt capture. Hiding the
page now schedules the lock behind a short grace window and cancels it if the
user returns within that window; returning later locks before the first paint,
and `pagehide` still locks synchronously. The grace window matches the shortest
selectable idle timeout. Changing it trades picker round-trips against how long
decrypted records stay in memory while backgrounded.

## Deployment Headers

The static export cannot emit `headers()` or per-request CSP nonces, so the
Content-Security-Policy and framing/clickjacking headers are served at the edge
via `apps/web/public/_headers` (Cloudflare Pages). The policy limits `connect-src`
to the FX and Gemini hosts, blocks framing (`frame-ancestors 'none'`), and locks
`object-src`/`base-uri`. The one exception is `/ocr/*`, which diverges in exactly
two directives: it relaxes framing to `frame-ancestors 'self'` (and
`X-Frame-Options: SAMEORIGIN`) so `/tools/ocr` can embed the bundled OCR bridge
at `/ocr/index.html`, and it tightens `connect-src` to `'none'`, because the
bridge only `postMessage`s its parent and never needs the FX or Gemini hosts.
That rule must detach the site-wide headers first, because Cloudflare Pages
comma-joins a header set twice and a comma-joined CSP is enforced as two
policies, letting `'none'` win. `script-src`/`style-src` keep `'unsafe-inline'`
because the inline hydration bootstrap is un-nonced in a static export. Validate
the policy on a preview deploy after any change. Because the two policies are
hand-synced copies, keep the shared directives aligned when either changes, and
add hosts a custom OCR app at `/ocr` must reach to the `connect-src` of the
`/ocr/*` rule — hosts added to `/*` are not inherited there.
