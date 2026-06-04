# Changelog

All notable changes to Constellation are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
versioning follows [SemVer](https://semver.org/spec/v2.0.0.html).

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
