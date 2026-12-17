import { computed, type ComputedRef } from 'vue'
import { useHead } from '@unhead/vue'
import { getToolBySlug, TOOLS_CATALOG } from '../components/tools/toolsCatalog'
import { getTripGuideBySlug } from '../components/trip/tripGuidesCatalog'

const SITE_URL = 'https://nextifyos.com'
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-cover.jpg`
const KITCHEN_OG_IMAGE = `${SITE_URL}/og-kitchen.jpg`
const DEFAULT_DESC =
  'Engineering notes, privacy-first browser utilities (Excel/CSV merge, PDF studio, image compression), and hotel-anchored travel planning by NEXTIFY.'

interface RouteSeoMeta {
  title: string
  description: string
  path: string
  robots?: string
}

const PUBLIC_ROUTE_META: Record<string, RouteSeoMeta> = {
  home: {
    title: 'NEXTIFY — Engineering Notes, Browser Tools & Travel Planner',
    description: DEFAULT_DESC,
    path: '/',
  },
  blog: {
    title: 'Engineering Notes (CN) — NEXTIFY',
    description: 'Engineering notes and architecture deep-dives on Vue 3, Spring Boot, AI Agents, RAG retrieval, and web performance.',
    path: '/notes',
  },
  'quant-lab': {
    title: 'Quant Lab — NEXTIFY',
    description: 'Multi-market index monitor, strategy backtesting sandbox, and quantitative drawdown analytics.',
    path: '/quant-lab',
  },
  trip: {
    title: 'NEXTIFY Trip — Hotel-First Travel Route Planner & Card Exporter',
    description: 'Pick your anchor hotel first, cluster nearby stops without backtracking, and export a clean itinerary poster in seconds.',
    path: '/trip',
  },
  tools: {
    title: 'Online Tools — NEXTIFY Tools',
    description: '10 free local-first browser utilities: Excel/CSV merger, PDF merge & split, image WebP compressor, custom QR studio, quote card maker, JWT decoder, Cron parser & more.',
    path: '/tools',
  },
  guestbook: {
    title: 'Guestbook — NEXTIFY',
    description: 'Leave a note, share product feedback, or get in touch on NEXTIFY.',
    path: '/notes/guestbook',
  },
  resources: {
    title: 'Resources — Curated Web Directory | NEXTIFY',
    description: 'A hand-picked directory of the best AI, developer, design, productivity, and everyday websites for builders.',
    path: '/resources',
  },
  shred: {
    title: 'Stress Shredder — Type & Destroy Your Stress | NEXTIFY',
    description: 'Type what is stressing you out and shred, smash, or dissolve it into stardust — 100% browser-local with synthesized sound effects.',
    path: '/shred',
  },
  privacy: {
    title: 'Privacy Policy — NEXTIFY',
    description: 'How NEXTIFY handles browser-local data, AI requests, and secure Merchant of Record checkout privacy.',
    path: '/privacy',
  },
  terms: {
    title: 'Terms of Service — NEXTIFY',
    description: 'Terms for using NEXTIFY browser tools, voluntary creator support, and NEXTIFY Trip extended usage.',
    path: '/terms',
  },
  refund: {
    title: 'Refund Policy — NEXTIFY',
    description: '14-day refund policy for unused NEXTIFY Trip extended usage and creator tips. Contact support@nextifyos.com.',
    path: '/refund',
  },
}

export function useRouteSeo(
  currentPage: ComputedRef<string>,
  isArticleDetailOpen: ComputedRef<boolean>,
  toolSlug?: ComputedRef<string>,
  tripGuideSlug?: ComputedRef<string>,
) {
  const homeJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: 'NEXTIFY',
        url: `${SITE_URL}/`,
        inLanguage: 'en',
        description: DEFAULT_DESC,
      },
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: 'NEXTIFY',
        url: `${SITE_URL}/`,
      },
    ],
  }).replace(/</g, '\\u003C')

  const toolsCollectionJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'NEXTIFY Tools — Free Browser Utilities',
    url: `${SITE_URL}/tools`,
    inLanguage: 'en',
    description: PUBLIC_ROUTE_META.tools.description,
    hasPart: TOOLS_CATALOG.map((item) => ({
      '@type': 'SoftwareApplication',
      name: item.name,
      url: `${SITE_URL}/tools/${item.slug}`,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Web',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    })),
  }).replace(/</g, '\\u003C')

  const tripAppJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'NEXTIFY Trip',
    url: `${SITE_URL}/trip`,
    applicationCategory: 'TravelApplication',
    operatingSystem: 'Web',
    inLanguage: 'en',
    description: PUBLIC_ROUTE_META.trip.description,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  }).replace(/</g, '\\u003C')

  const headInput = computed(() => {
    const page = currentPage.value

    if (page === 'post-detail' && isArticleDetailOpen.value) {
      return {}
    }

    if (page === 'tool-detail') {
      const tool = getToolBySlug(toolSlug?.value || '')
      if (!tool) {
        return {
          title: 'Tool Not Found — NEXTIFY Tools',
          meta: [
            { name: 'description', content: 'The requested tool could not be found. Browse all available utilities in NEXTIFY Tools.' },
            { name: 'robots', content: 'noindex, nofollow' },
          ],
        }
      }
      const canonicalUrl = `${SITE_URL}/tools/${tool.slug}`
      const toolJsonLd = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            name: tool.name,
            description: tool.seoDescription,
            url: canonicalUrl,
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
      }).replace(/</g, '\\u003C')

      return {
        title: tool.seoTitle,
        link: [{ rel: 'canonical' as const, href: canonicalUrl }],
        meta: [
          { name: 'description', content: tool.seoDescription },
          { name: 'keywords', content: tool.keywords.join(', ') },
          { name: 'robots', content: 'index, follow' },
          { property: 'og:title', content: tool.seoTitle },
          { property: 'og:description', content: tool.seoDescription },
          { property: 'og:url', content: canonicalUrl },
          { property: 'og:image', content: DEFAULT_OG_IMAGE },
          { property: 'og:type', content: 'website' },
          { name: 'twitter:card', content: 'summary_large_image' },
          { name: 'twitter:title', content: tool.seoTitle },
          { name: 'twitter:description', content: tool.seoDescription },
          { name: 'twitter:image', content: DEFAULT_OG_IMAGE },
        ],
        script: [{ type: 'application/ld+json' as const, innerHTML: toolJsonLd }],
      }
    }

    if (page === 'trip-guide') {
      const guide = getTripGuideBySlug(tripGuideSlug?.value || '')
      if (!guide) {
        return {
          title: 'City Guide Not Found — NEXTIFY Trip',
          meta: [
            { name: 'description', content: 'The requested city itinerary guide could not be found. Plan any custom route in NEXTIFY Trip.' },
            { name: 'robots', content: 'noindex, nofollow' },
          ],
        }
      }
      const canonicalUrl = `${SITE_URL}/trip/guides/${guide.slug}`
      const guideJsonLd = JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'TouristTrip',
            name: guide.title,
            description: guide.seoDescription,
            url: canonicalUrl,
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
              { '@type': 'ListItem', position: 3, name: guide.title, item: canonicalUrl },
            ],
          },
        ],
      }).replace(/</g, '\\u003C')

      return {
        title: guide.seoTitle,
        link: [{ rel: 'canonical' as const, href: canonicalUrl }],
        meta: [
          { name: 'description', content: guide.seoDescription },
          { name: 'keywords', content: guide.keywords.join(', ') },
          { name: 'robots', content: 'index, follow' },
          { property: 'og:title', content: guide.seoTitle },
          { property: 'og:description', content: guide.seoDescription },
          { property: 'og:url', content: canonicalUrl },
          { property: 'og:image', content: DEFAULT_OG_IMAGE },
          { property: 'og:type', content: 'article' },
          { name: 'twitter:card', content: 'summary_large_image' },
          { name: 'twitter:title', content: guide.seoTitle },
          { name: 'twitter:description', content: guide.seoDescription },
          { name: 'twitter:image', content: DEFAULT_OG_IMAGE },
        ],
        script: [{ type: 'application/ld+json' as const, innerHTML: guideJsonLd }],
      }
    }

    if (page === 'kitchen') {
      const title = '私房小馆 · 今日点菜'
      const description = '在线浏览今日私房菜单，一键下单并实时推送通知。'
      return {
        title,
        meta: [
          { name: 'description', content: description },
          { name: 'robots', content: 'noindex, nofollow' },
          { property: 'og:title', content: title },
          { property: 'og:description', content: description },
          { property: 'og:url', content: `${SITE_URL}/kitchen` },
          { property: 'og:image', content: KITCHEN_OG_IMAGE },
          { property: 'og:type', content: 'website' },
          { name: 'twitter:card', content: 'summary_large_image' },
          { name: 'twitter:title', content: title },
          { name: 'twitter:description', content: description },
          { name: 'twitter:image', content: KITCHEN_OG_IMAGE },
        ],
      }
    }

    if (page === 'not-found') {
      return {
        title: '404 Page Not Found — NEXTIFY',
        meta: [
          { name: 'description', content: 'The page you are looking for does not exist or has been moved.' },
          { name: 'robots', content: 'noindex, nofollow' },
        ],
      }
    }

    const meta = PUBLIC_ROUTE_META[page]
    if (!meta) {
      return {
        title: 'NEXTIFY Console',
        meta: [
          { name: 'description', content: DEFAULT_DESC },
          { name: 'robots', content: 'noindex, nofollow' },
        ],
      }
    }

    const canonicalUrl = `${SITE_URL}${meta.path}`
    const scripts =
      page === 'home'
        ? [{ type: 'application/ld+json' as const, innerHTML: homeJsonLd }]
        : page === 'tools'
          ? [{ type: 'application/ld+json' as const, innerHTML: toolsCollectionJsonLd }]
          : page === 'trip'
            ? [{ type: 'application/ld+json' as const, innerHTML: tripAppJsonLd }]
            : []

    return {
      title: meta.title,
      link: [{ rel: 'canonical' as const, href: canonicalUrl }],
      meta: [
        { name: 'description', content: meta.description },
        { name: 'robots', content: meta.robots || 'index, follow' },
        { property: 'og:title', content: meta.title },
        { property: 'og:description', content: meta.description },
        { property: 'og:url', content: canonicalUrl },
        { property: 'og:image', content: DEFAULT_OG_IMAGE },
        { property: 'og:type', content: 'website' },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: meta.title },
        { name: 'twitter:description', content: meta.description },
        { name: 'twitter:image', content: DEFAULT_OG_IMAGE },
      ],
      script: scripts,
    }
  })

  useHead(headInput)
}
