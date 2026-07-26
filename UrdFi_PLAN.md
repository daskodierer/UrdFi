# UrdFi — Plan

> *From Old Norse **Urdarbrunnr** — the well at the base of Yggdrasil where waters from many distinct roots flow in and nourish the cosmos. A fitting name for a personal finance app where many sources (banks, cards, e-wallets, cash…) flow into a single, clear view of your money.*

A web-based, installable, offline-first personal finance app — inspired by [Cashew](https://cashewapp.web.app/) — with first-class **multi-source** tracking and a native **Cover** (split-the-bill) feature with full settlement tracking.

## Current state (June 2026)

UrdFi is now a usable early web/PWA app deployed at <https://urdfi.pages.dev/>.
The repo lives at `E:\willi\werk\UrdFi` and uses the planned Bun workspace
shape with `apps/web` and `apps/android`.

Current status:

- Web/PWA: implemented and deployable as static Cloudflare Pages output.
- Android: TWA setup, manifest, asset-links file, helper scripts, and signing
  notes exist; release AAB is not tracked in the repo.
- Data model: local IndexedDB with encrypted finance stores when app lock is
  active.
- Core product: sources, categories, transactions, Cover, budgets, recurring
  rules, FX, reports, backups, import/export, wipe-all, and settings are in
  place.
- Receipt/OCR: native scan flow and fallback `/tools/ocr` page are in place,
  with a few persistence/linking gaps listed below.
- Tests: unit coverage exists for finance math, receipt parsing/splitting,
  security, backup, FX, recurring, and CSV behavior; Playwright covers the main
  add transaction -> Cover -> settle flow plus basic accessibility checks.

---

## 1. Your locked-in choices

These are the only strict parts of the plan. Everything else (library selection per concern, schema details, code structure, test approach) is left to the implementing agent's judgement.

| Concern | Choice |
|---|---|
| Framework | **Next.js 16** (App Router) + **TypeScript** |
| Package manager | **Bun** (workspaces, `bun install`, `bun run dev`, `bunx …`) |
| Hosting | **Cloudflare Pages** |
| Android packaging | **PWA + TWA** via **Bubblewrap** |
| Data storage | **Local-only encrypted IndexedDB**; manual export/import; no backend, no account |
| Lock / privacy | **PIN/passphrase app lock + encrypted-at-rest data**; biometric unlock via WebAuthn where supported |
| UI vibe | **shadcn/ui + Tailwind CSS**; dark/light mode; custom accent color picker |
| Period definition | **Calendar month** (1st – last day) |
| Budgets v1 | **Total monthly cap** with progress + remaining-this-period |
| Budgets v2 | **"Can I still spend X on Food for the rest of the month"** per-category analysis |
| Sources | Type · live balance · per-source currency · credit limit (cards) · color + icon · notes · archive |
| Currency | **Multi-currency**, auto-fetched rates, **offline-cached** |
| Transfers | **Full transfers** with possible FX (deduct from A, add to B) |
| Cover feature name | **"Cover" / "Cover Expense"** |
| People | **Global contacts list + ad-hoc fallback** |
| Split modes | **All four** (equal / amount / percent / shares); **default = equal, including me**; toggle available |
| Settlement tracking | Link to a **real incoming transaction** in a chosen source; **per-person debt dashboard**; **7-day reminders (configurable per cover)** |
| Cover + categories | Yes — cover is a layer on top of an ordinary transaction (category, source, date, notes, etc.) |
| Cover + budget | Budget impact = **full amount I paid** by default; configurable per budget to "my share only" |
| Transaction features | Notes · receipt photos (camera or file) · tags · search/filter · bulk edit/delete · auto-categorize-by-title |
| Transaction types | Expense · income · transfer · refund · correction · upcoming · recurring/subscription |
| Categories | **Flat list** with icon + color + name; **seeded with a default set on first run** |
| Reports | **Calendar view primary** on home; pie (category), line (income vs expense), per-source balances to follow |
| Backup / I/O | **JSON full export/import** · **CSV export/import** (with column mapping) · **auto-backup to a device folder** · **wipe-all** with confirmation |
| PWA extras | **Installable** · **offline-first** · web app manifest (icons, theme, splash) |
| Receipt scan / OCR | **Native UrdFi receipt scan + bill-split flow** that ports the existing HTML app's features; fallback `/tools/ocr` iframe with structured `postMessage` + share-details text import |
| OCR AI model | Default **Gemini `gemini-3.1-flash-lite`**, stored as a single easily changed app setting/config value |
| Theming | **Subtle well/Yggdrasil mark** + small line-drawing empty states; calm modern UI, not fantasy |
| App name | **UrdFi** |

---

## 2. Non-goals for v1

- No backend, no cloud sync, no telemetry
- No multi-user / household sharing
- No bank sync / open-banking
- No investment tracking
- No Android push notifications (in-app reminders only for v1)
- No bundled secret OCR API key or hidden hosted OCR backend; AI receipt parsing is opt-in online via a user-configured provider/key unless a local-only OCR mode is added later

---

## 3. Build phases (goals — agent decides how)

Each phase ends in something demoable. The agent picks the libraries, schema details, and code structure appropriate for the task at hand.

### Phase 0 — Scaffold
- Bun workspace at `E:\willi\werk\playground\urdFi/` with `apps/web`
- Next.js 16 (App Router) + TypeScript
- Pin supported runtime/tooling versions for Next.js 16 (Node 20.9+ and TypeScript 5.1+).
- PWA shell (manifest, service worker, icons, offline page)
- Deploy target configured for Cloudflare Pages, with a static-first build. Avoid API routes/server runtime features unless the deployment target moves to Cloudflare Workers/OpenNext.
- Lint, format, strict TS

Current state: done, with the actual repo at `E:\willi\werk\UrdFi`. The app uses
Next.js 16, React 19, TypeScript, Bun workspaces, static export, PWA assets,
Cloudflare Pages settings, lint, typecheck, unit test, E2E, and build scripts.

### Phase 1 — Sources & Categories
- CRUD for sources and categories
- First-run wizard: pick primary currency, create the first source, seed a starter category set
- Theming: dark/light, accent picker
- Per-source balance auto-computed from transactions

Current state: done. First-run setup creates the initial source and app lock,
default categories are seeded, sources/categories can be edited and archived,
and balances are computed from transactions.

### Phase 2 — Transactions
- Core types: expense, income, transfer, refund, correction (upcoming/recurring handled in Phase 5)
- Notes, photos (camera + file), tags
- Search, filters, bulk select / edit / delete
- Auto-categorize by title (learned rules)

Current state: done. Transactions are managed from `/transactions`, including
photos, tags, filters, bulk actions, transfer FX, refunds, corrections, and
learned category rules.

### Phase 2.5 — Native Receipt Scan & Bill Split
- Native UrdFi screen for the attached HTML app's feature set, not just an iframe:
  - people/members from Global People plus ad-hoc names
  - up to 5 receipt images per scan
  - AI extraction of merchant, date/time, currency, subtotal, tax, service charge, receipt total, global discount, line items, quantities, and line-item discounts
  - multi-receipt merge with receipt tags
  - manual item edit/delete/custom item
  - per-receipt total adjustment and global discount adjustment
  - tax/service/fees proportionally allocated from item shares to final member totals
  - equal toggle, weighted/share split, and fixed-cash split per item
  - warnings for unassigned items or math deficits
  - summary and detailed share text export
- Persist normalized receipt scan data in IndexedDB:
  - `ReceiptScan` / `ReceiptImage` / `ReceiptItem` / `ReceiptSplitAssignment`
  - optional raw model response for debugging
  - versioned parser output so future OCR changes can migrate safely
- "Create transaction" creates one ordinary expense for the full paid total, then can create a Cover expense from the split results.
- The user must select/confirm payer/source/category/date before saving; payer mapping determines which participant totals become debts owed back to me.
- AI OCR is online-only in v1 and must not rely on a hardcoded public client key. Use a locally stored user provider/key, manual JSON paste, or fallback import.
- Default OCR model is `gemini-3.1-flash-lite`; keep it in one config/app-setting location such as `receiptOcrModel`, validate it with the provider's available-models endpoint where practical, and allow changing it without touching receipt parsing/split logic.
- API key UX should mirror the current HTML prototype:
  - provide an empty, easily edited local-test variable/constant such as `DEFAULT_GEMINI_API_KEY = ""`
  - if that value is empty and no key exists in local IndexedDB settings when the app/OCR flow is accessed, show a blocking modal prompting the user to paste a Gemini API key
  - save the pasted key in local IndexedDB settings for future OCR requests
  - expose key edit/clear controls in Settings
  - exclude API keys from JSON/CSV exports and backups by default
- Add focused unit tests for receipt parsing, split math, proportional fees, discounts, rounding, and text import before building Cover on top of it.

Current state: done for v1. `/transactions/scan` supports up to five images,
Gemini OCR with a local user key, model validation, structured JSON import,
share-text import/export, manual item edits, custom items, receipt tags, split
math, warnings, expense creation, and optional Cover creation. Receipt scans and
images are persisted in encrypted IndexedDB stores. Receipt expense creation now
writes the scan archive, images, linked transaction, optional Cover, and Cover
participants in one IndexedDB transaction. Transactions store `receiptScanId`,
and saved `ReceiptScan` records store `transactionId`. Receipt items and split
assignments intentionally stay nested in the versioned scan result for v1,
because the app restores and audits a whole receipt as one document; separate
stores can wait until there is a real need for cross-receipt item queries,
partial item editing outside the scan result, or per-assignment indexing.

### Phase 3 — Cover (the core novelty)
- Global contacts (People) CRUD + ad-hoc names
- CoverExpense, CoverParticipant, CoverSettlement data model
- Create-from-transaction flow with all 4 split modes; "include me" toggle
- Settlement flow that creates/links a real income transaction in a chosen source
- `/cover` dashboard: per-person net debt, oldest unsettled, age-based reminder badges
- Reminders configurable per cover (default 7 days)
- "Send reminder" copies a friendly text to clipboard

Current state: done. `/cover` supports linked paid transactions, ad-hoc and
global people, all four split modes, include-me behavior, per-person balances,
reminder badges/text, and settlements that create income transactions.

### Phase 4 — Budgets v1
- Total monthly budget with progress and "remaining this period"
- Stretch: per-source budget

Current state: done. `/budgets` supports total and source-scoped monthly
budgets with progress, remaining amount, and Cover budget impact modes.

### Phase 5 — Recurring & Upcoming
- Recurring rule engine (daily / weekly / monthly / yearly / custom cadence)
- Generate occurrences on schedule
- Upcoming view, mark paid
- Subscription monthly-total card on home

Current state: done. `/recurring` supports recurring rules, upcoming
occurrences, skip/mark-paid actions, and materialized transactions.

### Phase 6 — FX
- Rate fetcher (free public API, no key)
- IndexedDB cache with TTL
- Offline fallback to last-known rate
- Conversion in transfers and reports

Current state: done. FX rates are fetched without a user key, cached locally,
used for transfers and summaries, and fall back to the latest cached rate.

### Phase 7 — Reports & Calendar
- Calendar grid as the home view (default landing)
- Pie (category), line (income vs expense), per-source balances
- Date range picker

Current state: done. Home uses a calendar-first monthly view, and `/reports`
covers category spend, income versus expense, source balances, and date ranges.

### Phase 8 — Lock & Privacy
- PIN/passphrase setup, lock screen, idle re-lock
- Encrypted-at-rest IndexedDB payloads using WebCrypto
- Derive an encryption key from the PIN/passphrase with a per-install salt and documented KDF parameters
- Use authenticated encryption for sensitive records (for example AES-GCM); store only ciphertext, IVs, salt, key-check metadata, and non-sensitive schema/version metadata
- Biometric unlock via WebAuthn where supported, but PIN/passphrase remains the recovery path
- PIN/biometric gate covers all data screens; locked state clears decrypted app data from memory where practical
- Document recovery tradeoff clearly: forgotten PIN/passphrase means encrypted data cannot be recovered except from an export/backup the user can decrypt

Current state: done for the web app. The app uses passphrase-derived WebCrypto
keys, AES-GCM encrypted records, lock/unlock flows, idle relock, WebAuthn unlock
where supported, and local recovery tradeoff documentation.

### Phase 9 — Backup / I-O
- JSON full export with version field
- Encrypted JSON backup option using the user's passphrase, plus explicit plaintext export only after unlock and confirmation
- JSON import (round-trip safe)
- CSV export
- CSV import with column-mapping UI
- Auto-backup to a device folder (Android: Documents; web: File System Access API)
- Wipe-all with typed confirmation

Current state: done. Settings includes JSON export/import, encrypted backups,
CSV export/import with mapping, folder auto-backup where supported, and typed
wipe-all. OCR API keys are excluded from backups by default.

### Phase 10 — Budgets v2
- "Can I still spend X on Food for the rest of the month" per-category analysis
- Soft guidance (not a hard cap): pace based on past N days, days remaining in calendar month, remaining allowance
- Visualization: daily spend line + dashed pace target + highlighted remaining

Current state: done. `/budgets` includes category spend guidance, remaining
allowance, pace context, and charts for daily spending.

### Phase 11 — Android TWA
- Bubblewrap project generated from the deployed PWA
- Digital Asset Links validated against the hosted site
- 192/512/maskable icons
- Signed AAB

Current state: in progress. `apps/android` contains the Bubblewrap manifest,
preflight/build/validate scripts, signing notes, Digital Asset Links sync, and
a hosted Digital Asset Links validator. Generated Android project files are
created at the repo root and intentionally not tracked. The hosted asset-links
file has been validated against the TWA package id and release certificate
fingerprint. Android SDK Platform 36 and Build Tools 34.0.0 are installed on the
workstation and the generated project targets package id `app.urdfi.twa`. No
release bundle is currently built: `twa:build-unsigned` writes the unsigned
Gradle bundle to `app/build/outputs/bundle/release/app-release.aab`, and
`twa:build` writes the signed one to `app-release-bundle.aab` at the repo root.
Remaining work: build a signed release AAB with the release keystore
credentials, then add the Play App Signing certificate to the hosted asset-links
file after the first upload. Release bundles remain intentionally untracked.

### Phase 12 — Polish & tests
- Unit tests for: cover math, budget remaining, FX conversion, recurring generation
- E2E happy path: add transaction → cover → settle
- A11y pass, keyboard navigation, focus rings
- Empty states, loading states, error states

Current state: partially done. Unit tests cover the listed finance logic plus
receipt parsing/splitting, security, backup, and CSV behavior. Playwright covers
the add transaction -> Cover -> settle happy path and visible-control/focus
checks. More manual accessibility review and release polish are still useful.

---

## 4. Route / screen map (illustrative — agent may adjust)

| Route | Purpose |
|---|---|
| `/` | Home: calendar view + this-month summary (income / expense / net). Quick-add FAB. |
| `/transactions` | Filterable, searchable list. Bulk select. |
| `/transactions/new` | Add transaction. Tabs: Expense / Income / Transfer / Refund / Correction. "Cover" toggle. |
| `/transactions/scan` | Native receipt scan + item/member split flow; saves as an expense and optional Cover. |
| `/transactions/[id]` | Edit. |
| `/sources` | Card list of all sources with live balance. |
| `/sources/new`, `/sources/[id]` | CRUD. |
| `/categories` | CRUD with icon + color picker. |
| `/people` | Global contacts (Cover feature). |
| `/cover` | Cover dashboard: per-person net debt, reminders. |
| `/cover/[id]` | Detail with participants, settlement history. |
| `/budgets` | List. v1: total monthly. v2: per-category remaining analysis. |
| `/budgets/[id]` | Detail with progress + history. |
| `/recurring` | Recurring rules + upcoming occurrences. |
| `/reports` | Charts: calendar (default), pie, line, per-source balances. |
| `/settings` | Theme, accent, primary currency, PIN/biometric, export, import, wipe, about. |
| `/tools/ocr` | Fallback iframe hosting the existing HTML OCR app. |

Mobile: bottom nav (Home · Transactions · Cover · Budgets · More). Desktop: side nav.

Current route note: the implemented app consolidates create/edit/detail flows
into the main resource screens. Routes such as `/transactions/new`,
`/transactions/[id]`, `/sources/new`, `/sources/[id]`, `/cover/[id]`, and
`/budgets/[id]` are not separate pages today.

---

## 5. Receipt scan / OCR integration

### Native-first target

The attached HTML app should be treated as a prototype/spec for a native UrdFi feature, not only as an external tool. Port its extraction, review, split, discount, proportional fee, warning, summary, and detailed-share-export behavior into TypeScript modules and React components.

Recommended native modules:

- `lib/receipts/schema.ts`: normalized scan/item/assignment types
- `lib/receipts/ocr-config.ts`: provider/key/model settings; default model `gemini-3.1-flash-lite`; empty `DEFAULT_GEMINI_API_KEY` local-test variable
- `lib/receipts/parser.ts`: model output validation and normalization
- `lib/receipts/split-math.ts`: deterministic split/discount/tax math
- `lib/receipts/share-text.ts`: export + import of summary/details text
- `lib/receipts/create-transaction.ts`: maps scan output to transaction + optional Cover

The native flow should output a structured payload like:

```ts
type ReceiptScanResult = {
  currency: string;
  merchant?: string;
  date?: string;
  time?: string;
  totalPaid: number;
  subtotal?: number;
  tax?: number;
  serviceCharge?: number;
  globalDiscount?: number;
  receipts: Array<{
    tag: string;
    merchant: string;
    date?: string;
    time?: string;
    grandTotal: number;
  }>;
  items: Array<{
    id: string;
    receiptTag?: string;
    name: string;
    quantity: number;
    grossLineTotal: number;
    lineDiscount: number;
    assignments: Array<{
      personName: string;
      mode: "equal" | "share" | "fixed";
      value: number;
      finalShare: number;
    }>;
  }>;
  memberTotals: Array<{ personName: string; totalDue: number }>;
  rawTextExport?: string;
};
```

When saved into UrdFi:

- create the expense transaction for `totalPaid`
- attach receipt items/photos to that transaction
- optionally create a Cover expense from `memberTotals`
- exclude the payer's own share from "owed back to me"
- store the detailed share text in notes for auditability

Current persistence note: receipt scans and images are archived, linked to the
created transaction with durable `receiptScanId` / `transactionId` fields, and
saved atomically with the transaction and optional Cover records. The detailed
share text is saved into transaction notes. Receipt items and split assignments
remain nested in the versioned scan result for v1.

### Fallback iframe contract

If the HTML app is hosted at `apps/web/public/ocr/index.html`, `/tools/ocr` may iframe it. The iframe must communicate through `postMessage`; the parent should avoid scraping iframe DOM/localStorage except as a last-resort debug tool.

The current prototype loads Tailwind, Lucide, Google Fonts, and the AI model over the network. For the fallback iframe, either vendor those static assets into the app or clearly mark the OCR tool as online-only. Camera and clipboard permissions should be granted explicitly by the parent iframe attributes.

Readiness handshake (posted once on load). A frame refused by `frame-ancestors` still fires `load` and a `HEAD` probe still returns 200, so the absence of this message is the parent's only signal that the panel is blank because framing was blocked:

```js
window.parent.postMessage({
  type: "urdfi:ocr-bridge-ready",
  version: 1
}, "*");
```

Preferred message:

```js
window.parent.postMessage({
  type: "urdfi:receipt-scan-result",
  version: 1,
  payload: receiptScanResult
}, "*");
```

Text fallback message:

```js
window.parent.postMessage({
  type: "urdfi:share-details-text",
  version: 1,
  text: copiedDetailedBillText
}, "*");
```

All bridge messages use `targetOrigin: "*"`, because the iframe is sandboxed without `allow-same-origin` and therefore posts from an opaque origin — `"*"` is the only value a sender in that state can legally use. That does not leak: `/ocr/*` is framable by its own origin only (see `apps/web/public/_headers`), so nothing else can be the parent.

Correspondingly the parent must **not** authenticate by `event.origin` — it arrives as `"null"`. It compares `event.source === iframeRef.current.contentWindow` instead, then requires `version === 1` and validates the payload shape, then offers "Create transaction" and "Create Cover" actions.

### Share-details text import

UrdFi should also provide a paste/import box for the detailed bill text. This covers the case where the OCR page can only copy text to the clipboard.

Parser requirements:

- Accept both summary and detailed export formats.
- Extract header/merchant/date when possible, but do not require them.
- Extract member names and `Total due` lines as the source of truth.
- Extract `Total Paid`, `Subtotal`, and `Discount` when present.
- Parse currency-formatted amounts robustly (`IDR 12,345`, `Rp 12.345`, `$12.34`, negative discounts).
- Ask the user to confirm payer/me/source/category/date before creating the transaction.
- Store the original pasted text in transaction notes.

---

## 6. Theming notes

- **Logo**: a circular well with three roots flowing in (one shaped like a card, one like a phone, one like a coin — abstracted). Two-tone (primary accent + neutral).
- **Empty states**: small line drawings (a well, a leaf, a coin). Calm, not fantasy.
- **Accent**: user-pickable. Default a deep teal/green (water/well vibe).
- **Typography**: clean sans (e.g. Inter or similar system stack).

---

## 7. When you give the go-ahead

Completed milestones:

1. Bun workspace, Next.js app, TypeScript, PWA shell, static build, and
   Cloudflare Pages deployment path.
2. First-run setup, sources, categories, transactions, transfers, and learned
   categorization.
3. Cover, people, settlements, budgets, recurring rules, FX, reports, backups,
   app lock, WebAuthn unlock, and settings.
4. Native receipt scan, Gemini OCR settings, fallback OCR import, receipt split
   math, and receipt-focused unit tests.
5. Apache-2.0 license, security policy, open-source docs, and live app link.

Next milestones:

1. Finish Android release packaging: provide Bubblewrap signing password
   environment variables and produce a signed AAB.
2. Run the full verification set before submission:

```bash
bun run lint
bun run typecheck
bun run test
bun run test:e2e
bun run build
```

Then pause for release review before submitting to the competition.

---

*This plan intentionally leaves implementation tactics to the agent. Your choices/answers above are the only strict constraints.*
