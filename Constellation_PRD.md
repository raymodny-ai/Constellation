# Constellation — 项目聚合 Web UI · PRD

**版本**: v0.2 (Revised)
**日期**: 2026-06-04 (rev. 09:20)
**作者**: MiniMax
**状态**: 决策已收齐，待最终审阅 → 启动 M1

---

## 0. TL;DR

一个 **Web 端的"观星台"**，把所有本地项目（Qlib1、Horizon、CRO 风险、CFTC、系统健康、未来任何模块）以 **可插拔 Widget** 形式聚合到同一个 UI 里。自适应 **Win11（桌面 Chrome/Edge）**、**iPhone（Safari）**、**Chrome OS（Chromebook）**。**v1 范围**除看板外还包括：**远程触发已注册脚本** 和 **统一密钥管理面板**。

---

## 1. 背景与动机

### 1.1 现状（已盘点）

| 项目 | 形态 | 入口 | 备注 |
|---|---|---|---|
| Qlib1 | FastAPI + React/Vite | `http://NAS:8520` | 自有 Web UI |
| Horizon | Python CLI + Web | 数据走 Telegram | 暂无独立 UI |
| CRO 风险脚本 | Python cron | 输出 `memory/risk-report-*.md` | 文件+json |
| CFTC 采集器 | Python FastAPI（Qlib1 子模块） | `/api/v1/cot/*` | 通过 Qlib1 间接访问 |
| 系统健康 | 一次性脚本 | 无 | 偶尔跑 |

### 1.2 痛点

1. **入口散**：Qlib1 一个 tab，CRO 报告要去 workspace 翻 md，Horizon 看 Telegram
2. **信息密度低**：要在多个页面/频道间跳
3. **扩展成本高**：新加一个项目又要新开一个端口/页面
4. **移动端缺失**：Qlib1 在手机上几乎不可用
5. **运维痛点**：要立即重跑一个 cron 任务 → SSH 登 NAS → 翻目录 → 跑 → 看日志
6. **密钥管理散**：DeepSeek / Apify / EODHD / Alpha Vantage / MiniMax 的 key 散在 `.env` / `.env.secrets` / Qlib1/.env / Horizon/.env 各处，轮换时容易漏

### 1.3 一句话目标

> "在任何 LAN 内的设备上，打开 `http://NAS:8521`，就能看所有项目状态、点按钮触发运维动作、轮换密钥——不用 SSH。"

---

## 2. 目标与非目标

### 2.1 Goals（v1 必须达成）

- [G1] 单一 URL 入口（**LAN-only**），桌面端全功能，移动端核心功能可用
- [G2] 模块化：新项目通过**写一个 yaml manifest** + 实现 widget 即可接入
- [G3] 响应式：Win11 桌面（≥1280px）、iPhone（375–430px 横竖屏）、Chrome OS / Chromebook（1366×768+）
- [G4] **PWA 优化**：标准 manifest + service worker（**仅缓存 app shell，不缓存历史报告**）+ Apple web app meta tags
- [G5] 每个模块可独立配置（开关、位置、刷新频率、深度链接）
- [G6] 暗/亮主题，跟随系统
- [G7] 轻量（前端 bundle < 300KB gzip，运行时内存 < 100MB）
- [G8] **远程触发（v1）**：UI 一键运行预注册的脚本，实时看日志，看历史
- [G9] **统一密钥管理（v1）**：单一面板看/轮换/测试所有 .env.secrets 里的 key

### 2.2 Non-Goals（v1 不做）

- ❌ **外网访问**（v1 严格 LAN-only，HTTPS/证书/反向代理一律不上）
- ❌ 多用户/SSO（单用户自托管）
- ❌ PWA **完整离线**（v1 service worker 只缓存壳，API 断网就报错）
- ❌ 离线缓存历史报告
- ❌ 复杂 WYSIWYG 拖拽编辑器（v1 用预设布局 + JSON 配置）
- ❌ 跨设备状态同步（v1 布局存 localStorage，跨设备走导入/导出）
- ❌ 完整的 PWA Add-to-Home-Screen 体验（iOS 17+ 需 HTTPS，LAN-only v1 不满足；提供 mkcert 引导作为可选附录）

---

## 3. 目标用户与使用场景

### 3.1 用户画像

