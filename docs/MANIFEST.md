# Manifest Authoring Guide

This document describes every field of a Constellation module manifest
(`modules/<id>.yaml`). The authoritative source of truth is the Zod
schema in [`server/src/manifest-schema.ts`](../server/src/manifest-schema.ts);
this guide exists so authors don't have to read TypeScript to write
YAML.

## Top-level fields

| Field | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | kebab-case string | ✓ | — | Matches the filename stem; e.g. `binance-spot` |
| `name` | string ≤ 40 chars | ✓ | — | Shown in the UI |
| `version` | `MAJOR.MINOR.PATCH` | ✓ | — | Bumped per PR; the loader rejects drift |
| `type` | `data-widget` / `iframe` / `action-widget` | ✓ | — | Drives renderer selection |
| `category` | `trading` / `news` / `risk` / `system` / `misc` | ✓ | — | Used for filtering |
| `icon` | ≤ 8-char string | — | `📦` | Emoji or short label |
| `endpoint` | URL | ✓ for `data-widget` and `iframe` | — | The data source |
| `refresh` | `^\d+(s|m|h)$` | — | `60s` | Server poll cadence |
| `permissions` | string[] | — | `[]` | Free-form tags (`read:market`, `exec:shell` …) |
| `defaultSize` | `{ w: 1–12, h: 1–8 }` | ✓ | — | Grid spans |
| `config` | object | — | `{}` | Widget-specific options |

## Resource-limit declarations (H4, v1.0.0)

These fields are **advisory** in v1.0.0. They are surfaced in the UI and
echoed in the audit log so operators can see what each manifest claims
to need; the OS-level enforcement is a future milestone (see
[ROADMAP](../README.md#roadmap)).

```yaml
# Default values shown; both fields are optional in 1.0.0.
network_access: lan          # offline | lan | internet
fs_sandbox: module_dir       # none | module_dir | data_dir
```

| Value | Meaning |
| --- | --- |
| `network_access: offline` | The manifest declares it never opens a socket. Use for static `iframe`s and pure-CPU `data-widget`s that compute locally. |
| `network_access: lan` | The manifest only contacts RFC1918 / link-local hosts (the default — matches Constellation's LAN-only promise). |
| `network_access: internet` | The manifest reaches the public internet. Review the endpoint carefully. |
| `fs_sandbox: none` | The manifest may read any path the server process can reach. |
| `fs_sandbox: module_dir` | The manifest only reads/writes inside `modules/<id>/` (the default). |
| `fs_sandbox: data_dir` | The manifest only reads/writes inside the configured `DATA_DIR`. |

### Why defaults are permissive

Existing v0.x manifests keep loading without changes. New manifests are
encouraged to opt down to the tightest level they actually need; the
"Resources" column in the gallery view will surface drift between the
declared level and what the manifest actually does (based on the first
N seconds of traffic).

## `action` (action-widget only)

```yaml
action:
  command: ["./scripts/run.sh", "--once"]
  working_dir: modules/binance-spot
  timeout: 300                # seconds, 1..3600
  env_required: [BINANCE_KEY] # all must be present before run
  confirm: true               # require user click in the UI
  audit_level: exit_only      # or "full" to capture stdout/stderr sha
  show_recent_runs: 5
```

`working_dir` is resolved relative to the Constellation **project root**
(not the manifest file) so secrets and `node_modules` paths stay
portable. The execution guard is documented in
[`CONTRIBUTING.md`](../CONTRIBUTING.md#subprocess-safety).
