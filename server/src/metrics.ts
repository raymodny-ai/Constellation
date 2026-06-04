/**
 * In-process Prometheus metrics.
 *
 * Scope: deliberately tiny.  No client lib; we keep the project free
 * of a runtime dep that is only used by `/api/v1/metrics`.  Three
 * primitives — counter, gauge, histogram — cover everything the
 * action / secret surfaces need.
 *
 *   metrics.inc('action_runs_total', { action_id, result })
 *   metrics.set('action_runs_concurrent', concurrent)
 *   metrics.observe('action_duration_ms', 1234, { action_id })
 *
 * `renderMetrics()` is a `text/plain; version=0.0.4` exposition
 * that Prometheus / VictoriaMetrics / Grafana Agent all accept.
 */
const counters = new Map<string, number>()
const gauges = new Map<string, number>()
const histograms = new Map<string, number[]>()
const startTime = Date.now()

function escapeLabel(v: string): string {
  // Prometheus label values: backslash, double-quote, newline.
  return v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
}

function labelKey(name: string, labels?: Record<string, string>): string {
  if (!labels || Object.keys(labels).length === 0) return name
  const parts = Object.keys(labels)
    .sort()
    .map((k) => `${k}="${escapeLabel(labels[k] ?? '')}"`)
    .join(',')
  return `${name}{${parts}}`
}

function baseName(labelledKey: string): string {
  const i = labelledKey.indexOf('{')
  return i < 0 ? labelledKey : labelledKey.slice(0, i)
}

export const metrics = {
  inc(name: string, labels?: Record<string, string>, value = 1) {
    const k = labelKey(name, labels)
    counters.set(k, (counters.get(k) ?? 0) + value)
  },
  set(name: string, value: number, labels?: Record<string, string>) {
    const k = labelKey(name, labels)
    gauges.set(k, value)
  },
  observe(name: string, value: number, labels?: Record<string, string>) {
    const k = labelKey(name, labels)
    if (!histograms.has(k)) histograms.set(k, [])
    histograms.get(k)!.push(value)
  },
}

export function renderMetrics(): string {
  const lines: string[] = []
  lines.push('# HELP constellation_up 1 if the backend is serving requests')
  lines.push('# TYPE constellation_up gauge')
  lines.push('constellation_up 1')
  lines.push('# HELP constellation_uptime_seconds Process uptime in seconds')
  lines.push('# TYPE constellation_uptime_seconds gauge')
  lines.push(
    `constellation_uptime_seconds ${((Date.now() - startTime) / 1000).toFixed(0)}`,
  )

  // Group by base name so HELP/TYPE lines appear once.
  const counterByBase = new Map<string, string[]>()
  for (const k of counters.keys()) {
    const b = baseName(k)
    if (!counterByBase.has(b)) counterByBase.set(b, [])
    counterByBase.get(b)!.push(k)
  }
  for (const [base, members] of counterByBase) {
    lines.push(`# HELP ${base} ${base}`)
    lines.push(`# TYPE ${base} counter`)
    for (const m of members) lines.push(`${m} ${counters.get(m) ?? 0}`)
  }

  const gaugeByBase = new Map<string, string[]>()
  for (const k of gauges.keys()) {
    const b = baseName(k)
    if (!gaugeByBase.has(b)) gaugeByBase.set(b, [])
    gaugeByBase.get(b)!.push(k)
  }
  for (const [base, members] of gaugeByBase) {
    lines.push(`# HELP ${base} ${base}`)
    lines.push(`# TYPE ${base} gauge`)
    for (const m of members) lines.push(`${m} ${gauges.get(m) ?? 0}`)
  }

  const histByBase = new Map<string, string[]>()
  for (const k of histograms.keys()) {
    const b = baseName(k)
    if (!histByBase.has(b)) histByBase.set(b, [])
    histByBase.get(b)!.push(k)
  }
  for (const [base, members] of histByBase) {
    lines.push(`# HELP ${base} ${base}`)
    lines.push(`# TYPE ${base} summary`)
    for (const m of members) {
      const vals = histograms.get(m) ?? []
      if (vals.length === 0) continue
      const sorted = [...vals].sort((a, b) => a - b)
      const sum = vals.reduce((a, b) => a + b, 0)
      // m is e.g. `action_duration_ms{action_id="cro-now"}`; the
      // brace, if present, is the start of the label set.  The
      // metric name itself must end *before* the brace, so the
      // `_count` / `_sum` suffix has to be inserted there, not at
      // the end of the line.
      const braceIdx = m.indexOf('{')
      const labelsStr = braceIdx >= 0 ? m.slice(braceIdx) : ''
      lines.push(`${base}_count${labelsStr} ${vals.length}`)
      lines.push(`${base}_sum${labelsStr} ${sum}`)
      for (const q of [0.5, 0.9, 0.99]) {
        const idx = Math.min(sorted.length - 1, Math.floor(q * sorted.length))
        // Inject `quantile` into the existing label set, preserving
        // the metric name so Prometheus can correlate _count/_sum.
        const withQ = labelsStr
          ? labelsStr.replace('{', `{quantile="${q}",`)
          : `{quantile="${q}"}`
        lines.push(`${base}${withQ} ${sorted[idx]}`)
      }
    }
  }

  return lines.join('\n') + '\n'
}