- **唯一用户** = 主人自己
- **设备矩阵**（全部在 LAN 内）：
  - NAS 旁的 Win11 笔记本（全屏工作）
  - iPhone 14+（通勤路上、餐厅）— 需注意 iOS 17+ 对 LAN HTTP 完全 OK
  - 偶发：Chromebook（出差酒店连 VPN/回家）

### 3.2 典型场景

| 场景 | 设备 | 行为 |
|---|---|---|
| 早晨 9:00 | Win11 桌面 | 看 CRO 风险摘要 → 展开详情读全文 → 点 Qlib1 概览看隔夜走势 |
| 通勤地铁 | iPhone | 滑看 CRO 头条 + Horizon 摘要 → 不展开 |
| 想立刻看一份新 CRO 报告 | Win11 桌面 | 点"立即生成 CRO"按钮 → 看实时日志 → 报告出来后点开 |
| 怀疑 Apify token 失效 | Win11 桌面 | 进设置 → Secrets → Apify → 点"Test" → 红 → 改值 → 绿 |
| 轮换 DeepSeek key | iPhone | 进设置 → Secrets → DeepSeek → Rotate → 粘贴新值 → 确认 |
| 异地出差 | Chromebook | 打开网页 → 速查 CFTC 持仓 → 触发一个手动 cron |

---

## 4. 核心功能

### 4.1 布局结构

```
┌──────────────────────────────────────────────┐
│  TopBar: Logo | 全局搜索 | 主题 | 设置 | 🔔   │
├──────┬───────────────────────────────────────┤
│      │                                       │
│ 侧栏  │   主内容区 (Grid of Widgets)         │
│ 模块  │   ┌─────┐ ┌────────┐ ┌─────┐         │
│ 列表  │   │ W1  │ │   W2   │ │ W3  │         │
│      │   └─────┘ └────────┘ └─────┘         │
│      │   ┌────────────────────┐              │
│      │   │       W4           │              │
│      │   └────────────────────┘              │
│      │                                       │
└──────┴───────────────────────────────────────┘
```

- **桌面**（≥1024px）：左侧栏 + 12-列 Grid
- **平板**（768–1023px）：左侧栏可折叠 + 6-列 Grid
- **手机**（<768px）：侧栏改为底部 Tab Bar + 单列纵向堆叠

### 4.2 模块系统

#### 4.2.1 模块接入方式（v1）

| 模式 | 适用 | 优点 | 代价 |
|---|---|---|---|
| **A. Iframe 嵌入** | 已有 Web UI 的项目（Qlib1） | 零改造，沙箱隔离 | 移动端体验差，通信受限 |
| **B. 数据 Widget** | 纯数据展示（CRO、CFTC 极值、Horizon） | 体验最好，包最小 | 需写前端组件 |

v1 不做 Web Component（接口预留，v1.1+ 再开）。

#### 4.2.2 模块 Manifest 规范

```yaml
# modules/qlib1-summary.yaml
id: qlib1-summary
name: "Qlib1 概览"
version: "1.0.0"
type: iframe | data-widget | action-widget
category: trading | news | risk | system | misc
icon: 📈
# data-widget / iframe 字段
endpoint: http://localhost:8520/api/v1/overview
refresh: 60s
permissions: [network:localhost]
defaultSize: { w: 2, h: 1 }
# action-widget 字段（见 §4.4）
action: { ... }
```

注册：把 yaml 丢进 `modules/` 目录，启动时全量加载。

#### 4.2.3 v1 计划接入的模块清单

| 模块 | 类型 | 数据源 | 优先级 |
|---|---|---|---|
| CRO 风险头条 | data-widget | `memory/risk-report-*.md` | P0 |
| Qlib1 概览 | iframe | `http://NAS:8520/` | P0 |
| Qlib1 自选股快讯 | data-widget | `/api/v1/quote/*` | P0 |
| Horizon 今日摘要 | data-widget | `data/summaries/` 目录扫描 | P0 |
| **立即生成 CRO 报告** | action-widget | `cro_risk_report.py` | P0 |
| **立即备份系统** | action-widget | `backup_system.sh` | P1 |
| CFTC 持仓极值 | data-widget | `/api/v1/cot/top-movers` | P1 |
| 系统健康卡片 | data-widget | NAS 内部 `/api/health` | P1 |
| 倒计时/下一个 cron | data-widget | cron 元数据 | P2 |
| **重启 Qlib1 API** | action-widget | `start_qlib1.sh` | P2 |

