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

  const tripDesc =
    '免费免登录旅行路线规划工具：先选酒店预测淡旺季房价，围绕酒店顺路排程并一键导出小红书风格手账长图。'
  const tripHtml = buildPrerenderedHtml(baseHtml, {
    routePath: '/trip',
    title: 'NEXTIFY Trip — 选酒店看房价，10 秒生成顺路旅行手账长图',
    description: tripDesc,
    keywords: ['旅行攻略', '懒人旅游攻略', '旅游路线规划', '小红书攻略长图生成器', 'NEXTIFY Trip'],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'NEXTIFY Trip 旅行手账',
      url: `${SITE_URL}/trip`,
      applicationCategory: 'TravelApplication',
      operatingSystem: 'Web',
      inLanguage: 'zh-CN',
      description: tripDesc,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
    },
    semanticBody: `
      <main data-seo-prerender="true">
        <h1>NEXTIFY Trip — 顺路旅行手账</h1>
        <p>${escapeHtml(tripDesc)}</p>
        <ul>
          <li>点选目的地、出行天数、同行人群、人均预算与游玩节奏</li>
          <li>结合高德实时天气与片区地铁聚类，顺路不折返</li>
          <li>一键导出 3 种配色的无水印高清旅行长图，支持复制纯文本行程与高德地图直达导航</li>
        </ul>
      </main>
    `,
  })
  writeRouteHtml('/trip', tripHtml)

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

  const staticPages = [
    {
      routePath: '/privacy',
      title: '隐私政策 · Privacy Policy — NEXTIFY',
      description: 'NEXTIFY 隐私政策与 Merchant of Record 安全结账数据保护说明，客服邮箱 support@nextifyos.com。',
      keywords: ['Privacy Policy', '隐私政策', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>隐私政策 · Privacy Policy — NEXTIFY</h1>
          <p>NEXTIFY 重视用户隐私保护。浏览器本地工具数据仅保存在本地；自愿打赏与 NEXTIFY Trip 一次性扩展使用结账由记录商户（Merchant of Record, Creem）安全处理，NEXTIFY 不采集或存储银行卡号及支付凭据。</p>
          <p>客服与隐私请求邮箱：<a href="mailto:support@nextifyos.com">support@nextifyos.com</a> · 一般咨询：<a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a></p>
        </main>
      `,
    },
    {
      routePath: '/terms',
      title: '使用条款 · Terms of Service — NEXTIFY',
      description: 'NEXTIFY 使用条款、自愿打赏与 NEXTIFY Trip 一次性扩展使用说明及客服联系邮箱 support@nextifyos.com。',
      keywords: ['Terms of Service', '使用条款', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>使用条款 · Terms of Service — NEXTIFY</h1>
          <p>NEXTIFY 核心本地工具、技术博客与 NEXTIFY Trip 基础行程规划均免费开放；本站不提供周期性自动续费订阅，也不提供任何 API 中转转售服务。用户可自愿进行一次性打赏（Tip Jar），或在 Trip 免费额度用完后按提示进行一次性扩展使用解锁，均由记录商户（Merchant of Record, Creem）处理结账，适用 14 天退款政策（<a href="/refund">/refund</a>）。</p>
          <p>客服邮箱：<a href="mailto:support@nextifyos.com">support@nextifyos.com</a> · 一般咨询：<a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a></p>
        </main>
      `,
    },
    {
      routePath: '/refund',
      title: '退款政策 · Refund Policy — NEXTIFY',
      description: 'NEXTIFY 14 天未使用权益无忧退款政策与客服联系方式（support@nextifyos.com）。',
      keywords: ['Refund Policy', '退款政策', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>退款政策 · Refund Policy — NEXTIFY</h1>
          <p>完成 NEXTIFY Trip 一次性扩展使用购买或自愿支持者打赏后 14 个自然日内，若对应使用次数尚未消耗，或出现重复扣款与技术原因未到账，均可申请全额退款。</p>
          <p>退款申请请发送订单号与下单邮箱至 <a href="mailto:support@nextifyos.com">support@nextifyos.com</a>（2 个工作日内响应处理）。</p>
        </main>
      `,
    },
  ]

  for (const page of staticPages) {
    const html = buildPrerenderedHtml(baseHtml, {
      routePath: page.routePath,
      title: page.title,
      description: page.description,
      keywords: page.keywords,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: page.title,
        url: `${SITE_URL}${page.routePath}`,
        description: page.description,
        inLanguage: 'zh-CN',
      },
      semanticBody: page.bodyHtml,
    })
    writeRouteHtml(page.routePath, html)
  }
}

main()
