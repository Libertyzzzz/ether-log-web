<script setup lang="ts">
import { computed, onMounted, onUnmounted, nextTick, ref, watch } from 'vue'
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Bot,
  FileText,
  MapPin,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-vue-next'
import type { ArticleListItem, Category, Tag as BlogTag, LoginUser } from '../types/blog'
import { searchArticles } from '../api'
import { useAIAssistant } from '../composables/useAIAssistantGlobal'

const props = defineProps<{
  categories: Category[]
  tags?: BlogTag[]
  activeCategoryId: number | null
  articles: ArticleListItem[]
  filteredArticles: ArticleListItem[]
  totalArticles: number
  articleError: string
  isLoadingArticles: boolean
  isLoadingMore: boolean
  showActions: boolean
  showFeaturedOnly: boolean
  loginUser?: Partial<LoginUser> | null
}>()

const emit = defineEmits<{
  toggleCategory: [categoryId: number]
  openArticle: [article: ArticleListItem]
  editArticle: [article: ArticleListItem]
  deleteArticle: [articleId: number]
  scrollToPosts: []
  toggleFeatured: [val: boolean]
  openAssessment: []
  navigate: [page: string]
  loadMore: []
  openSearch: [query: string]
}>()

const portfolioRoot = ref<HTMLElement | null>(null)
let revealObserver: IntersectionObserver | null = null
const {
  open: openAIAssistant,
  sendFreeChat,
  messages: aiMessages,
  isLoading: isAiGlobalLoading,
} = useAIAssistant()

const articleCount = computed(() => props.totalArticles || props.articles.length)
const articleCountText = computed(() =>
  props.isLoadingArticles && articleCount.value === 0 ? '加载中…' : `${articleCount.value} 篇原创文章`
)
const isAuthenticated = computed(() => Boolean(props.loginUser?.id || props.loginUser?.username))
const latestTwoArticles = computed(() => (props.articles || []).slice(0, 2))

type StageTarget = 'blog' | 'quant-lab' | 'trip' | 'tools' | 'guestbook'

interface PromptPreset {
  id: string
  label: string
  prompt: string
  answer: string
  actionLabel?: string
  actionTarget?: StageTarget
}

const aiPromptPresets: readonly PromptPreset[] = [
  {
    id: 'intro',
    label: '你是谁与技术栈',
    prompt: '介绍一下 Cassian 和他的核心技术栈与代表项目',
    answer:
      'Cassian 是一名全栈工程师与独立创作者。Nextify 主栈采用 Vue 3 + TypeScript + Vite 前端与 Spring Boot 3 + MyBatis-Plus + MySQL + Redis 后端，结合 Qwen 向量检索构建了站内 RAG 知识库，并将工程实践落地在博客、量化实验台、Tools 工具箱与 NEXTIFY Trip 旅行手账中。',
    actionLabel: '浏览博客归档',
    actionTarget: 'blog',
  },
  {
    id: 'preview',
    label: '只读预览与权限架构',
    prompt: 'Nextify 的面试官只读预览链接和 RBAC 权限体系是怎么设计的？',
    answer:
      '访客打开带 ?preview= 的专属链接后，前端立即用 history.replaceState 擦除地址栏凭证并调用 /api/auth/preview-login；后端校验 Redis 中存储的预览开关与随机码，签发 userId = -999L 的只读 JWT，再配合 Filter/AOP 拦截非 GET 请求，实现全模块可见但写操作严格 403 隔离。',
  },
  {
    id: 'perf',
    label: '首屏与慢接口优化',
    prompt: '你对 Nextify 的首屏渲染和慢接口做了哪些性能优化？',
    answer:
      '主要从前后端两层协同切入：后端在列表/搜索/推荐查询中排除 content 与 content_html 大字段、用单次 GROUP BY 聚合替换 getTrending 的 N+1 查询，并拆分独立的 /api/admin/articles 接口；前端用 Promise.all 并行初始化请求，并将重型页面（Quant Lab、Tools）改为按需异步分包。',
  },
  {
    id: 'labs',
    label: 'Quant Lab 与工具箱',
    prompt: 'Quant Lab 量化实验台和 Tools 工具箱分别有什么特色？',
    answer:
      'Quant Lab 聚焦多市场指数行情、策略回测与场外基金择时；Tools 工具箱集合了 Excel/CSV 合并、PDF 合并拆分、图片压缩转 WebP、金句卡片等 10 款 100% 浏览器本地运行的实用工具，零后端消耗且保护文件隐私。',
    actionLabel: '体验 Quant Lab',
    actionTarget: 'quant-lab',
  },
]

type BrainMode = 'rag' | 'search'

const stageMode = ref<BrainMode>('rag')
const aiQuery = ref('')
const activePresetId = ref<string | null>(null)
const stageQuestion = ref('')
const stageAnswer = ref('')
const stageSource = ref<'live' | 'preset' | 'error'>('preset')
const stageAction = ref<{ label: string; run: () => void } | null>(null)
const isStageThinking = ref(false)

const searchResults = ref<ArticleListItem[]>([])
const isSearching = ref(false)
const hasSearched = ref(false)
const lastSearchQuery = ref('')
const searchError = ref('')
let searchReqSeq = 0
let searchTimer: ReturnType<typeof setTimeout> | null = null

const fallbackSearchKeywords = ['Vue', 'RAG', '量化', '性能', '架构']

const searchQuickKeywords = computed(() => {
  const catNames = (props.categories || [])
    .slice(0, 4)
    .map(c => (c.name || '').trim())
    .filter(Boolean)
  const merged = [...catNames, ...fallbackSearchKeywords]
  const unique: string[] = []
  for (const kw of merged) {
    if (!unique.includes(kw)) {
      unique.push(kw)
    }
    if (unique.length >= 5) break
  }
  return unique
})

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function splitHighlight(text: string, keyword: string): Array<{ text: string; match: boolean }> {
  const cleanKw = keyword.trim()
  if (!text || !cleanKw) {
    return [{ text: text || '', match: false }]
  }
  const regex = new RegExp(`(${escapeRegExp(cleanKw)})`, 'gi')
  const parts = text.split(regex)
  const lowerKw = cleanKw.toLowerCase()
  return parts
    .filter(Boolean)
    .map(part => ({
      text: part,
      match: part.toLowerCase() === lowerKw,
    }))
}

function filterLocalArticles(keyword: string): ArticleListItem[] {
  const kw = keyword.toLowerCase()
  return props.articles
    .filter((art) => {
      const title = (art.title || '').toLowerCase()
      const subtitle = (art.subtitle || '').toLowerCase()
      const summary = (art.summary || '').toLowerCase()
      const category = (art.categoryName || '').toLowerCase()
      const tags = (art.tagNames || []).join(' ').toLowerCase()
      return (
        title.includes(kw) ||
        subtitle.includes(kw) ||
        summary.includes(kw) ||
        category.includes(kw) ||
        tags.includes(kw)
      )
    })
    .slice(0, 6)
}

async function runArticleSearch(rawKeyword: string) {
  const trimmed = rawKeyword.trim()
  if (!trimmed) {
    searchReqSeq += 1
    searchResults.value = []
    hasSearched.value = false
    lastSearchQuery.value = ''
    searchError.value = ''
    isSearching.value = false
    return
  }

  const seq = ++searchReqSeq
  isSearching.value = true
  lastSearchQuery.value = trimmed
  searchError.value = ''

  try {
    const apiList = await searchArticles(trimmed, 1, 6)
    if (seq !== searchReqSeq) return
    if (apiList.length > 0) {
      searchResults.value = apiList
    } else {
      searchResults.value = filterLocalArticles(trimmed)
    }
    hasSearched.value = true
  } catch (err: any) {
    if (seq !== searchReqSeq) return
    const localHits = filterLocalArticles(trimmed)
    if (localHits.length > 0) {
      searchResults.value = localHits
      searchError.value = ''
    } else {
      searchResults.value = []
      searchError.value = err?.message || '站内搜索暂不可用，请稍后再试'
    }
    hasSearched.value = true
  } finally {
    if (seq === searchReqSeq) {
      isSearching.value = false
    }
  }
}

watch(aiQuery, (val) => {
  if (stageMode.value !== 'search') return
  if (searchTimer) clearTimeout(searchTimer)
  const trimmed = val.trim()
  if (!trimmed) {
    searchReqSeq += 1
    searchResults.value = []
    hasSearched.value = false
    lastSearchQuery.value = ''
    searchError.value = ''
    isSearching.value = false
    return
  }
  searchTimer = setTimeout(() => {
    runArticleSearch(trimmed)
  }, 280)
})

