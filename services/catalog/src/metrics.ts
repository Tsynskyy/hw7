import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';
import type { NextFunction, Request, Response } from 'express';

export const registry = new Registry();
collectDefaultMetrics({ register: registry });

const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'endpoint', 'status'],
  registers: [registry],
});

const httpRequestErrorsTotal = new Counter({
  name: 'http_request_errors_total',
  help: 'Total number of HTTP request errors (status >= 400)',
  labelNames: ['method', 'endpoint', 'error_type'],
  registers: [registry],
});

const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'endpoint'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registry],
});

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function routeLabel(req: Request): string {
  const base = req.baseUrl ?? '';
  const routePath = (req.route as { path?: string } | undefined)?.path;
  if (routePath) return (base + routePath).replace(/\/+$/, '') || '/';
  return (base + req.path).replace(UUID_RE, ':id').replace(/\/+$/, '') || '/';
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (req.path === '/metrics') return next();

  const endTimer = httpRequestDuration.startTimer({ method: req.method });

  res.on('finish', () => {
    const endpoint = routeLabel(req);
    httpRequestsTotal.inc({ method: req.method, endpoint, status: String(res.statusCode) });
    endTimer({ endpoint });

    if (res.statusCode >= 400) {
      const errorType = (res.locals?.errorCode as string | undefined) ?? (res.statusCode >= 500 ? '5xx' : '4xx');
      httpRequestErrorsTotal.inc({ method: req.method, endpoint, error_type: errorType });
    }
  });

  next();
}

export async function metricsHandler(_req: Request, res: Response): Promise<void> {
  res.set('Content-Type', registry.contentType);
  res.end(await registry.metrics());
}
