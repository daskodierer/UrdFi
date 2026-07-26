# UrdFi Documentation

This guide covers UrdFi's product model, local data rules, development setup,
and deployment. For pull request rules, see
[CONTRIBUTING.md](CONTRIBUTING.md).

## Product Model

UrdFi keeps the data model small enough to inspect without guesswork:

- Sources: places money lives, such as cash, bank accounts, credit cards, and
  e-wallets. A source that still has ledger history is archived instead of
  deleted, so past transactions stay readable; archived sources are hidden from
  pickers and balances and can be restored from the Sources page.
- Categories: a flat, editable list used to describe spending and income.
- Transactions: expenses, income, transfers, refunds, corrections, upcoming
  items, and recurring materialized records.
- People: contacts used by Cover and settlement tracking.
- Cover expenses: split-the-bill records linked to paid transactions.
- Budgets: monthly limits for total spending or a specific source.
- Recurring rules: scheduled payments and subscriptions.
- FX rates: cached exchange rates used for multi-currency summaries.
- Settings: local preferences, app lock settings, OCR settings, and backup
  choices.

The app uses visible local records instead of hidden sync. Users should know
what is stored, where it lives, how to move it, and how to delete it.

## Privacy And Data

UrdFi has no backend in the current architecture. Financial records are stored
in browser IndexedDB on the user's device. The app lock derives a local
encryption key from the user's passphrase and uses it for encrypted records at
rest.

Privacy notes:

- There are no user accounts.
- There is no cloud sync.
- There is no telemetry.
- Wiping browser site data removes local UrdFi records and local lock material.
- Plain JSON backups are readable by anyone with the file.
- Encrypted JSON backups require the backup passphrase.
- Folder auto-backup writes plain JSON to the selected local folder.
- Receipt OCR is optional and online when a Gemini API key is configured.

## Receipt OCR

The receipt scan flow accepts receipt images, asks an OCR model for structured
receipt data, and lets the user review the result before saving a
transaction.

Receipt scan can:

- Attach up to five receipt images.
- Import structured model JSON.
- Import and export share-details text.
- Split line items by equal split, shares, or fixed values.
- Save a normal expense transaction.
- Create a linked Cover when the receipt has multiple people.

A receipt is always booked in the currency printed on it. If the scanned
currency differs from the selected source's currency, the save is blocked
rather than converted silently: pick a source in the receipt's currency, or
relabel the receipt to the source's currency, which re-runs the split at that
currency's decimals.

The Gemini key and selected OCR model are stored locally in settings. The app
does not ship a production OCR API key.

## Cover

Cover is UrdFi's split-the-bill workflow. A Cover starts from a paid expense,
then tracks each person's share and settlement state.

Supported split modes:

- Equal
- Amount
- Percent
- Shares

Settlements create incoming transactions, so source balances stay honest.

## Backups And Import

UrdFi can move data through:

- Full JSON export and import.
- Encrypted JSON export and import.
- Transaction CSV export.
- Transaction CSV import with column mapping.
- Folder auto-backup through the browser File System Access API where
  available.
- Wipe-all from Settings.

Imports replace local finance data on the current device. Device-local settings
are never taken from the backup file: the app lock credentials, the OCR API key,
and the auto-backup folder choice are dropped from the imported settings and the
values already on the device are kept. This keeps unlock working after an
import, since restored records are re-encrypted under the current key.

## Development Setup

Requirements:

- Bun 1.3 or newer
- Node 20.9 or newer
- TypeScript 5.1 or newer

Install dependencies:

```bash
bun install
```

Run the web app:

```bash
bun run dev
```

The root package forwards web commands to `apps/web`.

## Commands

```bash
bun run dev          # Start the Next.js dev server
bun run build        # Build the static web app
bun run lint         # Run ESLint
bun run typecheck    # Run TypeScript without emitting
bun run test         # Run unit tests
bun run test:e2e     # Run Playwright end-to-end tests
bun run format       # Format the web workspace
```

Android/TWA commands:

```bash
bun run twa:preflight            # Check keystore, JDK, SDK, and signed bundle
bun run twa:sync-assetlinks      # Write assetlinks.json from the local keystore
bun run twa:validate-assetlinks  # Deterministic Digital Asset Links check
bun run twa:init                 # Generate the TWA project (interactive)
bun run twa:update               # Re-apply twa-manifest.json to the project
bun run twa:build                # Signed release bundle
bun run twa:build-unsigned       # Compile smoke test only
bun run twa:verify-aab           # Confirm the bundle is signed
bun run twa:validate             # Bubblewrap PWA validation (rate limited)
```

Follow [apps/android/RELEASE_CHECKLIST.md](apps/android/RELEASE_CHECKLIST.md)
for a release; see [apps/android/README.md](apps/android/README.md) for setup.

## Project Structure

```text
apps/
  android/          TWA manifest, signing notes, and Android helper scripts
  web/              Next.js application
    app/            App Router pages
    components/     Shared React components
    e2e/            Playwright tests
    lib/            Finance, security, receipt, budget, and utility logic
    public/         PWA assets, service worker, manifest, and static files
```

Notable root files:

- `package.json`: workspace scripts and tool versions.
- `bun.lock`: dependency lockfile.
- `wrangler.toml`: Cloudflare Pages configuration.

## Deployment

The production web target is Cloudflare Pages.

- Build command: `bun run build`
- Output directory: `apps/web/out`

The app ships as static files. Avoid API routes, server actions, and server
runtime assumptions unless the deployment target changes.

## Android Target

The Android path uses a Trusted Web Activity generated with Bubblewrap. The
release tooling is in place; no release has been published yet.

Before a release build:

- Confirm the package id in `apps/android/twa-manifest.json`.
- Generate or provide the release keystore.
- Sync `apps/web/public/.well-known/assetlinks.json`.
- Run the TWA preflight and validation commands.

Two bundles exist after a build, at different paths. Bubblewrap signs the
release bundle itself and writes it to `app-release-bundle.aab` at the repo
root; the Gradle output under `app/build/outputs` is never signed and is not
submission-ready. Submit the repo-root bundle.

Google Play re-signs the upload, so its App Signing certificate must be added
to `assetlinks.json` alongside the upload fingerprint. Without it, Digital
Asset Links verification fails and the installed app shows the browser URL bar.

Keystores, APKs, AABs, and generated root-level Android output are ignored by
Git.

## Project Rules

- Keep data local unless the user explicitly moves it.
- Give users direct controls for import, export, backup, and wipe.
- Do not add telemetry.
- Do not add hidden backend dependencies.
- Keep finance records understandable and recoverable.
- Keep the UI compact and practical.
- Test finance math, parsing, encryption, backup behavior, and important user
  flows.