function switchStageMode(mode: BrainMode) {
  if (stageMode.value === mode) return
  stageMode.value = mode
  if (mode === 'search' && aiQuery.value.trim()) {
    runArticleSearch(aiQuery.value)
  }
}

function handoffToRag() {
  const q = (lastSearchQuery.value || aiQuery.value).trim()
  stageMode.value = 'rag'
  if (q) {
    askStage(q)
  }
}

function handoffToSearch() {
  const q = (stageQuestion.value || aiQuery.value).trim()
  stageMode.value = 'search'
  if (q) {
    aiQuery.value = q
    runArticleSearch(q)
  }
}

function clearSearchResults() {
  if (searchTimer) clearTimeout(searchTimer)
  searchReqSeq += 1
  aiQuery.value = ''
  searchResults.value = []
  hasSearched.value = false
  lastSearchQuery.value = ''
  searchError.value = ''
  isSearching.value = false
}

function selectQuickSearch(kw: string) {
  if (searchTimer) clearTimeout(searchTimer)
  aiQuery.value = kw
  runArticleSearch(kw)
}

function runPresetAction(target?: StageTarget) {
  if (!target) return
  emit('navigate', target)
}

async function askStage(question: string, preset?: PromptPreset) {
  const trimmed = question.trim()
  if (!trimmed || isStageThinking.value) return

  stageQuestion.value = trimmed
  activePresetId.value = preset?.id ?? null
  stageAction.value =
    preset?.actionLabel && preset?.actionTarget
      ? { label: preset.actionLabel, run: () => runPresetAction(preset.actionTarget) }
      : null

  if (!isAuthenticated.value) {
    if (preset) {
      stageAnswer.value = preset.answer
      stageSource.value = 'preset'
      return
    }
    stageSource.value = 'preset'
    stageAnswer.value =
      'AI 自由提问功能需要登录后使用；如暂无账号，可前往留言板联系博主开通体验账号。'
    stageAction.value = { label: '联系博主开通', run: () => emit('navigate', 'guestbook') }
    window.dispatchEvent(
      new CustomEvent('auth:need-login', {
        detail: { message: 'AI 自由提问需要登录后使用；暂无账号请联系博主开通' },
      }),
    )
    return
  }

  isStageThinking.value = true
  stageAnswer.value = ''
  stageSource.value = 'live'
  try {
    const reply = await sendFreeChat(trimmed)
    if (reply?.content) {
      stageAnswer.value = reply.content
      stageSource.value = 'live'
      return
    }
    const latest = aiMessages.value[aiMessages.value.length - 1]
    if (latest?.role === 'assistant' && latest.content.startsWith('⚠️')) {
      stageAnswer.value = latest.content.replace(/^⚠️\s*/, '')
      stageSource.value = 'error'
    } else if (preset) {
      stageAnswer.value = preset.answer
      stageSource.value = 'preset'
    } else {
      stageAnswer.value = 'AI 暂时没有返回内容，请稍后再试或打开完整助手窗口查看。'
      stageSource.value = 'error'
    }
  } finally {
    isStageThinking.value = false
  }
}

function handleStageSubmit() {
  const trimmed = aiQuery.value.trim()
  if (!trimmed) return
  if (stageMode.value === 'search') {
    if (searchTimer) clearTimeout(searchTimer)
    runArticleSearch(trimmed)
    return
  }
  if (isStageThinking.value || isAiGlobalLoading.value) return
  aiQuery.value = ''
  askStage(trimmed)
}

function clearStageResponse() {
  stageQuestion.value = ''
  stageAnswer.value = ''
  activePresetId.value = null
  stageAction.value = null
}

function continueInDrawer() {
  openAIAssistant({ key: 'home', title: 'Nextify 数字分身' })
}

function handleCardKeydown(event: KeyboardEvent, action: () => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    action()
  }
}

function setupReveal() {
  if (typeof IntersectionObserver === 'undefined' || !portfolioRoot.value) return
  revealObserver?.disconnect()
  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          ;(entry.target as HTMLElement).classList.add('pf-visible')
          revealObserver?.unobserve(entry.target)
        }
      })
    },
    { threshold: 0.1, rootMargin: '0px 0px -40px 0px' },
  )
  portfolioRoot.value.querySelectorAll<HTMLElement>('.pf-reveal').forEach((el) => revealObserver?.observe(el))
}

const isMobileViewport = ref(false)

function updateMobileViewport() {
  if (typeof window !== 'undefined') {
    isMobileViewport.value = window.innerWidth <= 640
  }
}

onMounted(() => {
  updateMobileViewport()
  window.addEventListener('resize', updateMobileViewport)
  nextTick(setupReveal)
})
onUnmounted(() => {
  window.removeEventListener('resize', updateMobileViewport)
  revealObserver?.disconnect()
  if (searchTimer) clearTimeout(searchTimer)
})
</script>

