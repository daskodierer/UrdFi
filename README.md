# UrdFi

[Live app](https://urdfi.pages.dev/) | [Documentation](DOCUMENTATION.md) |
[Contributing](CONTRIBUTING.md) | [Security](SECURITY.md)

UrdFi is a privacy-first budgeting app named after Urdarbrunnr, the well at
the roots of Yggdrasil where many streams meet. It applies that idea to
personal finance: banks, cards, e-wallets, cash, receipts, debts, and budgets
all live in one local view, with no account, backend, or cloud sync required.

It is an installable, offline-first web app for people who want to keep control
of their financial records. Data stays on the device by default. You can lock
it with a passphrase, export it, back it up, or wipe it.

## Status

UrdFi is early but usable. The web/PWA target is supported now. Android
packaging through Trusted Web Activity is still in progress.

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
- Static Cloudflare Pages deployment.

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

## Commands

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
- [Security policy](SECURITY.md)
- [Android TWA notes](apps/android/README.md)

## Deployment

Cloudflare Pages settings:

- Build command: `bun run build`
- Build output directory: `apps/web/out`

The app builds as static files and does not use API routes or server runtime
features.

## License

UrdFi is open source under the Apache License 2.0.

See [LICENSE](LICENSE) for the full terms.