### 4.3 全局能力

- **全局搜索**（Fuse.js 前端索引）
- **状态点指示**：TopBar 一颗小灯，聚合各模块自报状态
- **主题**：亮/暗/跟随系统
- **布局持久化**：JSON 导出/导入
- **深度链接**：`/#/widget/cro-today` 形式
- **快捷键**（桌面）：`⌘K` 命令面板 · `/` 搜索 · `?` 帮助 · `g+1..9` 跳模块
- **认证**：所有 `/api/*` 需 Bearer token（§7.1）

### 4.4 远程触发系统 ⭐ v1 新增

#### 4.4.1 模块类型 `action-widget`

```yaml
# modules/cro-now.yaml
id: cro-now
name: "立即生成 CRO 风险快报"
version: "1.0.0"
type: action-widget
category: risk
icon: 🚨
action:
  command: ["python3", "/vol1/.../cro_risk_report.py"]
  working_dir: "/vol1/.../workspace"
  timeout: 600                  # 秒，超时强杀
  env_required:                 # 启动前必须存在的环境变量
    - DEEPSEEK_API_KEY
  confirm: true                 # 弹确认 modal
  audit_level: full             # full | exit_only
  show_recent_runs: 5           # 在 widget 里展示最近 5 次结果
```

#### 4.4.2 UI 流

1. 点击 widget 上的"▶ 运行"按钮
2. **确认 modal**（如 `confirm: true`）：显示 "将运行 `cro_risk_report.py`（已注册，超时 600s，缺 DEEPSEEK_API_KEY 会失败），确认？"
3. POST `/api/actions/{id}/run` → 后端 spawn subprocess
4. 前端通过 **SSE** 订阅 `/api/actions/{run_id}/stream` → 实时日志
5. 完成后：✅/❌ 状态 + 耗时 + exit code + 输出摘要（可点开看完整日志）
6. 审计日志持久化到 `data/audit/YYYY-MM-DD.jsonl`

#### 4.4.3 安全约束（关键）

- **命令白名单**：所有可执行命令必须在 `modules/*.yaml` 里声明，**禁止任意 shell**
- **不允许 shell 注入**：subprocess 调用走列表参数，**不**用 `shell=True`
- **环境隔离**：默认不传 `environ` 给子进程；只把 `env_required` 列表中明确声明的变量注入
- **超时强杀**：`timeout` 字段强制限制；超时 exit 137
- **并发限流**：单用户最多 3 个 action 并发（队列）
- **审计全量记录**：每条记录 `{ts, action_id, user_token_fingerprint, exit_code, duration_ms, stdout_sha256, stderr_sha256}`

### 4.5 统一密钥管理 ⭐ v1 新增

#### 4.5.1 设计原则

- **单一真源**：`/vol1/@apphome/trim.openclaw/data/workspace/.env.secrets`（chmod 600，已存在）
- **加载约定**（不变）：各项目脚本仍走 `os.environ.get(...)` with setdefault from `.env.secrets`（已有约定）
- **Constellation 只做面板**：不代理密钥到前端，只展示**掩码指纹**（首 4 + 末 4）
- **写时备份**：每次轮换先 `cp .env.secrets .env.secrets.bak-YYYYMMDD-HHMM`

#### 4.5.2 UI 路径 `/settings/secrets`

表格视图：

| Name | Fingerprint | Used By | Last Rotated | Status | Actions |
|---|---|---|---|---|---|
| DEEPSEEK_API_KEY | `sk-f5d1…bc7b` | cro_risk_report · Horizon | 2026-06-01 14:22 | 🟢 tested | Test · Rotate · History |
| APIFY_TOKEN | `apify_api_CLWe…HFf` | Horizon | 2026-05-28 09:10 | 🟡 30d+ 未测 | Test · Rotate · History |
| EODHD_API_KEY | `6a1a25e…7428` | Qlib1 qlib_data | 2026-05-15 11:00 | ⚪ 未知 | Test · Rotate · History |

#### 4.5.3 轮换流程

1. 点击 `Rotate` → modal：粘贴新值（type=password 输入框）
2. 二次确认（再输入一次）→ 提交
3. 后端：`cp` 备份 → 写新值 → chmod 600 → 重新 parse 验证（必须有 KEY=VALUE 格式）
4. 成功后：toast "已轮换，下次使用方需重启（按需）"；列表刷新指纹
5. 失败：原值不动，错误回显