<template>
  <main ref="portfolioRoot" class="pf-page">
    <!-- ===== HERO ===== -->
    <section class="pf-hero">
      <div class="pf-hero-bg" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="pfGradient1" cx="50%" cy="50%" fx="0.441602%" fy="50%" r=".5">
              <animate attributeName="fx" dur="68s" values="0%;3%;0%" repeatCount="indefinite"></animate>
              <stop offset="0%" stop-color="rgba(255, 0, 255, 1)"></stop>
              <stop offset="100%" stop-color="rgba(255, 0, 255, 0)"></stop>
            </radialGradient>
            <radialGradient id="pfGradient2" cx="50%" cy="50%" fx="2.68147%" fy="50%" r=".5">
              <animate attributeName="fx" dur="47s" values="0%;3%;0%" repeatCount="indefinite"></animate>
              <stop offset="0%" stop-color="rgba(255, 255, 0, 1)"></stop>
              <stop offset="100%" stop-color="rgba(255, 255, 0, 0)"></stop>
            </radialGradient>
            <radialGradient id="pfGradient3" cx="50%" cy="50%" fx="0.836536%" fy="50%" r=".5">
              <animate attributeName="fx" dur="43s" values="0%;3%;0%" repeatCount="indefinite"></animate>
              <stop offset="0%" stop-color="rgba(0, 255, 255, 1)"></stop>
              <stop offset="100%" stop-color="rgba(0, 255, 255, 0)"></stop>
            </radialGradient>
            <radialGradient id="pfGradient4" cx="50%" cy="50%" fx="4.56417%" fy="50%" r=".5">
              <animate attributeName="fx" dur="46s" values="0%;5%;0%" repeatCount="indefinite"></animate>
              <stop offset="0%" stop-color="rgba(0, 255, 0, 1)"></stop>
              <stop offset="100%" stop-color="rgba(0, 255, 0, 0)"></stop>
            </radialGradient>
            <radialGradient id="pfGradient5" cx="50%" cy="50%" fx="2.65405%" fy="50%" r=".5">
              <animate attributeName="fx" dur="49s" values="0%;5%;0%" repeatCount="indefinite"></animate>
              <stop offset="0%" stop-color="rgba(0,0,255, 1)"></stop>
              <stop offset="100%" stop-color="rgba(0,0,255, 0)"></stop>
            </radialGradient>
            <radialGradient id="pfGradient6" cx="50%" cy="50%" fx="0.981338%" fy="50%" r=".5">
              <animate attributeName="fx" dur="51s" values="0%;5%;0%" repeatCount="indefinite"></animate>
              <stop offset="0%" stop-color="rgba(255,0,0, 1)"></stop>
              <stop offset="100%" stop-color="rgba(255,0,0, 0)"></stop>
            </radialGradient>
          </defs>
          <rect x="13.744%" y="1.18473%" width="100%" height="100%" fill="url(#pfGradient1)" transform="rotate(334.41 50 50)">
            <animate attributeName="x" dur="40s" values="25%;0%;25%" repeatCount="indefinite"></animate>
            <animate attributeName="y" dur="42s" values="0%;25%;0%" repeatCount="indefinite"></animate>
            <animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="14s" repeatCount="indefinite"></animateTransform>
          </rect>
          <rect x="-2.17916%" y="35.4267%" width="100%" height="100%" fill="url(#pfGradient2)" transform="rotate(255.072 50 50)">
            <animate attributeName="x" dur="46s" values="-25%;0%;-25%" repeatCount="indefinite"></animate>
            <animate attributeName="y" dur="48s" values="0%;50%;0%" repeatCount="indefinite"></animate>
            <animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="24s" repeatCount="indefinite"></animateTransform>
          </rect>
          <rect x="9.00483%" y="14.5733%" width="100%" height="100%" fill="url(#pfGradient3)" transform="rotate(139.903 50 50)">
            <animate attributeName="x" dur="50s" values="0%;25%;0%" repeatCount="indefinite"></animate>
            <animate attributeName="y" dur="24s" values="0%;25%;0%" repeatCount="indefinite"></animate>
            <animateTransform attributeName="transform" type="rotate" from="360 50 50" to="0 50 50" dur="18s" repeatCount="indefinite"></animateTransform>
          </rect>
        </svg>
        <div class="pf-hero-veil"></div>
      </div>
      <div class="pf-hero-inner">
        <h1 class="pf-hero-heading pf-reveal">
          Think<span class="pf-dot-sep">·</span><span class="pf-underline">Build</span><span class="pf-dot-sep">·</span>Evolve
        </h1>
        <p class="pf-hero-desc pf-reveal">
          A living workspace for ideas, experiments, code, and everything I'm curious about.
        </p>
        <div class="pf-hero-actions pf-reveal">
          <button class="pf-btn pf-btn-outline" type="button" @click="$emit('navigate', 'blog')">
            Explore Writing
          </button>
          <button class="pf-btn pf-btn-outline" type="button" @click="$emit('openAssessment')">
            View Experiments
          </button>
        </div>
      </div>
    </section>

    <!-- ===== UNIFIED WORKSPACE: ASK ME + SELECTED WORKS ===== -->
    <section id="works" class="pf-section pf-section-light pf-works pf-workspace-unified">
      <div class="pf-section-inner">
        <div class="pf-section-intro pf-reveal">
          <h2>Ask me</h2>
          <p class="pf-section-desc">
            向站内知识库提问、搜索原创文章，或直接探索运行中的核心模块。
          </p>
        </div>

        <!-- Top Full-Width Ask Me Command Bar -->
        <div class="pf-ai-stage pf-reveal">
          <div class="pf-ai-topbar">
            <div class="pf-topbar-left">
              <div class="pf-mode-switch" role="tablist" aria-label="引擎模式切换">
                <button
                  type="button"
                  role="tab"
                  class="pf-mode-btn"
                  :aria-selected="stageMode === 'rag'"
                  @click="switchStageMode('rag')"
                >
                  <Sparkles :size="13" />
                  <span>RAG 引擎</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  class="pf-mode-btn"
                  :aria-selected="stageMode === 'search'"
                  @click="switchStageMode('search')"
                >
                  <Search :size="13" />
                  <span>搜站内文章</span>
                </button>
              </div>
            </div>

            <div class="pf-ai-status-group">
              <span class="pf-stage-pill">
                <BookOpen :size="12" />
                {{ articleCountText }}
              </span>
              <span
                v-if="stageMode === 'rag'"
                class="pf-status-pill"
                :class="{ 'pf-status-muted': !isAuthenticated }"
              >
                {{ isAuthenticated ? '实时 RAG 已就绪' : '互动预览模式' }}
              </span>
              <span v-else class="pf-status-pill">全文检索已就绪</span>
            </div>
          </div>

          <form class="pf-ai-composer" @submit.prevent="handleStageSubmit">
            <Sparkles v-if="stageMode === 'rag'" :size="16" class="pf-ai-input-icon" aria-hidden="true" />
            <Search v-else :size="16" class="pf-ai-input-icon" aria-hidden="true" />
            <input
              v-model="aiQuery"
              type="text"
              class="pf-ai-input"
              :placeholder="
                isMobileViewport
                  ? (stageMode === 'rag' ? '向知识库提问，或搜文章…' : '输入关键词搜站内文章…')
                  : (stageMode === 'rag'
                    ? '问点什么：技术栈、只读预览架构、性能优化，或推荐一篇文章…'
                    : '输入关键词搜索站内文章标题、标签或摘要…')
              "
              :disabled="stageMode === 'rag' && (isStageThinking || isAiGlobalLoading)"
              :aria-label="stageMode === 'rag' ? '向 Nextify AI 数字分身提问' : '搜索站内文章'"
            />
            <button
              v-if="aiQuery"
              type="button"
              class="pf-ai-input-clear"
              aria-label="清空输入"
              @click="stageMode === 'search' ? clearSearchResults() : (aiQuery = '')"
            >
              <X :size="14" />
            </button>
            <button
              type="submit"
              class="pf-ai-submit"
              :disabled="
                !aiQuery.trim() ||
                (stageMode === 'rag' && (isStageThinking || isAiGlobalLoading))
              "
              :aria-label="stageMode === 'rag' ? '发送问题' : '搜索文章'"
            >
              <ArrowUp v-if="stageMode === 'rag'" :size="16" />
              <Search v-else :size="16" />
            </button>
          </form>

          <!-- RAG 模式引导话题 -->
          <div v-if="stageMode === 'rag'" class="pf-ai-chips" role="group" aria-label="热门引导问题">
            <button
              v-for="preset in aiPromptPresets"
              :key="preset.id"
              type="button"
              class="pf-ai-chip"
              :class="{ 'pf-ai-chip-active': activePresetId === preset.id }"
              :disabled="isStageThinking"
              @click="askStage(preset.prompt, preset)"
            >
              {{ preset.label }}
            </button>
          </div>

          <!-- 站内搜索模式快捷词 -->
          <div v-else class="pf-ai-chips" role="group" aria-label="热门搜索关键词">
            <button
              v-for="kw in searchQuickKeywords"
              :key="kw"
              type="button"
              class="pf-ai-chip"
              :class="{ 'pf-ai-chip-active': lastSearchQuery === kw }"
              @click="selectQuickSearch(kw)"
            >
              # {{ kw }}
            </button>
          </div>

          <!-- RAG 回答面板 -->
          <div v-if="stageMode === 'rag' && stageQuestion" class="pf-ai-response" aria-live="polite">
            <div class="pf-ai-response-head">
              <div class="pf-ai-response-q">
                <span class="pf-mini-role">Q</span>
                <span>{{ stageQuestion }}</span>
              </div>
              <button
                type="button"
                class="pf-ai-clear"
                aria-label="收起回答"
                @click="clearStageResponse"
              >
                <X :size="14" />
              </button>
            </div>

            <div v-if="isStageThinking" class="pf-ai-thinking">
              <span class="pf-thinking-dots" aria-hidden="true">
                <i></i><i></i><i></i>
              </span>
              <span>正在检索站内知识库并生成回答…</span>
            </div>

            <div v-else class="pf-ai-response-body">
              <span
                class="pf-ai-source-pill"
                :class="{
                  'pf-ai-source-live': stageSource === 'live',
                  'pf-ai-source-error': stageSource === 'error',
                }"
              >
                {{
                  stageSource === 'live'
                    ? 'RAG · 实时回答'
                    : stageSource === 'error'
                      ? '请求提示'
                      : '预设快答 · 登录后解锁实时 RAG 自由对话'
                }}
              </span>
              <div class="pf-ai-answer-text">{{ stageAnswer }}</div>
              <div class="pf-ai-response-actions">
                <button
                  v-if="stageAction"
                  type="button"
                  class="pf-ai-action-secondary"
                  @click="stageAction.run()"
                >
                  {{ stageAction.label }}
                  <ArrowUpRight :size="14" />
                </button>
                <button type="button" class="pf-ai-action-secondary" @click="handoffToSearch">
                  <Search :size="13" />
                  <span>搜相关文章</span>
                </button>
                <button type="button" class="pf-ai-action-primary" @click="continueInDrawer">
                  <Bot :size="14" />
                  <span>在 AI 助手中继续深聊</span>
                  <ArrowUpRight :size="14" />
                </button>
              </div>
            </div>
          </div>

          <!-- 站内文章搜索结果面板 -->
          <div
            v-if="stageMode === 'search' && (isSearching || hasSearched)"
            class="pf-ai-response pf-search-results"
            aria-live="polite"
          >
            <div class="pf-ai-response-head">
              <div class="pf-ai-response-q">
                <Search :size="15" />
                <span v-if="isSearching">正在搜索「{{ lastSearchQuery }}」…</span>
                <span v-else-if="searchError">{{ searchError }}</span>
                <span v-else-if="searchResults.length">
                  找到 {{ searchResults.length }} 篇与「{{ lastSearchQuery }}」相关的文章
                </span>
                <span v-else>未找到「{{ lastSearchQuery }}」相关文章</span>
              </div>
              <div class="pf-search-head-actions">
                <button type="button" class="pf-search-handoff" @click="handoffToRag">
                  <Sparkles :size="12" />
                  <span>改用 RAG 提问</span>
                </button>
                <button
                  type="button"
                  class="pf-ai-clear"
                  aria-label="清空搜索结果"
                  @click="clearSearchResults"
                >
                  <X :size="14" />
                </button>
              </div>
            </div>

            <div v-if="isSearching" class="pf-ai-thinking">
              <span class="pf-thinking-dots" aria-hidden="true">
                <i></i><i></i><i></i>
              </span>
              <span>正在匹配站内文章标题与摘要…</span>
            </div>

            <div v-else-if="searchResults.length" class="pf-search-list">
              <button
                v-for="art in searchResults"
                :key="art.id"
                type="button"
                class="pf-search-item"
                @click="emit('openArticle', art)"
              >
                <FileText :size="16" class="pf-search-item-icon" aria-hidden="true" />
                <div class="pf-search-item-body">
                  <div class="pf-search-item-top">
                    <span class="pf-search-item-title">
                      <template v-for="(seg, idx) in splitHighlight(art.title, lastSearchQuery)" :key="idx">
                        <mark v-if="seg.match" class="pf-search-mark">{{ seg.text }}</mark>
                        <template v-else>{{ seg.text }}</template>
                      </template>
                    </span>
                    <span v-if="art.categoryName" class="pf-search-cat">{{ art.categoryName }}</span>
                    <span v-if="art.createTime" class="pf-search-date">{{ art.createTime.slice(0, 10) }}</span>
                  </div>
                  <p v-if="art.summary || art.subtitle" class="pf-search-item-desc">
                    {{ art.summary || art.subtitle }}
                  </p>
                </div>
                <ArrowUpRight :size="15" class="pf-search-item-arrow" aria-hidden="true" />
              </button>
            </div>

            <div v-else class="pf-search-empty">
              <span>{{ searchError || '换个关键词试试，或点击右上角「改用 RAG 提问」从知识库中综合解答。' }}</span>
            </div>

            <div v-if="searchResults.length && !isSearching" class="pf-ai-response-actions">
              <button
                type="button"
                class="pf-ai-action-secondary"
                @click="emit('openSearch', lastSearchQuery)"
              >
                <span>在全局搜索中查看更多</span>
                <ArrowUpRight :size="14" />
              </button>
            </div>
          </div>

          <div class="pf-ai-footer">
            <span class="pf-ai-hint">
              {{
                stageMode === 'rag'
                  ? 'Enter 发送 · 支持站内知识库上下文检索'
                  : '实时检索站内文章 · 点击结果直接阅读'
              }}
            </span>
            <div class="pf-ai-footer-links">
              <button type="button" class="pf-text-link" @click="openAIAssistant()">
                <Bot :size="14" />
                打开完整 AI 助手
              </button>
              <button type="button" class="pf-text-link" @click="emit('openSearch', aiQuery.trim())">
                <Search :size="13" />
                全局搜索
              </button>
              <button type="button" class="pf-text-link" @click="emit('navigate', 'blog')">
                浏览全部文章
                <ArrowUpRight :size="14" />
              </button>
            </div>
          </div>
        </div>

        <!-- Below Ask Me: 2x2 Bento Grid -->
        <div class="pf-bento-grid">
          <!-- Card 1 (Wide): NEXTIFY Blog (Live Latest 2 Articles) -->
          <article
            class="pf-bento-card pf-bento-wide pf-reveal"
            role="button"
            tabindex="0"
            @click="emit('navigate', 'blog')"
            @keydown="handleCardKeydown($event, () => emit('navigate', 'blog'))"
          >
            <div class="pf-bento-stage pf-stage-blog">
              <div class="pf-stage-bar">
                <span class="pf-stage-pill">
                  <BookOpen :size="12" />
                  {{ articleCountText }}
                </span>
                <span class="pf-stage-pill-muted">最新技术笔记</span>
              </div>

              <div v-if="latestTwoArticles.length" class="pf-blog-live-list">
                <button
                  v-for="art in latestTwoArticles"
                  :key="art.id"
                  type="button"
                  class="pf-blog-live-item"
                  @click.stop="emit('openArticle', art)"
                >
                  <FileText :size="14" class="pf-blog-live-ico" />
                  <span class="pf-blog-live-title">{{ art.title }}</span>
                  <span v-if="art.categoryName" class="pf-blog-live-cat">{{ art.categoryName }}</span>
                </button>
              </div>
              <div v-else class="pf-blog-live-list">
                <div class="pf-blog-live-skeleton"></div>
                <div class="pf-blog-live-skeleton short"></div>
              </div>
            </div>
            <div class="pf-bento-body">
              <div class="pf-bento-meta">
                <span class="pf-project-cat">WRITING &amp; AI</span>
                <span class="pf-status-pill"><i class="pf-live-dot" aria-hidden="true"></i>Live</span>
              </div>
              <div class="pf-bento-title-row">
                <h3 class="pf-project-title">
                  <a class="pf-card-title-link" href="/blog" @click.prevent>NEXTIFY Blog</a>
                </h3>
                <ArrowUpRight :size="18" class="pf-card-arrow" />
              </div>
              <p class="pf-project-desc">技术写作、架构复盘与可对话检索的个人知识库。</p>
              <div class="pf-tech-tags">
                <span class="pf-tech-tag">Vue 3</span>
                <span class="pf-tech-tag">Spring Boot</span>
                <span class="pf-tech-tag">RAG</span>
              </div>
            </div>
          </article>

          <!-- Card 2 (Narrow, Dark): Quant Lab -->
          <article
            class="pf-bento-card pf-bento-narrow pf-bento-dark pf-reveal"
            role="button"
            tabindex="0"
            @click="emit('navigate', 'quant-lab')"
            @keydown="handleCardKeydown($event, () => emit('navigate', 'quant-lab'))"
          >
            <div class="pf-bento-stage pf-stage-quant">
              <div class="pf-quant-badges">
                <span class="pf-quant-chip">回测引擎</span>
                <span class="pf-quant-chip">风险指标</span>
                <span class="pf-quant-chip">策略对比</span>
              </div>
              <svg class="pf-quant-svg" viewBox="0 0 280 96" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="pfQuantArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#34d399" stop-opacity="0.32" />
                    <stop offset="100%" stop-color="#34d399" stop-opacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 78 L36 68 L68 72 L104 52 L142 56 L180 34 L218 40 L264 16 L264 96 L0 96 Z"
                  fill="url(#pfQuantArea)"
                />
                <polyline
                  points="0,78 36,68 68,72 104,52 142,56 180,34 218,40 264,16"
                  stroke="#34d399"
                  stroke-width="2.2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
                <circle cx="264" cy="16" r="4.5" fill="#34d399" />
                <circle cx="264" cy="16" r="9" fill="#34d399" fill-opacity="0.22" />
              </svg>
            </div>
            <div class="pf-bento-body">
              <div class="pf-bento-meta">
                <span class="pf-project-cat">RESEARCH</span>
                <span class="pf-status-pill"><i class="pf-live-dot" aria-hidden="true"></i>Live</span>
              </div>
              <div class="pf-bento-title-row">
                <h3 class="pf-project-title">
                  <a class="pf-card-title-link" href="/quant-lab" @click.prevent>Quant Lab</a>
                </h3>
                <ArrowUpRight :size="18" class="pf-card-arrow" />
              </div>
              <p class="pf-project-desc">指数行情、场外基金择时与量化策略回测实验台。</p>
              <div class="pf-tech-tags">
                <span class="pf-tech-tag">ECharts</span>
                <span class="pf-tech-tag">Strategy</span>
                <span class="pf-tech-tag">Backtest</span>
              </div>
            </div>
          </article>

          <!-- Card 3 (Narrow, Warm): NEXTIFY Trip -->
          <article
            class="pf-bento-card pf-bento-narrow pf-reveal"
            role="button"
            tabindex="0"
            @click="emit('navigate', 'trip')"
            @keydown="handleCardKeydown($event, () => emit('navigate', 'trip'))"
          >
            <div class="pf-bento-stage pf-stage-aether">
              <div class="pf-aether-card">
                <div class="pf-aether-head">
                  <span class="pf-aether-pill">
                    <MapPin :size="11" />
                    成都 · 3 天顺路攻略
                  </span>
                  <span class="pf-aether-badge">晴 18°C</span>
                </div>
                <div class="pf-trip-mini-stops">
                  <div class="pf-trip-mini-row">
                    <span class="pf-trip-day-tag">D1</span>
                    <span>宽窄巷子 → 人民公园喝茶</span>
                  </div>
                  <div class="pf-trip-mini-row">
                    <span class="pf-trip-day-tag">D2</span>
                    <span>熊猫基地 → 大慈寺太古里</span>
                  </div>
                  <div class="pf-trip-mini-row">
                    <span class="pf-trip-day-tag">D3</span>
                    <span>杜甫草堂 → 武侯祠红墙</span>
                  </div>
                </div>
              </div>
            </div>
            <div class="pf-bento-body">
              <div class="pf-bento-meta">
                <span class="pf-project-cat">TRAVEL</span>
                <span class="pf-status-pill pf-status-muted">Interactive</span>
              </div>
              <div class="pf-bento-title-row">
                <h3 class="pf-project-title">
                  <a class="pf-card-title-link" href="/trip" @click.prevent>NEXTIFY Trip</a>
                </h3>
                <ArrowUpRight :size="18" class="pf-card-arrow" />
              </div>
              <p class="pf-project-desc">先定落脚酒店看房价，围绕酒店顺路排行程，一键导出手账长图。</p>
              <div class="pf-tech-tags">
                <span class="pf-tech-tag">酒店锚点</span>
                <span class="pf-tech-tag">高德天气</span>
                <span class="pf-tech-tag">长图导出</span>
              </div>
            </div>
          </article>

          <!-- Card 4 (Wide): NEXTIFY Tools -->
          <article
            class="pf-bento-card pf-bento-wide pf-reveal"
            role="button"
            tabindex="0"
            @click="emit('navigate', 'tools')"
            @keydown="handleCardKeydown($event, () => emit('navigate', 'tools'))"
          >
            <div class="pf-bento-stage pf-stage-tools">
              <div class="pf-stage-bar">
                <span class="pf-stage-pill">
                  <Wrench :size="12" />
                  10 款纯前端本地工具
                </span>
                <span class="pf-stage-pill-muted">零上传 · 即开即用</span>
              </div>
              <div class="pf-tools-preview-row">
                <div class="pf-tools-mini-tile">
                  <span class="pf-tools-badge green">.xlsx / .csv</span>
                  <strong>表格合并</strong>
                </div>
                <div class="pf-tools-mini-tile">
                  <span class="pf-tools-badge red">PDF</span>
                  <strong>PDF 拆分</strong>
                </div>
                <div class="pf-tools-mini-tile">
                  <span class="pf-tools-badge blue">-82% WebP</span>
                  <strong>图片压缩</strong>
                </div>
              </div>
            </div>
            <div class="pf-bento-body">
              <div class="pf-bento-meta">
                <span class="pf-project-cat">TOOLS · LOCAL</span>
                <span class="pf-status-pill"><i class="pf-live-dot" aria-hidden="true"></i>10 Tools</span>
              </div>
              <div class="pf-bento-title-row">
                <h3 class="pf-project-title">
                  <a class="pf-card-title-link" href="/tools" @click.prevent>NEXTIFY Tools</a>
                </h3>
                <ArrowUpRight :size="18" class="pf-card-arrow" />
              </div>
              <p class="pf-project-desc">Excel 合并、PDF 拆分、图片压缩与开发效率工具，浏览器本地零上传运行。</p>
              <div class="pf-tech-tags">
                <span class="pf-tech-tag">Local-First</span>
                <span class="pf-tech-tag">WebCrypto</span>
                <span class="pf-tech-tag">Zero Backend</span>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.pf-page {
  min-height: 100vh;
  min-height: 100svh;
  background: #ffffff;
  color: #111111;
  padding: 0;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* ===== SECTION SHARED ===== */
.pf-section {
  padding: 5.5rem 1.25rem;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  box-sizing: border-box;
}

.pf-section-light {
  background: #f8fafc;
}

.pf-section-inner {
  max-width: 1110px;
  width: 100%;
  margin: 0 auto;
  box-sizing: border-box;
}

.pf-section-intro {
  text-align: center;
  margin-bottom: 3rem;
}

.pf-section-intro.pf-row {
  text-align: left;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 1.5rem;
}

.pf-badge {
  display: inline-block;
  padding: 0.4rem 1rem;
  margin-bottom: 1rem;
  background: rgba(0, 0, 0, 0.06);
  color: rgba(0, 0, 0, 0.6);
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  border-radius: 999px;
}

.pf-section-intro h2 {
  margin: 0 0 0.75rem;
  font-size: clamp(2.4rem, 5vw, 3.8rem);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.02em;
  color: inherit;
}

.pf-section-desc {
  max-width: 560px;
  margin: 0 auto;
  color: rgba(0, 0, 0, 0.45);
  font-size: 1rem;
  line-height: 1.7;
}

/* ===== HERO ===== */
.pf-hero {
  position: relative;
  overflow: hidden;
  min-height: 100vh;
  min-height: 100svh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(64px + 2rem) 1.5rem 3rem;
  text-align: center;
}

.pf-hero-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}

