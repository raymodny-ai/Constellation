# Constellation

> 一个**本地网络聚合运维面板** —— 在任何 LAN 内的设备上打开 `http://NAS:8521`，即可统一观测 Qlib1、Horizon、CRO 风险、系统健康等模块，一键触发已注册的运维脚本，并在 UI 中查看/测试/轮换所有 `.env.secrets` 中的 Key。

[![release](https://img.shields.io/badge/release-v1.0.0-success)]()
[![node:20](https://img.shields.io/badge/node-%E2%89%A520-339933)]()
[![lan-only](https://img.shields.io/badge/network-LAN--only-blue)]()
[![audit-ready](https://img.shields.io/badge/audit-OpenAPI%203.0-informational)]()

## ✦ 这是什么 / 不是什么

**是**：
- 单用户、自托管、LAN-only 的项目聚合仪表盘
- 可插拔 Widget 系统（写一个 yaml + 选个 renderer 就接入）
- 远程脚本触发（SSE 实时日志、xterm.js 渲染）
- 统一密钥面板（5 个内置测活端点 + 自动备份 + 一键回滚）

**不是**：
- 不是云服务（v1 严格 LAN-only，不上 HTTPS / 反向代理）
- 不是多用户系统（单用户 + 单 Bearer token）
- 不是完整离线（service worker 仅缓存 App Shell；API 必须在线）

## ✦ 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 开发模式（前端 :5173 自动代理到后端 :8521）
npm run dev

# 3. 浏览器打开
open http://localhost:5173
# 首次访问会弹出 token 引导 modal，从后端启动日志复制 token 即可
```

```bash
# 生产部署（Docker）
docker compose up -d
open http://NAS:8521
```

## ✦ 架构与目录

```
constellation/
├── server/src/         Hono 后端（manifest 加载、Action 调度、密钥管理、审计）
├── src/                React 前端（Vite + Tailwind + shadcn/ui + xterm.js）
├── modules/            YAML manifest —— 接入新模块只需丢一个 yaml
├── data/               运行时数据（token / 审计 / 模块缓存）——  gitignored
├── public/             PWA manifest + 图标
└── docker-compose.yml  一键部署
```

## ✦ 接入一个新模块

1. 在 `modules/` 下新建一个 yaml 文件
2. 重启（或等待 file watcher 自动 reload）
3. UI 仪表盘自动出现

```yaml
id: my-cool-module
name: "我的超棒模块"
version: "1.0.0"
type: data-widget   # data-widget | iframe | action-widget
category: misc
icon: "✨"
endpoint: http://localhost:1234/api/v1/state
refresh: 30s
defaultSize: { w: 4, h: 3 }
```

## ✦ 远程触发一个脚本

1. 在 `modules/` 下放一个 `type: action-widget` 的 yaml
2. 在 UI 上点 ▶ 运行
3. xterm.js 终端实时显示 stdout / stderr（带 ANSI 颜色）
4. 同一 Action 重复触发将返回 409，自动切换到观察已有 run
5. 超时（默认 600s）后 SIGKILL 整棵进程树，防止僵尸进程
6. 完整审计写入 `data/audit/actions-YYYY-MM-DD.jsonl`

```yaml
id: cro-now
name: "立即生成 CRO 风险快报"
type: action-widget
action:
  command: ["python3", "/path/to/cro_risk_report.py"]
  working_dir: "/path/to/workspace"
  timeout: 600
  env_required: [DEEPSEEK_API_KEY]   # 必须存在；缺失 → 412
  confirm: true
  audit_level: full
  show_recent_runs: 5
```

## ✦ 统一密钥面板

路径：`/#/settings/secrets`

- 表格展示每个 key 的 **首 4 + 末 4 指纹** 和 **12 位 SHA-256 摘要** —— 绝无明文
- **Test**：5 个内置测活端点（DeepSeek / MiniMax / Apify / AlphaVantage / EODHD）；EDGAR_IDENTITY 只做 email 格式校验
- **Rotate**：粘贴新值 → 二次确认 → 自动 cp 备份 → 原子写入（解析字典后再序列化）→ chmod 600
- **Rollback**：在备份列表中任选一个时间点，一键恢复；恢复前当前状态会先被备份为 `*-prerollback`
- 依赖图谱自动建立：密钥面板里标红的 key，会在 `ActionRunner` 上挂 ⚠ 警告徽章，强行点击时弹出拦截 modal

## ✦ 关键技术决策（与可研分析报告对齐）

| 关注点 | 决策 |
| --- | --- |
| **PWA / Service Worker** | 在 `isSecureContext === false` 时静默跳过注册 —— 见 `src/lib/pwa.ts` |
| **Local Network Access** | 跨网段 fetch 自动附 `private-network-access: true` header —— 见 `src/lib/secure-fetch.ts` |
| **海量日志渲染** | 选用 xterm.js（Canvas/WebGL）+ 5000 行环形缓冲 —— 见 `src/components/widgets/action-runner.tsx` |
| **Action 进程组** | `subprocess detached: true`（Linux） / `taskkill /T /F`（Windows）—— 见 `server/src/actions.ts` |
| **Action 互斥** | 同一 `action_id` 第二次 POST 返回 409 + `conflicting_run_id` —— 前端自动切换 SSE 订阅 |
| **密钥原子写** | 解析为 dict → 篡改 → 重序列化 → `tmp + rename`，绝不 regex 替换 —— 见 `server/src/secrets.ts` |
| **布局断点隔离** | 桌面 / 平板 / 移动三套独立 layout —— 避免手机小屏压缩覆盖桌面精心摆位 —— 见 `src/stores/layout-store.ts` |
| **iframe 移动端降级** | <768px 渲染为「外链跳转」卡，避免 iOS Safari 嵌套撑高 —— 见 `src/components/widget-runtime/iframe-link-card.tsx` |

## ✦ 安全模型

- 所有 `/api/v1/*`（除 `/health`、`/auth/setup`）需 `Authorization: Bearer <token>`
- token 自动 32 字节 base64url，存于 `data/.constellation-token`（chmod 600）
- 子进程命令**必须**在 yaml 中**白名单**声明，`subprocess` 调用**禁止** `shell=True`
- 子进程只接收 `env_required` 中明确列出的变量，**不**继承父环境
- PATH 强制替换为 `/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`
- CSP：默认 `default-src 'self'`，iframe `sandbox="allow-scripts allow-same-origin allow-forms"`
- 审计 `data/audit/*.jsonl` append-only，默认保留 90 天后滚动

## ✦ 未来（v1.1+，v1 不做）

- Web Push 通知
- 跨设备布局云同步（GitHub Gist）
- Web Component 模式
- WYSIWYG 拖拽编辑器
- HTTPS + PWA 完整安装（mkcert / Tailscale）
- 移动端原生 App（Capacitor）

## ✦ License

MIT
