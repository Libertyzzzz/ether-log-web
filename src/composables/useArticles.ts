import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import axios from 'axios'
import type { ArticleDetail, ArticleListItem } from '../types/blog'
import { fetchPublicArticles, fetchArticleDetail, fetchTrendingArticles, fetchFeaturedArticles } from '../api'
import { buildArticleUrl, parseArticleIdFromSlug, slugifyTitle } from '../utils/format'

function readHydratedNotesData(): { records: ArticleListItem[]; total: number } | null {
  if (typeof document === 'undefined') return null
  try {
    const el = document.getElementById('__NEXTIFY_NOTES_DATA__')
    const raw = el?.textContent?.trim()
    if (!raw) return null
    const parsed = JSON.parse(raw) as { records?: unknown; total?: unknown }
    if (!Array.isArray(parsed?.records) || parsed.records.length === 0) return null
    const records: ArticleListItem[] = parsed.records
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((record) => ({
        id: Number(record.id),
        title: typeof record.title === 'string' ? record.title : '',
        subtitle: typeof record.subtitle === 'string' ? record.subtitle : null,
        summary: typeof record.summary === 'string' ? record.summary : null,
        coverImg: typeof record.coverImg === 'string' ? record.coverImg : null,
        viewCount: typeof record.viewCount === 'number' ? record.viewCount : 0,
        isTop: typeof record.isTop === 'number' ? record.isTop : record.isTop ? 1 : 0,
        categoryName: typeof record.categoryName === 'string' ? record.categoryName : null,
        tagNames: Array.isArray(record.tagNames) ? record.tagNames.map(String) : [],
        createTime: typeof record.createTime === 'string' ? record.createTime : '',
        updateTime: typeof record.updateTime === 'string' ? record.updateTime : null,
        status: typeof record.status === 'number' ? record.status : 1,
        author: typeof record.author === 'string' ? record.author : null,
      }))
      .filter((item) => Number.isFinite(item.id) && item.id > 0 && item.title.length > 0)
    if (!records.length) return null
    const total = typeof parsed.total === 'number' && parsed.total >= records.length ? parsed.total : records.length
    return { records, total }
  } catch {
    return null
  }
}

function toArticlePreview(detail: ArticleDetail): ArticleListItem {
  return {
    id: detail.id,
    title: detail.title,
    summary: detail.summary,
    coverImg: detail.coverImg,
    viewCount: detail.viewCount,
    isTop: detail.isTop,
    categoryName: detail.categoryName,
    tagNames: detail.tagNames,
    createTime: detail.createTime,
    updateTime: detail.updateTime,
    status: detail.status,
    subtitle: detail.subtitle,
    author: detail.author ?? null,
  }
}

function readHydratedArticleData(): ArticleDetail | null {
  if (typeof document === 'undefined') return null
  try {
    const el = document.getElementById('__NEXTIFY_ARTICLE_DATA__')
    const raw = el?.textContent?.trim()
    if (!raw) return null
    const record = JSON.parse(raw) as Record<string, unknown> | null
    if (!record || typeof record !== 'object') return null
    const id = Number(record.id)
    const title = typeof record.title === 'string' ? record.title.trim() : ''
    if (!Number.isFinite(id) || id <= 0 || !title) return null
    return {
      id,
      title,
      subtitle: typeof record.subtitle === 'string' ? record.subtitle : null,
      summary: typeof record.summary === 'string' ? record.summary : null,
      coverImg: typeof record.coverImg === 'string' ? record.coverImg : null,
      viewCount: typeof record.viewCount === 'number' ? record.viewCount : 0,
      isTop: typeof record.isTop === 'number' ? record.isTop : record.isTop ? 1 : 0,
      categoryName: typeof record.categoryName === 'string' ? record.categoryName : null,
      tagNames: Array.isArray(record.tagNames) ? record.tagNames.map(String) : [],
      createTime: typeof record.createTime === 'string' ? record.createTime : '',
      updateTime: typeof record.updateTime === 'string' ? record.updateTime : null,
      author: typeof record.author === 'string' ? record.author : null,
      content: typeof record.content === 'string' ? record.content : '',
      contentHtml: typeof record.contentHtml === 'string' ? record.contentHtml : null,
      renderContent: typeof record.renderContent === 'string' ? record.renderContent : null,
      tagIds: Array.isArray(record.tagIds) ? record.tagIds.map(Number).filter(Number.isFinite) : [],
      categoryId: typeof record.categoryId === 'number' ? record.categoryId : 0,
      cardStyle: typeof record.cardStyle === 'number' ? record.cardStyle : 1,
      status: typeof record.status === 'number' ? record.status : 1,
    }
  } catch {
    return null
  }
}

