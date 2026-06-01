# UrdFi

UrdFi is a local-first personal finance app built with Next.js, TypeScript, Bun, Tailwind CSS, and shadcn-style components.

## Development

```bash
bun install
bun run dev
```

The web app lives in `apps/web`.

## Cloudflare Pages

- Build command: `bun run build`
- Build output directory: `apps/web/out`

The app is configured for a static export and avoids API routes/server runtime features.

