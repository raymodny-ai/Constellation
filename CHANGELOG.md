# Changelog

All notable changes to Constellation are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-06-04

Patch release — closes the round-4 audit.  Closes **9 items** (6 high,
1 medium, 2 low-priority focus) without any breaking API changes.  The
container image, the Bearer-token format, the manifest schema, and the
`/api/v1` surface are all source-compatible with 1.0.0.

### Security (high priority)

- **`S1` HTTP security headers** (`server/src/security-headers.ts`).
  Adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, a tight `Content-Security-Policy`
  (no `unsafe-inline` scripts; `frame-ancestors 'none'`; jsdelivr
  whitelisted only for the Scalar docs UI), `Permissions-Policy`
  disabling camera / mic / geolocation / payment / usb / motion
  sensors, and `Cross-Origin-{Opener,Resource}-Policy: same-origin`.
  HSTS is intentionally **omitted** (LAN origin; sticky HTTPS would
  be harmful when the cert may not be present).
- **`S3` three-tier in-memory rate limit** (`server/src/rate-limit.ts`).
  Public routes 60/min/IP; authed 600/min/token SHA-256 prefix;
  sensitive (action start, secret rotate) 10/min/token.  LRU-capped
  at 10,000 keys.  Zero new dependencies.
- **`S4` `/api/v1/metrics` is now Bearer-protected.**  The previous
  design relied on LAN-only as the trust boundary; exposing
  `action_runs_*` counters to every device on the network is
  unnecessary.  Operators running a Prometheus sidecar add the
  Bearer to `prometheus.yml` — see the new
  [Prometheus 抓取](docs/TROUBLESHOOTING.md#prometheus-抓取) section.
- **`S6` manifest prototype-pollution defense.**  `js-yaml`'s
  `load()` is *safe* against `__proto__` itself, but a custom
  `config:` block still walks through `z.record(z.any())` and can
  be coerced into `{ "__proto__": {...} }`.  The schema now
  rejects `__proto__` / `constructor` / `prototype` keys anywhere
  in the tree, with a clear path-annotated error.  Belt-and-suspenders:
  `modules.ts` runs the same check on the raw yaml *before* Zod
  parsing.
- **`A5` graceful shutdown orchestrator** (`server/src/index.ts`
  `shutdown()`).  Idempotency guard, 15s hard-kill fallback, and
  ordered teardown: stop health probe → stop action supervisor →
  close manifest watcher → `closeAllStreams()` (flip
  `SHUTTING_DOWN`, mark every live run `FAILED / server_shutdown`,
  drop SSE subscribers) → drain HTTP (10s budget) →
  `killAllChildren(3_000)` (SIGTERM → 3s wait → SIGKILL the tree).
  `SIGINT` and `SIGTERM` both route through the same orchestrator.
- **`D1` pinned production dependencies.**  `hono@4.6.13`,
  `js-yaml@4.1.0`, `zod@3.24.1` are now exact-pinned (no caret).
  New `.github/workflows/ci.yml` runs typecheck + lint + test +
  build + `npm audit --audit-level=high --omit=dev` on Node 20
  and 22 for every push and PR.  Dockerfile also surfaces the
  audit output during image build (non-failing, just visible).

### Quality

- **`Q4` timing-safe bearer-token compare** (`server/src/auth.ts`).
  Plain `!==` leaks the matched-prefix length via response
  timing; `crypto.timingSafeEqual` (with a length pre-check so the
  function isn't called with mismatched Buffer lengths) closes
  that side channel.

### UX

- **`A4` OpenAPI docs UI** (`server/src/openapi.ts`).  The
  hand-rolled HTML page (commit `1ee2c0a`) is replaced with
  Scalar (`@scalar/api-reference@1` from jsdelivr) — same-origin
  spec fetch, full "try it" panel, search, dark mode, request /
  response examples.  Five spec-drift items fixed in the same
  pass: `/secrets/audit` was missing; `/actions/runs/{runId}` was
  the wrong param name (actual is `:run_id`); `/actions/runs/:run_id/stream`
  (the SSE endpoint) was undocumented; `/audit?format=json` is
  the *default* (only `csv` / `jsonl` actually flip the response);
  `/metrics` security was `[]` instead of the now-correct
  Bearer-required.
- **`P4` mobile iframe-link-card** (`iframe-link-card.tsx`).
  Three small UX wins for the mobile-only iframe fallback: a
  "Copy URL" button (with `navigator.clipboard.writeText` and a
  `document.execCommand` fallback for older browsers), a desktop
  hint so the user knows why this is a card and not the iframe
  itself, and a visible hostname preview so the user knows where
  the link goes before tapping.

### Verified

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 errors (53 pre-existing warnings)
- `npm run build` — frontend + backend both succeed
- `npm audit --audit-level=high --omit=dev` — clean
- Manual shutdown test: `kill -TERM <pid>` → "received SIGTERM,
  draining…" → "reaped N child process(es)" → "shutdown complete"
  → exit 0, all within 5s.

## [1.0.0] - 2026-06-04

The first stable release.  Closes the round-2 and round-3 audits from
the project analysis report.  Below is the user-facing summary; every
internal commit since `0.9.x` is preserved by `git log`.

### Added (high priority)

- **Structured JSON logger** (`server/src/logger.ts`) with per-request
  `request_id` correlation, file rotation, and Bearer-token
  sanitization.  Replaces the old `console.log` pipeline.
- **Manifest hot-reload with per-id rollback** (`modules.ts` H2).  A
  bad yaml no longer wipes the whole dashboard — the previous good
  copy of that id is restored, the failure is logged and surfaced
  via a `failureCount` badge in the top-bar.
- **Cross-process file lock for secret rotation** (`secrets.ts` H3).
  `mkdir`-based lock with 5s exponential backoff, plus post-write
  format validation and a 1-hour pruner that caps `*.bak-*` at
  `CONSTELLATION_SECRETS_BACKUPS` (default 5).
- **Resource-limit declarations in manifest** (`MANIFEST.md` H4).
  New `network_access` and `fs_sandbox` fields are advisory in
  1.0.0 — they show up in the gallery and audit log so operators
  can review drift, with OS-level enforcement planned for 1.1.

### Added (medium priority)

- **30-second periodic health probe** with cached snapshot, stale
  flag, and an in-app warning banner (`health.ts`, `health-banner.tsx`
  H5).
- **Loopback-only self-restart endpoint** at `POST /api/v1/_self/restart`
  (H5) — the CLI / system tray can bounce the server without
  requiring a Bearer.
- **Filterable / exportable audit page** at `/settings/audit` with
  CSV + JSONL downloads, server-side filters, and a
  `CONSTELLATION_AUDIT_DAYS` retention env var (default 90; H6).
- **`/audit?format=csv|jsonl`** bulk export.
- **`/secrets` audit file is now trimmed in place** alongside the
  daily `actions-*.jsonl` files (H6).
- **Keyboard shortcuts** `r` (refresh), `s` (settings), `Esc` (close
  dialogs), `?` (open shortcut help), plus a dedicated
  `ShortcutHelpDialog` (H7).
- **Viewport-based widget loading** via `useInViewport` +
  `WidgetFrame.deferUntilVisible`; data-widgets don't fire their
  fetch until the card is within ~300 px of the viewport (H8).
- **PWA HTTPS banner** in the shell + `docs/HTTPS.md` covering
  Tailscale Funnel, mkcert, and reverse-proxy paths (H9).
- **Static OpenAPI 3.0 spec** at `/api/v1/openapi.json` and a
  minimal self-hosted docs page at `/api/v1/docs` (H10).
- `GET /modules/{id}` and `GET /modules/{id}/data` aliases (H10).
- `GET /api/v1/health` returns a `nextProbeAt` and `stale` flag (H5).

### Added (low priority)

- `docs/DEVELOPMENT.md` — day-to-day workflow, layout, and style
  guide for contributors.
- `docs/TROUBLESHOOTING.md` — symptom → fix recipes for the common
  breakage modes.
- `docs/HTTPS.md` — Tailscale / mkcert / reverse-proxy paths.
- `docs/MANIFEST.md` — full manifest field reference.
- `install.sh` — non-Docker one-shot install.
- `deploy/constellation.service` — hardened systemd unit.
- `.env.secrets.example` — copy-and-fill template.

### Security

- All `/api/v1/*` routes now require a Bearer token, except the
  explicit public surface: `/health`, `/metrics`, `/auth/setup`,
  `/modules/_status`, `/openapi.json`, `/docs`, `/_self/restart`.
- CORS preflight is now Local-Network-Access aware
  (`Access-Control-Allow-Private-Network: true`), required for
  public-origin → private-IP requests under Chromium 138+.
- Bearer tokens are SHA-256 fingerprinted in the audit log so
  pre-rotation and post-rotation events can be told apart.

### Notes for upgraders

- The `audit.jsonl` file from `0.9.x` (if any) is *not* auto-imported
  into the new `data/audit/secrets.jsonl` stream; the new stream
  starts empty on first run after upgrade.  Historical data is
  preserved on disk under whatever filename your 0.9.x release used.
- Manifest authors adding new fields (`network_access`,
  `fs_sandbox`) are advised to set them; the loader applies the
  same defaults (`lan` / `module_dir`) that 0.9.x manifests had
  implicitly, so existing yams keep loading unchanged.
