# Contributing To UrdFi

Contributions are welcome. UrdFi is early, so the best changes are focused,
discussed, and easy to review.

## Before Opening A Pull Request

Every pull request needs an open issue first. You may open it yourself. The
issue gives everyone a place to agree on the problem, expected behavior, and
rough approach before code arrives.

Use the GitHub issue tracker at
[daskodierer/UrdFi](https://github.com/daskodierer/UrdFi/issues).

Good issue topics include:

- Bugs with clear reproduction steps.
- Small product improvements.
- Documentation gaps.
- Test coverage gaps.
- Accessibility or privacy improvements.
- Refactors that remove complexity.

For larger features, wait for agreement in the issue before starting the
implementation.

## Development Setup

```bash
bun install
bun run dev
```

The main app is in `apps/web`.

## Pull Request Checklist

Before requesting review, run the checks that match your change:

```bash
bun run lint
bun run typecheck
bun run test
```

For user-facing workflow changes, also run:

```bash
bun run test:e2e
```

Docs-only changes do not need the full test suite unless they change examples,
scripts, or commands.

## Commit Style

Use concise imperative commit messages, like the existing history:

- `Add receipt backup tests`
- `Fix Cover settlement totals`
- `Update Android TWA tooling`

Keep commits focused. If a change mixes unrelated concerns, split it.

## Code Guidelines

- Prefer TypeScript types that make invalid finance states hard to represent.
- Keep financial math in library modules with unit tests.
- Keep React components focused on interaction and presentation.
- Preserve the local-first model: no accounts, telemetry, or hidden backend.
- Treat receipt images, backups, API keys, and finance records as sensitive.
- Avoid storing secrets in source, tests, screenshots, or docs.
- Keep UI changes accessible and keyboard-friendly.
- Follow the existing Tailwind and shadcn-style component patterns.
- Avoid broad rewrites unless the issue is specifically about structure.

## Privacy And Security Expectations

Privacy is a project constraint. Contributions should not add analytics,
tracking, cloud sync, remote persistence, or bundled secret keys without
maintainer agreement.

Security-sensitive changes should include tests or a clear manual verification
note. This includes changes to:

- App lock behavior.
- Encryption and key derivation.
- Backup import/export.
- Receipt image storage.
- OCR provider settings.
- Wipe-all behavior.

## Android Contributions

The Android TWA target is work in progress. Keep generated Android artifacts,
keystores, APKs, AABs, and local Bubblewrap outputs out of Git unless an issue
explicitly says otherwise.

Use the Android notes in [apps/android/README.md](apps/android/README.md) and
the TWA scripts in `package.json`.

## Licensing

By contributing, you agree that your contribution may be distributed under the
same license as the project: PolyForm Noncommercial License 1.0.0.

You must have the right to submit the work. Do not copy code, assets, generated
output, or documentation from another project unless its license is compatible
and the source is clearly credited.