export function useArticles() {
  const router = useRouter()
  const route = useRoute()
  const hydrated = readHydratedNotesData()
  const isInitialPostRoute = route.name === 'post-detail' || route.name === 'blog-post-detail'
  const rawInitialSlug = route.params.articleSlug
  const initialSlugStr = Array.isArray(rawInitialSlug) ? rawInitialSlug[0] : rawInitialSlug
  const initialSlugId = isInitialPostRoute ? parseArticleIdFromSlug(initialSlugStr || '') : null
  const hydratedArticle = isInitialPostRoute ? readHydratedArticleData() : null
  const matchedHydratedArticle =
    hydratedArticle && (!initialSlugId || hydratedArticle.id === initialSlugId)
      ? hydratedArticle
      : null
  const pageSize = ref(9)
  const articles = ref<ArticleListItem[]>(hydrated ? hydrated.records.slice(0, pageSize.value) : [])
  const allArticles = ref<ArticleListItem[]>(hydrated ? hydrated.records : [])
  const trendingArticles = ref<ArticleListItem[]>([])
  const featuredArticles = ref<ArticleListItem[]>([])
  const totalArticles = ref(hydrated ? hydrated.total : 0)
  const currentPage = ref(1)
  const articleError = ref('')
  const isLoadingArticles = ref(!hydrated)
  const isLoadingMore = ref(false)
  const selectedArticle = ref<ArticleDetail | null>(matchedHydratedArticle)
  const selectedArticlePreview = ref<ArticleListItem | null>(
    matchedHydratedArticle ? toArticlePreview(matchedHydratedArticle) : null,
  )
  const isLoadingArticleDetail = ref(isInitialPostRoute && !matchedHydratedArticle)
  const articleNotFound = ref(false)

  const SIDEBAR_PAGE_SIZE = 200

  async function fetchAllArticlesForSidebar(): Promise<void> {
    try {
      const result = await fetchPublicArticles(1, SIDEBAR_PAGE_SIZE)
      allArticles.value = result.records
    } catch {
      // 拉取失败时保持原有值或空值，不影响主流程
    }
  }

  async function fetchArticles(page?: number, size?: number): Promise<void> {
    articleError.value = ''
    if (articles.value.length === 0 || page !== undefined || size !== undefined) {
      isLoadingArticles.value = true
    }
    const targetPage = page ?? currentPage.value
    const targetSize = size ?? pageSize.value
    currentPage.value = targetPage
    pageSize.value = targetSize
    try {
      const result = await fetchPublicArticles(targetPage, targetSize)
      articles.value = result.records
      totalArticles.value = result.total
      if (!allArticles.value.length) {
        allArticles.value = result.records
      }
    } catch (error) {
      if (articles.value.length > 0 && targetPage === 1 && page === undefined) {
        return
      }
      articleError.value =
        axios.isAxiosError(error) && error.response?.data?.message
          ? error.response.data.message
          : 'Unable to load articles right now. Please try again later.'
    } finally {
      isLoadingArticles.value = false
    }
  }

  async function loadMoreArticles(): Promise<void> {
    const nextPage = currentPage.value + 1
    await fetchArticles(nextPage, pageSize.value)
  }

  async function fetchTrending(): Promise<void> {
    try {
      trendingArticles.value = await fetchTrendingArticles(6)
    } catch {
      trendingArticles.value = []
    }
  }

  async function fetchFeatured(): Promise<void> {
    try {
      featuredArticles.value = await fetchFeaturedArticles(5, 0)
    } catch {
      featuredArticles.value = []
    }
  }

  async function openArticleDetail(article: ArticleListItem): Promise<void> {
    const id = typeof article.id === 'number' ? article.id : Number(article.id)
    if (!id || Number.isNaN(id)) return
    const url = buildArticleUrl(id, article.title)
    const preloadPromise = loadArticleById(id)
    try {
      await router.push(url)
    } catch {
      /* 防止 navigation aborted 吞掉 preload */
    }
    await preloadPromise
  }

  async function loadArticleById(id: number): Promise<void> {
    articleNotFound.value = false
    const alreadyHydrated = selectedArticle.value?.id === id
    if (!alreadyHydrated) {
      selectedArticle.value = null
      isLoadingArticleDetail.value = true
    }
    try {
      const detail = await fetchArticleDetail(id)
      if (detail) {
        selectedArticle.value = detail
        selectedArticlePreview.value = toArticlePreview(detail)
      } else if (!alreadyHydrated) {
        articleNotFound.value = true
      }
    } catch (error) {
      if (!alreadyHydrated && axios.isAxiosError(error) && error.response?.status === 404) {
        articleNotFound.value = true
      }
    } finally {
      isLoadingArticleDetail.value = false
    }
  }

  async function loadArticleFromRoute(): Promise<boolean> {
    if (route.name !== 'post-detail' && route.name !== 'blog-post-detail') return false
    articleNotFound.value = false
    const articleSlug = route.params.articleSlug
    const slugStr = Array.isArray(articleSlug) ? articleSlug[0] : articleSlug
    
    let id = parseArticleIdFromSlug(slugStr)
    
    if (!id) {
      id = await findArticleIdBySlug(slugStr)
    }
    
    if (!id) {
      articleNotFound.value = true
      isLoadingArticleDetail.value = false
      return false
    }
    
    await loadArticleById(id)
    return true
  }

  async function findArticleIdBySlug(slugStr: string): Promise<number | null> {
    try {
      const slug = slugStr.split('-').slice(1).join('-')
      if (!slug) return null
      
      const result = await fetchPublicArticles(1, 100)
      const matched = result.records.find(article => {
        const articleSlug = slugifyTitle(article.title)
        return articleSlug === slug || slug.includes(articleSlug)
      })
      
      return matched ? matched.id : null
    } catch {
      return null
    }
  }

  function closeArticleDetail(): void {
    selectedArticle.value = null
    selectedArticlePreview.value = null
    articleNotFound.value = false
    if (route.name === 'post-detail' || route.name === 'blog-post-detail') {
      router.push({ name: 'blog' })
    }
  }

  return {
    articles,
    allArticles,
    trendingArticles,
    featuredArticles,
    totalArticles,
    currentPage,
    pageSize,
    articleError,
    isLoadingArticles,
    isLoadingMore,
    selectedArticle,
    selectedArticlePreview,
    isLoadingArticleDetail,
    articleNotFound,
    fetchArticles,
    fetchAllArticlesForSidebar,
    fetchTrending,
    fetchFeatured,
    loadMoreArticles,
    openArticleDetail,
    closeArticleDetail,
    loadArticleFromRoute,
  }
}