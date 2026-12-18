interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv {
  ASSETS: AssetFetcher;
  ORIGIN_BASE_URL?: string;
  QUANT_ORIGIN_BASE_URL?: string;
}

interface ArticleApiPayload {
  code?: number;
  data?: {
    title?: string;
    summary?: string;
    subtitle?: string;
    coverImg?: string;
  } | null;
}

const SITE_URL = 'https://nextifyos.com';
const ID_SALT = 28473;
const PROXY_PREFIXES = ['/api/', '/v2/'];
const PROXY_EXACT = new Set(['/rss', '/rss.xml', '/sitemap.xml']);

const EXACT_REDIRECTS: Record<string, string> = {
  '/_home': '/',
  '/_home/': '/',
  '/blog': '/notes',
  '/blog/': '/notes',
  '/posts': '/notes',
  '/posts/': '/notes',
  '/Notes': '/notes',
  '/Notes/': '/notes',
  '/blog/guestbook': '/notes/guestbook',
  '/blog/guestbook/': '/notes/guestbook',
  '/guestbook': '/notes/guestbook',
  '/guestbook/': '/notes/guestbook',
  '/Notes/guestbook': '/notes/guestbook',
  '/Notes/guestbook/': '/notes/guestbook',
  '/downloads': '/resources',
  '/downloads/': '/resources',
  '/relax': '/shred',
  '/relax/': '/shred',
};

function resolveRedirect(url: URL): string | null {
  const direct = EXACT_REDIRECTS[url.pathname];
  if (direct) {
    return `${url.origin}${direct}${url.search}`;
  }
  const legacyPostMatch = url.pathname.match(/^\/(?:post|(?:notes|blog|Notes)\/post)\/(.+?)\/?$/);
  if (legacyPostMatch) {
    return `${url.origin}/notes/${legacyPostMatch[1]}${url.search}`;
  }
  return null;
}

function slugifyAsciiTitle(title?: string | null): string {
  if (!title) return '';
  let s = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (s.length > 50) {
    s = s.slice(0, 50);
    const lastDash = s.lastIndexOf('-');
    if (lastDash > 0) {
      s = s.slice(0, lastDash);
    }
    s = s.replace(/-+$/g, '');
  }
  return s.length >= 2 ? s : '';
}

function buildArticlePath(id: number, title?: string | null): string {
  const slug = slugifyAsciiTitle(title);
  return slug ? `/notes/${id}-${slug}` : `/notes/${id}`;
}