.pf-hero-bg svg {
  position: absolute;
  width: 100%;
  height: 100%;
  display: block;
}

.pf-hero-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to bottom,
    rgba(255, 255, 255, 0) 0%,
    rgba(255, 255, 255, 0.45) 48%,
    rgba(255, 255, 255, 0.88) 82%,
    #ffffff 100%
  );
}

.pf-hero-inner {
  position: relative;
  z-index: 1;
  max-width: 820px;
  margin: -3rem auto 0;
}

.pf-hero-greeting {
  margin: 0 0 2.8rem;
  color: rgba(0, 0, 0, 0.45);
  font-size: clamp(0.85rem, 1.2vw, 1rem);
  line-height: 1.7;
  font-weight: 400;
  letter-spacing: 0.01em;
  text-align: center;
}

.pf-hero-heading {
  margin: 0 0 3rem;
  font-size: clamp(2.6rem, 7vw, 5.5rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.025em;
  color: #111111;
  white-space: nowrap;
  text-align: center;
}

.pf-underline {
  position: relative;
}

.pf-underline::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -10px;
  height: 2px;
  background: linear-gradient(90deg, transparent 0%, rgba(0, 0, 0, 0.28) 50%, transparent 100%);
  border-radius: 2px;
}

.pf-dot-sep {
  display: inline-block;
  margin: 0 0.4em;
  color: rgba(0, 0, 0, 0.25);
  font-weight: 400;
  vertical-align: baseline;
  line-height: 1;
}

