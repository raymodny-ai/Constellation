/**
 * Static OpenAPI 3.0 spec — round-3 audit H10.
 *
 * Mirrors the routes in modules.ts / secrets.ts / actions.ts / audit.ts
 * / health.ts.  Served as a static JSON document; the dashboard's
 * `/settings/api-docs` page renders it.  The spec is intentionally
 * hand-written (rather than auto-derived from Hono) so the doc
 * surface stays stable even as the framework changes.
 */
import type { Hono } from 'hono'

const SPEC = {
  openapi: '3.0.3',
  info: {
    title: 'Constellation API',
    version: '1.0.0',
    description:
      'LAN-only dashboard aggregator. Bearer-token auth on all `/api/v1/*` routes except `/health`, `/metrics`, and `/auth/setup`.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      Bearer: { type: 'http', scheme: 'bearer' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: { error: { type: 'string' }, detail: { type: 'string' } },
        required: ['error'],
      },
      Health: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          overall: { enum: ['ok', 'degraded', 'down', 'unknown'] },
          modules: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                ok: { type: 'boolean' },
                status: { type: 'integer' },
                error: { type: 'string' },
              },
            },
          },
          ms: { type: 'integer' },
          ts: { type: 'string', format: 'date-time' },
          stale: { type: 'boolean' },
        },
      },
      Module: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          version: { type: 'string' },
          type: { enum: ['data-widget', 'iframe', 'action-widget'] },
          category: { enum: ['trading', 'news', 'risk', 'system', 'misc'] },
          icon: { type: 'string' },
          endpoint: { type: 'string', format: 'uri' },
          refresh: { type: 'string' },
          permissions: { type: 'array', items: { type: 'string' } },
          defaultSize: {
            type: 'object',
            properties: { w: { type: 'integer' }, h: { type: 'integer' } },
          },
          network_access: { enum: ['offline', 'lan', 'internet'] },
          fs_sandbox: { enum: ['none', 'module_dir', 'data_dir'] },
          action: { type: 'object', additionalProperties: true },
        },
      },
      Secret: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          fingerprint: { type: 'string' },
          sha256_short: { type: 'string' },
          length: { type: 'integer' },
        },
      },
      AuditLine: {
        type: 'object',
        additionalProperties: true,
      },
    },
  },
  security: [{ Bearer: [] }],
  paths: {
    '/health': {
      get: {
        summary: 'Aggregated health snapshot',
        security: [],
        responses: { '200': { description: 'ok', content: { 'application/json': { schema: { $ref: '#/components/schemas/Health' } } } } },
      },
    },
    '/metrics': {
      get: {
        summary: 'Prometheus 0.0.4 scrape target',
        security: [],
        responses: { '200': { description: 'text/plain; version=0.0.4' } },
      },
    },
    '/auth/setup': {
      post: {
        summary: 'Mint the initial Bearer token (first-run only)',
        security: [],
        responses: { '200': { description: 'ok' }, '409': { description: 'already_initialized' } },
      },
    },
    '/modules': {
      get: { summary: 'List all loaded manifests', responses: { '200': { description: 'ok' } } },
    },
    '/modules/{id}': {
      get: {
        summary: 'Fetch a single manifest by id',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'ok' }, '404': { description: 'not_found' } },
      },
    },
    '/modules/{id}/data': {
      get: {
        summary: 'Proxy the manifest endpoint and return its body',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'upstream body' }, '400': { description: 'not_a_data_widget' }, '502': { description: 'upstream_unreachable' } },
      },
    },
    '/modules/_status': {
      get: { summary: 'Manifest loader health (H2)', security: [], responses: { '200': { description: 'ok' } } },
    },
    '/modules/_reload': {
      post: { summary: 'Force a manifest reload (Bearer)', responses: { '200': { description: 'ok' } } },
    },
    '/secrets': {
      get: { summary: 'List masked secret fingerprints', responses: { '200': { description: 'ok' } } },
    },
    '/secrets/{name}/rotate': {
      post: {
        summary: 'Rotate a secret (rotated value is masked in audit)',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', properties: { value: { type: 'string' }, confirm: { type: 'string' } }, required: ['value', 'confirm'] } } },
        },
        responses: { '200': { description: 'ok' }, '422': { description: 'format_validation_failed' }, '503': { description: 'lock_timeout' } },
      },
    },
    '/secrets/{name}/test': {
      post: {
        summary: 'Probe a secret key (rotates in audit only)',
        parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'ok' }, '502': { description: 'upstream error' } },
      },
    },
    '/secrets/backups': {
      get: { summary: 'List timestamped backups', responses: { '200': { description: 'ok' } } },
    },
    '/secrets/rollback': {
      post: {
        summary: 'Restore a previous backup',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { backup: { type: 'string' } }, required: ['backup'] } } } },
        responses: { '200': { description: 'ok' }, '404': { description: 'backup_not_found' } },
      },
    },
    '/actions/{id}/run': {
      post: { summary: 'Start an action run', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'ok' } } },
    },
    '/actions/{id}/runs': {
      get: { summary: 'List recent runs for an action', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'ok' } } },
    },
    '/actions/runs/{runId}': {
      get: { summary: 'Fetch a single run record', parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'ok' } } },
    },
    '/audit': {
      get: {
        summary: 'List audit events (filterable, exportable)',
        parameters: [
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'name', in: 'query', schema: { type: 'string' } },
          { name: 'action', in: 'query', schema: { type: 'string' } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
          { name: 'format', in: 'query', schema: { enum: ['json', 'csv', 'jsonl'] } },
        ],
        responses: { '200': { description: 'ok' } },
      },
    },
    '/dependencies': {
      get: { summary: 'Manifest → secret dependency graph', responses: { '200': { description: 'ok' } } },
    },
    '/_self/restart': {
      post: { summary: 'Restart the Node process (loopback only)', security: [], responses: { '200': { description: 'ok' }, '403': { description: 'loopback_only' } } },
    },
  },
} as const