#### 4.5.4 测试端点（v1 内置 5 个）

| Key | 测试方法 | 期望 |
|---|---|---|
| DEEPSEEK_API_KEY | `POST chat/completions` `max_tokens=1` | 200 |
| MINIMAX_CN_API_KEY | 同上 | 200 |
| APIFY_TOKEN | `GET /v2/users/me` | 200 |
| ALPHA_VANTAGE_KEY | `GET ?function=GLOBAL_QUOTE&symbol=IBM&apikey=KEY` | 200 + 有效 JSON |
| EODHD_API_KEY | `GET /api/eod/AAPL.US?api_token=KEY&fmt=json` | 200 |

EDGAR_IDENTITY（无 API）只做格式校验（必须是 email）。

#### 4.5.5 审计

`data/audit/secrets.jsonl` 每行一条：
```json
{"ts": "2026-06-04T09:30:00+08:00", "action": "rotate", "key": "DEEPSEEK_API_KEY", "old_fp": "sk-f5d1…bc7b", "new_fp": "sk-a812…d9c2", "token_fp": "tok-7e2…"}
```
**绝不记录明文 key**。

---

## 5. 技术架构

### 5.1 技术栈

| 层 | 选型 | 理由 |
|---|---|---|
| 框架 | **React 18 + TypeScript** | 生态熟，Qlib1 已在用 |
| 构建 | **Vite 5** | 快，PWA 插件成熟 |
| 样式 | **Tailwind CSS 3 + shadcn/ui** | 跨平台一致，主题切换零成本 |
| 状态 | **Zustand** | 轻（<1KB） |
| 路由 | **React Router v6 (Hash)** | 避免 NAS 子路径冲突 |
| 数据 | **TanStack Query** | 轮询/缓存/重试开箱即用 |
| 网格 | **react-grid-layout** | 拖拽/响应式断点 |
| PWA | **vite-plugin-pwa** | 壳缓存 |
| 后端 | **Hono (Node 20)** | 轻量，TypeScript 原生，部署简单 |
| 实时 | **Server-Sent Events (SSE)** | 比 WebSocket 简单，单向够用 |
| 测试 | Vitest + Playwright | 移动端 viewport 模拟 |
| Lint | ESLint + Prettier + TS strict | — |

### 5.2 目录结构

```
constellation/
├── public/
│   ├── icons/
│   └── manifest.webmanifest
├── src/                        # 前端 (React)
│   ├── app/                    # 路由、Layout、TopBar
│   ├── shell/                  # Grid、侧栏、PWA 注册
│   ├── widget-runtime/         # iframe / data-widget 加载器
│   ├── widgets/                # 内置 widget 实现
│   │   ├── cro-today/
│   │   ├── qlib1-overview/
│   │   ├── horizon-summary/
│   │   ├── action-runner/      # 通用 action widget 渲染器
│   │   └── ...
│   ├── settings/               # §4.5 密钥管理页
│   ├── api/                    # fetch 封装 + token 注入
│   ├── lib/                    # 工具
│   ├── stores/                 # Zustand stores
│   └── styles/
├── server/                     # 后端 (Hono on Node 20)
│   ├── src/
│   │   ├── index.ts            # Hono app
│   │   ├── auth.ts             # §7.1 token 校验
│   │   ├── modules.ts          # manifest 加载 + zod 校验
│   │   ├── actions.ts          # §4.4 远程触发
│   │   ├── secrets.ts          # §4.5 密钥读写
│   │   ├── audit.ts            # 审计日志
│   │   ├── proxy.ts            # 代理到 Qlib1 / CFTC
│   │   └── sse.ts              # 日志流
│   └── package.json
├── modules/                    # 模块 manifest 目录
│   ├── qlib1-summary.yaml
│   ├── cro-now.yaml
│   ├── cftc-movers.yaml
│   └── ...
├── data/                       # 运行时数据（gitignore）
│   ├── .constellation-token
│   ├── audit/
│   │   ├── actions-YYYY-MM-DD.jsonl
│   │   └── secrets.jsonl
│   └── module-cache/
├── tests/
│   ├── e2e/                    # Playwright（iPhone/Chromebook viewport）
│   └── unit/
├── docker-compose.yml
├── Dockerfile
├── package.json
└── README.md
```

