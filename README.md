# UrdFi

UrdFi is a privacy-first budgeting app named after Urdarbrunnr, the well at
the roots of Yggdrasil where many streams meet. The app follows that same
idea for personal finance: banks, cards, e-wallets, cash, receipts, debts, and
budgets flow into one clear local view without requiring an account, backend,
or cloud sync.

It is an installable, offline-first web app for people who want ownership over
their financial records. Data stays on the device by default. You can lock it
with a passphrase, export it, back it up, or wipe it.

## Status

UrdFi is early and usable. The web/PWA target is the main supported target
today. Android packaging through Trusted Web Activity is WIP and expected to
become an official supported target within the month.

## Features

- Local finance records stored in the browser.
- Passphrase app lock with encrypted-at-rest records.
- Sources for cash, bank accounts, cards, e-wallets, and other balances.
- Categories, transactions, transfers, refunds, corrections, and bulk edits.
- Monthly budgets, source-scoped budgets, and category spend guidance.
- Cover, a split-the-bill flow with people, debts, reminders, and settlements.
- Recurring payments and subscription tracking.
- Reports for category spend, cash flow, and source balances.
- Receipt scan flow with local review, optional Gemini OCR, and Cover creation.
- JSON backup/import, encrypted backup export, CSV import/export, and folder
  auto-backup where supported by the browser.
- Static export for Cloudflare Pages.

## Tech Stack

- Next.js 16 App Router
- React 19
- TypeScript
- Bun workspaces
- Tailwind CSS and shadcn-style components
- IndexedDB for local persistence
- Playwright for end-to-end coverage
- Bubblewrap for the Android TWA handoff

## Quick Start

```bash
bun install
bun run dev
```

The web app lives in `apps/web`.

## Useful Commands

```bash
bun run dev
bun run build
bun run lint
bun run typecheck
bun run test
bun run test:e2e
bun run format
```

## Documentation

- [Project documentation](DOCUMENTATION.md)
- [Contributing guide](CONTRIBUTING.md)
- [Android TWA notes](apps/android/README.md)

## Deployment

Cloudflare Pages settings:

- Build command: `bun run build`
- Build output directory: `apps/web/out`

The app is configured for static export and avoids API routes or server runtime
features.

## License

UrdFi is public-source under the PolyForm Noncommercial License 1.0.0. Personal,
educational, research, and other noncommercial uses are allowed under that
license. Commercial use, including building paid products or services from this
codebase, is not allowed without separate permission.

See [LICENSE](LICENSE) for the full terms.
