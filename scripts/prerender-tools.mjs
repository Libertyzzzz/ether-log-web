import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const DIST_DIR = path.join(ROOT_DIR, 'dist')
const DIST_INDEX = path.join(DIST_DIR, 'index.html')
const CATALOG_PATH = path.join(ROOT_DIR, 'src', 'components', 'tools', 'toolsCatalog.json')
const TRIP_GUIDES_ASIA_PATH = path.join(ROOT_DIR, 'src', 'components', 'trip', 'tripGuidesAsia.json')
const TRIP_GUIDES_WEST_PATH = path.join(ROOT_DIR, 'src', 'components', 'trip', 'tripGuidesWest.json')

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
  if (opts.ogImage) {
    const safeOgImage = escapeHtml(opts.ogImage)
    html = html.replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/,
      `<meta property="og:image" content="${safeOgImage}" />`,
    )
    html = html.replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/,
      `<meta name="twitter:image" content="${safeOgImage}" />`,
    )
  }
  if (opts.ogLocale) {
    const safeOgLocale = escapeHtml(opts.ogLocale)
    html = html.replace(
      /<meta\s+property="og:locale"\s+content="[^"]*"\s*\/?>/,
      `<meta property="og:locale" content="${safeOgLocale}" />`,
    )
  }

  const extraHeadTags = [
    !opts.robots?.includes('noindex')
      ? `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
      : '',
    opts.robots ? `<meta name="robots" content="${escapeHtml(opts.robots)}" />` : '',
    safeKeywords ? `<meta name="keywords" content="${safeKeywords}" />` : '',
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    opts.jsonLd ? `<script type="application/ld+json">${escapeJsonLd(opts.jsonLd)}</script>` : '',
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
  const tripGuides = [
    ...JSON.parse(fs.readFileSync(TRIP_GUIDES_ASIA_PATH, 'utf8')),
    ...JSON.parse(fs.readFileSync(TRIP_GUIDES_WEST_PATH, 'utf8')),
  ]

  const hubDesc =
    '10 free local-first browser utilities: Excel/CSV merger, PDF merge & split, image WebP compressor, custom QR studio, quote card maker, JWT decoder, Cron parser & more.'
  const hubHtml = buildPrerenderedHtml(baseHtml, {
    routePath: '/tools',
    title: 'Online Tools — NEXTIFY Tools',
    description: hubDesc,
    keywords: [
      'NEXTIFY Tools',
      'online browser tools',
      'excel merger',
      'pdf split merge',
      'webp image compressor',
      'jwt decoder',
      'cron expression parser',
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'NEXTIFY Tools — Free Browser Utilities',
      url: `${SITE_URL}/tools`,
      inLanguage: 'en',
      description: hubDesc,
      hasPart: catalog.map((item) => ({
        '@type': 'SoftwareApplication',
        name: item.name,
        url: `${SITE_URL}/tools/${item.slug}`,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      })),
    },
    semanticBody: `
      <main data-seo-prerender="true">
        <h1>NEXTIFY Online Tools</h1>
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
    'Pick your anchor hotel first, cluster nearby stops without backtracking, and export a clean itinerary poster in seconds.'
  const tripHtml = buildPrerenderedHtml(baseHtml, {
    routePath: '/trip',
    title: 'NEXTIFY Trip — Hotel-First Travel Route Planner & Card Exporter',
    description: tripDesc,
    keywords: ['travel itinerary planner', 'hotel-first trip planner', 'route clustering', 'NEXTIFY Trip'],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'NEXTIFY Trip',
      url: `${SITE_URL}/trip`,
      applicationCategory: 'TravelApplication',
      operatingSystem: 'Web',
      inLanguage: 'en',
      description: tripDesc,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    semanticBody: `
      <main data-seo-prerender="true">
        <h1>NEXTIFY Trip — Hotel-First Route Planner</h1>
        <p>${escapeHtml(tripDesc)}</p>
        <ul>
          <li>Choose destination, dates, companions, budget tier, and travel pace</li>
          <li>Anchor routes around your chosen hotel so daily stops stay grouped by district</li>
          <li>Export high-resolution itinerary posters in 3 visual themes with zero watermarks</li>
        </ul>
        <h2>Popular Pre-Built City Itinerary Guides</h2>
        <ul>
          ${tripGuides
            .map(
              (g) =>
                `<li><a href="/trip/guides/${escapeHtml(g.slug)}">${escapeHtml(g.title)}</a> — ${escapeHtml(g.bestBaseArea)} (${escapeHtml(g.dailyBudget)})</li>`,
            )
            .join('\n          ')}
        </ul>
      </main>
    `,
  })
  writeRouteHtml('/trip', tripHtml)

  for (const guide of tripGuides) {
    const routePath = `/trip/guides/${guide.slug}`
    const guideHtml = buildPrerenderedHtml(baseHtml, {
      routePath,
      title: guide.seoTitle,
      description: guide.seoDescription,
      keywords: guide.keywords,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'TouristTrip',
            name: guide.title,
            description: guide.seoDescription,
            url: `${SITE_URL}${routePath}`,
            touristType: 'Independent Travelers',
            itinerary: {
              '@type': 'ItemList',
              numberOfItems: guide.itinerary.length,
              itemListElement: guide.itinerary.map((day, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                name: `Day ${day.day}: ${day.title} (${day.area})`,
              })),
            },
          },
          {
            '@type': 'FAQPage',
            mainEntity: guide.faqs.map((faq) => ({
              '@type': 'Question',
              name: faq.q,
              acceptedAnswer: { '@type': 'Answer', text: faq.a },
            })),
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'NEXTIFY Trip', item: `${SITE_URL}/trip` },
              { '@type': 'ListItem', position: 3, name: guide.title, item: `${SITE_URL}${routePath}` },
            ],
          },
        ],
      },
      semanticBody: `
        <main data-seo-prerender="true">
          <nav><a href="/trip">Back to NEXTIFY Trip Planner</a></nav>
          <h1>${escapeHtml(guide.title)}</h1>
          <p>${escapeHtml(guide.heroSummary)}</p>
          <p>Recommended Base: ${escapeHtml(guide.bestBaseArea)} | Est. Daily Budget: ${escapeHtml(guide.dailyBudget)} | Best Season: ${escapeHtml(guide.bestSeason)} | Transit: ${escapeHtml(guide.transitTip)}</p>
          <section>
            <h2>Recommended Anchor Hotels in ${escapeHtml(guide.city)}</h2>
            <ul>
              ${guide.anchorHotels
                .map(
                  (h) =>
                    `<li><strong>${escapeHtml(h.name)}</strong> (${escapeHtml(h.tier)} · ${escapeHtml(h.district)} · ${escapeHtml(h.priceRange)}) — ${escapeHtml(h.reason)}</li>`,
                )
                .join('')}
            </ul>
          </section>
          <section>
            <h2>Day-by-Day Itinerary</h2>
            ${guide.itinerary
              .map(
                (day) => `
              <h3>Day ${day.day}: ${escapeHtml(day.title)} (${escapeHtml(day.area)})</h3>
              <p>${escapeHtml(day.summary)}</p>
              <ul>
                ${day.stops
                  .map(
                    (stop) =>
                      `<li><strong>${escapeHtml(stop.period)} — ${escapeHtml(stop.name)}</strong>: ${escapeHtml(stop.highlight)} (${escapeHtml(stop.transport)}; Food: ${escapeHtml(stop.foodTip)}; ${escapeHtml(stop.estimatedCost)})</li>`,
                  )
                  .join('')}
              </ul>`,
              )
              .join('')}
          </section>
          <section>
            <h2>Local Pitfalls</h2>
            <ul>${guide.pitfalls.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
          </section>
          <section>
            <h2>FAQ</h2>
            ${guide.faqs.map((faq) => `<h3>${escapeHtml(faq.q)}</h3><p>${escapeHtml(faq.a)}</p>`).join('')}
          </section>
          <section>
            <h2>Related City Guides</h2>
            <ul>
              ${guide.relatedSlugs
                .map((relSlug) => `<li><a href="/trip/guides/${escapeHtml(relSlug)}">${escapeHtml(relSlug)}</a></li>`)
                .join('')}
            </ul>
          </section>
        </main>
      `,
    })
    writeRouteHtml(routePath, guideHtml)
  }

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
            inLanguage: 'en',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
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
          <nav><a href="/tools">Back to NEXTIFY Tools</a></nav>
          <h1>${escapeHtml(tool.name)}</h1>
          <p>${escapeHtml(tool.description)}</p>
          <ul>
            ${tool.features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
          </ul>
          <section>
            <h2>FAQ &amp; Notes</h2>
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
      routePath: '/notes',
      title: 'Engineering Notes (CN) — NEXTIFY',
      description: 'Engineering notes and architecture deep-dives on Vue 3, Spring Boot, AI Agents, RAG retrieval, and web performance.',
      keywords: ['Engineering Notes', 'Vue 3', 'Spring Boot', 'AI Agents', 'RAG', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>Engineering Notes (CN) — NEXTIFY</h1>
          <p>Engineering notes, practical runbooks, and architecture deep-dives on Vue 3, Spring Boot, AI Agents, RAG retrieval, Linux operations, algorithms, and web performance.</p>
          <section>
            <h2>Backend &amp; Spring Boot</h2>
            <p>Service design, Spring Security authentication flows, REST API resilience, database indexing, and production debugging checklists.</p>
          </section>
          <section>
            <h2>Vue 3 &amp; Web Performance</h2>
            <p>SPA architecture, prerendering and edge SEO on Cloudflare Workers, Core Web Vitals optimization, and local-first browser utilities.</p>
          </section>
          <section>
            <h2>AI Agents &amp; RAG</h2>
            <p>Multi-provider LLM gateway routing, retrieval-augmented generation pipelines, prompt evaluation, and practical assistant engineering.</p>
          </section>
          <section>
            <h2>DevOps &amp; Algorithms</h2>
            <p>Linux security inspection, container troubleshooting, data structures, system design notes, and greedy/dynamic programming topics.</p>
          </section>
          <p><a href="/">NEXTIFY Home</a> · <a href="/trip">NEXTIFY Trip</a> · <a href="/tools">NEXTIFY Tools</a> · <a href="/notes/guestbook">Guestbook</a></p>
        </main>
      `,
    },
    {
      routePath: '/notes/guestbook',
      title: 'Guestbook — NEXTIFY',
      description: 'Leave a note, share product feedback, or get in touch on NEXTIFY.',
      keywords: ['Guestbook', 'Feedback', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>Guestbook — NEXTIFY</h1>
          <p>Leave a note, share product feedback, or get in touch on NEXTIFY.</p>
          <p><a href="/notes">Engineering Notes</a> · <a href="/tools">NEXTIFY Tools</a> · <a href="/trip">NEXTIFY Trip</a></p>
        </main>
      `,
    },
    {
      routePath: '/quant-lab',
      title: 'Quant Lab — NEXTIFY',
      description: 'Multi-market index monitor, strategy backtesting sandbox, and quantitative drawdown analytics.',
      keywords: ['Quant Lab', 'Backtesting', 'Drawdown Analytics', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>Quant Lab — NEXTIFY</h1>
          <p>Multi-market index monitor, strategy backtesting sandbox, and quantitative drawdown analytics.</p>
          <p><a href="/notes">Engineering Notes</a> · <a href="/tools">NEXTIFY Tools</a> · <a href="/trip">NEXTIFY Trip</a></p>
        </main>
      `,
    },
    {
      routePath: '/resources',
      title: 'Resources — Curated Web Directory | NEXTIFY',
      description: 'A hand-picked directory of the best AI, developer, design, productivity, and everyday websites for builders.',
      keywords: ['Resources', 'Web Directory', 'Builder Tools', 'AI Websites', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>Resources — Curated Web Directory</h1>
          <p>Hand-picked websites for builders and everyday work across AI &amp; Research, Developer &amp; Cloud, Design &amp; Visuals, Productivity &amp; Docs, Tech &amp; Reading, and Everyday Utilities.</p>
          <p><a href="/tools">NEXTIFY Tools</a> · <a href="/trip">NEXTIFY Trip</a> · <a href="/notes">Engineering Notes</a></p>
        </main>
      `,
    },
    {
      routePath: '/shred',
      title: 'Stress Shredder — Type & Destroy Your Stress | NEXTIFY',
      description: 'Type what is stressing you out and shred, smash, or dissolve it into stardust — 100% browser-local with synthesized sound effects.',
      keywords: ['Stress Shredder', 'stress relief game', 'type and destroy', 'browser mini game', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>Stress Shredder</h1>
          <p>Write down whatever is weighing on you, choose Shred, Smash, or Stardust, and watch it vanish — 100% local in your browser with synthesized Web Audio sound effects.</p>
          <p><a href="/tools">NEXTIFY Tools</a> · <a href="/trip">NEXTIFY Trip</a> · <a href="/resources">Resources</a></p>
        </main>
      `,
    },
    {
      routePath: '/privacy',
      title: 'Privacy Policy — NEXTIFY',
      description: 'How NEXTIFY handles browser-local data, AI requests, and secure Merchant of Record checkout privacy.',
      keywords: ['Privacy Policy', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>Privacy Policy — NEXTIFY</h1>
          <p>NEXTIFY prioritizes user privacy. Local browser tool data stays strictly inside your browser; voluntary creator tips and NEXTIFY Trip one-time extended usage purchases are processed by our Merchant of Record (Creem). NEXTIFY never accesses or stores payment card numbers or credentials.</p>
          <p>Support &amp; privacy requests: <a href="mailto:support@nextifyos.com">support@nextifyos.com</a> · General inquiries: <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a></p>
        </main>
      `,
    },
    {
      routePath: '/terms',
      title: 'Terms of Service — NEXTIFY',
      description: 'Terms for using NEXTIFY browser tools, voluntary creator support, and NEXTIFY Trip extended usage.',
      keywords: ['Terms of Service', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>Terms of Service — NEXTIFY</h1>
          <p>All 10 local browser tools, engineering notes, and daily starter runs on NEXTIFY Trip are free to use without sign-up. NEXTIFY does not offer recurring auto-renewing subscriptions and does not resell third-party AI API access. Supporters may leave a voluntary one-time tip or optionally unlock extended NEXTIFY Trip usage via our Merchant of Record (Creem), covered by our 14-day refund policy (<a href="/refund">/refund</a>).</p>
          <p>Support: <a href="mailto:support@nextifyos.com">support@nextifyos.com</a> · General: <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a></p>
        </main>
      `,
    },
    {
      routePath: '/refund',
      title: 'Refund Policy — NEXTIFY',
      description: '14-day refund policy for unused NEXTIFY Trip extended usage and creator tips. Contact support@nextifyos.com.',
      keywords: ['Refund Policy', 'NEXTIFY'],
      bodyHtml: `
        <main data-seo-prerender="true">
          <h1>Refund Policy — NEXTIFY</h1>
          <p>Full refunds are available within 14 calendar days of any one-time NEXTIFY Trip extended usage purchase or creator support tip when the corresponding Trip extended usage remains unconsumed, or anytime for duplicate billing or non-delivery.</p>
          <p>Send your Order ID and checkout email to <a href="mailto:support@nextifyos.com">support@nextifyos.com</a> (replies within 2 business days).</p>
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
        inLanguage: 'en',
      },
      semanticBody: page.bodyHtml,
    })
    writeRouteHtml(page.routePath, html)
  }

  const kitchenDesc = '在线浏览今日私房菜单，一键下单并实时推送通知。'
  const kitchenHtml = buildPrerenderedHtml(baseHtml, {
    routePath: '/kitchen',
    title: '私房小馆 · 今日点菜',
    description: kitchenDesc,
    ogImage: `${SITE_URL}/og-kitchen.jpg`,
    ogLocale: 'zh_CN',
    robots: 'noindex, nofollow',
    semanticBody: `
      <main data-seo-prerender="true">
        <h1>私房小馆 · 今日点菜</h1>
        <p>${escapeHtml(kitchenDesc)}</p>
      </main>
    `,
  })
  writeRouteHtml('/kitchen', kitchenHtml)

  const homeDesc =
    'Map effortless city itineraries starting from your hotel, or process spreadsheets, PDFs, and images 100% locally—no uploads, no sign-up.'
  const featuredGuideLinks = [
    { slug: 'tokyo-3-day-itinerary', label: 'Tokyo 3-Day Itinerary — Zero Cross-Town Detours' },
    { slug: 'kyoto-3-day-itinerary', label: 'Kyoto 3-Day Itinerary Without Bus Crowds' },
    { slug: 'paris-3-day-itinerary', label: 'Paris 3-Day Itinerary Along the Seine' },
    { slug: 'new-york-3-day-itinerary', label: 'New York 3-Day Neighborhood Itinerary' },
  ]
  const featuredToolSlugs = new Set([
    'excel-merge',
    'pdf-studio',
    'image-compress',
    'qr-studio',
    'jwt-decoder',
    'fund-calc',
  ])
  const homeTools = catalog.filter((item) => featuredToolSlugs.has(item.slug))

  const homeHtml = buildPrerenderedHtml(baseHtml, {
    routePath: '/',
    title: 'NEXTIFY — Thoughtful Web Tools for Travel & Everyday Work',
    description: homeDesc,
    keywords: [
      'NEXTIFY',
      'NEXTIFY Trip',
      'NEXTIFY Tools',
      'hotel-first itinerary planner',
      'local browser tools',
      'privacy-first web utilities',
    ],
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: 'NEXTIFY',
          url: `${SITE_URL}/`,
          description: homeDesc,
          inLanguage: 'en',
        },
        {
          '@type': 'Organization',
          name: 'NEXTIFY',
          url: `${SITE_URL}/`,
        },
      ],
    },
    semanticBody: `
      <main data-seo-prerender="true">
        <h1>Thoughtful web tools for travel &amp; everyday work.</h1>
        <p>${escapeHtml(homeDesc)}</p>
        <nav aria-label="Primary sections">
          <a href="/trip">Start Planning a Trip</a> ·
          <a href="/tools">Try More Free Tools</a> ·
          <a href="/resources">Resources</a> ·
          <a href="/notes">Engineering Notes (ZH)</a>
        </nav>
        <section>
          <h2>Featured NEXTIFY Trip City Guides</h2>
          <ul>
            ${featuredGuideLinks
              .map(
                (g) =>
                  `<li><a href="/trip/guides/${escapeHtml(g.slug)}">${escapeHtml(g.label)}</a></li>`,
              )
              .join('\n            ')}
          </ul>
        </section>
        <section>
          <h2>100% Local Browser Tools (Zero Uploads)</h2>
          <ul>
            ${homeTools
              .map(
                (t) =>
                  `<li><a href="/tools/${escapeHtml(t.slug)}">${escapeHtml(t.name)}</a> — ${escapeHtml(t.tagline)}</li>`,
              )
              .join('\n            ')}
          </ul>
        </section>
      </main>
    `,
  })
  writeRouteHtml('/_home', homeHtml)
}

main()
