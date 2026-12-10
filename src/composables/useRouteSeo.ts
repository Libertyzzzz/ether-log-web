import { computed, type ComputedRef } from 'vue'
import { useHead } from '@unhead/vue'

const SITE_URL = 'https://nextify.cn'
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

  const headInput = computed(() => {
    const page = currentPage.value

    if (page === 'post-detail' && isArticleDetailOpen.value) {
      return {}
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
