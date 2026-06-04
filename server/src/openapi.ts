/**
 * OpenAPI 3.0 spec + Scalar-powered docs UI.
 *
 * Round-4 audit A4 — Scalar replaces the hand-rolled HTML
 * (commit 1ee2c0a, 96e9423).  The hand-rolled page had four issues:
 *  1. It duplicated the endpoint table from `openapi.json`, so any
 *     new route could (and did) drift out of sync.
 *  2. No "try it" panel — operators wanting to call the API still
 *     had to drop down to curl + a Bearer token.
 *  3. No request/response examples.
 *  4. Mobile rendering was bad (the `pre` blocks were fixed-width).
 *
 * Scalar (https://github.com/scalar/scalar) is a single self-hosted
 * script tag that renders the spec with the "try it" panel, search,
 * dark-mode, and request/response samples.  We serve the *data*
 * (`/openapi.json`) and the *renderer* (`<script src=...>`) from
 * the same origin / a CSP-whitelisted CDN; no build step.
 */
import type { Hono } from 'hono'

const SPEC = {
  openapi: '3.0.3',
  info: {
    title: 'Constellation API',
    version: '1.0.1',
    description:
      'LAN-only dashboard aggregator. Bearer-token auth on all `/api/v1/*` routes except `/health`, `/metrics`, `/auth/setup`, `/_self/restart`, and `/modules/_status`.',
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
        // S4 — round-4: now Bearer-protected.  Listed security: []
        // above is the global default; the per-route override here
        // removes it so the documentation matches the actual auth
        // (which IS Bearer).  This was the spec drift #1.
        responses: {
          '200': { description: 'text/plain; version=0.0.4' },
          '401': { description: 'unauthorized' },
        },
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
    // A4 — spec drift #2: `/secrets/audit` was missing from the spec
    // even though `secrets.ts` registers it.
    '/secrets/audit': {
      get: {
        summary: 'Secret-mutation audit trail (rotate / test / rollback)',
        responses: { '200': { description: 'ok' } },
      },
    },
    '/actions/{id}/run': {
      post: { summary: 'Start an action run', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '202': { description: 'accepted' }, '404': { description: 'not_found' }, '409': { description: 'action_already_running' }, '412': { description: 'required_env_missing' }, '429': { description: 'global_concurrent_limit' } } },
    },
    '/actions/{id}/runs': {
      get: { summary: 'List recent runs for an action', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'ok' } } },
    },
    // A4 — spec drift #3: path param was `{runId}` (camelCase) but
    // the actual Hono route is `:run_id` (snake_case).  Snake_case
    // matches every other JSON field in the response (run_id,
    // started_at, ended_at) and is what callers actually use.
    '/actions/runs/{run_id}': {
      get: { summary: 'Fetch a single run record', parameters: [{ name: 'run_id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'ok' }, '404': { description: 'not_found' } } },
    },
    // A4 — spec drift #4: the SSE stream endpoint was undocumented.
    '/actions/runs/{run_id}/stream': {
      get: {
        summary: 'SSE stream of stdout / stderr / meta for a run',
        parameters: [{ name: 'run_id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'text/event-stream — events: stdout, stderr, meta, ping, end' },
          '404': { description: 'not_found' },
        },
      },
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
          // A4 — spec drift #5: 'json' is the *default* response
          // shape, not a `?format=json` value.  Only 'csv' and
          // 'jsonl' actually flip the response.
          { name: 'format', in: 'query', schema: { enum: ['csv', 'jsonl'] } },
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

// CDN origin for the Scalar standalone bundle.  Must match the
// `script-src` and `connect-src` entries in `server/src/security-headers.ts`.
// Pin to a specific major so a CDN-side breakage doesn't bite us
// silently.  v1.x is the current stable line.
const SCALAR_CDN = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1'

export function registerOpenApiRoute(app: Hono) {
  // Public — the spec is not sensitive, and operators want to curl
  // it from inside the network without pasting a Bearer.
  app.get('/openapi.json', (c) => c.json(SPEC))

  // Scalar-powered docs UI.  The `<script type="application/json"
  // data-url="...">` block is the data-only convention: Scalar
  // fetches the spec from the same origin and renders the "try it"
  // panel, search, dark-mode, etc.  No inline JS, no `unsafe-inline`.
  app.get('/docs', (c) =>
    c.html(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Constellation API · v${SPEC.info.version}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="description" content="Constellation API reference (OpenAPI 3.0 + Scalar renderer)" />
  <style>
    /* Light scalar-customization: keep the brand mark on a dark
       shell so the docs blend with the rest of the dashboard. */
    :root { --scalar-color-accent: #4f8cff; }
  </style>
</head>
<body>
  <!-- Scalar reads the data-url, fetches /api/v1/openapi.json,
       and renders the full reference.  Bearer can be set in the
       "Authentication" panel of the UI. -->
  <script
    id="api-reference"
    type="application/json"
    data-url="/api/v1/openapi.json"
  ></script>
  <script src="${SCALAR_CDN}"></script>
</body>
</html>`),
  )
}