.pf-hero-desc {
  max-width: 480px;
  margin: 0 auto 3rem;
  color: rgba(0, 0, 0, 0.4);
  font-size: clamp(0.95rem, 1.3vw, 1.05rem);
  line-height: 1.75;
  text-align: center;
}

.pf-hero-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
}

/* ===== BUTTONS ===== */
.pf-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 50px;
  padding: 0 1.8rem;
  border-radius: 6px;
  cursor: pointer;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  transition: all 0.2s ease;
}

.pf-btn-outline {
  background: transparent;
  color: #111111;
  border: 2px solid rgba(0, 0, 0, 0.15);
}

.pf-btn-outline:hover {
  border-color: rgba(0, 0, 0, 0.5);
  color: #000000;
}

/* ===== BENTO WORKS GRID ===== */
.pf-bento-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 1.25rem;
}

.pf-bento-card {
  position: relative;
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  overflow: hidden;
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.07);
  cursor: pointer;
  transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1),
    box-shadow 0.3s cubic-bezier(0.16, 1, 0.3, 1),
    border-color 0.25s ease;
}

.pf-bento-card::before {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(28rem 18rem at 15% 0%, rgba(192, 132, 252, 0.14), transparent 60%),
    radial-gradient(28rem 18rem at 90% 100%, rgba(56, 189, 248, 0.12), transparent 60%);
  opacity: 0;
  pointer-events: none;
  z-index: 0;
  transition: opacity 0.32s ease;
}

.pf-bento-card > * {
  position: relative;
  z-index: 1;
}

.pf-bento-card:hover {
  transform: translateY(-3px);
  box-shadow:
    0 18px 42px rgba(15, 23, 42, 0.07),
    0 6px 24px -6px rgba(139, 92, 246, 0.12);
  border-color: rgba(15, 23, 42, 0.14);
}

.pf-bento-card:hover::before {
  opacity: 1;
}

.pf-bento-card:focus-visible,
.pf-stage-action-btn:focus-visible,
.pf-ai-submit:focus-visible,
.pf-ai-chip:focus-visible,
.pf-ai-clear:focus-visible,
.pf-ai-action-primary:focus-visible,
.pf-ai-action-secondary:focus-visible,
.pf-text-link:focus-visible,
.pf-btn:focus-visible {
  outline: 2px solid #111111;
  outline-offset: 2px;
}

.pf-bento-wide {
  grid-column: span 7;
}

.pf-bento-narrow {
  grid-column: span 5;
}

.pf-bento-dark {
  background: #141416;
  border-color: rgba(255, 255, 255, 0.1);
  color: #ffffff;
}

.pf-bento-dark::before {
  background:
    radial-gradient(28rem 18rem at 15% 0%, rgba(168, 85, 247, 0.22), transparent 60%),
    radial-gradient(28rem 18rem at 90% 100%, rgba(56, 189, 248, 0.2), transparent 60%);
}