### 5.3 后端职责（Hono）

所有 API 走 `http://NAS:8521/api/v1/*`，全部要求 Bearer token：

| 路径 | 方法 | 说明 |
|---|---|---|
| `/auth/setup` | POST | 首次启动时初始化 token（需 NAS 本机调用） |
| `/auth/rotate` | POST | 轮换 token |
| `/health` | GET | 聚合健康检查（给 TopBar 用） |
| `/modules` | GET | 模块清单 |
| `/modules/{id}/data` | GET | data-widget 数据（后端代理上游） |
| `/actions/{id}/run` | POST | 触发远程脚本 |
| `/actions/{id}/runs` | GET | 历史 runs |
| `/actions/{run_id}/stream` | GET (SSE) | 实时日志 |
| `/secrets` | GET | 列出 key 掩码 |
| `/secrets/{name}/rotate` | POST | 轮换单个 key |
| `/secrets/{name}/test` | POST | 测活 |
| `/secrets/audit` | GET | 密钥操作历史 |

### 5.4 部署

- **本地开发**：`pnpm dev` 同时起 Vite (5173) + Hono (8521)，前端 proxy `/api` → 8521
- **生产 Docker**：
  - 单镜像，前端构建产物由 Hono 静态托管
  - 端口 **8521**（避开 8520/8000/8080 这些被 NAS nginx 劫持的）
  - 数据卷：`workspace/constellation/modules`（模块 manifest）+ `workspace/constellation/data`（运行数据）+ `workspace/.env.secrets`（只读挂载，密钥真源）
- **启动**：`docker compose up -d`
- **HTTPS**：**v1 不上**（LAN-only，HTTP 即可）。PWA 完整安装需 HTTPS，作为 v1.1 / 可选附录用 mkcert 引导
- **访问入口**：
  - 桌面：`http://NAS:8521/`
  - iPhone：`http://NAS.local:8521/`（mDNS）或 NAS 静态 IP
  - Chromebook：同上

---

## 6. UI/UX 设计

### 6.1 设计原则

1. **信息密度自适应**：桌面 12 列，手机 1 列 + 折叠
2. **零学习成本**：所有 widget 都有标题、副标题、状态点、最后更新时间四件套
3. **暗色优先**：iPhone 晚上用得多，Win11 也偏暗
4. **触摸友好**：所有可点击元素 ≥44×44px（Apple HIG）
5. **键盘可达**：所有交互能用 Tab 走到

### 6.2 跨平台具体规范

| 平台 | 关键差异点 | 设计应对 |
|---|---|---|
| **Win11 + Chrome/Edge** | 鼠标 hover、滚轮、键盘 | Hover 状态显示详细 tooltip；快捷键丰富 |
| **iPhone Safari** | 无 hover、刘海、橡皮筋、地址栏伸缩 | 用 `:active` 替代 hover；`safe-area-inset-*` 适配；`100svh` 替代 `100vh`；`-webkit-overflow-scrolling: touch` |
| **Chrome OS** | 触屏 + 键盘混合，可能小屏 | 当平板模式处理（768–1023px 断点）；兼容系统大字号 |

### 6.3 断点（Tailwind）

```
sm:   640px   - iPhone 横屏
md:   768px   - iPad / Chromebook 横屏
lg:  1024px   - iPad Pro / Win11 小窗口
xl:  1280px   - Win11 主屏
2xl: 1536px   - 大屏
```

### 6.4 关键组件

- `<WidgetFrame>` — 所有 widget 的外壳（标题/状态点/刷新按钮/全屏按钮/最近更新时间）
- `<ResponsiveGrid>` — 基于 `react-grid-layout`
- `<ActionRunner>` — 通用 action-widget 渲染（确认 modal + 实时日志 + 历史）
- `<SecretsTable>` — 密钥管理页表格
- `<EmptyState>` / `<ErrorBoundary>` — 单 widget 挂掉不影响整体
- `<CommandPalette>` — `⌘K` / `Ctrl+K` 全局命令

---

## 7. 安全

### 7.1 认证 ⭐ v1 必须

虽然单用户 LAN 触发能力 = 潜在破坏力，需要**最低限度**的鉴权：

