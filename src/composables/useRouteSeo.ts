import { computed, type ComputedRef } from 'vue'
import { useHead } from '@unhead/vue'
import { getToolBySlug, TOOLS_CATALOG } from '../components/tools/toolsCatalog'

const SITE_URL = 'https://nextifyos.com'
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-cover.png`
const DEFAULT_DESC =
  'Cassian 的个人作品集。技术写作、AI实验、量化研究与人间估值，共同组成一个持续生长的数字工作台。'

interface RouteSeoMeta {
  title: string
  description: string
  path: string
  robots?: string
}

const PUBLIC_ROUTE_META: Record<string, RouteSeoMeta> = {
  home: {
    title: 'NEXTIFY — Cassian 的个人主页、技术博客与 AI 实验台',
    description: DEFAULT_DESC,
    path: '/',
  },
  blog: {
    title: '技术博客 — NEXTIFY',
    description: '阅读 Cassian 关于后端架构、Vue 前端工程化、AI Agent、RAG 检索与系统实践的技术博客。',
    path: '/blog',
  },
  'quant-lab': {
    title: 'Quant Lab 量化实验室 — NEXTIFY',
    description: '多市场指数行情看板、量化策略回测引擎与市场情绪研究实验台。',
    path: '/quant-lab',
  },
  tools: {
    title: 'Tools 在线工具箱 — NEXTIFY',
    description: '免费纯前端在线工具集合：图文卡片工坊、基金回撤与补仓计算器、Cron 表达式解析器、高颜值艺术二维码生成器。',
    path: '/tools',
  },
  guestbook: {
    title: '留言板 — NEXTIFY',
    description: '在 NEXTIFY 留言板与 Cassian 交流技术想法、产品实验或开通体验账号。',
    path: '/blog/guestbook',
  },
  downloads: {
    title: '资源下载 — NEXTIFY',
    description: '获取 Cassian 整理与构建的工具、项目产物及实用资源。',
    path: '/downloads',
  },
  privacy: {
    title: '隐私政策 — NEXTIFY',
    description: 'NEXTIFY 如何收集、使用与保护你的信息。',
    path: '/privacy',
  },
  terms: {
    title: '使用条款 — NEXTIFY',
    description: '使用 NEXTIFY 网站与工具时需要了解的条款与免责声明。',
    path: '/terms',
  },
}

export function useRouteSeo(
  currentPage: ComputedRef<string>,
  isArticleDetailOpen: ComputedRef<boolean>,
  toolSlug?: ComputedRef<string>,
) {
  const homeJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: 'NEXTIFY',
        url: `${SITE_URL}/`,
        inLanguage: 'zh-CN',
        description: DEFAULT_DESC,
      },
      {
        '@type': 'Person',
        '@id': `${SITE_URL}/#person`,
        name: 'Cassian',
        url: `${SITE_URL}/`,
      },
    ],
  }).replace(/</g, '\\u003C')

  const toolsCollectionJsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'NEXTIFY Tools 在线工具箱',
    url: `${SITE_URL}/tools`,
    inLanguage: 'zh-CN',
    description: PUBLIC_ROUTE_META.tools.description,
    hasPart: TOOLS_CATALOG.map((item) => ({
      '@type': 'SoftwareApplication',
      name: item.name,
      url: `${SITE_URL}/tools/${item.slug}`,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Web',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'CNY' },
    })),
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
          title: '未找到该工具 — NEXTIFY Tools',
          meta: [
            { name: 'description', content: '你访问的工具页面不存在，请返回 NEXTIFY Tools 选择可用工具。' },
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

    if (page === 'not-found') {
      return {
        title: '404 页面未找到 — NEXTIFY',
        meta: [
          { name: 'description', content: '你访问的页面不存在或已被移除。' },
          { name: 'robots', content: 'noindex, nofollow' },
        ],
      }
    }

    const meta = PUBLIC_ROUTE_META[page]
    if (!meta) {
      return {
        title: 'NEXTIFY 控制台',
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