.pf-bento-dark:hover {
  border-color: rgba(255, 255, 255, 0.24);
  box-shadow:
    0 20px 44px rgba(0, 0, 0, 0.28),
    0 8px 28px -8px rgba(139, 92, 246, 0.25);
}

.pf-bento-dark:focus-visible {
  outline-color: #ffffff;
}

.pf-bento-stage {
  position: relative;
  min-height: 190px;
  padding: 1.25rem 1.35rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.9rem;
  overflow: hidden;
  border-bottom: 1px solid rgba(0, 0, 0, 0.05);
}

.pf-bento-dark .pf-bento-stage {
  border-bottom-color: rgba(255, 255, 255, 0.08);
}

/* Stage 1: Blog & RAG */
.pf-stage-blog {
  background: radial-gradient(circle at top right, rgba(99, 102, 241, 0.07), transparent 60%),
    linear-gradient(180deg, #fafafa 0%, #f3f4f6 100%);
}

.pf-stage-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.pf-stage-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.65rem;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.08);
  color: rgba(0, 0, 0, 0.68);
  font-size: 0.72rem;
  font-weight: 600;
}

.pf-stage-pill-muted {
  font-size: 0.72rem;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.42);
}

.pf-blog-live-list {
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
}

.pf-blog-live-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.58rem 0.78rem;
  border-radius: 10px;
  border: 1px solid rgba(0, 0, 0, 0.06);
  background: #ffffff;
  color: #111111;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.16s ease, transform 0.16s ease;
}

.pf-blog-live-item:hover {
  border-color: rgba(59, 130, 246, 0.35);
  transform: translateX(2px);
}

.pf-blog-live-ico {
  flex-shrink: 0;
  color: #3b82f6;
}

.pf-blog-live-title {
  flex: 1;
  min-width: 0;
  font-size: 0.8rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pf-blog-live-cat {
  flex-shrink: 0;
  padding: 0.14rem 0.48rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 0.68rem;
  font-weight: 600;
}

.pf-blog-live-skeleton {
  height: 36px;
  border-radius: 10px;
  background: rgba(148, 163, 184, 0.15);
}

.pf-blog-live-skeleton.short {
  width: 78%;
}

.pf-mini-role {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: #111111;
  color: #ffffff;
  font-size: 0.68rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

/* Stage 2: Quant Lab */
.pf-stage-quant {
  background:
    linear-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.04) 1px, transparent 1px),
    linear-gradient(155deg, #1b1c20 0%, #101114 100%);
  background-size: 24px 24px, 24px 24px, 100% 100%;
}

.pf-quant-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.pf-quant-chip {
  padding: 0.24rem 0.55rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.78);
  font-size: 0.68rem;
  font-weight: 500;
}

.pf-quant-svg {
  width: 100%;
  height: 92px;
  display: block;
}

/* Stage 3: NEXTIFY Trip */
.pf-stage-aether {
  background: linear-gradient(135deg, #fbf7f1 0%, #f3eadc 100%);
  justify-content: center;
}

.pf-aether-card {
  padding: 0.9rem 1rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(184, 149, 106, 0.22);
  box-shadow: 0 6px 16px rgba(130, 96, 52, 0.06);
}

.pf-aether-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.pf-aether-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.74rem;
  font-weight: 700;
  color: #7c5b32;
}

.pf-aether-badge {
  font-size: 0.66rem;
  font-weight: 600;
  color: rgba(0, 0, 0, 0.45);
}

.pf-aether-bars {
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
}

.pf-aether-row {
  display: grid;
  grid-template-columns: 56px 1fr;
  align-items: center;
  gap: 0.6rem;
  font-size: 0.72rem;
  color: rgba(0, 0, 0, 0.62);
}

.pf-aether-track {
  height: 6px;
  border-radius: 999px;
  background: rgba(184, 149, 106, 0.16);
  overflow: hidden;
}

.pf-aether-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #d4a36a 0%, #9f713a 100%);
}

.pf-trip-mini-stops {
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}

.pf-trip-mini-row {
  display: flex;
  align-items: center;
  gap: 0.48rem;
  font-size: 0.72rem;
  color: rgba(0, 0, 0, 0.72);
  font-weight: 500;
}

.pf-trip-day-tag {
  padding: 0.1rem 0.36rem;
  border-radius: 5px;
  background: rgba(183, 119, 56, 0.14);
  color: #8b5a23;
  font-size: 0.65rem;
  font-weight: 800;
  flex-shrink: 0;
}

/* Stage 4: NEXTIFY Tools */
.pf-stage-tools {
  background-color: #f8fafc;
  background-image: radial-gradient(#cbd5e1 1px, transparent 1px);
  background-size: 14px 14px;
  justify-content: space-between;
}

.pf-tools-preview-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
}

.pf-tools-mini-tile {
  padding: 0.72rem 0.75rem;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(15, 23, 42, 0.07);
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.04);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.pf-tools-mini-tile strong {
  font-size: 0.8rem;
  font-weight: 700;
  color: #0f172a;
}

.pf-tools-badge {
  align-self: flex-start;
  padding: 0.14rem 0.45rem;
  border-radius: 999px;
  font-size: 0.64rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.pf-tools-badge.green { background: rgba(16, 185, 129, 0.12); color: #059669; }
.pf-tools-badge.red { background: rgba(239, 68, 68, 0.12); color: #dc2626; }
.pf-tools-badge.blue { background: rgba(14, 165, 233, 0.12); color: #0284c7; }

/* Card Body */
.pf-bento-body {
  padding: 1.25rem 1.35rem 1.35rem;
  display: flex;
  flex-direction: column;
  flex: 1;
}

.pf-bento-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}

.pf-project-cat {
  display: block;
  margin: 0;
  color: rgba(0, 0, 0, 0.45);
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.pf-bento-dark .pf-project-cat {
  color: rgba(255, 255, 255, 0.5);
}

.pf-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.16rem 0.52rem;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.1);
  color: #059669;
  font-size: 0.68rem;
  font-weight: 600;
}

.pf-bento-dark .pf-status-pill {
  background: rgba(52, 211, 153, 0.15);
  color: #34d399;
}

.pf-status-muted {
  background: rgba(0, 0, 0, 0.05);
  color: rgba(0, 0, 0, 0.58);
}

.pf-live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.pf-bento-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.35rem;
}

.pf-project-title {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.25;
  color: #111111;
}

.pf-card-title-link {
  color: inherit;
  text-decoration: none;
}

.pf-bento-dark .pf-project-title {
  color: #ffffff;
}

.pf-card-arrow {
  color: rgba(0, 0, 0, 0.32);
  flex-shrink: 0;
  transition: transform 0.2s ease, color 0.2s ease;
}

.pf-bento-dark .pf-card-arrow {
  color: rgba(255, 255, 255, 0.45);
}

.pf-bento-card:hover .pf-card-arrow {
  transform: translate(2px, -2px);
  color: #111111;
}

.pf-bento-dark:hover .pf-card-arrow {
  color: #ffffff;
}

.pf-project-desc {
  margin: 0 0 0.9rem;
  color: rgba(0, 0, 0, 0.52);
  font-size: 0.86rem;
  line-height: 1.55;
}

.pf-bento-dark .pf-project-desc {
  color: rgba(255, 255, 255, 0.62);
}

.pf-tech-tags {
  margin-top: auto;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.pf-tech-tag {
  padding: 0.18rem 0.52rem;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.045);
  color: rgba(0, 0, 0, 0.62);
  font-size: 0.7rem;
  font-weight: 500;
}

.pf-bento-dark .pf-tech-tag {
  background: rgba(255, 255, 255, 0.09);
  color: rgba(255, 255, 255, 0.72);
}

/* ===== AI DIGITAL TWIN PROMPT STAGE ===== */
.pf-workspace-unified {
  position: relative;
  overflow: clip;
  background: #fafafa;
}

.pf-workspace-unified::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 230px;
  width: min(980px, 94vw);
  height: 360px;
  transform: translate(-50%, -50%);
  background:
    radial-gradient(closest-side at 28% 45%, rgba(192, 132, 252, 0.18), transparent 72%),
    radial-gradient(closest-side at 72% 52%, rgba(56, 189, 248, 0.16), transparent 72%),
    radial-gradient(closest-side at 50% 62%, rgba(244, 114, 182, 0.12), transparent 70%);
  filter: blur(54px);
  pointer-events: none;
  z-index: 0;
  animation: pfAuroraBreathe 14s ease-in-out infinite alternate;
}

@keyframes pfAuroraBreathe {
  0% {
    opacity: 0.78;
    transform: translate(-50%, -50%) scale(0.97);
  }
  100% {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1.03);
  }
}

