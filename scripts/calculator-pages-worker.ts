import { CALCULATOR_USAGE, isCalculatorPath } from '../src/app/data/calculator-usage';
import { calculatorDashboard } from '../src/calculator-dashboard';

interface Environment {
  ASSETS: { fetch(request: Request): Promise<Response> };
  KV_REST_API_URL?: string;
  KV_REST_API_TOKEN?: string;
  ADMIN_DASHBOARD_TOKEN?: string;
}

type RedisCommand = [string, ...Array<string | number>];
const namespace = 'converterallai:calculations';
const totalKey = namespace + ':total';
const dateKey = (date: string) => namespace + ':' + date;
const today = (offset = 0) =>
  new Date(Date.now() + 330 * 60_000 + offset * 86_400_000).toISOString().slice(0, 10);

async function redis(env: Environment, endpoint: string, commands: RedisCommand[]): Promise<unknown[]> {
  const response = await fetch(new URL(endpoint, env.KV_REST_API_URL), {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.KV_REST_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Redis request failed');
  const results: { result: unknown; error?: string }[] = await response.json();
  if (results.length !== commands.length || results.some(item => item.error)) throw new Error('Redis command failed');
  return results.map(item => item.result);
}

async function hasAdminAccess(request: Request, token: string): Promise<boolean> {
  const hash = (value: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const expected = 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode('admin:' + token)));
  const [supplied, actual] = await Promise.all([hash(request.headers.get('Authorization') ?? ''), hash(expected)]);
  return (crypto.subtle as SubtleCrypto & { timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean })
    .timingSafeEqual(supplied, actual);
}

export default {
  async fetch(request: Request, env: Environment): Promise<Response> {
    const url = new URL(request.url);
    const admin = url.pathname === '/admin/calculators';
    if (!admin && url.pathname !== '/api/calculator-usage') return env.ASSETS.fetch(request);

    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    const respond = (status: number, body: string | null = null) => new Response(body, { status, headers });
    const method = admin ? 'GET' : 'POST';
    if (request.method !== method) {
      headers.set('Allow', method);
      return respond(405);
    }
    if (admin) {
      if (!env.ADMIN_DASHBOARD_TOKEN) return respond(404);
      if (!await hasAdminAccess(request, env.ADMIN_DASHBOARD_TOKEN)) {
        headers.set('WWW-Authenticate', 'Basic realm="ConverterAllAI Admin", charset="UTF-8"');
        return respond(401, 'Authentication required');
      }
    }
    if (!env.KV_REST_API_URL || !env.KV_REST_API_TOKEN) return respond(503, 'Calculator usage storage is not configured.');

    if (!admin) {
      if (request.headers.get('Origin') !== url.origin) return respond(403);
      if (!request.headers.get('Content-Type')?.startsWith('application/json')) return respond(415);
      const body = await request.text();
      if (body.length > 1024) return respond(413);
      let path: unknown;
      try {
        path = JSON.parse(body)?.path;
      } catch {
        return respond(400);
      }
      if (!isCalculatorPath(path)) return respond(400);
      const key = dateKey(today());
      try {
        await redis(env, '/multi-exec', [
          ['HINCRBY', totalKey, path, 1],
          ['HINCRBY', key, path, 1],
          ['EXPIRE', key, 8 * 86_400],
        ]);
        return respond(204);
      } catch {
        return respond(503, 'Calculator usage storage unavailable.');
      }
    }

    const paths = Object.keys(CALCULATOR_USAGE);
    const dates = Array.from({ length: 7 }, (_, index) => today(index - 6));
    try {
      const [totals, ...daily] = (await redis(env, '/pipeline', [totalKey, ...dates.map(dateKey)].map(
        key => ['HMGET', key, ...paths],
      ))).map(result => (result as unknown[]).map(value => Number(value ?? 0)));
      const rows = Object.entries(CALCULATOR_USAGE).map(([path, name], index) => ({
        path, name, total: totals[index], today: daily.at(-1)![index],
      }));
      const days = dates.map((date, index) => ({ date, count: daily[index].reduce((sum, value) => sum + value, 0) }));
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.set('X-Frame-Options', 'DENY');
      return respond(200, calculatorDashboard(rows, days));
    } catch {
      return respond(503, 'Calculator usage storage unavailable.');
    }
  }
};