export function registerOpenApiRoute(app: Hono) {
  // Public — the spec is not sensitive, and operators want to curl
  // it from inside the network without pasting a Bearer.
  app.get('/openapi.json', (c) => c.json(SPEC))
  app.get('/docs', (c) =>
    c.html(`<!doctype html>
<html><head><meta charset="utf-8"/><title>Constellation API</title>
<style>body{font-family:ui-sans-serif,system-ui;margin:0;background:#0c0c0d;color:#e6e6e6}
.shell{max-width:960px;margin:0 auto;padding:32px}
h1{font-size:18px;font-weight:600}
h2{font-size:14px;font-weight:600;margin-top:24px;color:#a3a3a3;text-transform:uppercase;letter-spacing:.08em}
pre{background:#15151a;border:1px solid #22222a;border-radius:6px;padding:12px;overflow:auto;font-size:12px;line-height:1.5}
code{font-family:ui-monospace,Menlo,Consolas,monospace}
table{width:100%;border-collapse:collapse;margin-top:8px;font-size:12px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #1f1f25}
th{color:#a3a3a3;font-weight:500;background:#15151a}
.badge{display:inline-block;font-size:10px;padding:1px 6px;border-radius:4px;background:#1c2533;color:#7eb6ff;margin-left:6px}
.badge.post{background:#2a1d1d;color:#ff9a9a}
</style></head><body><div class="shell">
<h1>Constellation API <span class="badge">v1.0.0</span></h1>
<p>OpenAPI 3.0 规范：<a style="color:#7eb6ff" href="/api/v1/openapi.json">/api/v1/openapi.json</a></p>
<p>所有 <code>/api/v1/*</code> 路由（除 <code>/health</code>、<code>/metrics</code>、<code>/auth/setup</code>、<code>/_self/*</code>）均需要 <code>Authorization: Bearer &lt;token&gt;</code>。</p>
<h2>导出</h2>
<pre>curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8521/api/v1/modules</pre>
<h2>典型路径</h2>
<table>
<thead><tr><th>Method</th><th>Path</th><th>说明</th></tr></thead>
<tbody>
<tr><td>GET</td><td><code>/health</code></td><td>30s 周期缓存的聚合探针</td></tr>
<tr><td>GET</td><td><code>/metrics</code></td><td>Prometheus 0.0.4 抓取</td></tr>
<tr><td>GET</td><td><code>/modules</code></td><td>列出全部 manifest</td></tr>
<tr><td>GET</td><td><code>/modules/{id}</code></td><td>单个 manifest</td></tr>
<tr><td>GET</td><td><code>/modules/{id}/data</code></td><td>代理 data-widget 端点</td></tr>
<tr><td>POST</td><td><code>/modules/_reload</code></td><td>强制重新加载（Bearer）</td></tr>
<tr><td>GET</td><td><code>/secrets</code></td><td>脱敏后的密钥列表</td></tr>
<tr><td>POST</td><td><code>/secrets/{name}/rotate</code></td><td>轮换密钥（带 confirm）</td></tr>
<tr><td>GET</td><td><code>/audit?format=csv</code></td><td>审计日志（CSV / JSONL 导出）</td></tr>
<tr><td>POST</td><td><code>/_self/restart</code></td><td>Loopback-only 自重启</td></tr>
</tbody></table>
<p style="margin-top:24px;font-size:11px;color:#666">完整的 schema 定义在 <code>openapi.json</code>。可以在 Swagger UI / Redoc / Postman 中导入该文件。</p>
</div></body></html>`),
  )
}