- **Token 模型**：静态 Bearer token，**首次启动自动生成 32 字节 base64**（如 `cT9a...7Bpq`）
- **存储**：`data/.constellation-token`，chmod 600
- **范围**：所有 `/api/v1/*`（除 `/health`、`/auth/setup`）需 `Authorization: Bearer <token>`
- **前端**：首次访问弹 modal 输入 token，存 `localStorage`（仅 `constellation.token` 一个 key）
- **轮换**：`/auth/rotate` 重新生成，旧 token 立即失效
- **展示**：README 和启动日志里打印 token 一次（不写入 git）

### 7.2 其他

- **CSP**：`default-src 'self'` + 上游域名白名单
- **iframe sandbox**：第三方 widget 默认 `sandbox="allow-scripts allow-same-origin"`
- **API 鉴权**（Qlib1 等上游）：Constellation 代理层统一加 `Authorization` header（若有）
- **Manifest 校验**：启动时 zod 校验 yaml schema
- **审计日志**：actions 和 secrets 都有 `data/audit/*.jsonl`，只读不删（带 rotation）

### 7.3 威胁模型（v1）

| 威胁 | 概率 | 缓解 |
|---|---|---|
| 局域网内他人访问 | 中 | Bearer token 兜底；mDNS 名不像 `admin` 之类 |
| 误触发危险 action | 中 | `confirm: true` modal；超时；并发限流 |
| XSS 注入恶意 yaml | 低 | zod schema 严格校验；CSP |
| .env.secrets 泄露 | 低 | chmod 600；UI 仅展示指纹；不写前端 bundle |
| 误删 .env.secrets | 低 | 写时 `cp` 备份；保留 30 天 |
| 子进程逃逸 | 极低 | 不开 `shell=True`；不传 `environ`；白名单命令 |

---

## 8. 性能

| 指标 | 目标 | 测量方式 |
|---|---|---|
| 首屏 FCP | < 1.5s (LAN) | Lighthouse |
| TTI | < 2.5s | Lighthouse |
| Bundle (gzip) | < 300KB | `vite build` report |
| Widget 加载 | < 500ms (单个) | React Query DevTools |
| 内存占用 | < 100MB | Chrome Task Manager |
| Action 启动延迟 | < 300ms (从点到 spawn) | 后端日志 |

**策略**：路由级 code splitting · widget `lazy` + `Suspense` · 轮询用 `staleTime` 避免雪崩 · 大列表虚拟化。

---

## 9. 开发计划

> 假设主人每周 ~10 小时投入。**M1-M5 约 10 周**。M1-M2 必修，M3-M5 可并行/可调序。

### M1 骨架（第 1–2 周）✓ 必修

- [ ] 初始化 Vite + React + TS + Tailwind + shadcn/ui
- [ ] 初始化 Hono 后端（Node 20, TS）
- [ ] 实现 `WidgetFrame` + `ResponsiveGrid`（响应式断点）
- [ ] 实现 manifest 加载器（yaml → zod 校验）
- [ ] 实现 `Bearer token` 鉴权 + 首次启动引导 modal
- [ ] PWA 基础（manifest、service worker 只缓存壳）
- [ ] Docker 化 + 部署到 NAS 8521
- [ ] 1 个示例 widget（"系统时钟"）
- [ ] 1 个示例 action-widget（"sleep 3 && echo done"，**故意无害**，用于验证管线）

**验收**：手机扫码能打开，看到 1 个 widget + 1 个 action；点 action 看实时日志

### M2 接入首批模块（第 3–4 周）✓ 必修

- [ ] **CRO 风险头条** widget（解析 `memory/risk-report-*.md`）
- [ ] **Qlib1 iframe** 嵌入 widget（移动端兜底跳原网页）
- [ ] **Horizon 摘要** widget（扫 `data/summaries/`）
- [ ] **立即生成 CRO** action-widget（接 `cro_risk_report.py`）
- [ ] 主题切换 + 布局持久化（localStorage）
- [ ] 全局搜索（Fuse.js）

**验收**：桌面/手机都能看到这 3+1 个 widget/action，并正常刷新 + 触发

### M3 远程触发完整化（第 5–6 周）⭐ v1 新增

- [ ] 通用 `<ActionRunner>` 组件（确认 modal + SSE 日志 + 历史）
- [ ] `actions.ts` 后端：subprocess、env 隔离、超时、并发限流
- [ ] `audit.ts`：每次 run 写 jsonl
- [ ] 接入 **立即备份系统** action（`backup_system.sh`）
- [ ] 接入 **重启 Qlib1 API** action（`start_qlib1.sh`）
- [ ] Actions 页面 `/actions`：所有 action 列表 + 跨项目历史
- [ ] 后端单元测试（subprocess mock、env 隔离、超时）

