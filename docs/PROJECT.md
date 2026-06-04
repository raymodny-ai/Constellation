# Constellation Web UI — 项目总览

> **版本**：v1.0.0（2026-06-04 首个稳定版）
> **仓库**：`raymodny-ai/Constellation`
> **定位**：LAN-only 的项目、脚本、密钥统一聚合面板

本文档是 **Constellation** 的"一份就够"的项目总览。它把 `README.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`docs/DEVELOPMENT.md`、`docs/MANIFEST.md`、`docs/TROUBLESHOOTING.md`、`docs/HTTPS.md` 中需要长期记忆的内容收拢到同一处；新成员 onboarding、PR 描述、对外宣讲都可以直接复用本文档。

---

## 1. 项目定位与目标

### 1.1 一句话

> **Constellation** 是一个本地网络（LAN）内的项目聚合运维面板 —— 在 NAS / 家用服务器 / 工作站上启动一次，局域网内任何设备打开浏览器就能统一观测 Qlib1、Horizon、CRO 风险、系统健康等模块，一键触发已注册的运维脚本，并在 UI 中查看 / 测试 / 轮换所有 `.env.secrets` 中的 Key。

### 1.2 是什么 / 不是什么

| 是 | 不是 |
| --- | --- |
| 单用户、自托管、LAN-only 的项目聚合仪表盘 | 不是云服务（v1 严格 LAN-only，不上 HTTPS / 反向代理） |
| 可插拔 Widget 系统（写一个 yaml + 选个 renderer 就接入） | 不是多用户系统（单用户 + 单 Bearer token） |
| 远程脚本触发（SSE 实时日志、xterm.js 渲染） | 不是完整离线（service worker 仅缓存 App Shell；API 必须在线） |
| 统一密钥面板（5 个内置测活端点 + 自动备份 + 一键回滚） | 不是 SaaS 替代品（不引入 prom-client、对象存储、第三方推送） |

### 1.3 适用场景与目标用户

- **个人 / 小团队**已经把一堆"看板""机器人""跑批脚本"部署在同一台机器或同一段 LAN 上，需要一个**集中入口**而不是十几条书签
- 场景示例：量化研究（Qlib1 / CRO / Horizon 摘要）+ 行情快讯（CFTC 持仓极值、自选股快讯）+ 系统监控（时钟、磁盘、容器状态）+ 临时脚本（生成 PDF 报告、重启服务、清理缓存）
- **目标用户**：
  - 部署者：本人或单人值守的家庭实验室管理员
  - **唯一**操作者：拥有 Bearer token 的同一用户
  - **不**面向：公众互联网用户、需要 RBAC / 多租户的团队、需要审计合规的行业

---

## 2. 核心特性概览

### 2.1 三大 Widget 类型

Constellation 仪表盘里的每个模块都是一个 widget。YAML `type` 字段决定它的渲染器：

| 类型 | 行为 | 典型用途 | 安全等级 |
| --- | --- | --- | --- |
| `data-widget` | 后端按 `refresh` 周期 HTTP GET `endpoint`，原样回吐给前端组件 | 行情、监控摘要、面板 JSON | 低（只读） |
| `iframe` | 在卡片里直接嵌入一个 URL（需目标站点允许 `X-Frame-Options`） | Grafana、Qlib1 Web、移动端降级为"外链跳转"卡片 | 低（同源策略下） |
| `action-widget` | 点击 ▶ 触发一个**子进程**，stdout / stderr 通过 SSE 推到 xterm.js 终端 | 生成 PDF / 重启服务 / 清理缓存 | **高**（受白名单 + 沙箱约束） |

最小示例分别对应 `modules/horizon-summary.yaml`（data）、`modules/qlib1-summary.yaml`（iframe）、`modules/cro-now.yaml`（action）。详见 [§6 如何添加一个新模块](#6-如何添加一个新模块)。

### 2.2 统一密钥管理（`/#/settings/secrets`）

- **绝不展示明文**：每个 key 表格行只显示 `首 4 + 末 4 指纹` 和 `12 位 SHA-256 摘要`
- **Test 测活**：内置 5 个端点（DeepSeek / MiniMax / Apify / AlphaVantage / EODHD），`EDGAR_IDENTITY` 只做 email 格式校验；可在 `server/src/secret-testers.ts` 注册自定义测活
- **Rotate 轮换**：粘贴新值 → 二次确认（`confirm` 字段必须与 value 一致）→ 自动 cp 备份 → 原子写入（解析字典 → 篡改 → 重序列化 → `tmp + rename`）→ chmod 600
- **Rollback 回滚**：从备份列表任选一个时间点，一键恢复；恢复前当前状态会先备份为 `*-prerollback`
- **依赖图谱**：manifest 中 `action.env_required` 引用的 key 缺失时，ActionRunner 上会挂 ⚠ 警告徽章，点击强行触发会弹拦截 modal

### 2.3 远程动作触发（action-widget）

- **实时日志**：stdout → xterm 绿底白字；stderr → 红字；`\x1b[..m` ANSI 转义码自动渲染
- **运行互斥**：同一 `action_id` 第二次 POST 返回 409 + `conflicting_run_id`，前端自动切到观察已有 run 的 SSE
- **超时强杀**：默认 600s 后 `process.kill(-pgid, SIGKILL)`（Linux）/ `taskkill /T /F`（Windows），杀整棵进程组，避免僵尸守护进程
- **历史回看**：`show_recent_runs: 5` 显示最近 5 次运行的退出码 + 日志回放
- **审计**：每次 run 完整记录到 `data/audit/actions-YYYY-MM-DD.jsonl`，含 `user_token_fingerprint`（token SHA-256 前 12 位）

### 2.4 PWA 优化

