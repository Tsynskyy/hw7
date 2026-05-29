import { writeFileSync } from 'node:fs';

const PROM = process.env.PROM_URL || 'http://localhost:9090';
const REPORT_PATH = process.env.REPORT_PATH || './slo-report.json';
const MAX_ERROR_RATE = Number(process.env.MAX_ERROR_RATE ?? 0.01);
const MAX_P95_SECONDS = Number(process.env.MAX_P95_SECONDS ?? 0.5);
const MIN_AVAILABILITY = Number(process.env.MIN_AVAILABILITY ?? 0.99);

async function promQuery(query) {
  const res = await fetch(`${PROM}/api/v1/query?query=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error(`Prometheus ${res.status} for: ${query}`);
  const json = await res.json();
  if (json.status !== 'success') throw new Error(`Query failed: ${JSON.stringify(json)}`);
  const first = json.data.result?.[0];
  if (!first) return null;
  const v = Number(first.value?.[1]);
  return Number.isFinite(v) ? v : null;
}

const SLIS = {
  availability: 'min(avg_over_time(up{job=~".+-service"}[5m]))',
  error_rate:
    '(sum(http_requests_total{status=~"5.."}) or vector(0)) / sum(http_requests_total)',
  p95_latency_seconds:
    'histogram_quantile(0.95, sum by (le) (http_request_duration_seconds_bucket))',
};

function evaluate(name, value) {
  if (value === null) return { ok: false, reason: 'no data returned' };
  switch (name) {
    case 'availability':
      return { ok: value >= MIN_AVAILABILITY, slo: `>= ${MIN_AVAILABILITY}` };
    case 'error_rate':
      return { ok: value < MAX_ERROR_RATE, slo: `< ${MAX_ERROR_RATE}` };
    case 'p95_latency_seconds':
      return { ok: value < MAX_P95_SECONDS, slo: `< ${MAX_P95_SECONDS}` };
    default:
      return { ok: false, reason: 'unknown SLI' };
  }
}

const report = { prometheus: PROM, timestamp: new Date().toISOString(), slis: {}, pass: true };

console.log(`SLO gate -> ${PROM}`);
for (const [name, query] of Object.entries(SLIS)) {
  let value = null;
  let err = null;
  try {
    value = await promQuery(query);
  } catch (e) {
    err = e.message;
  }
  const verdict = err ? { ok: false, reason: err } : evaluate(name, value);
  report.slis[name] = { value, query, ...verdict };
  if (!verdict.ok) report.pass = false;

  const shown = value === null ? 'n/a' : value;
  console.log(
    `  ${verdict.ok ? 'PASS' : 'FAIL'}  ${name} = ${shown}  (SLO ${verdict.slo ?? verdict.reason})`
  );
}

writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
console.log(`\nreport -> ${REPORT_PATH}`);
console.log(report.pass ? '=== SLO GATE: PASS ===' : '=== SLO GATE: FAIL ===');
process.exit(report.pass ? 0 : 1);