**验收**：从 UI 触发任一 action，3 秒内看到日志，最后看到 ✅/❌ + 审计行

### M4 统一密钥管理（第 7–8 周）⭐ v1 新增

- [ ] 后端 `secrets.ts`：读 / 写（含备份）/ 测活
- [ ] 5 个测试端点（DeepSeek / MiniMax / Apify / AlphaVantage / EODHD）
- [ ] 前端 `<SecretsTable>` + `/settings/secrets` 路由
- [ ] Rotate 流程 modal（粘贴 + 二次确认）
- [ ] 审计 `data/audit/secrets.jsonl`
- [ ] EDGAR_IDENTITY 格式校验
- [ ] 失败/无 key 时降级 UI

**验收**：从 UI 轮换一个 key（建议先用可丢弃的 Apify_test），新值生效；轮换过程 UI 流畅，失败回退

### M5 体验打磨（第 9–10 周）

- [ ] 拖拽编辑布局（react-grid-layout）
- [ ] 命令面板（⌘K）
- [ ] 快捷键系统
- [ ] 深度链接 + 书签
- [ ] 状态点聚合（TopBar）
- [ ] 错误边界 + 离线提示
- [ ] 布局导入/导出（JSON）
- [ ] Playwright 跨设备 e2e（iPhone 390×844 / Chromebook 1366×768 / Win11 1920×1080）
- [ ] README + 截图 + 模块开发指南

**验收**：从 clone 到日常使用 < 5 分钟；3 种 viewport 都过 e2e

### M6+（v1.1+，v1 不做）

- Web Push（关键事件通知）
- 跨设备布局云同步（GitHub Gist 之类）
- Web Component 模式
- WYSIWYG 拖拽编辑器
- HTTPS + PWA 完整安装（用 mkcert 或 Tailscale HTTPS）
- 移动端原生 App（Capacitor）

---

## 10. 验收标准（v1 整体）

- [ ] **功能**：3 类 widget (data / iframe / action) 全部跑通，至少 3+1+3 个实际模块接入
- [ ] **远程触发**：从 UI 触发 action 全流程通过；审计可查；超时/失败有明确 UI
- [ ] **密钥管理**：从 UI 轮换至少 1 个真实 key 成功；测试端点工作；审计可查
- [ ] **Win11 桌面**（Chrome/Edge）：所有 widget 正常显示、刷新、拖拽；快捷键
- [ ] **iPhone Safari**（390×844 / 430×932）：布局不溢出、滚动顺滑、action 确认 modal 正常
- [ ] **Chrome OS**（1366×768）：键盘 Tab 走完所有交互
- [ ] **暗/亮主题**跟随系统，刷新不闪烁
- [ ] **错误隔离**：任一 widget 挂掉，其他照常运行，UI 显示错误状态
- [ ] **一键部署**：`docker compose up -d` → 浏览器看到画面
- [ ] **模块接入**：新加一个 yaml → 自动出现（不动代码）
- [ ] **鉴权**：无 token 调 `/api/*` 返回 401；有 token 通过
- [ ] **审计**：`data/audit/` 下 7 天内可查到所有 action 和 secret 操作
- [ ] Bundle < 300KB gzip，Lighthouse 性能分 ≥ 90
- [ ] **README 含**：token 怎么生成/轮换、新模块怎么接、action 怎么注册、故障排查

---

## 11. 决策记录（已敲定）

| 决策 | 结论 |
|---|---|
| 名字 | **Constellation**（不动） |
| 外网访问 | **不做**（LAN-only，不上 HTTPS/证书/反代） |
| 远程触发 v1 | **做**（§4.4） |
| 统一密钥管理 v1 | **做**（§4.5） |
| PWA 离线历史报告 | **不做**（service worker 只缓存壳） |

### 11.1 仍待确认的次要问题

