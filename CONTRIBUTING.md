# 贡献指南

本文档面向**新增 / 调试模块**的开发者。
读完本文档后，你应当能够：独立写一个 `data-widget` / `iframe` / `action-widget`，
并知道在本地起服务后如何逐步排查问题。

---

## 1. 快速上手

```bash
# 1. 安装
npm install

# 2. 启动（前端 :5173 自动代理 :8521）
npm run dev

# 3. 浏览器打开 http://localhost:5173
#    首次访问会要求粘贴 token —— 去后端启动日志复制

# 4. 改 yaml 不需要重启：server 会 watch modules/ 自动 reload
```

文件目录约定：

| 路径 | 作用 |
| --- | --- |
| `modules/<your-name>.yaml` | 模块 manifest（**唯一**接入点） |
| `src/components/widgets/` | 内置 widget 组件；自定义 widget 在 `src/components/widgets/` 写一个 `.tsx` |
| `src/components/widget-runtime/` | widget 容器（注册、fallback、iframe、action runner） |
| `server/src/secret-testers.ts` | 凭证测活端点（新增 key 时需在此注册） |

---

## 2. 写一个 `data-widget`

最常见的类型 —— 后端只暴露一个 HTTP 端点，前端按 `refresh` 周期拉。

```yaml
id: my-cool-module            # 必填，全局唯一，仅小写字母/数字/短横线
name: "我的超棒模块"          # 必填，1-40 字
version: "1.0.0"              # 必填，SemVer
type: data-widget             # 必填
category: misc                # 必填: trading | news | risk | system | misc
icon: "✨"                     # 选填，emoji，1-8 字符，默认 📦
endpoint: http://localhost:1234/api/v1/state
refresh: 30s                  # 选填，30s | 5m | 2h，1s-24h；默认 60s
defaultSize: { w: 4, h: 3 }   # 必填，w:1-12, h:1-8
config:                       # 选填，自定义键值，会原样传给组件
  any: value
permissions: []               # 选填，预留；目前未使用
```

后端 `endpoint` 必须：

- 返回 JSON
- 包含**稳定**的字段（schema 变更要在 `version` 上 minor bump）
- 在 10s 内响应（前端默认 fetch timeout 15s）

前端组件会接收到：

```ts
{
  manifest: ModuleManifest,
  data: <your-json>,         // GET endpoint 的原始响应
  loading: boolean,
  error?: string,
  refresh: () => void,       // 手动触发一次
}
```

### 调试

- DevTools → Network → 找 `GET /api/v1/proxy/...?url=...` 之类的转发请求
  （如果后端走了代理）或直连你的端点
- 后端日志会打印所有请求 `METHOD /path → status (ms)` —— token 永远不打印
- 关掉 yaml，UI 里那个 widget 自动消失（不会留下空白残影）

---

## 3. 写一个 `iframe`

```yaml
id: grafana
name: "Grafana"
type: iframe
endpoint: http://localhost:3000/d/abc
defaultSize: { w: 6, h: 4 }
```

要求：

- 端点必须**允许嵌入**（很多 SaaS 默认 `X-Frame-Options: DENY`）
- 移动端（`<768px`）会自动降级为**外链跳转卡片**，避免 iOS Safari
  iframe 嵌套把版面撑高 —— 不要试图在 iframe 里硬抗

### 调试

- 桌面浏览器先单独打开 `endpoint`，确认能加载、无 CSP 错误
- 移动端用 DevTools 设备模拟（iPhone SE / Pixel 5）测试卡片跳转

---

## 4. 写一个 `action-widget`

`action-widget` 会触发一个**子进程**。这是 Constellation 最危险也最强大的类型。

```yaml
id: cro-now
name: "立即生成 CRO 风险快报"
type: action-widget
category: risk
icon: "🚨"
defaultSize: { w: 4, h: 4 }
action:
  command: ["python3", "/path/to/cro_risk_report.py"]   # 必填，argv 数组，1-20 项
  working_dir: "/path/to/workspace"                     # 必填
  timeout: 600                                           # 选填，1-3600s，默认 300
  env_required: [DEEPSEEK_API_KEY]                       # 选填；缺失会 412 拒绝
  confirm: true                                          # 选填，默认 true；UI 会弹确认框
  audit_level: full                                      # 选填，full | exit_only，默认 exit_only
  show_recent_runs: 5                                    # 选填，0-20，默认 5
```

### 安全约束（不可绕过）