function shouldProxy(pathname: string): boolean {
  if (PROXY_EXACT.has(pathname)) {
    return true;
  }
  return PROXY_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function resolveOriginBase(pathname: string, env: WorkerEnv): string {
  const quantOrigin = env.QUANT_ORIGIN_BASE_URL?.trim();
  const rawOrigin =
    pathname.startsWith('/api/quant/') && quantOrigin
      ? quantOrigin
      : env.ORIGIN_BASE_URL?.trim() || 'https://origin.nextifyos.com';
  return rawOrigin.replace(/\/+$/, '');
}

function parseArticleIdFromSlug(articleSlug: string): number | null {
  const raw = decodeURIComponent(articleSlug || '').trim();
  if (!raw) return null;
  const firstPart = raw.split('-')[0].trim();
  if (!firstPart) return null;

  if (/^\d+$/.test(firstPart)) {
    const numericId = Number(firstPart);
    return Number.isSafeInteger(numericId) && numericId > 0 ? numericId : null;
  }
  if (!/^[0-9a-z]+$/i.test(firstPart)) return null;
  const obfuscated = Number.parseInt(firstPart, 36);
  if (Number.isNaN(obfuscated)) return null;
  const id = obfuscated ^ ID_SALT;
  return Number.isFinite(id) && id > 0 ? id : null;
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function handleArticlePage(
  request: Request,
  env: WorkerEnv,
  articleSlug: string,
): Promise<Response> {
  const assetRes = await env.ASSETS.fetch(request);
  const contentType = assetRes.headers.get('content-type') || '';
  if (assetRes.status !== 200 || !contentType.includes('text/html')) {
    return assetRes;
  }

  const articleId = parseArticleIdFromSlug(articleSlug);
  if (!articleId) {
    return assetRes;
  }

  const originBase = resolveOriginBase('/api/articles/', env);
  let articleData: ArticleApiPayload['data'] = null;

  try {
    const apiRes = await fetch(`${originBase}/api/articles/${articleId}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(1500),
    });
    if (apiRes.ok) {
      const payload = (await apiRes.json()) as ArticleApiPayload;
      if (payload?.code === 200 && payload.data?.title?.trim()) {
        articleData = payload.data;
      }
    }
  } catch {
    // Graceful fallback: still inject self-referencing canonical URL
  }

  const canonicalPath = articleData?.title
    ? buildArticlePath(articleId, articleData.title)
    : `/notes/${articleId}`;
  const canonicalUrl = `${SITE_URL}${canonicalPath}`;

  let html = await assetRes.text();

  if (articleData?.title) {
    const rawTitle = articleData.title.trim();
    const rawDesc =
      articleData.summary?.trim() ||
      articleData.subtitle?.trim() ||
      'Read engineering notes and technical essays on NEXTIFY Notes.';
    const trimmedDesc = rawDesc.length > 220 ? `${rawDesc.slice(0, 217).trim()}...` : rawDesc;

    const safeFullTitle = escapeHtml(`${rawTitle} — NEXTIFY Notes`);
    const safeDesc = escapeHtml(trimmedDesc);
    const safeHeading = escapeHtml(rawTitle);

    html = html.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${safeFullTitle}</title>`);
    html = html.replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
      () => `<meta name="description" content="${safeDesc}" />`,
    );
    html = html.replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
      () => `<meta property="og:title" content="${safeFullTitle}" />`,
    );
    html = html.replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
      () => `<meta property="og:description" content="${safeDesc}" />`,
    );
    html = html.replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/,
      () => `<meta name="twitter:title" content="${safeFullTitle}" />`,
    );
    html = html.replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/,
      () => `<meta name="twitter:description" content="${safeDesc}" />`,
    );

    const coverImg = articleData.coverImg?.trim();
    if (coverImg && coverImg.startsWith('https://')) {
      const safeCover = escapeHtml(coverImg);
      html = html.replace(
        /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/,
        () => `<meta property="og:image" content="${safeCover}" />`,
      );
      html = html.replace(
        /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/,
        () => `<meta name="twitter:image" content="${safeCover}" />`,
      );
    }

    html = html.replace(
      '<div id="app"></div>',
      () =>
        `<div id="app"><main data-seo-prerender="true"><h1>${safeHeading}</h1><p>${safeDesc}</p></main></div>`,
    );
  }

  const headTags = [
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
  ].join('\n    ');

  html = html.replace('</head>', () => `    ${headTags}\n  </head>`);

  const headers = new Headers(assetRes.headers);
  headers.delete('content-length');
  headers.set('content-type', 'text/html; charset=utf-8');

  return new Response(request.method === 'HEAD' ? null : html, {
    status: assetRes.status,
    headers,
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    const redirectTarget = resolveRedirect(url);
    if (redirectTarget) {
      return Response.redirect(redirectTarget, 301);
    }

    if (url.pathname === '/') {
      const homeAssetUrl = new URL('/_home', request.url);
      return env.ASSETS.fetch(new Request(homeAssetUrl, request));
    }

    if (request.method === 'GET' || request.method === 'HEAD') {
      const noteDetailMatch = url.pathname.match(/^\/notes\/([^/]+)\/?$/);
      if (noteDetailMatch && noteDetailMatch[1] !== 'guestbook') {
        return handleArticlePage(request, env, noteDetailMatch[1]);
      }
    }

    if (!shouldProxy(url.pathname)) {
      return env.ASSETS.fetch(request);
    }

    const originBase = resolveOriginBase(url.pathname, env);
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
