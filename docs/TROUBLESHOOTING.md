# Troubleshooting

Field-tested recipes for the things that go wrong.  Each section
starts with a symptom → most likely cause → fix.

## "401 Unauthorized" on every request

**Cause:** the Bearer token in `localStorage` is missing or stale
(setup hasn't run, or the data dir was wiped).

**Fix:**

1. Confirm the server has run at least once (it creates
   `data/.constellation.token` on first boot).
2. Re-run first-time setup:
   ```bash
   curl -s -X POST http://localhost:8521/api/v1/auth/setup
   ```
   Copy the returned `token` into the UI's "Setup" dialog (or set
   `localStorage.constellation:token` manually in DevTools).
3. If the data dir is fresh, the rotation also wipes audit history —
   expect "0 events" in the audit page.

## `lock_timeout` when rotating a secret

**Cause:** another process is mid-rotation, or a previous run crashed
holding the lock.

**Fix:**

```bash
# Inspect
ls -la data/.env.secrets.lock

# If it's a leftover from a crashed predecessor, remove it
rm -f data/.env.secrets.lock

# Retry the rotate from the UI
```

The lock auto-clears after 5s, so you can also just wait a beat.

## Manifest badge in the top-bar shows red

**Cause:** at least one yaml in `modules/` failed to parse; the loader
restored the previous good copy of that id (H2) but still records
the failure for visibility.

**Fix:**

1. Open the top-bar badge → click "重载" to retry.
2. If the error persists, check the structured log:
   ```bash
   jq 'select(.msg == "manifest_load_failed")' data/logs/constellation.$(date +%F).log
   ```
3. Fix the offending yaml — the loader will pick it up within ~250 ms
   via the recursive `fs.watch`.

## Health banner says "探针数据已过期" forever

**Cause:** the periodic probe can't reach the upstream endpoints, or
the server has been running for >60s without a successful probe.

**Fix:**

1. Click the rotate icon on the banner to force a one-shot probe.
2. If that still times out, one of the data-widget endpoints is
   unreachable.  Check `curl` from the same host as the server.
3. As a last resort, the cache resets on every `/health?fresh=1`.

## PWA install prompt never appears

**Cause:** non-secure context.  See [`HTTPS.md`](./HTTPS.md) for the
three supported paths.

## Service worker registers then unregisters

**Cause:** the page is being served from `http://` on a non-local
hostname.  Chrome silently drops the registration.

**Fix:** switch to one of the HTTPS paths.  If you're sure the cert
is fine but Chrome still drops it, check the *Application → Service
Workers* panel for the actual error string.

## Subprocess action runs but produces no output

**Cause:** the `command` array has a shell-only path, or
`working_dir` doesn't exist on this host.

**Fix:**

1. Use an absolute path or a shebang-resolved script:
   ```yaml
   command: ["/usr/bin/env", "bash", "./run.sh"]
   ```
2. Verify `working_dir` resolves relative to the project root (NOT
   the manifest file).  See [`MANIFEST.md`](./MANIFEST.md).
3. Re-run with the audit page open — the `complete` / `fail` event
   carries the `error` string.

## Browser shows "Mixed content" errors

**Cause:** the dashboard is on `https://` but a `data-widget`
endpoint is on `http://`.

**Fix:** either terminate TLS in front of the upstream (preferred), or
switch the dashboard back to `http://` for now.  In v2, per-manifest
`network_access: lan` will refuse to fetch `internet` URLs.

## Out of disk

**Cause:** audit logs grow forever if you raised
`CONSTELLATION_AUDIT_DAYS`.  Or the backup pruner is disabled
(env var set to 0).

**Fix:**

```bash
du -sh data/
du -sh data/audit/
du -sh data/logs/
du -sh data/.env.secrets.bak-*
```

Trim the largest directory; the retention sweep runs every 6h but you
can force it by restarting the server.

## Port already in use

**Cause:** another process bound 8521.

**Fix:**

```bash
# macOS / Linux
lsof -i :8521
# Windows
netstat -ano | findstr :8521
```

Or set `CONSTELLATION_PORT` to a different port.

## Token rotated, but old token still works for a moment

**Cause:** Bearer validation caches nothing (every request re-checks
`data/.constellation.token`), so this should be instant.  If you
observe a delay, you're looking at a CDN / service-worker cache —
hard-reload the dashboard.

## Where the logs live

| Stream | Path | Rotation |
| --- | --- | --- |
| App log | `data/logs/constellation.YYYY-MM-DD.log` | 50 MB or daily |
| Audit (actions) | `data/audit/actions-YYYY-MM-DD.jsonl` | `CONSTELLATION_AUDIT_DAYS` (default 90) |
| Audit (secrets) | `data/audit/secrets.jsonl` | same, trimmed in place |
| Metrics | `GET /api/v1/metrics` | on-demand |
| Service worker | DevTools → Application | n/a |

The structured log line carries `request_id`, so a UI error
(`HTTP 500 …`) can be cross-referenced to the server side via:
```bash
grep "req_xxxxxxxx" data/logs/constellation.$(date +%F).log
```

## Prometheus 抓取

**症状：** Prometheus 报 `server returned HTTP status 401` 或
`expected HTTP 200 OK` 在拉取 `constellation` job 的时候。

**原因：** 从 1.0.1 起，`/api/v1/metrics` 改为 Bearer 保护（round-4
audit `S4`）。原先依赖 LAN-only 作为信任边界的设计被收紧，所有
内部计数器不再向网络上的每个设备开放。

**修复：** 把 Bearer 加到 `prometheus.yml`：

```yaml
scrape_configs:
  - job_name: constellation
    metrics_path: /api/v1/metrics
    scheme: http  # LAN-only; HTTPS 留待 v1.1+
    static_configs:
      - targets: ['<host>:8521']
    bearer_token: <paste-constellation-token>
    # 或者从文件读，避免 token 出现在 git 中：
    # bearer_token_file: /etc/prometheus/constellation.token
```

**取 token 的方法：**

1. **从日志：** 第一次启动时服务会把 token 打印到
   `data/logs/constellation.YYYY-MM-DD.log`，形如
   `generated new API token at ...` 那一行下方会有
   `banner: http://localhost:8521/?token=...`。从 query string 取即可。
2. **从 setup 端点（首次）：** 如果是全新部署，可先
   `curl -X POST http://<host>:8521/api/v1/auth/setup` 拿到 JSON
   响应里的 `token` 字段。
3. **轮换后：** 走 UI 的「Settings → Secrets / Token」面板，或者
   `POST /api/v1/auth/setup` 携带旧的 `current` 字段进行旋转。旋转
   后旧 token 立即失效，记得同步更新 Prometheus 配置 / 重启。

**安全注意：** 把 `bearer_token_file` 放在 `/etc/prometheus/` 下、
`chmod 600`、只让 prometheus 进程可读，不要把它写进 git。token
等价于 LAN 上的 root 权限（可触发 action、可轮换 secret），泄露
等于把整台机器交给对方。