- `public/manifest.webmanifest` + `vite-plugin-pwa` 注入的 service worker（缓存 App Shell）
- `index.html` 含 Apple `apple-mobile-web-app-capable` 系列 meta，iOS Safari 可"添加到主屏幕"
- **HTTPS 是安装前置**：LAN 内 `http://192.168.x.x` 不被浏览器认作 secure context，service worker 会**静默** unregister；详见 [§10 运维与排障指引](#10-运维与排障指引) 与 `docs/HTTPS.md`

---

## 3. 技术架构

### 3.1 顶层数据流

```
┌─────────────────────────── 浏览器 (React 18) ───────────────────────────┐
│  Vite 5 + Tailwind 3 + shadcn/ui primitives                              │
│  状态：Zustand (布局/主题) + TanStack Query (server state)               │
│  路由：react-router-dom v6                                               │
│  渲染：xterm.js (action 日志) + react-grid-layout (桌面布局)             │
└────────────────┬─────────────────────────────────────┬──────────────────┘
                 │ HTTP / SSE                           │ Service Worker
                 │ (Authorization: Bearer <token>)      │ (App Shell cache)
┌────────────────▼─────────────────────────────────────▼──────────────────┐
│  Hono on Node 20 (ESM)  ─── @hono/node-server                            │
│  - 认证: Bearer token (server/src/auth.ts)                               │
│  - 路由: modules / actions / secrets / audit / health / openapi          │
│  - Manifest: 递归 fs.watch + Zod 校验 + 热加载回滚                       │
│  - Action: child_process + setTimeout(SIGKILL) + SSE 推送               │
│  - 密钥: parse dict → mutate → atomic rename (chmod 600)                │
│  - 日志: 结构化 JSON + AsyncLocalStorage<request_id>                     │
└────────────────┬─────────────────────────────────────┬──────────────────┘
                 │ HTTP GET                              │ spawn()
        ┌────────▼──────────┐                  ┌────────▼─────────┐
        │ 上游 data-widget  │                  │ 用户脚本（python3 │
        │ (Qlib1 / Horizon) │                  │  / bash / node …）│
        └───────────────────┘                  └──────────────────┘
```

### 3.2 技术栈清单（`package.json`）

| 范畴 | 选型 | 备注 |
| --- | --- | --- |
| 前端框架 | React 18 + Vite 5 | TS 严格模式，HMR |
| 样式 | Tailwind 3 + CVA + tailwind-merge | 自建 ui primitives |
| 状态 | Zustand 5 + TanStack Query 5 | UI 状态 vs 服务端状态分离 |
| 路由 | react-router-dom v6 | hash 路由（`/#/settings/secrets`） |
| 终端 | xterm.js 5 + addon-fit | 5000 行环形缓冲 |
| 后端框架 | Hono 4 + @hono/node-server 1.13 | ESM，Node 20+ |
| 校验 | Zod 3 | manifest schema |
| YAML | js-yaml 4 | manifest 解析 |
| 构建 | tsc 5.7 + tsx 4.19 (dev) | 同时编前端 + 后端 |
| Lint | ESLint 9 (flat config) | TS strict，禁 `any` |
| 测试 | Vitest 2 | （占位，未广泛使用） |
| PWA | vite-plugin-pwa 0.21 | 注入 sw.js |

### 3.3 关键依赖决策（参考 `CONTRIBUTING.md` 与可研分析报告）

| 关注点 | 决策 | 文件 |
| --- | --- | --- |
| **PWA / Service Worker** | 在 `isSecureContext === false` 时**静默**跳过注册 | `src/lib/pwa.ts` |
| **Local Network Access** | 跨网段 fetch 自动附 `private-network-access: true` header；CORS 响应加 `access-control-allow-private-network: true` | `src/lib/secure-fetch.ts`, `server/src/index.ts` |
| **prom-client 不引入** | 已有 `server/src/metrics.ts` 自写的 Prometheus 0.0.4 文本格式就够用，刻意不增加依赖 | `server/src/metrics.ts` |
| **海量日志渲染** | xterm.js（Canvas/WebGL）+ 5000 行环形缓冲，避免 DOM 节点爆栈 | `src/components/widgets/action-runner.tsx` |
| **Action 进程组** | Linux `process.kill(-pgid, SIGKILL)` 杀整棵树；Windows `taskkill /T /F` | `server/src/actions.ts` |
| **Action 互斥** | 同一 `action_id` 第二次 POST 返回 409 + `conflicting_run_id` | `server/src/actions.ts` |
| **密钥原子写** | 解析为 dict → 篡改 → 重序列化 → `tmp + rename`，**绝不**用 regex 替换原行 | `server/src/secrets.ts` |
| **跨进程文件锁** | `mkdir` + 5s 指数退避（EEXIST 原子）；写后格式校验 | `server/src/secrets.ts` |
| **布局断点隔离** | 桌面 / 平板 / 移动三套独立 layout，避免手机小屏压缩覆盖桌面摆位 | `src/stores/layout-store.ts` |
| **iframe 移动端降级** | `<768px` 渲染为"外链跳转"卡，避免 iOS Safari 嵌套撑高 | `src/components/widget-runtime/iframe-link-card.tsx` |
| **日志结构化** | JSON 一行一条 + `request_id` 关联；不打印 token；50MB / 天 滚动 | `server/src/logger.ts` |

---

## 4. 目录结构说明

```
constellation/
├── server/                 Hono 后端
│   ├── tsconfig.json       (→ server/src/)
│   └── src/
│       ├── index.ts        入口：装配中间件 + 路由 + watch + 探针
│       ├── auth.ts         Bearer token + auth/setup（H1/H2 衔接）
│       ├── manifest-schema.ts   Zod schema（详见 §7）
│       ├── modules.ts      manifest 加载 + 路由注册 + 热加载回滚（H2）
│       ├── actions.ts      action-widget 运行时（subprocess supervisor）
│       ├── secrets.ts      .env.secrets 轮换 / 测活 / 备份 / 锁（H3）
│       ├── audit.ts        JSONL append-only + 过滤 + 导出（H6）
│       ├── health.ts       30s 周期探针 + 缓存快照（H5）
│       ├── openapi.ts      静态 OpenAPI 3.0 + 自托管 docs 页面（H10）
│       ├── logger.ts       结构化 JSON 日志 + AsyncLocalStorage（H1）
│       ├── metrics.ts      Prometheus 0.0.4 文本格式（自写）
│       └── secret-testers.ts  内置 + 自定义 key 测活注册
│
├── src/                    React + Vite 前端
│   ├── main.tsx            应用入口
│   ├── app/                路由（router.tsx）、主题、Shell
│   ├── components/
│   │   ├── app/            top-bar、health-banner、command-palette、…
│   │   ├── shell/          widget-frame（H8 viewport deferral 落点）
│   │   ├── widget-runtime/ data-widget / iframe-widget / action-widget 容器
│   │   ├── widgets/        内置具体组件（如 action-runner.tsx 用 xterm.js）
│   │   └── ui/             shadcn/ui 风格 primitives
│   ├── hooks/              use-in-viewport、use-global-shortcuts…
│   ├── pages/              dashboard、secrets、audit、settings…
│   ├── stores/             zustand（layout、theme、auth）
│   ├── lib/                pwa、secure-fetch、cn、…
│   └── types/manifest.ts   镜像后端 Zod schema（前端类型入口）
│
├── modules/                ⭐ 唯一接入点 —— 一份 yaml 一个 widget
│   ├── horizon-summary.yaml    data-widget 示例
│   ├── qlib1-summary.yaml      iframe 示例
│   ├── cro-now.yaml            action-widget 示例
│   ├── qlib1-quotes.yaml
│   ├── cftc-movers.yaml
│   ├── cro-today.yaml
│   ├── restart-qlib1.yaml      action-widget（系统运维）
│   ├── system-clock.yaml       data-widget
│   ├── system-health.yaml      data-widget
│   ├── backup-system.yaml      action-widget
│   └── demo-sleep.yaml         action-widget（用来测超时）
│
├── docs/                   补充文档（独立文件，详见 [§11](#11-开发约定)）
│   ├── DEVELOPMENT.md
│   ├── MANIFEST.md
│   ├── HTTPS.md
│   └── TROUBLESHOOTING.md
│
├── deploy/
│   └── constellation.service   硬化 systemd unit
│
├── data/                   运行时数据（gitignored）
│   ├── .constellation-token    Bearer token（chmod 600）
│   ├── audit/                  actions-YYYY-MM-DD.jsonl + secrets.jsonl
│   ├── logs/                   constellation.YYYY-MM-DD.log
│   └── module-cache/           data-widget 代理缓存（可清空）
│
├── public/                 PWA manifest + 图标
├── install.sh              非 Docker 一键安装
├── Dockerfile              多阶段构建
├── docker-compose.yml      一键部署
├── .env.secrets.example    密钥文件模板
├── CONTRIBUTING.md         模块作者上手指南
├── CHANGELOG.md            版本变更日志
└── README.md               项目简介（带 v1.0.0 徽章）
```

### 4.1 关键文件职责

| 文件 | 职责 |
| --- | --- |
| `server/src/index.ts` | Hono app 装配：CORS（LNA）→ request_id → 公共路由（health/metrics/auth-setup/_self/restart）→ 鉴权子路由（modules/actions/secrets/audit）→ 静态 dist + SPA fallback → 启动 manifest 监听 + 探针 |
| `server/src/manifest-schema.ts` | Zod schema + superRefine 跨字段规则；`parseRefresh()` 工具 |
| `server/src/modules.ts` | 扫描 `modules/*.yaml` → 用 schema 校验 → 失败时**回滚**到 LAST_GOOD 副本并 surface `failureCount` 徽章；暴露 `/modules`、`/modules/:id`、`/modules/:id/data`、`/modules/_status`、`/modules/_reload` |
| `server/src/actions.ts` | action-widget 状态机：argv 数组、env_required 白名单注入、固定 PATH、Linux detached 进程组、SSE 推 stdout/stderr、超时 SIGKILL、run_id 互斥 |
| `server/src/secrets.ts` | 解析 `.env.secrets` 为 dict；rotate/rollback 在 `mkdir` 锁内原子写；`validateWrittenFile` 写后回读校验；`startBackupPruner` 每小时裁剪到 `CONSTELLATION_SECRETS_BACKUPS`（默认 5） |
| `server/src/audit.ts` | append-only JSONL；`AuditFilter` 支持 `category/name/action/from/to/limit/format`；`toCsv()` 转换；`pruneOldAudit()` 同时裁 `secrets.jsonl` |
| `server/src/health.ts` | 30s 周期跑遍 data-widget endpoint；缓存 `HealthSnapshot`（含 `stale`、`nextProbeAt`）；`/api/v1/health` 返回缓存 |
| `server/src/openapi.ts` | 静态 OpenAPI 3.0 spec + 自托管 HTML 文档页；路由 `GET /openapi.json`、`GET /docs` |
| `src/hooks/use-in-viewport.ts` | IntersectionObserver 钩子，`rootMargin: '200px'`，首次进入后断开 |
| `src/components/shell/widget-frame.tsx` | `deferUntilVisible` prop；进入视口前不渲染数据；占位提示"滚动到此处时加载…" |
| `src/components/widget-runtime/widget-renderer.tsx` | 根据 manifest.type 选 data / iframe / action 容器；H8 默认给 data-widget 启用 defer |

---

## 5. 快速开始

### 5.1 方式 A：Docker（最省事）

```bash
# 1. 克隆
git clone https://github.com/raymodny-ai/Constellation
cd Constellation

# 2. 准备密钥文件（首次需要）
cp .env.secrets.example .env.secrets
chmod 600 .env.secrets
# 编辑 .env.secrets 填入真实 Key

# 3. 启动
docker compose up -d

# 4. 浏览器打开
open http://NAS:8521
# 首次访问从 `docker logs constellation` 复制 token 粘进 Setup 对话框
```

> `docker-compose.yml` 默认把宿主机 `.env.secrets` 挂到容器内 `/app/.env.secrets`（ro），并把 `./modules`、`./data` 也挂进去。`CONSTELLATION_PORT=8521`、`DATA_DIR=/app/data`。

### 5.2 方式 B：非 Docker（`install.sh`）

```bash
# 一键脚本会：检查 Node 20+ → 创建 data 目录 → 复制 .env.secrets 模板 → install + build
./install.sh

# 启动
PORT=8521 pnpm start

# 另一个终端：mint 首次 token
curl -s -X POST http://localhost:8521/api/v1/auth/setup

# 浏览器打开 http://localhost:8521，把 token 粘进 Setup
```

### 5.3 方式 C：开发模式

```bash
npm install
npm run dev          # concurrently 启动 :5173 (web) 和 :8521 (server)
# 前端走 Vite 代理转发 API 到后端
open http://localhost:5173
```

### 5.4 系统级守护（systemd）

```bash
sudo cp deploy/constellation.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now constellation
sudo journalctl -u constellation -f
```

`constellation.service` 启用了 `ProtectSystem=strict`、`NoNewPrivileges`、`MemoryDenyWriteExecute` 等硬化选项；只允许 `ReadWritePaths=/var/lib/constellation /etc/constellation`，详见 `deploy/constellation.service`。

### 5.5 验证安装

```bash
# 健康检查
curl -s http://localhost:8521/api/v1/health | jq

# 列出已加载的 manifest
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8521/api/v1/modules | jq

# 抓 Prometheus metrics
curl -s http://localhost:8521/api/v1/metrics | head -20
```

---

## 6. 如何添加一个新模块

模块的**唯一**接入点是在 `modules/<id>.yaml` 写一个 manifest。保存后后端会通过 `fs.watch` 在 ~250ms 内自动重载（不需要重启服务）。

### 6.1 data-widget（最常见）

后端只暴露一个 HTTP 端点，前端按 `refresh` 周期 GET 拉数据。

```yaml
# modules/horizon-summary.yaml
id: horizon-summary
name: "Horizon 今日摘要"
version: "1.0.0"
type: data-widget
category: news
icon: "🛰️"
endpoint: http://localhost:8522/api/v1/summaries/today
refresh: 5m
defaultSize: { w: 4, h: 4 }
```

后端 `endpoint` 要求：
- 返回 JSON
- 字段**稳定**，schema 变更请 `version` minor bump
- 10s 内响应（前端 fetch timeout 15s）

### 6.2 iframe（嵌入第三方页面）

```yaml
# modules/qlib1-summary.yaml
id: qlib1-summary
name: "Qlib1 概览"
version: "1.0.0"
type: iframe
category: trading
icon: "📈"
endpoint: http://localhost:8520/
refresh: 5m
defaultSize: { w: 8, h: 6 }
```

要求：
- 端点必须**允许嵌入**（很多 SaaS 默认 `X-Frame-Options: DENY`）
- 移动端（`<768px`）自动降级为"外链跳转"卡片（避免 iOS Safari iframe 嵌套撑高）

### 6.3 action-widget（高危，触发子进程）

```yaml
# modules/cro-now.yaml
id: cro-now
name: "立即生成 CRO 风险快报"
version: "1.0.0"
type: action-widget
category: risk
icon: "🚨"
action:
  command: ["python3", "/vol1/@apphome/trim.openclaw/data/workspace/cro_risk_report.py"]
  working_dir: "/vol1/@apphome/trim.openclaw/data/workspace"
  timeout: 600                       # 1..3600s，默认 300
  env_required:                      # 缺失 → 412
    - DEEPSEEK_API_KEY
  confirm: true                      # 默认 true，UI 弹确认
  audit_level: full                  # full | exit_only，默认 exit_only
  show_recent_runs: 5                # 0..20，默认 5
defaultSize: { w: 4, h: 5 }
```

#### 不可绕过的安全约束

1. **不可使用 `shell: true`** —— 任何把整段字符串塞给 shell 的写法都会被审计抓到
2. **不继承父进程 env** —— 只有 `env_required` 列出的 key 才会从 `.env.secrets` 读出来注入子进程；其它变量一律不可见
3. **PATH 强制替换** 为固定白名单：`/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`
4. **进程组隔离** —— Linux `process.kill(-pgid, SIGKILL)` 杀整棵树；Windows `taskkill /T /F`
5. **同 action 互斥** —— 同 `action_id` 第二次 POST → 409 + `conflicting_run_id`；前端自动切到观察已有 run 的 SSE

#### 子进程写日志

- stdout → SSE `event: stdout` → xterm 绿底白字
- stderr → SSE `event: stderr` → xterm 红字
- ANSI `\x1b[..m` 会被 xterm 正确渲染
- 推荐**用 `\n` 结束每一行**；xterm 不会自动加换行

#### 调试清单

| 现象 | 排查 |
| --- | --- |
| 跑不起来 / 412 missing env | 先在 `Settings → Secrets` 测活 `env_required` 里的 key |
| 跑了一半卡住 | `show_recent_runs: 5` 看历史 run；点 ▶ 重新跑会拿到新 uuid |
| 超时但子进程没死 | 子进程 fork 了守护进程；脚本里自己 `os.setpgrp()`，或把 `command` 改成显式 `exec` |
| 审计位置 | `data/audit/actions-YYYY-MM-DD.jsonl`，含 `user_token_fingerprint`（token SHA-256 前 12 位） |

### 6.4 自定义 env 测活

如果 `env_required` 里的 key 需要**特殊的连通性测试**（如数据库 TCP 握手、SSH 私钥 parse），在 `server/src/secret-testers.ts` 末尾注册：

```ts
testers.POSTGRES_DSN = testPostgres
testers.MY_CUSTOM_KEY = async (value) => {
  // 返回 { ok: boolean, status: string, note?: string }
}
```

注册后 `Settings → Secrets` 面板里点 "Test" 就会调用这个函数；未注册的 key 走通用启发式（仅做非空 / 长度检查）。

---

## 7. Manifest Schema 说明

权威定义在 `server/src/manifest-schema.ts`（Zod schema），配套阅读 `docs/MANIFEST.md`。下面用表格汇总：

### 7.1 顶层字段

| 字段 | 类型 | 必填 | 默认值 | 备注 |
| --- | --- | --- | --- | --- |
| `id` | `^[a-z0-9][a-z0-9-]*$` | ✓ | — | 与文件名同 stem；全局唯一 |
| `name` | 1..40 字符串 | ✓ | — | UI 显示名 |
| `version` | `^\d+\.\d+\.\d+$` | ✓ | — | SemVer；loader 拒绝 drift |
| `type` | `data-widget` / `iframe` / `action-widget` | ✓ | — | 决定 renderer |
| `category` | `trading` / `news` / `risk` / `system` / `misc` | ✓ | — | 过滤用 |
| `icon` | 1..8 字符串 | — | `📦` | emoji 或短标签 |
| `endpoint` | URL | data / iframe 必填 | — | 数据源 |
| `refresh` | `^\d+(s|m|h)$` | — | `60s` | 服务端轮询节奏 |
| `permissions` | string[] | — | `[]` | 自由标签（v1 未使用） |
| `defaultSize` | `{ w: 1..12, h: 1..8 }` | ✓ | — | 桌面布局跨度 |
| `config` | object | — | `{}` | 组件私有选项 |
| `network_access` | `offline` / `lan` / `internet` | — | `lan` | **H4 资源声明**（v1 仅声明，无 OS 强封顶） |
| `fs_sandbox` | `none` / `module_dir` / `data_dir` | — | `module_dir` | **H4 资源声明**（v1 仅声明） |
| `action` | ActionConfig | action-widget 必填 | — | 详见 §7.3 |

### 7.2 H4 资源限制声明（v1.0.0 行为）

`network_access` 与 `fs_sandbox` 是 **advisory 字段**：v1.0.0 不做 OS 级封顶，只在 gallery 视图和审计日志中 surface 出来，让运维能发现"manifest 自称只需要 lan 流量、实际打了 internet"这种漂移。OS 级强制是 v1.1+ 的事。

| 字段取值 | 含义 |
| --- | --- |
| `network_access: offline` | manifest 声明不开 socket（纯 CPU 计算 / 静态 iframe） |
| `network_access: lan` | 只连 RFC1918 / link-local —— **默认**，匹配 LAN-only 承诺 |
| `network_access: internet` | 访问公网；需要 review endpoint |
| `fs_sandbox: none` | 可读 server 进程能到的一切路径 |
| `fs_sandbox: module_dir` | 只读/写 `modules/<id>/` —— **默认** |
| `fs_sandbox: data_dir` | 只读/写 `DATA_DIR/` |

默认值故意宽松（`lan` + `module_dir`），让 0.x 的旧 manifest 加载不报错；新 manifest 鼓励向下收紧。

### 7.3 ActionConfig

```yaml
action:
  command: ["./scripts/run.sh", "--once"]      # 必填，argv 数组，1..20 项
  working_dir: modules/binance-spot            # 必填（**相对于项目根**）
  timeout: 300                                 # 1..3600s，默认 300
  env_required: [BINANCE_KEY]                  # 缺一不可；缺失 412
  confirm: true                                # 默认 true
  audit_level: exit_only                       # exit_only | full
  show_recent_runs: 5                          # 0..20
```

### 7.4 `superRefine` 跨字段规则

```ts
// manifest-schema.ts 末段
if (m.type === 'action-widget' && !m.action)   // ❌ action-widget 缺 action
if (m.type !== 'action-widget' && m.action)   // ❌ 非 action-widget 不允许 action
if (m.type === 'data-widget' && !m.endpoint)  // ❌ data-widget 缺 endpoint
if (m.type === 'iframe' && !m.endpoint)       // ❌ iframe 缺 endpoint
```

任何一条不满足，loader 都不会让这个 id 进入 dashboard，并把上次能用的副本（H2 的 LAST_GOOD 机制）放回原位 —— **整张 dashboard 不会因为一个坏 yaml 变白屏**。

---

## 8. 安全模型与边界

### 8.1 鉴权（`server/src/auth.ts`）

- **单用户 + 单 Bearer token**
- token 首次启动自动生成（32 字节 `base64url`），存于 `data/.constellation-token`（**chmod 0600**）
- 路由分两类：
  - **公共**：`/api/v1/health`、`/api/v1/metrics`、`/api/v1/auth/setup`、`/api/v1/modules/_status`、`/api/v1/openapi.json`、`/api/v1/docs`、`/api/v1/_self/restart`
  - **鉴权**：其它所有 `/api/v1/*` 都要 `Authorization: Bearer <token>`
- token 在结构化日志中**永远不打印**；审计里只记 SHA-256 前 12 位指纹，便于在轮换前后关联
- **无 2FA**（v1 阶段），所有敏感操作走 UI 的二次确认弹窗（rotate 输 `confirm` 字段、action-widget 点 ▶ 时弹 modal）

### 8.2 网络边界

- **LAN-only**：v1 不上 HTTPS / 不做反向代理，依赖物理 / 链路层隔离
- **LNA（Local Network Access）支持**：CORS 响应带 `access-control-allow-private-network: true`，跨网段 fetch 自动附 `private-network-access: true` header，兼容 Chromium 138+ 的预检
- 公共 endpoint 走 `wget` 健康检查、`prometheus.yml` 直接 scrape 等需要"无 token" 的运维集成

### 8.3 文件 / 进程安全

| 关注点 | 措施 |
| --- | --- |
| 密钥文件权限 | `.env.secrets` 创建/轮换后 `chmod 600` |
| 跨进程轮换并发 | `mkdir` 锁 + 5s 指数退避；写后回读校验（防写一半） |
| Action 命令 | **白名单 argv 数组**，禁止 `shell: true`；不继承父 env；固定 PATH |
| Action 超时 | 600s（默认）后 SIGKILL 整棵进程组 |
| iframe 沙箱 | `sandbox="allow-scripts allow-same-origin allow-forms"` |
| CSP | 默认 `default-src 'self'` |
| 审计 | append-only JSONL；token 在审计中只记指纹 |
| systemd 硬化 | `ProtectSystem=strict`、`NoNewPrivileges`、`MemoryDenyWriteExecute`、白名单 `RestrictAddressFamilies` |
| Docker | `.env.secrets` 挂 `:ro`；`modules` 挂 `:ro`；`data` 可写 |

### 8.4 显式非目标（Non-Goals）

为避免误解，明确**不**做：

- ❌ 不上公网 / 不做公网鉴权 / 不支持多用户 / 不做 RBAC
- ❌ 不做 Web Push 通知 / 跨设备布局同步
- ❌ 不做 Web Component 模式 / WYSIWYG 拖拽编辑器
- ❌ v1 不做 OS 级资源封顶（`network_access` / `fs_sandbox` 只是声明）
- ❌ 不做移动端原生 App（v1 不出 Capacitor 包）
- ❌ 不接第三方日志聚合 / 对象存储 / 推送通道
- ❌ 不引 `prom-client`（自写 `metrics.ts` 够用）

---

## 9. API 概览

完整 OpenAPI 3.0 规范在 **`GET /api/v1/openapi.json`**（也即 `server/src/openapi.ts` 静态生成）；自托管 HTML 文档在 **`GET /api/v1/docs`**。下面是常用端点速查：

| Method | Path | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | 公共 | 30s 周期探针的缓存快照（含 `stale`、`nextProbeAt`） |
| GET | `/api/v1/metrics` | 公共 | Prometheus 0.0.4 文本格式 |
| POST | `/api/v1/auth/setup` | 公共 | 首次 mint token；带 `current` 字段时校验旧 token 后轮换 |
| GET | `/api/v1/modules` | Bearer | 列出全部已加载 manifest |
| GET | `/api/v1/modules/{id}` | Bearer | 取单个 manifest |
| GET | `/api/v1/modules/{id}/data` | Bearer | 代理 data-widget 端点（502 = upstream 不可达） |
| GET | `/api/v1/modules/_status` | 公共 | manifest loader 状态（H2） |
| POST | `/api/v1/modules/_reload` | Bearer | 强制重载 |
| GET | `/api/v1/secrets` | Bearer | 脱敏后的密钥列表（指纹 + sha256 前 12 位 + 长度） |
| POST | `/api/v1/secrets/{name}/rotate` | Bearer | 轮换（body: `{ value, confirm }`；422 格式错；503 锁超时） |
| POST | `/api/v1/secrets/{name}/test` | Bearer | 测活（502 upstream 错） |
| GET | `/api/v1/secrets/backups` | Bearer | 时间戳备份列表（含 `count`、`cap`） |
| POST | `/api/v1/secrets/rollback` | Bearer | 恢复备份（body: `{ backup }`） |
| POST | `/api/v1/actions/{id}/run` | Bearer | 启动一次 run |
| GET | `/api/v1/actions/{id}/runs` | Bearer | 历史 runs |
| GET | `/api/v1/actions/runs/{runId}` | Bearer | 单个 run 详情 |
| GET | `/api/v1/audit` | Bearer | 审计事件（`?category/name/action/from/to/limit/format=csv\|jsonl\|json`） |
| GET | `/api/v1/dependencies` | Bearer | manifest → secret 依赖图谱 |
| POST | `/api/v1/_self/restart` | **Loopback only** | 100ms 后 `process.exit(0)`，CLI / 托盘用 |
| GET | `/api/v1/openapi.json` | 公共 | OpenAPI 3.0 规范 |
| GET | `/api/v1/docs` | 公共 | 自托管 HTML 文档 |

### 9.1 错误码约定

| 码 | 含义 |
| --- | --- |
| 400 | 参数错 / 类型不是 data-widget |
| 401 | Bearer 缺失 / 不匹配 |
| 403 | 循环地址不符（`/_self/restart`） |
| 404 | 模块 / 备份 / run_id 不存在 |
| 409 | 已初始化 / 同 action 正在跑 |
| 412 | 缺 `env_required` 里的 key |
| 422 | 密钥写后回读校验失败 |
| 429 | 并发跑满 3 |
| 502 | data-widget 上游不可达 / 测活端点错 |
| 503 | 文件锁超时（rotate 5s 等不到） |

---

## 10. 运维与排障指引

### 10.1 运行时数据位置

| 流 | 路径 | 滚动策略 |
| --- | --- | --- |
| App 日志 | `$DATA_DIR/logs/constellation.YYYY-MM-DD.log` | 50 MB / 天 |
| 审计（actions） | `$DATA_DIR/audit/actions-YYYY-MM-DD.jsonl` | `CONSTELLATION_AUDIT_DAYS`（默认 90） |
| 审计（secrets） | `$DATA_DIR/audit/secrets.jsonl` | 同上，**就地裁剪** |
| 备份 | `$SECRETS_FILE.bak-<ts>` | `CONSTELLATION_SECRETS_BACKUPS`（默认 5） |
| Token | `$DATA_DIR/.constellation-token` | 不滚动；rotate 时整体覆盖 |
| Metrics | `GET /api/v1/metrics` | 即时生成 |

`$DATA_DIR` 默认 `./data`；`$SECRETS_FILE` 默认 `./.env.secrets`。`install.sh` 会一并创建。

### 10.2 常见问题速查

完整排错见 `docs/TROUBLESHOOTING.md`。下面是"症状 → 速查"：

| 症状 | 速查 |
| --- | --- |
| 所有请求 401 | 首次 setup 没跑：`curl -X POST http://localhost:8521/api/v1/auth/setup` |
| rotate 报 `lock_timeout` | 检查 `data/.env.secrets.lock`；残留可 `rm -f`；5s 自动释放 |
| 顶部 manifest 徽章变红 | 至少一个 yaml 解析失败；H2 已用 LAST_GOOD 回滚；查 `data/logs/*.log` 里 `manifest_load_failed` |
| 健康探针一直 stale | 点 banner 旋转图标强制 probe；查 data-widget endpoint 是否可达 |
| PWA 安装按钮不出现 | `http://` 非 local host 不行；见 `docs/HTTPS.md`（Tailscale / mkcert / 反代） |
| Action 没输出 | `command` 是 shell-only 路径或 `working_dir` 不存在；改用 `/usr/bin/env bash ./run.sh` |
| 浏览器 Mixed content | dashboard 在 `https://` 但上游 `http://`；要么上游也 TLS，要么 dashboard 退回 `http://` |
| 端口被占 | `lsof -i :8521` / `netstat -ano \| findstr :8521`；或改 `CONSTELLATION_PORT` |
| 磁盘爆 | 调大 `CONSTELLATION_AUDIT_DAYS` 或 `CONSTELLATION_SECRETS_BACKUPS`；重启触发 6h 一次的 retention sweep |
| token 轮换后旧 token 还通 | 不应发生（每个请求都回读文件）；若有，检查是否 CDN / SW 缓存 —— 硬刷新 |

### 10.3 request_id 跨端联动

每个 HTTP 请求带 `x-request-id`（缺则后端生成 UUID），并写入响应头；UI 出错时拿到这个 id，可以 grep 服务端日志：

```bash
grep "req_xxxxxxxx" data/logs/constellation.$(date +%F).log
```

### 10.4 启用 HTTPS（PWA 安装前置）

详见 `docs/HTTPS.md`，三选一：

1. **Tailscale Funnel**（零配置推荐）：`tailscale funnel 8521` → `https://<node>.ts.net`，客户端也要在 tailnet
2. **mkcert**（自签，同 LAN）：`mkcert constellation.lan 192.168.1.42 localhost 127.0.0.1`，每台客户端 `mkcert -install` 一次
3. **反向代理**（Caddy / nginx / Traefik）：在 `Caddyfile` 里 `reverse_proxy localhost:8521`，Caddy 自动申请证书

`server/src/index.ts` 已预留 `CONSTELLATION_TLS_CERT` / `CONSTELLATION_TLS_KEY` 变量位。

---

## 11. 开发约定

### 11.1 技术规范

- **TypeScript 严格模式**（`strict: true`）；禁 `any`、禁未使用的 import / 变量
- 提交前**三件套**必须绿：
  ```bash
  pnpm typecheck    # tsc --noEmit (前端 + 后端)
  pnpm lint         # eslint 9 (flat config)
  pnpm build        # vite build + tsc 编译后端
  ```
- Prettier：2 空格缩进、单引号、尾随逗号
- **目录结构**：`src/{app,components,hooks,lib,pages,stores,types}/`、`server/src/<module>.ts`
- 新增 UI primitive 放 `src/components/ui/`，遵循 CVA-classname 约定
- **依赖克制**：能不引就不引；本次项目刻意不引 `prom-client`（自写 `metrics.ts` 够用）

### 11.2 命名约定

- 组件 PascalCase，文件 `kebab-case.tsx`
- 模块 yaml：`kebab-case.yaml`，id 与文件名同 stem
- 路由路径：`kebab-case` 单词用 `-` 分隔（`/api/v1/modules/_reload`）
- 数据库 / 状态 store：`useXxxStore`（zustand）

### 11.3 提交与 PR

- **commit message**：祈使句，说明**为什么**而不是**做了什么**（diff 自己会说）
- PR / Issue 描述请附：
  1. 复现步骤 / 期望 vs 实际
  2. 后端日志相关片段（**用 `***` 替换 token**）
  3. 浏览器 / Node 版本

### 11.4 版本策略（SemVer）

- 当前已发布 `v1.0.0`（首个稳定版）
- 同步 `CHANGELOG.md` 与 `README.md` 顶部徽章
- 重大不兼容变更 → MAJOR；新增模块 / 新增 API 端点 → MINOR；bugfix / 文档 → PATCH
- 大版本前在 `docs/PROJECT.md` 标灰"deprecated"字段

### 11.5 文档组织（独立文件原则）

每个主题单独成文，避免单 README 巨型化：

| 主题 | 文件 |
| --- | --- |
| 项目简介 / 快速开始 | `README.md` |
| 版本变更 | `CHANGELOG.md` |
| 模块作者上手 | `CONTRIBUTING.md` |
| 项目总览（本文档） | `docs/PROJECT.md` |
| 日常开发流程 | `docs/DEVELOPMENT.md` |
| Manifest 字段参考 | `docs/MANIFEST.md` |
| HTTPS / PWA 配置 | `docs/HTTPS.md` |
| 排错速查 | `docs/TROUBLESHOOTING.md` |

---

## 12. 路线图与未做事项

> v1.0.1 范围**已完成**（round-4 audit 收尾）。v1.0.0 的 16 项 + v1.0.1 的 9 项详见 `CHANGELOG.md`。以下条目在 v1.1+ 之前**故意不做**，避免 scope creep。

### 12.1 v1.0.1 已交付（round-4 审计收尾）

- **S1** HTTP 安全响应头（CSP / X-Frame-Options / Permissions-Policy / COOP / CORP / Referrer-Policy）
- **S3** 三档速率限制（public 60/min、authed 600/min、sensitive 10/min）
- **S4** `/metrics` 加 Bearer 鉴权
- **S6** Manifest 拒绝 `__proto__` / `constructor` / `prototype`（schema + 加载器双重防线）
- **A5** 优雅关闭编排器（15s hard-kill + 有序拆解 + 子进程 SIGTERM/SIGKILL）
- **D1** `hono` / `js-yaml` / `zod` 锁版本 + GitHub Actions CI（Node 20/22 × typecheck/lint/test/build/audit）+ Dockerfile 加 audit 输出
- **Q4** Bearer-token 用 `crypto.timingSafeEqual` 做常数时间比较
- **A4** `/docs` 换 Scalar（自带 try-it / 搜索 / 暗色），并修 5 处 spec 漂移
- **P4** iframe 移动端卡：复制链接 + 桌面端提示 + 主机名预览

### 12.2 v1.0.0 已交付（参照 `CHANGELOG.md`）

- **H1** 结构化 JSON 日志 + per-request `request_id` 关联 + token 脱敏
- **H2** Manifest 热加载 + per-id LAST_GOOD 回滚 + 失败徽章
- **H3** 跨进程密钥锁（`mkdir` atomic）+ 写后回读校验 + 备份裁剪
- **H4** Manifest 资源限制声明（`network_access` / `fs_sandbox`，v1 仅声明）
- **H5** 30s 周期健康探针 + 警告 banner + Loopback-only self-restart
- **H6** `/audit` 过滤 + CSV/JSONL 导出 + 可配置保留期
- **H7** 全局快捷键 `r` / `s` / `Esc` / `?` + 独立帮助页
- **H8** Viewport-based lazy loading（IntersectionObserver）
- **H9** PWA HTTPS 引导 banner + `docs/HTTPS.md`
- **H10** REST 别名（`/modules/:id`、`/modules/:id/data`）+ 静态 OpenAPI 3.0 + `/docs` 自托管页
- **L1-L5** `docs/DEVELOPMENT.md` / `TROUBLESHOOTING.md` / `install.sh` / `deploy/constellation.service` / `CHANGELOG.md`

### 12.2 v1.1+ 暂不做项（已沉淀为 roadmap）

- ❌ **Web Push 通知**（v1 没有公网路径）
- ❌ **跨设备布局云同步**（GitHub Gist 思路）
- ❌ **Web Component 模式**（widget 独立部署）
- ❌ **WYSIWYG 拖拽编辑器**（v1 靠手写 yaml + react-grid-layout）
- ❌ **OS 级资源封顶**（`network_access` / `fs_sandbox` v1 仅声明，v1.1 引入 cgroup / seccomp 强制）
- ❌ **HTTPS 完整集成**（v1 已留出 env 变量 + 文档；v1.1 把 mkcert 子命令集成进 `install.sh`）
- ❌ **移动端原生 App**（Capacitor 包）

### 12.3 后续候选（仅供参考，未排期）

- 多用户 + RBAC（前提是先把"多用户"这个核心数据模型改造）
- 第三方日志聚合（Vector / Loki sidecar）
- 模块 marketplace（中心化分发 yaml）
- 与 Prometheus 双向打通（远程写入 / OpenTelemetry 导出）

---

## 附 A：环境变量速查

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `CONSTELLATION_PORT` | `8521` | 后端 HTTP 端口 |
| `CONSTELLATION_DATA_DIR` | `./data` | 运行时数据根 |
| `SECRETS_FILE` | `./.env.secrets` | 密钥文件绝对路径 |
| `MODULES_DIR` | `./modules` | manifest 扫描目录 |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | 逗号分隔允许 origin |
| `CONSTELLATION_AUDIT_DAYS` | `90` | 审计保留天数 |
| `CONSTELLATION_SECRETS_BACKUPS` | `5` | 密钥备份文件数上限 |
| `CONSTELLATION_TLS_CERT` | — | TLS 证书路径（v1 留位） |
| `CONSTELLATION_TLS_KEY` | — | TLS 私钥路径（v1 留位） |
| `NODE_ENV` | — | `production` 时禁用 tsx watch |

## 附 B：参考链接

- **仓库**：`https://github.com/raymodny-ai/Constellation`
- **需求文档**：`Constellation_PRD.md`（项目内）
- **可研分析报告**：`Constellation Web UI 开发需求文档 (PRD) 深度可行性分析与架构优化报告.md`（项目内）
- **本版本日志**：`CHANGELOG.md#1.0.1`（round-4 收尾） / `CHANGELOG.md#1.0.0`（round-3 闭环）
- **API 文档**：`http://<host>:8521/api/v1/docs`（HTML）/ `http://<host>:8521/api/v1/openapi.json`（JSON）

---

> **License**：MIT
> **Maintainer**：[raymodny-ai](https://github.com/raymodny-ai)