1. **不可使用 `shell: true`** —— 任何把整段字符串塞给 shell 的写法都会被审计抓到
2. **不会继承父进程 env** —— 只有 `env_required` 列表里明确写出的 key 会被
   `readSecrets()` 从 `.env.secrets` 里读出来，注入到子进程。其它变量
   （`PATH` 除外）一律不可见
3. **`PATH` 强制替换** 为固定白名单：
   `/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`
4. **进程组隔离** —— Linux 用 `process.kill(-pgid, SIGKILL)` 杀整棵树；
   Windows 用 `taskkill /T /F`
5. **同 action 互斥** —— 同一 `action_id` 第二次 POST 会返回 409
   + `conflicting_run_id`；前端会自动切到观察已有 run 的 SSE

### 子进程写日志

- stdout → SSE `event: stdout` → xterm 终端绿底白字
- stderr → SSE `event: stderr` → xterm 终端红字
- 任何 `\x1b[..m` ANSI 转义码都会被 xterm 正确渲染
- 推荐**用 `\n` 结束每一行**；xterm 不会自动加换行

### 调试

- **跑不起来 / 412 missing env**：先在 Settings → Secrets 测活 `env_required` 里的 key
- **跑了一半卡住**：用 `show_recent_runs: 5` 看历史 run；点 ▶ 重新跑会拿到同一个
  `run_id` 不行（uuid）但能看到完整日志回放
- **超时了但子进程没死**：极少见，多半是子进程 fork 了守护进程；
  把 `command` 改成显式 `exec` 模式或者在脚本里自己 `os.setpgrp()`
- **审计** 在 `data/audit/actions-YYYY-MM-DD.jsonl`，每行一个 JSON；
  包含 `user_token_fingerprint`（token SHA-256 前 12 位），用来关联到具体
  token / 轮换事件

### env 测活（可选）

如果你的 `env_required` 里的 key 需要**特殊的连通性测试**（如数据库 TCP 握手、
SSH 私钥 parse），在 `server/src/secret-testers.ts` 注册：

```ts
// 文件末尾
testers.POSTGRES_DSN = testPostgres
testers.MY_CUSTOM_KEY = async (value) => {
  // 返回 { ok: boolean, status: string, note?: string }
}
```

注册后，Settings → Secrets 面板里点 "Test" 就会调用你这个函数。
未注册的 key 走通用启发式（仅做非空 / 长度检查）。

---

## 5. 调试清单

| 现象 | 排查 |
| --- | --- |
| UI 一直转圈加载 | DevTools → Network → 看 `GET /api/v1/modules` 是否 401；401 表示 token 失效或填错 |
| 出现「组件未找到」卡片 | `id` 拼错，或者 yaml 解析失败（看后端日志 `manifest load failed`） |
| widget 渲染崩了（白屏 + 错误卡） | 错误卡片上有「重试」/「移除」按钮；后端 console.error 会带 widget id |
| Action 起不来 | 看后端日志：404（id 错） / 409（已在跑） / 412（缺 env） / 429（并发满 3） |
| 改了 yaml 不生效 | 后端 `watch` 是非递归的；如果新建了子目录，**不会**触发 reload |
| 后端启动但 UI 拿不到数据 | `CORS_ORIGINS` 没包含前端来源；CORS 预检失败看 Network 红色请求的 `access-control-allow-*` headers |
| 监控接入 | `GET /api/v1/metrics` 返回 Prometheus 文本格式；可被 `prometheus.yml` 的 `static_configs` 直接 scrape |
| 想重置布局 | DevTools → Application → Local Storage → 删 `constellation.layout.v2` |

---

## 6. 风格约定

- **TypeScript 严格模式** —— 禁用 `any`、禁用未使用的 import / 变量
- **组件命名 PascalCase**、文件命名 `kebab-case.tsx`
- **目录结构**：`src/{components,lib,pages,stores,types,hooks}/`；不要把组件直接扔 `src/`
- **依赖**：能不引就不引；本次项目刻意不引 `prom-client`（自家 `metrics.ts` 够用）
- **提交前**：`npm run typecheck && npm run lint && npm run build` 三件套必须绿
- **commit message**：祈使句，说明**为什么**而不是**做了什么**（diff 自己会说）

PR / Issue 描述请附：

1. 复现步骤 / 期望 vs 实际
2. 后端日志相关片段（**用 `***` 替换 token**）
3. 浏览器 / Node 版本

---

## 7. 路线（v1.1+ 暂不做）

- Web Push 通知
- 跨设备布局云同步
- Web Component 模式（让 widget 可独立部署）
- WYSIWYG 拖拽编辑器
- HTTPS + 完整 PWA 安装
- 移动端原生 App（Capacitor）