1. **token 首次引导 UX**：是首屏弹 modal 输入，还是启动时打印到日志让主人去 grep？建议后者（更安全，token 不暴露给浏览器渲染层）
2. **token 存储介质**：纯文件（chmod 600）够不够？还是用 OS keyring？v1 建议纯文件 + 不进 git
3. **action 默认权限**：默认允许所有声明的 action？还是要求主人逐个 enable？v1 建议**全开 + 显式 confirm modal**（主人自己写的 yaml，无恶意）
4. **审计日志保留期**：默认 90 天，循环覆盖？还是永久？v1 建议**90 天循环 + 月底归档一次到 `data/audit/archive/`**
5. **iPhone 上 PWA 体验**：v1 只做响应式 web，不强制 PWA 安装。README 末尾给一段 mkcert 引导作为可选

---

## 12. 附录

### 12.1 Manifest Schema (Zod 草稿)

```ts
import { z } from 'zod';

const ActionConfig = z.object({
  command: z.array(z.string()).min(1),
  working_dir: z.string(),
  timeout: z.number().int().min(1).max(3600).default(300),
  env_required: z.array(z.string()).default([]),
  confirm: z.boolean().default(true),
  audit_level: z.enum(['full', 'exit_only']).default('exit_only'),
  show_recent_runs: z.number().int().min(0).max(20).default(5),
});

const Size = z.object({ w: z.number().int().min(1).max(12), h: z.number().int().min(1).max(8) });

export const ModuleManifest = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1).max(40),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  type: z.enum(['data-widget', 'iframe', 'action-widget']),
  category: z.enum(['trading', 'news', 'risk', 'system', 'misc']),
  icon: z.string().default('📦'),
  endpoint: z.string().url().optional(),
  refresh: z.string().regex(/^\d+(s|m|h)$/).default('60s'),
  permissions: z.array(z.string()).default([]),
  defaultSize: Size,
  config: z.record(z.any()).default({}),
  action: ActionConfig.optional(),
}).refine(
  (m) => m.type === 'action-widget' ? !!m.action : !m.action,
  { message: 'action field is required iff type=action-widget' }
);

export type ModuleManifest = z.infer<typeof ModuleManifest>;
```

### 12.2 关键依赖（计划）

**前端**：
```jsonc
{
  "dependencies": {
    "react": "^18.3.0",
    "react-dom": "^18.3.0",
    "react-router-dom": "^6.26.0",
    "@tanstack/react-query": "^5.51.0",
    "zustand": "^4.5.0",
    "react-grid-layout": "^1.4.4",
    "fuse.js": "^7.0.0",
    "js-yaml": "^4.1.0",
    "zod": "^3.23.0",
    "lucide-react": "^0.400.0",
    "react-virtuoso": "^4.10.0",
    "class-variance-authority": "^0.7.0",
    "tailwind-merge": "^2.3.0"
  },
  "devDependencies": {
    "vite": "^5.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "vite-plugin-pwa": "^0.20.0",
    "tailwindcss": "^3.4.0",
    "typescript": "^5.5.0",
    "vitest": "^2.0.0",
    "@playwright/test": "^1.45.0"
  }
}
```

**后端**：
```jsonc
{
  "dependencies": {
    "hono": "^4.4.0",
    "@hono/node-server": "^1.11.0",
    "zod": "^3.23.0",
    "js-yaml": "^4.1.0"
  },
  "devDependencies": {
    "typescript": "^5.5.0",
    "tsx": "^4.16.0",
    "vitest": "^2.0.0"
  }
}
```

### 12.3 docker-compose.yml 草稿

```yaml
services:
  constellation:
    build: .
    container_name: constellation
    restart: unless-stopped
    ports:
      - "8521:8521"
    volumes:
      - ./modules:/app/modules:ro
      - ./data:/app/data
      - /vol1/@apphome/trim.openclaw/data/workspace/.env.secrets:/app/.env.secrets:ro
    environment:
      - NODE_ENV=production
      - CONSTELLATION_PORT=8521
      - SECRETS_FILE=/app/.env.secrets
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8521/api/v1/health"]
      interval: 30s
      timeout: 5s
      retries: 3
```

### 12.4 可选附录：mkcert 引导（v1 不做，v1.1+ 用）

```bash
# 在 NAS 上（需先 apt install mkcert + 安装 CA）
mkcert -install
mkcert nas.local 192.168.x.x
# 拷到 constellation/certs/，caddy 或 Hono 启用 TLS
# iPhone 信任 CA 后即可 "Add to Home Screen"
```

---

**下一步**：等主人过一遍 §9 排期、§11.1 次要问题，定了就开 M1。