.pf-workspace-unified .pf-section-inner {
  position: relative;
  z-index: 1;
}

.pf-ai-stage {
  width: 100%;
  box-sizing: border-box;
  margin: 0 0 1.35rem;
  padding: 1.35rem 1.45rem;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow:
    0 20px 48px -16px rgba(99, 102, 241, 0.12),
    0 6px 20px rgba(0, 0, 0, 0.03);
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.pf-ai-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.pf-topbar-left {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.pf-mode-switch {
  display: inline-flex;
  padding: 0.2rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.045);
  border: 1px solid rgba(0, 0, 0, 0.07);
  gap: 0.15rem;
}

.pf-mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.32rem 0.78rem;
  border-radius: 999px;
  border: 0;
  background: transparent;
  color: rgba(0, 0, 0, 0.58);
  font: inherit;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
}

.pf-mode-btn:hover {
  color: #111111;
}

.pf-mode-btn[aria-selected="true"] {
  background: #ffffff;
  color: #111111;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

.pf-ai-input-clear {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: rgba(0, 0, 0, 0.4);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.15s ease, color 0.15s ease;
}

.pf-ai-input-clear:hover {
  background: rgba(0, 0, 0, 0.06);
  color: #111111;
}

.pf-ai-model-tag {
  padding: 0.16rem 0.52rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.05);
  color: rgba(0, 0, 0, 0.55);
  font-size: 0.7rem;
  font-weight: 500;
}

.pf-ai-status-group {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.pf-ai-composer {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.55rem 0.6rem 0.55rem 1rem;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.11);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.pf-ai-composer:focus-within {
  border-color: rgba(0, 0, 0, 0.38);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.06);
}

.pf-ai-input-icon {
  color: rgba(0, 0, 0, 0.45);
  flex-shrink: 0;
}

.pf-ai-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: #111111;
  font: inherit;
  font-size: 0.94rem;
  line-height: 1.5;
  padding: 0.4rem 0;
  outline: none;
}

.pf-ai-input::placeholder {
  color: rgba(0, 0, 0, 0.38);
}

.pf-ai-input:disabled {
  opacity: 0.65;
}

.pf-ai-submit {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  border: 0;
  background: #111111;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.2s ease, transform 0.2s ease, opacity 0.2s ease;
}

.pf-ai-submit:hover:not(:disabled) {
  background: #2b2b30;
  transform: translateY(-1px);
}

.pf-ai-submit:disabled {
  opacity: 0.32;
  cursor: not-allowed;
}

.pf-ai-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.pf-ai-chip {
  padding: 0.44rem 0.85rem;
  border-radius: 999px;
  border: 1px solid rgba(0, 0, 0, 0.09);
  background: #ffffff;
  color: rgba(0, 0, 0, 0.68);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.pf-ai-chip:hover:not(:disabled) {
  border-color: rgba(0, 0, 0, 0.28);
  color: #111111;
  transform: translateY(-1px);
}

.pf-ai-chip:disabled {
  opacity: 0.55;
  cursor: wait;
}

.pf-ai-chip-active {
  background: #111111;
  border-color: #111111;
  color: #ffffff;
}

.pf-ai-chip-active:hover:not(:disabled) {
  background: #262629;
  border-color: #262629;
  color: #ffffff;
}

.pf-ai-response {
  padding: 1.1rem 1.15rem;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.pf-ai-response-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px dashed rgba(0, 0, 0, 0.08);
}

.pf-ai-response-q {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-width: 0;
  font-size: 0.88rem;
  font-weight: 600;
  color: #111111;
}

.pf-ai-clear {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  background: transparent;
  color: rgba(0, 0, 0, 0.48);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.2s ease;
}

.pf-ai-clear:hover {
  background: rgba(0, 0, 0, 0.05);
  color: #111111;
}

.pf-ai-thinking {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.4rem 0;
  color: rgba(0, 0, 0, 0.55);
  font-size: 0.84rem;
}

.pf-thinking-dots {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.pf-thinking-dots i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #111111;
  animation: pfDotPulse 1.1s infinite ease-in-out;
}

.pf-thinking-dots i:nth-child(2) { animation-delay: 0.16s; }
.pf-thinking-dots i:nth-child(3) { animation-delay: 0.32s; }

@keyframes pfDotPulse {
  0%, 80%, 100% { opacity: 0.25; transform: scale(0.85); }
  40% { opacity: 1; transform: scale(1); }
}

.pf-ai-response-body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.7rem;
}

.pf-ai-source-pill {
  padding: 0.18rem 0.55rem;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.055);
  color: rgba(0, 0, 0, 0.62);
  font-size: 0.7rem;
  font-weight: 600;
}

.pf-ai-source-live {
  background: rgba(16, 185, 129, 0.11);
  color: #059669;
}

.pf-ai-source-error {
  background: rgba(239, 68, 68, 0.1);
  color: #dc2626;
}

.pf-ai-answer-text {
  color: rgba(0, 0, 0, 0.78);
  font-size: 0.9rem;
  line-height: 1.72;
  white-space: pre-wrap;
  word-break: break-word;
}

.pf-ai-response-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.55rem;
  padding-top: 0.2rem;
}

.pf-ai-action-primary,
.pf-ai-action-secondary {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.45rem 0.85rem;
  border-radius: 8px;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.pf-ai-action-primary {
  border: 1px solid #111111;
  background: #111111;
  color: #ffffff;
}

.pf-ai-action-primary:hover {
  background: #2b2b30;
}

.pf-ai-action-secondary {
  border: 1px solid rgba(0, 0, 0, 0.14);
  background: transparent;
  color: #111111;
}

.pf-ai-action-secondary:hover {
  border-color: rgba(0, 0, 0, 0.35);
  background: rgba(0, 0, 0, 0.03);
}

.pf-ai-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-top: 0.35rem;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
}

.pf-ai-hint {
  font-size: 0.75rem;
  color: rgba(0, 0, 0, 0.42);
}

.pf-ai-footer-links {
  display: inline-flex;
  align-items: center;
  gap: 1.15rem;
  flex-wrap: wrap;
}

/* Search results inside Prompt Stage */
.pf-search-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.pf-search-handoff {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(0, 0, 0, 0.11);
  background: #fafafa;
  color: #111111;
  font: inherit;
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.18s ease, background 0.18s ease;
}

.pf-search-handoff:hover {
  border-color: #111111;
  background: #ffffff;
}

.pf-search-list {
  display: grid;
  gap: 0.5rem;
}

.pf-search-item {
  width: 100%;
  text-align: left;
  padding: 0.78rem 0.9rem;
  border-radius: 10px;
  border: 1px solid rgba(0, 0, 0, 0.07);
  background: #fafafa;
  display: flex;
  align-items: flex-start;
  gap: 0.68rem;
  cursor: pointer;
  font: inherit;
  transition: border-color 0.18s ease, background 0.18s ease, transform 0.15s ease;
}

.pf-search-item:hover {
  border-color: rgba(0, 0, 0, 0.25);
  background: #ffffff;
  transform: translateY(-1px);
}

.pf-search-item-icon {
  color: rgba(0, 0, 0, 0.45);
  margin-top: 2px;
  flex-shrink: 0;
}

.pf-search-item-body {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 0.25rem;
}

.pf-search-item-top {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.pf-search-item-title {
  font-size: 0.88rem;
  font-weight: 650;
  color: #111111;
  line-height: 1.4;
}

.pf-search-mark {
  background: rgba(250, 204, 21, 0.34);
  color: inherit;
  border-radius: 3px;
  padding: 0 2px;
}

.pf-search-cat {
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.06);
  color: rgba(0, 0, 0, 0.62);
  font-size: 0.68rem;
  font-weight: 600;
}

.pf-search-date {
  margin-left: auto;
  font-size: 0.7rem;
  color: rgba(0, 0, 0, 0.4);
  font-variant-numeric: tabular-nums;
}

.pf-search-item-desc {
  margin: 0;
  font-size: 0.78rem;
  color: rgba(0, 0, 0, 0.56);
  line-height: 1.5;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pf-search-item-arrow {
  color: rgba(0, 0, 0, 0.35);
  margin-top: 2px;
  flex-shrink: 0;
}

.pf-search-item:hover .pf-search-item-arrow {
  color: #111111;
}

.pf-search-empty {
  font-size: 0.82rem;
  color: rgba(0, 0, 0, 0.52);
  padding: 0.35rem 0;
}

/* ===== TEXT LINK ===== */
.pf-text-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0;
  background: transparent;
  border: 0;
  color: #111111;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s ease;
  white-space: nowrap;
  flex-shrink: 0;
}

