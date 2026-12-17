interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetFetcher;
  ORIGIN_BASE_URL?: string;
  QUANT_ORIGIN_BASE_URL?: string;
}

const PROXY_PREFIXES = ['/api/', '/v2/'];
const PROXY_EXACT = new Set(['/rss', '/rss.xml', '/sitemap.xml']);

function shouldProxy(pathname: string): boolean {
  if (PROXY_EXACT.has(pathname)) {
    return true;
  }
  return PROXY_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (!shouldProxy(url.pathname)) {
      return env.ASSETS.fetch(request);
    }

    const quantOrigin = env.QUANT_ORIGIN_BASE_URL?.trim();
    const rawOrigin =
      url.pathname.startsWith('/api/quant/') && quantOrigin
        ? quantOrigin
        : env.ORIGIN_BASE_URL?.trim() || 'https://origin.nextifyos.com';
    const originBase = rawOrigin.replace(/\/+$/, '');
    const targetUrl = `${originBase}${url.pathname}${url.search}`;

    const headers = new Headers(request.headers);
    headers.delete('host');

    const cfIp = request.headers.get('cf-connecting-ip');
    if (cfIp) {
      headers.set('x-real-ip', cfIp);
      const existingForwardedFor = request.headers.get('x-forwarded-for');
      headers.set(
        'x-forwarded-for',
        existingForwardedFor ? `${cfIp}, ${existingForwardedFor}` : cfIp,
      );
    }
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', url.protocol.replace(':', ''));

    try {
      return await fetch(targetUrl, {
        method: request.method,
        headers,
        body:
          request.method === 'GET' || request.method === 'HEAD'
            ? undefined
            : request.body,
        redirect: 'manual',
      });
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'origin_proxy_error',
          path: url.pathname,
          method: request.method,
          message: String(err),
        }),
      );
      return new Response(
        JSON.stringify({
          code: 502,
          message: 'Upstream backend unavailable',
        }),
        {
          status: 502,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
          },
        },
      );
    }
  },
};
