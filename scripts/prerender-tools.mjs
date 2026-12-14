import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const DIST_DIR = path.join(ROOT_DIR, 'dist')
const DIST_INDEX = path.join(DIST_DIR, 'index.html')
const CATALOG_PATH = path.join(ROOT_DIR, 'src', 'components', 'tools', 'toolsCatalog.json')

const SITE_URL = 'https://nextifyos.com'

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function escapeJsonLd(data) {
  return JSON.stringify(data).replace(/</g, '\\u003C')
}

function buildPrerenderedHtml(baseHtml, opts) {
  const safeTitle = escapeHtml(opts.title)
  const safeDesc = escapeHtml(opts.description)
  const safeKeywords = opts.keywords?.length ? escapeHtml(opts.keywords.join(', ')) : ''
  const canonicalUrl = `${SITE_URL}${opts.routePath}`

  let html = baseHtml
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`)
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="description" content="${safeDesc}" />`,
  )
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:title" content="${safeTitle}" />`,
  )
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
    `<meta property="og:description" content="${safeDesc}" />`,
  )
  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:title" content="${safeTitle}" />`,
  )
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="twitter:description" content="${safeDesc}" />`,
  )

  const extraHeadTags = [
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    safeKeywords ? `<meta name="keywords" content="${safeKeywords}" />` : '',
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<script type="application/ld+json">${escapeJsonLd(opts.jsonLd)}</script>`,
  ]
    .filter(Boolean)
    .join('\n    ')

  html = html.replace('</head>', `    ${extraHeadTags}\n  </head>`)
  html = html.replace('<div id="app"></div>', `<div id="app">${opts.semanticBody}</div>`)
  return html
}

function writeRouteHtml(routePath, htmlContent) {
  const relDir = routePath.replace(/^\/+/, '')
  const outDir = path.join(DIST_DIR, relDir)
  fs.mkdirSync(outDir, { recursive: true })
  const outFile = path.join(outDir, 'index.html')
  fs.writeFileSync(outFile, htmlContent, 'utf8')
  console.log(`[prerender-tools] generated ${path.relative(ROOT_DIR, outFile)}`)
}

function main() {
  if (!fs.existsSync(DIST_INDEX)) {
    throw new Error(`dist/index.html not found at ${DIST_INDEX}`)
  }
  const baseHtml = fs.readFileSync(DIST_INDEX, 'utf8')
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'))

  const hubDesc =
    '免费纯前端在线工具集合：图文卡片工坊、基金回撤与补仓计算器、Cron 表达式解析器、高颜值艺术二维码生成器。'
  const hubHtml = buildPrerenderedHtml(baseHtml, {
    routePath: '/tools',
    title: 'Tools 在线工具箱 — NEXTIFY',
    description: hubDesc,
    keywords: ['NEXTIFY Tools', '在线工具箱', '金句卡片生成器', '基金回本计算器', 'Cron解析器', '艺术二维码生成器'],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'NEXTIFY Tools 在线工具箱',
      url: `${SITE_URL}/tools`,
      inLanguage: 'zh-CN',
      description: hubDesc,
      hasPart: catalog.map((item) => ({
        '@type': 'SoftwareApplication',
        name: item.name,
        url: `${SITE_URL}/tools/${item.slug}`,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
      })),
    },
    semanticBody: `
      <main data-seo-prerender="true">
        <h1>NEXTIFY Tools 在线工具箱</h1>
        <p>${escapeHtml(hubDesc)}</p>
        <ul>
          ${catalog
            .map(
              (item) =>
                `<li><a href="/tools/${escapeHtml(item.slug)}">${escapeHtml(item.name)}</a> — ${escapeHtml(item.tagline)}</li>`,
            )
            .join('\n          ')}
        </ul>
      </main>
    `,
  })
  writeRouteHtml('/tools', hubHtml)

  for (const tool of catalog) {
    const routePath = `/tools/${tool.slug}`
    const toolHtml = buildPrerenderedHtml(baseHtml, {
      routePath,
      title: tool.seoTitle,
      description: tool.seoDescription,
      keywords: tool.keywords,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            name: tool.name,
            description: tool.seoDescription,
            url: `${SITE_URL}${routePath}`,
            applicationCategory: 'UtilitiesApplication',
            operatingSystem: 'Web',
            inLanguage: 'zh-CN',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
          },
          {
            '@type': 'FAQPage',
            mainEntity: tool.faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.q,
              acceptedAnswer: { '@type': 'Answer', text: faq.a },
            })),
          },
        ],
      },
      semanticBody: `
        <main data-seo-prerender="true">
          <nav><a href="/tools">返回 Tools 工具箱</a></nav>
          <h1>${escapeHtml(tool.name)}</h1>
          <p>${escapeHtml(tool.description)}</p>
          <ul>
            ${tool.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
          </ul>
          <section>
            <h2>常见问题</h2>
            ${tool.faqs
              .map((faq) => `<h3>${escapeHtml(faq.q)}</h3><p>${escapeHtml(faq.a)}</p>`)
              .join('')}
          </section>
        </main>
      `,
    })
    writeRouteHtml(routePath, toolHtml)
  }
}

main()
