# Development Guide

Complement to `CONTRIBUTING.md` — covers the day-to-day workflow once
you have the repo cloned.

## Prerequisites

- Node 20.x (we use `node:` protocol imports and `structuredClone`)
- pnpm 9.x (the lockfile is pnpm; npm/yarn will install but break
  the workspace hoisting)
- 1 GB free disk for `node_modules` + build artifacts

## Bootstrap

```bash
git clone https://github.com/raymodny-ai/Constellation
cd Constellation
pnpm install
cp .env.secrets.example .env.secrets  # optional but recommended
chmod 600 .env.secrets
```

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev:web` | Vite dev server (port 5173) with HMR; talks to backend on 8521 |
| `pnpm dev:server` | tsx watch mode for the Hono server |
| `pnpm dev` | Runs `web` + `server` in parallel (uses `concurrently`) |
| `pnpm build` | Production build of the web bundle into `dist/` |
| `pnpm start` | Run the *built* server (`node dist-server/server/src/index.js`) |
| `pnpm typecheck` | `tsc --noEmit` for both projects |
| `pnpm lint` | ESLint (flat config, v9) |
| `pnpm format` | Prettier write across `src/`, `server/src/`, `modules/` |

## Project layout

```
.
├── server/                 # Hono backend
│   └── src/
│       ├── index.ts        # entry — wires middleware + routes
│       ├── auth.ts         # bearer token + auth/setup
│       ├── modules.ts      # manifest loader + routes
│       ├── manifest-schema.ts  # Zod schema
│       ├── actions.ts      # action-widget runtime (subprocess supervisor)
│       ├── secrets.ts      # .env.secrets manager
│       ├── audit.ts        # JSONL append-only log
│       ├── health.ts       # 30s periodic probe
│       ├── openapi.ts      # H10 — static spec + self-hosted docs
│       ├── logger.ts       # H1 — JSON logger + AsyncLocalStorage
│       └── metrics.ts      # Prometheus text-format
├── src/                    # React + Vite frontend
│   ├── app/                # router, theme, shell
│   ├── components/
│   │   ├── app/            # top-bar, health-banner, command-palette …
│   │   ├── shell/          # widget-frame (H8 viewport deferral lives here)
│   │   ├── widget-runtime/ # data-widget, iframe-widget, action-widget
│   │   └── ui/             # primitives
│   ├── hooks/              # use-in-viewport, use-global-shortcuts …
│   ├── pages/              # dashboard, secrets, settings, audit …
│   ├── stores/             # zustand
│   └── types/manifest.ts   # mirror of the Zod schema
├── modules/                # one *.yaml per widget
├── docs/                   # MANIFEST.md, HTTPS.md, DEVELOPMENT.md …
└── deploy/                 # constellation.service
```

## Hot-reload watch list

Both servers watch their own files.  When you change:

- `server/src/**/*.ts` — tsx restarts the backend (manifests auto-reload via the `modules/` watcher)
- `src/**/*.{ts,tsx}` — Vite HMR
- `modules/**/*.yaml` — the server's recursive `fs.watch` fires; failed yams keep the previous good copy and surface the error in the top-bar "模块" badge
- `.env.secrets` — secrets are read on every rotate / test call; you can edit the file directly, the secrets panel will pick it up on next refresh

## Adding a new widget

1. Drop `modules/<id>.yaml`.  See [`MANIFEST.md`](./MANIFEST.md) for the full schema.
2. The server picks it up within ~250 ms.  Check the top-bar manifest badge for status.
3. The widget renders on the dashboard.  If it's a `data-widget`, hit `pnpm dev:web` and confirm the JSON shape in DevTools.

## Adding a new env-var key

1. Append `MY_NEW_KEY=…` to `.env.secrets`.
2. Reference it in the manifest as `action.env_required: [MY_NEW_KEY]`.
3. Use it inside your action script via the standard process env (the
   `secrets` file is sourced into the child process env by
   `actions.ts`).

## Testing the lock / rollback flow

```bash
# Start the server
pnpm dev:server

# In another terminal — concurrent rotates will show "lock_timeout"
for i in 1 2 3 4 5; do
  curl -s -X POST -H "Authorization: Bearer $TOKEN" \
    -H 'content-type: application/json' \
    -d '{"value":"newval","confirm":"newval"}' \
    http://localhost:8521/api/v1/secrets/MY_KEY/rotate &
done; wait

# Check backups
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8521/api/v1/secrets/backups | jq
```

## Style

- `tsconfig` is strict; do not silence with `// @ts-ignore` — fix the type.
- Prettier: 2-space indent, single quotes, trailing commas.
- Lint rules: see `eslint.config.js`.  We do not allow `console.log`
  outside `server/src/logger.ts`; use `logger.info / warn / error`.
- New UI primitives go in `src/components/ui/` and follow the
  CVA-classname convention; do not import from `@/components/ui/*` in
  tests.