.pf-text-link:hover {
  opacity: 0.65;
}

/* ===== REVEAL ANIMATION ===== */
.pf-reveal {
  opacity: 0;
  transform: translateY(24px);
  transition: opacity 0.7s cubic-bezier(0.16, 1, 0.3, 1),
    transform 0.7s cubic-bezier(0.16, 1, 0.3, 1);
}

.pf-reveal.pf-visible {
  opacity: 1;
  transform: translateY(0);
}

/* ===== RESPONSIVE ===== */
@media (prefers-reduced-motion: reduce) {
  .pf-hero-bg svg animate,
  .pf-hero-bg svg animateTransform {
    display: none;
  }

  .pf-workspace-unified::before {
    animation: none;
  }

  .pf-bento-card::before {
    transition: none;
  }

  .pf-reveal {
    opacity: 1;
    transform: none;
    transition: none;
  }

  .pf-thinking-dots i {
    animation: none;
    opacity: 0.7;
  }
}

@media (max-width: 960px) {
  .pf-bento-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pf-bento-wide,
  .pf-bento-narrow {
    grid-column: span 1;
  }

  .pf-ai-stage {
    padding: 1.2rem;
  }
}

@media (hover: none) {
  .pf-bento-card:hover,
  .pf-ai-chip:hover:not(:disabled),
  .pf-search-item:hover {
    transform: none;
  }

  .pf-bento-card:active {
    transform: scale(0.985);
  }
}

/* ════════════════════════════════
   iOS / 微信移动端响应式
   ════════════════════════════════ */
@media (max-width: 680px) {
  .pf-page {
    padding-top: 0;
  }

  .pf-section {
    padding: 2.2rem 1rem 2.8rem;
    border-top: none;
  }

  /* ── Hero：自然收束高度 + 与下方 #fafafa 无缝融合 ── */
  .pf-hero {
    min-height: auto;
    padding: calc(54px + env(safe-area-inset-top, 0px) + 2.8rem) 1.15rem 2.2rem;
  }
  .pf-hero-veil {
    background: linear-gradient(
      to bottom,
      rgba(255, 255, 255, 0) 0%,
      rgba(250, 250, 250, 0.55) 55%,
      #fafafa 100%
    );
  }
  .pf-hero-inner {
    max-width: 100%;
    margin: 0 auto;
    padding: 0;
  }
  .pf-hero-heading {
    font-size: clamp(1.85rem, 8.4vw, 2.5rem);
    max-width: 100%;
    white-space: nowrap;
    margin-bottom: 0.9rem;
    line-height: 1.08;
    letter-spacing: -0.03em;
  }
  .pf-dot-sep {
    margin: 0 0.2em;
    font-size: 0.72em;
  }
  .pf-underline::after {
    bottom: -6px;
    height: 2px;
  }
  .pf-hero-desc {
    font-size: 0.88rem;
    max-width: 330px;
    margin: 0 auto 1.45rem;
    line-height: 1.6;
  }
  .pf-hero-actions {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 0.6rem;
    max-width: 340px;
    margin: 0 auto;
  }
  .pf-hero-actions .pf-btn {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0.55rem 0.9rem;
    font-size: 0.85rem;
    border-radius: 12px;
  }
  .pf-hero-actions .pf-btn:first-child {
    background: #0f172a;
    color: #ffffff;
    border: 1px solid #0f172a;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.14);
  }
  .pf-hero-actions .pf-btn:last-child {
    background: rgba(255, 255, 255, 0.85);
    color: #0f172a;
    border: 1px solid rgba(15, 23, 42, 0.16);
  }

  /* ── Bento Grid ── */
  .pf-bento-grid {
    grid-template-columns: 1fr;
    gap: 0.95rem;
  }
  .pf-bento-card {
    border-radius: 16px;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.04);
  }
  .pf-bento-stage {
    min-height: 155px;
    padding: 0.95rem 1rem;
  }
  .pf-bento-body {
    padding: 1rem 1.05rem 1.1rem;
  }
  .pf-project-cat {
    font-size: 0.66rem;
  }
  .pf-project-title {
    font-size: 1.04rem;
  }
  .pf-project-desc {
    font-size: 0.8rem;
    margin-bottom: 0.75rem;
  }
  .pf-blog-live-item {
    min-height: 42px;
  }
  .pf-trip-mini-row span:last-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pf-tools-preview-row {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.45rem;
  }
  .pf-tools-mini-tile {
    padding: 0.6rem 0.45rem;
  }
  .pf-tools-mini-tile strong {
    font-size: 0.75rem;
  }

  /* ── AI Prompt Stage ── */
  .pf-ai-stage {
    padding: 1rem;
    border-radius: 16px;
    gap: 0.82rem;
  }
  .pf-ai-topbar {
    gap: 0.5rem;
  }
  .pf-topbar-left {
    width: 100%;
    justify-content: space-between;
  }
  .pf-mode-btn {
    padding: 0.34rem 0.7rem;
    font-size: 0.76rem;
  }
  .pf-ai-composer {
    min-height: 48px;
    padding: 0.42rem 0.5rem 0.42rem 0.8rem;
    border-radius: 12px;
  }
  .pf-ai-input {
    font-size: 16px;
  }
  .pf-ai-input::placeholder {
    font-size: 0.84rem;
  }
  .pf-ai-submit {
    width: 38px;
    height: 38px;
  }
  .pf-ai-chips {
    flex-wrap: nowrap;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    padding-bottom: 2px;
    padding-right: 1.5rem;
    -webkit-mask-image: linear-gradient(90deg, #000 86%, transparent 100%);
    mask-image: linear-gradient(90deg, #000 86%, transparent 100%);
  }
  .pf-ai-chips::-webkit-scrollbar {
    display: none;
  }
  .pf-ai-chip {
    flex-shrink: 0;
    white-space: nowrap;
    min-height: 36px;
    display: inline-flex;
    align-items: center;
    scroll-snap-align: start;
    font-size: 0.76rem;
    padding: 0.38rem 0.78rem;
  }
  .pf-ai-response {
    padding: 0.95rem;
  }
  .pf-ai-response-head {
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.5rem;
  }
  .pf-search-head-actions {
    margin-left: auto;
  }
  .pf-search-item-desc {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .pf-ai-answer-text {
    font-size: 0.84rem;
  }
  .pf-ai-footer {
    flex-direction: column;
    align-items: stretch;
    gap: 0.4rem;
  }
  .pf-ai-hint {
    display: none;
  }
  .pf-ai-footer-links {
    width: 100%;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .pf-ai-footer-links > button:nth-child(2) {
    display: none;
  }
  .pf-ai-footer-links .pf-text-link {
    min-height: 34px;
    font-size: 0.8rem;
  }

  /* ── Section header ── */
  .pf-section-intro {
    margin-bottom: 1.35rem;
  }
  .pf-section-intro.pf-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.3rem;
  }
  .pf-badge {
    font-size: 0.66rem;
  }
  .pf-section-intro h2 {
    font-size: 1.7rem;
    margin-bottom: 0.35rem;
  }
  .pf-section-desc {
    font-size: 0.84rem;
  }
}

@media (max-width: 640px) {
  .pf-ai-status-group {
    display: none;
  }
}

@media (max-width: 480px) {
  .pf-mode-switch {
    width: 100%;
  }
  .pf-mode-btn {
    flex: 1;
    justify-content: center;
    min-height: 36px;
  }
  .pf-ai-response-actions {
    width: 100%;
  }
  .pf-ai-action-primary {
    width: 100%;
    justify-content: center;
  }
}

@media (max-width: 420px) {
  .pf-section {
    padding: 1.85rem 0.9rem 2.4rem;
  }
  .pf-hero {
    min-height: auto;
    padding: calc(52px + env(safe-area-inset-top, 0px) + 2.2rem) 0.95rem 1.85rem;
  }
  .pf-hero-heading {
    font-size: clamp(1.6rem, 7.8vw, 2rem);
  }
  .pf-hero-desc {
    font-size: 0.82rem;
    margin-bottom: 1.2rem;
  }
  .pf-hero-actions {
    gap: 0.5rem;
  }
  .pf-hero-actions .pf-btn {
    min-height: 42px;
    font-size: 0.82rem;
    padding: 0.45rem 0.75rem;
  }
  .pf-bento-stage {
    min-height: 145px;
    padding: 0.85rem;
  }
  .pf-bento-body {
    padding: 0.9rem 0.95rem;
  }
  .pf-project-title {
    font-size: 0.96rem;
  }
  .pf-project-desc {
    font-size: 0.78rem;
  }
  .pf-section-intro h2 {
    font-size: 1.5rem;
  }
}
</style>